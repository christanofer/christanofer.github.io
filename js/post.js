// The camera's "film stock": light shafts, glow, colour grade and grain.
// Each scene says where its light is; the shafts are smeared away from that point.
import * as THREE from '../vendor/three.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const pass = (frag, uniforms) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, uniforms, depthTest: false, depthWrite: false,
});

export class Film {
  constructor(renderer, noise) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.stage = new THREE.Scene();
    this.stage.add(this.quad);

    const rt = (samples = 0) => new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, samples, depthBuffer: samples > 0, stencilBuffer: false,
    });
    this.main = rt(4);
    this.bright = rt(); this.rayA = rt(); this.rayB = rt(); this.glowA = rt(); this.glowB = rt();

    this.mBright = pass(/* glsl */`
      uniform sampler2D uTex; uniform float uTh;
      void main(){
        vec3 c = min(texture2D(uTex, vUv).rgb, vec3(12.));
        float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(uTh, uTh * 2.4, l), 1.);
      }`, { uTex: { value: null }, uTh: { value: 0.7 } });

    this.mRays = pass(/* glsl */`
      uniform sampler2D uTex; uniform vec2 uLight; uniform float uLen, uReach, uAspect;
      void main(){
        vec2 d = (uLight - vUv) * uLen / 12.; vec2 p = vUv; vec3 s = vec3(0.); float w = 1., n = 0.;
        for (int i = 0; i < 12; i++) { float near = smoothstep(uReach, uReach * .55, length((p - uLight) * vec2(uAspect, 1.)));
          s += texture2D(uTex, p).rgb * w * near; n += w; w *= .93; p += d; }
        gl_FragColor = vec4(s / n, 1.);
      }`, { uTex: { value: null }, uLight: { value: new THREE.Vector2(0.5, 0.5) }, uLen: { value: 1 }, uReach: { value: 9 }, uAspect: { value: 1 } });

    this.mBlur = pass(/* glsl */`
      uniform sampler2D uTex; uniform vec2 uDir;
      void main(){
        vec3 s = texture2D(uTex, vUv).rgb * .227;
        s += (texture2D(uTex, vUv + uDir * 1.38).rgb + texture2D(uTex, vUv - uDir * 1.38).rgb) * .316;
        s += (texture2D(uTex, vUv + uDir * 3.23).rgb + texture2D(uTex, vUv - uDir * 3.23).rgb) * .0703;
        gl_FragColor = vec4(s, 1.);
      }`, { uTex: { value: null }, uDir: { value: new THREE.Vector2() } });

    this.mFinal = pass(/* glsl */`
      uniform sampler2D uTex, uRays, uGlow, uNoise;
      uniform vec2 uLight; uniform vec3 uRayTint, uFlood;
      uniform float uBlur, uRay, uGlowAmt, uExp, uTime, uAspect, uFloodAmt, uFade, uVig;
      vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main(){
        vec3 c = texture2D(uTex, vUv).rgb;
        if (uBlur > .001) {                                   // a macro lens: sharp at the caret, soft away from it
          float far = smoothstep(.05, .62, abs(vUv.y - .5 + (vUv.x - .5) * .28)) * uBlur; vec2 r = vec2(1. / uAspect, 1.) * .020 * far; vec3 s = c;
          for (int i = 1; i < 28; i++) { float a = float(i) * 2.39996, m = sqrt(float(i) / 27.); s += texture2D(uTex, vUv + vec2(cos(a), sin(a)) * m * r).rgb; }
          c = s / 28.;
        }
        c += texture2D(uRays, vUv).rgb * uRayTint * uRay;
        c += texture2D(uGlow, vUv).rgb * uGlowAmt;
        vec2 q = (vUv - uLight) * vec2(uAspect, 1.);
        float eat = smoothstep(0., 1., clamp(uFloodAmt * 2.6 - length(q) * 1.15 * (1. - uFloodAmt) - uFloodAmt * .35, 0., 1.));
        c = mix(c, uFlood, eat);
        c = film(c * uExp);
        vec2 v = vUv - .5;
        c *= 1. - uVig * smoothstep(.18, .95, dot(v, v) * 2.2);
        c = pow(max(c, 0.), vec3(1. / 2.2));
        c = mix(vec3(.026, .019, .016), vec3(1.), c);
        float g = texture2D(uNoise, gl_FragCoord.xy / 256. + fract(uTime * vec2(7.13, 3.77))).a - .5;
        c += g * .042 * (1. - .55 * c.g);
        gl_FragColor = vec4(c * uFade, 1.);
      }`, {
      uTex: { value: null }, uRays: { value: null }, uGlow: { value: null }, uNoise: { value: noise },
      uLight: { value: new THREE.Vector2() }, uRayTint: { value: new THREE.Color(1, 1, 1) }, uFlood: { value: new THREE.Color() },
      uRay: { value: 0 }, uGlowAmt: { value: 0.3 }, uExp: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 1 },
      uFloodAmt: { value: 0 }, uFade: { value: 0 }, uBlur: { value: 0 }, uVig: { value: 0.75 },
    });
    this.v = new THREE.Vector3();
  }

  resize(w, h, msaa) {
    if (this.main.samples !== msaa) { this.main.dispose(); this.main.samples = msaa; }
    this.main.setSize(w, h);
    const q = [Math.max(2, w >> 2), Math.max(2, h >> 2)], e = [Math.max(2, w >> 3), Math.max(2, h >> 3)];
    this.bright.setSize(...q); this.rayA.setSize(...q); this.rayB.setSize(...q);
    this.glowA.setSize(...e); this.glowB.setSize(...e);
    this.mFinal.uniforms.uAspect.value = this.mRays.uniforms.uAspect.value = w / h;
  }

  _draw(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.stage, this.cam);
  }

  render(sc, time, { flood, floodColor, fade }) {
    const L = sc.light, f = this.mFinal.uniforms;
    this.r.setRenderTarget(this.main);
    this.r.clear();
    this.r.render(sc.scene, sc.camera);

    this.v.copy(L.pos).project(sc.camera);
    const lx = this.v.x * 0.5 + 0.5, ly = this.v.y * 0.5 + 0.5;
    const seen = this.v.z < 1 ? 1 : 0;

    this.mBright.uniforms.uTex.value = this.main.texture;
    this.mBright.uniforms.uTh.value = L.threshold ?? 0.7;
    this._draw(this.mBright, this.bright);

    this.mRays.uniforms.uLight.value.set(lx, ly);
    this.mRays.uniforms.uReach.value = L.reach ?? 9;
    this.mRays.uniforms.uTex.value = this.bright.texture; this.mRays.uniforms.uLen.value = (L.length ?? 0.9) / 12;
    this._draw(this.mRays, this.rayA);
    this.mRays.uniforms.uReach.value = 9;
    this.mRays.uniforms.uTex.value = this.rayA.texture; this.mRays.uniforms.uLen.value = L.length ?? 0.9;
    this._draw(this.mRays, this.rayB);

    const px = 1 / this.glowA.width, py = 1 / this.glowA.height;
    let src = this.bright;
    for (const s of [1, 2.2]) {
      this.mBlur.uniforms.uTex.value = src.texture; this.mBlur.uniforms.uDir.value.set(px * s, 0);
      this._draw(this.mBlur, this.glowB);
      this.mBlur.uniforms.uTex.value = this.glowB.texture; this.mBlur.uniforms.uDir.value.set(0, py * s);
      this._draw(this.mBlur, this.glowA);
      src = this.glowA;
    }

    f.uTex.value = this.main.texture; f.uRays.value = this.rayB.texture; f.uGlow.value = this.glowA.texture;
    f.uLight.value.set(lx, ly); f.uRay.value = L.shafts * seen; f.uRayTint.value.copy(L.tint);
    f.uGlowAmt.value = L.glow ?? 0.3; f.uExp.value = sc.exposure ?? 1; f.uVig.value = sc.vignette ?? 0.75;
    f.uTime.value = time; f.uBlur.value = sc.blur ?? 0; f.uFloodAmt.value = flood; f.uFlood.value.copy(floodColor); f.uFade.value = fade;
    this._draw(this.mFinal, null);
  }
}
