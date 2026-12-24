// Opening. Before dawn, open water. Someone is already at work on top of the name, lit only by a laptop.
// Then the sun comes up behind the letters, which stand on the horizon in black.
// Scrolling moves the camera forward; the letters slide apart and let it through into the sun.
import * as THREE from '../vendor/three.js';
import { buildName, lensShift, smooth, lerp, easeOut, clamp, GLSL_NOISE } from './util.js';

const SKY = /* glsl */`
uniform vec2 uSun; uniform float uSunR, uPow;
vec3 sunlight(vec2 d){
  float r = length(d);
  float disc = smoothstep(uSunR, uSunR * .93, r);
  vec3 c = disc * mix(vec3(4.6, 1.55, .30), vec3(5.8, 2.5, .72), smoothstep(uSunR, 0., r));
  float o = max(r - uSunR, 0.);
  c += vec3(1.5, .42, .06) * exp(-o * .20) * .46;
  c += vec3(.60, .135, .020) * exp(-o * .055) * .20;
  float h = d.y + uSun.y;                                 // height above the water
  c += vec3(1.05, .27, .038) * exp(-abs(h) * .17) * exp(-abs(d.x) * .019) * .52;
  return c * uPow;
}`;

export class Hero {
  constructor(res) {
    const { noise, font, tex } = res;
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
    S.add(this.camera);
    this.exposure = 0.95;
    this.vignette = 0.8;
    this.light = { pos: new THREE.Vector3(0, 4.5, -40), shafts: 0, tint: new THREE.Color(1, 0.56, 0.24), length: 0.94, threshold: 1.25, glow: 0.10 };
    const shared = this.u = {
      uNoise: { value: noise }, uTime: { value: 0 }, uSun: { value: new THREE.Vector2(0, 4.5) },
      uSunR: { value: 3 }, uPow: { value: 1 }, uFade: { value: new THREE.Vector2(9, 1) },
    };

    // sky
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(420, 260), new THREE.ShaderMaterial({
      uniforms: shared, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; uniform float uTime; ${GLSL_NOISE}${SKY}
        void main(){
          vec2 d = vP.xy - uSun;
          float n = cloud(vP.xy * vec2(.0085, .02) + vec2(uTime * .0022, 0.));
          float band = cloud(vP.xy * vec2(.004, .045) + vec2(-uTime * .0015, .2));
          vec3 c = sunlight(d) * mix(.62, 1.18, n) * mix(1., smoothstep(.25, .75, band), .32);
          c += vec3(.009, .006, .005);
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    sky.position.z = -40; sky.renderOrder = 0; S.add(sky);

    // wet floor: reflects the sky analytically, the letters as mirrored blocks
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(420, 160), new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; uniform float uTime; uniform vec2 uFade; ${GLSL_NOISE}${SKY}
        void main(){
          vec3 V = normalize(vP - cameraPosition);
          float a = grit(vP.xz * vec2(.11, .05)) - .5, b = cloud(vP.xz * vec2(.05, .03)) - .5;
          float chop = smoothstep(-20., 12., vP.z);              // the swell shows more, the nearer it is
          vec3 N = normalize(vec3(a * .035 + b * .03, 1., (b * .10 + a * .05) * (1. + chop * 1.5)));
          vec3 R = reflect(V, N);
          float k = (-40. - vP.z) / min(R.z, -.02);
          vec2 hit = vP.xy + R.xy * k;
          float wet = smoothstep(.32, .62, cloud(vP.xz * vec2(.035, .022) + .4));
          float fres = pow(1. - max(dot(-V, vec3(0., 1., 0.)), 0.), 3.);
          vec3 c = sunlight(hit - uSun) * mix(.16, .60, wet) * fres;
          c *= mix(.03, 1., smoothstep(uFade.x, uFade.y, vP.z));
          c += vec3(.006, .004, .003);
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 40); floor.renderOrder = 1; S.add(floor);

    // the name
    const letterMat = (mirror) => new THREE.ShaderMaterial({
      uniforms: shared, transparent: mirror, depthTest: !mirror, depthWrite: !mirror, side: mirror ? THREE.BackSide : THREE.FrontSide,
      vertexShader: 'varying vec3 vP, vN, vL; void main(){ vL = position; vP = (modelMatrix * vec4(position,1.)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP, vN, vL; uniform float uTime; ${GLSL_NOISE}${SKY}
        void main(){
          vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
          float wear = cloud(vP.xy * vec2(.19, .11) + vL.z * .1), fine = grit(vP.xy * vec2(.9, .35));
          vec3 toSun = normalize(vec3(uSun, -14.) - vP);
          float side = 1. - smoothstep(.2, .8, abs(N.z));
          float back = smoothstep(.75, -.75, vL.z);
          vec3 c = vec3(.0065, .0040, .0030) * (.5 + wear) * (.8 + fine * .4);
          float near = exp(-abs(vP.x) * .17);
          c += vec3(2.4, .74, .13) * side * (.10 + back * .90) * (.30 + .70 * max(dot(N, toSun) * 2., 0.)) * mix(.35, 1.25, near) * uPow;
          c += vec3(.34, .085, .013) * exp(-length((vP.xy - vec2(0., 1.)) * vec2(.42, .7))) * .16 * uPow;
          ${mirror ? 'float f = smoothstep(-2.6, 0., vP.y); gl_FragColor = vec4(c * .2, .62 * f * f);' : 'gl_FragColor = vec4(c, 1.);'}
        }`,
    });
    const solid = letterMat(false), mirrored = letterMat(true);
    this.letters = buildName(font, { width: 13.1, depth: 0.24, bevel: 0.02, track: 0.15 }).map((l) => {
      const g = new THREE.Group(); g.position.x = l.x;
      const a = new THREE.Mesh(l.geo, solid); a.renderOrder = 3;
      const b = new THREE.Mesh(l.geo, mirrored); b.scale.y = -1; b.renderOrder = 2;
      g.add(a, b); S.add(g);
      return { ...l, g };
    });

    // me, sitting on the T with my feet in the gap (hair, beard and build taken off my portrait): one flat picture holding outline, sun edge and screen light side by side
    this.uW = { uMap: { value: tex.worker }, uScreen: { value: 0 }, uPow: shared.uPow };
    this.worker = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.5), new THREE.ShaderMaterial({
      uniforms: this.uW, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec2 vUv; varying vec3 vP; uniform sampler2D uMap; uniform float uScreen, uPow;
        float at(float k){ return texture2D(uMap, vec2((clamp(vUv.x, .004, .996) + k) / 3., vUv.y)).r; }
        void main(){
          float a = at(0.), sun = at(1.), lap = at(2.);
          vec3 c = vec3(.0050, .0032, .0025);
          c += vec3(2.1, .72, .15) * sun * sun * 1.1 * uPow;
          float lit = lap * (1. - smoothstep(.75, .95, lap));       // screen light on skin and cloth, then the screen itself
          c += vec3(1., .70, .50) * lit * lit * mix(.95, .62, min(uPow, 1.)) * uScreen;
          c += vec3(.80, .90, 1.) * smoothstep(.75, .95, lap) * 1.35 * uScreen;
          gl_FragColor = vec4(c, a);
        }`,
    }));
    this.worker.renderOrder = 3.5;
    this.seat = this.letters.find((l) => l.char === 'T'); this.seat.g.add(this.worker);

    // drifting haze
    this.haze = [[-7, 0.16, 0.03], [2.6, 0.05, 0.021]].map(([z, amt, sp], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), new THREE.ShaderMaterial({
        uniforms: { ...shared, uAmt: { value: amt }, uSp: { value: sp }, uSeed: { value: i * 0.37 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
        fragmentShader: /* glsl */`varying vec3 vP; uniform float uTime, uAmt, uSp, uSeed, uPow; ${GLSL_NOISE}
          void main(){
            float n = cloud(vP.xy * vec2(.028, .06) + vec2(uTime * uSp * .35, -uTime * uSp * .1) + uSeed);
            n = smoothstep(.38, .95, n);
            float near = exp(-length(vP.xy * vec2(.13, .2) - vec2(0., .35)));
            float low = smoothstep(7.5, 0., vP.y) * smoothstep(-.4, .5, vP.y);
            gl_FragColor = vec4(vec3(1.2, .34, .06) * n * near * low * uAmt * uPow, 1.);
          }`,
      }));
      m.position.set(0, 6, z); m.renderOrder = 4 + i; S.add(m); return m;
    });

    // sparks in the light
    const N = 90, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos.set([(Math.random() - 0.5) * 20, Math.random() * 7, Math.random() * 13 - 5], i * 3); seed[i] = Math.random(); }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
    this.uPx = { value: 1 };
    this.dust = new THREE.Points(pg, new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPow: shared.uPow, uPx: this.uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`attribute float aS; uniform float uTime, uPx; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y + uTime * (.05 + aS * .13), 7.); p.x += sin(uTime * .3 + aS * 40.) * .35;
          vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(uPx * (.010 + .022 * aS * aS) / -v.z, 1., 7.);
          vA = (.35 + .65 * sin(uTime * (.6 + aS) + aS * 60.)) * exp(-length(p.xy - vec2(0., 2.4)) * .22); }`,
      fragmentShader: 'varying float vA; uniform float uPow; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(2.6, 1.05, .3) * max(vA, 0.) * smoothstep(.5, .1, d) * uPow, 1.); }',
    }));
    this.dust.renderOrder = 7; this.dust.frustumCulled = false; S.add(this.dust);

  }

  resize(v) {
    const c = this.camera, tall = v.aspect < 1.12;
    this.tall = tall;
    c.aspect = v.aspect;
    const W = tall ? 15.2 : 21 * Math.max(1, v.aspect / 2.15);                          // the name takes about 62% of a wide frame
    this.D = W / 2 / (Math.tan(THREE.MathUtils.degToRad(15)) * v.aspect);
    const viewH = W / v.aspect;
    // the letters stand here (share of the frame from the top), and are a little taller on a phone
    const cap = 2.62, sy = tall ? 1.25 : 1;
    const s = tall ? 3.0 : 2.7, need = 0.095 + (2.62 * sy + 0.89 * s) / viewH;   // room for him between the menu and the name
    this.base = tall ? clamp(need, 0.40, 0.5) : clamp(need, 0.545, 0.62);
    for (const l of this.letters) l.g.scale.y = sy;
    // knee over the left end of the T's bar, weight on top of it (0.5207 is half the bar, 2.62 its height)
    this.worker.scale.set(s, s / sy, 1);
    this.worker.position.set(-0.5207 + 0.012 * s, 2.615 + 0.155 * s / sy, 0.17);
    const P5 = 1 / Math.tan(THREE.MathUtils.degToRad(15));
    this.eye = 0.62;
    this.shift = (P5 * (0 - this.eye)) / this.D - (1 - 2 * this.base);
    this.sunR = (tall ? 0.135 : 0.074) * (W / this.D) * (this.D + 40);
    this.sunY = this.eye + ((cap * sy * 0.46 - this.eye) / this.D) * (this.D + 40);
    this.u.uFade.value.set(this.D * (tall ? 0.42 : 0.86), 1);
    this.uPx.value = v.h * v.dpr * P5 / 2;
    this.pane = document.querySelector('.hero .pane'); this.vh = innerHeight;
    this.fadeFrom = Math.max(0, this.pane.offsetHeight - innerHeight) + 0.05 * innerHeight;
  }

  /** p: 0 at the top of the page, 1 when the camera has gone through the name. */
  update({ p, t, ptr, intro, calm }) {
    if (calm) p = 0;
    // the words come in once the light is up, and leave before they would cross the name
    const o = smooth(1.9, 2.8, intro) * (1 - smooth(this.fadeFrom, this.fadeFrom + 0.24 * this.vh, scrollY));
    if (o !== this.said) { this.pane.style.opacity = o < 1 ? o.toFixed(3) : ''; this.pane.classList.toggle('gone', o < 0.1); this.said = o; }
    const c = this.camera, u = this.u;
    u.uTime.value = t;
    const rise = easeOut(clamp((intro - 0.7) / 3.2));
    const go = smooth(0.06, 1, p);
    u.uSun.value.set(0, lerp(-this.sunR * 1.05, this.sunY, rise));
    u.uSunR.value = this.sunR * (1 + go * 0.5);
    u.uPow.value = smooth(0.7, 2.2, intro) * (1 + go * 0.7);
    this.uW.uScreen.value = smooth(0.05, 0.35, intro) * (1 + 0.05 * Math.sin(t * 1.7) * Math.sin(t * 0.63));
    c.position.set(ptr.x * 0.42 * (1 - go), this.eye + ptr.y * -0.12, lerp(this.D, -3, go * go * (1.6 - 0.6 * go)));
    c.rotation.set(0, ptr.x * 0.014 * (1 - go), 0);
    lensShift(c, 0, this.shift * (1 - go * 0.75));
    for (const l of this.letters) {
      const s = l.x < -0.6 ? -1 : 1;
      l.g.position.x = l.x + s * go * go * 5.2;
      l.g.rotation.y = -s * go * 0.32;
    }
    this.light.pos.set(u.uSun.value.x, u.uSun.value.y, -40);
    this.light.shafts = (this.tall ? 0.03 : 0.045) * smooth(0.4, 2.6, intro) + go * go * 0.3;
  }
}
