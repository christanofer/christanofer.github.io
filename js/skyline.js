// Closing shot. Singapore across the water, from night to sunrise. The city's lights come
// on, then the sun rises behind the three bay towers and shines through the gaps between
// them, the same way it shone through the letters in the opening.
import * as THREE from '../vendor/three.js';
import { clamp, lerp, smooth, seeded, lensShift, GLSL_NOISE } from './util.js';

const TALL = 9.2, TOP = 10.35, TOWERS = [-4.9, 0, 4.9], GAP_X = 2.45;     // the bay towers, and the gap the sun rises in

export class Skyline {
  constructor(res) {
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
    this.exposure = 1; this.vignette = 0.7;
    this.light = { pos: new THREE.Vector3(0, 0, -90), shafts: 0, tint: new THREE.Color(1, 0.58, 0.26), length: 0.86, threshold: 1.25, glow: 0.18, reach: 0.55 };
    const u = this.u = { uNoise: { value: res.noise }, uT: { value: 0 }, uD: { value: 0 }, uSun: { value: new THREE.Vector2(-9, -10) }, uSunR: { value: 2.4 }, uOn: { value: 1 } };
    const SKY = /* glsl */`uniform float uD, uSunR; uniform vec2 uSun;
      vec3 sky(vec2 p){
        float h = clamp(p.y / 62., 0., 1.);
        vec3 night = mix(vec3(.036, .034, .044), vec3(.0045, .0065, .013), smoothstep(0., .55, h));
        vec3 low = mix(vec3(1.55, .50, .095), vec3(.52, .185, .075), smoothstep(0., .13, h));
        vec3 dawn = mix(mix(low, vec3(.070, .052, .062), smoothstep(.06, .30, h)), vec3(.013, .016, .026), smoothstep(.24, .85, h));
        vec3 c = mix(night, dawn, uD); vec2 d = p - uSun; float r = length(d * vec2(.55, 1.));
        c += vec3(1., .46, .16) * exp(-r * .075) * .9 * uD * uD;
        c += vec3(7., 4.3, 2.2) * smoothstep(uSunR, uSunR * .9, length(d)) * smoothstep(.3, .8, uD);
        return c; }`;
    const VP = 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }';
    const back = new THREE.Mesh(new THREE.PlaneGeometry(700, 300), new THREE.ShaderMaterial({
      uniforms: u, depthWrite: false, vertexShader: VP, fragmentShader: /* glsl */`varying vec3 vP; uniform float uT; ${GLSL_NOISE}${SKY}
        void main(){ vec2 p = vP.xy; vec3 c = sky(p);
          vec2 w = vec2(uT * .0006, 0.); float n = cloud(p * vec2(.0032, .013) + w) * .6 + cloud(p * vec2(.0085, .034) - w * 1.7) * .4;
          float thin = smoothstep(.50, .74, n) * smoothstep(5., 20., p.y) * smoothstep(100., 40., p.y);
          float under = exp(-length((p - uSun) * vec2(.018, .045)));                       // cloud bellies catch the first sun
          vec3 cl = mix(vec3(.016, .017, .023), mix(vec3(.040, .032, .038), vec3(1.0, .34, .10), under), uD);
          c = mix(c, cl, thin * .72);
          float st = step(.9975, texture2D(uNoise, p * .013).a) * smoothstep(20., 60., p.y) * (1. - uD) * (1. - thin); c += st * .32;
          gl_FragColor = vec4(c, 1.); }`,
    })); back.position.z = -90; S.add(back);

    const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 200), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VP, fragmentShader: /* glsl */`varying vec3 vP; uniform float uT; ${GLSL_NOISE}${SKY}
        void main(){ vec3 V = normalize(vP - cameraPosition);
          vec2 a = texture2D(uNoise, vP.xz * vec2(.030, .10) + vec2(uT * .005, uT * .010)).rg - .5, b = texture2D(uNoise, vP.xz * vec2(.13, .42) + vec2(-uT * .011, uT * .017)).rg - .5;
          vec3 N = normalize(vec3(a.x * .07 + b.x * .06, 1., a.y * .13 + b.y * .12)), R = reflect(V, N);
          float k = (-90. - vP.z) / min(R.z, -.03); vec2 hit = vP.xy + R.xy * k; hit.y = abs(hit.y);
          float fres = mix(.35, .92, pow(1. - max(dot(-V, N), 0.), 4.));
          vec3 c = min(sky(hit), vec3(3.)) * fres * vec3(.80, .88, .95) + vec3(.004, .007, .009) * (1. + uD * 3.);
          gl_FragColor = vec4(c, 1.); }`,
    })); water.rotation.x = -Math.PI / 2; water.renderOrder = 1; S.add(water);

    const wobble = (m) => (m ? 'P.x += (texture2D(uNoise, vec2(P.x * .012, abs(P.y) * .16 - uT * .025)).r - .5) * 1.1 * smoothstep(0., 4., abs(P.y));' : '');
    const fade = (m, h) => (m ? `float sink = smoothstep(${h}, 0., abs(vP.y)); float chop = smoothstep(.30, .62, texture2D(uNoise, vec2(vP.x * .03, abs(vP.y) * .5 - uT * .035)).r); gl_FragColor = vec4(c * .8, (.72 * sink + .06) * (.45 + .55 * chop));` : 'gl_FragColor = vec4(c, 1.);');
    const opts = (m) => ({ transparent: m, depthTest: !m, depthWrite: !m, side: m ? THREE.BackSide : THREE.FrontSide });
    const AIR = 'vec3 air(vec3 c, float z){ float d = smoothstep(2., -46., z); return mix(c, mix(vec3(.030, .029, .038), vec3(.40, .135, .042), uD), d * .80); }';

    // ordinary towers: glass and concrete, most windows dark, a few people up early
    const tower = (m) => new THREE.ShaderMaterial({
      uniforms: u, ...opts(m),
      vertexShader: 'varying vec3 vP, vN; varying float vS; varying vec2 vU; void main(){ mat4 k = modelMatrix * instanceMatrix; vec4 w = k * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(k) * normal); vec3 o = vec3(instanceMatrix[3]); vS = fract(sin(dot(o.xz, vec2(12.98, 78.23))) * 43758.5); vU = (abs(normal.x) > .5 ? vec2(position.z * length(instanceMatrix[2].xyz), 0.) : vec2(position.x * length(instanceMatrix[0].xyz), 0.)); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec3 vP, vN; varying float vS; varying vec2 vU; uniform float uT, uD, uOn; uniform vec2 uSun; ${GLSL_NOISE}${AIR}
        void main(){ vec3 N = normalize(vN), P = vP; ${wobble(m)}
          float y = abs(P.y), kind = fract(vS * 7.); vec2 cell = mix(vec2(2.4, 2.5), vec2(4.6, 3.4), fract(vS * 13.)), g = vec2(vU.x + 40. + (P.x - vP.x), y) * cell, id = floor(g), q = abs(fract(g) - .5);
          float r = fract(sin(dot(id, vec2(41.3, 289.1)) + vS * 90.) * 43758.5);
          float glass = kind < .35 ? step(q.y, .36) : kind < .7 ? step(q.x, .33) : step(q.x, .34) * step(q.y, .30);
          float front = step(.5, abs(N.z)), side = 1. - front;
          vec3 wall = mix(vec3(.46, .44, .42), vec3(.34, .37, .41), fract(vS * 3.)) * (.75 + .4 * cloud(P.xy * .06));
          vec3 amb = mix(vec3(.016, .017, .022), vec3(.036, .032, .038), uD), sun = vec3(1.25, .60, .27) * uD * max(dot(N, normalize(vec3(uSun.x - P.x, uSun.y + 4., -26. - P.z))), 0.);
          vec3 c = wall * (amb + sun * 1.6 * side);
          vec3 refl = mix(vec3(.010, .012, .018), mix(vec3(.060, .034, .024), vec3(.024, .024, .034), clamp(y / 12., 0., 1.)), uD);
          c = mix(c, refl * (.7 + .5 * r), glass * .85);
          float lit = glass * step(mix(.78, .90, uD), r) * step(.4, y) * step(fract(r * 41.) * .45 + abs(vP.x) * .012, uOn);
          c += mix(vec3(1.05, .66, .34), vec3(.82, .86, .92), step(.62, fract(r * 23.))) * lit * (.35 + .55 * fract(r * 57.)) * mix(1., .55, uD);
          c = air(c, vP.z); ${fade(m, '12.')} }`,
    });

    // the bay towers and the long roof deck: glass fronts, floor by floor
    const bay = (m) => new THREE.ShaderMaterial({
      uniforms: u, ...opts(m), side: m ? THREE.BackSide : THREE.FrontSide,
      vertexShader: 'varying vec3 vP, vN; void main(){ vec4 w = modelMatrix * vec4(position,1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec3 vP, vN; uniform float uT, uD, uOn; uniform vec2 uSun; ${GLSL_NOISE}
        void main(){ vec3 N = normalize(vN), P = vP; ${wobble(m)}
          float y = abs(P.y), front = step(.5, abs(N.z)), roof = step(${TALL.toFixed(2)}, y);
          vec2 g = vec2(P.x * 5.2 + 60., y * 5.6), id = floor(g), f = fract(g); float r = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5), r2 = fract(r * 57.3);
          float slab = smoothstep(.80, .90, f.y), pane = step(.08, f.x) * (1. - slab);
          vec3 c = mix(vec3(.010, .011, .015), vec3(.020, .016, .017), uD) * (.75 + .5 * r) + slab * front * mix(vec3(.013, .012, .013), vec3(.040, .022, .015), uD);
          float room = step(mix(.56, .72, uD), r) * step(r2 * .55 + y * .035, uOn);
          vec3 bulb = mix(vec3(1.10, .66, .32), vec3(.95, .86, .72), step(.62, r2)) * (.25 + .75 * fract(r * 13.7));
          c += bulb * room * pane * front * (1. - roof) * mix(.95, .55, uD);
          // edges facing the sunrise
          vec3 toSun = normalize(vec3(uSun.x * .5 - P.x, uSun.y * .5 - y, -30. - P.z)); float edge = (1. - front) * max(dot(vec3(N.x, abs(N.y) * .6, N.z), toSun), 0.);
          c += vec3(2.6, .92, .20) * edge * uD * 1.25;
          c = mix(c, mix(vec3(.012, .011, .013), vec3(.030, .016, .011), uD) + vec3(1.25, .74, .36) * step(.62, fract(P.x * 1.7)) * smoothstep(.10, .02, abs(y - ${(TALL + 0.62).toFixed(2)})) * step(abs(P.x) * .06, uOn) * front, roof * front);
          ${fade(m, '11.')} }`,
    });
    const both = (geo, mat, z = 0, order = 5) => [false, true].map((m) => { const b = new THREE.Mesh(geo, mat(m)); b.position.z = z; if (m) b.scale.y = -1; b.renderOrder = m ? 3 : order; S.add(b); return b; });
    for (const x of TOWERS) {
      const t = new THREE.Shape(); t.moveTo(x - 1.55, 0); t.quadraticCurveTo(x - 1.20, 3.6, x - 1.26, TALL); t.lineTo(x + 1.26, TALL); t.quadraticCurveTo(x + 1.20, 3.6, x + 1.55, 0); t.closePath();
      both(new THREE.ExtrudeGeometry(t, { depth: 1.6, bevelEnabled: false, curveSegments: 14 }), bay, -0.8);
    }
    const deck = new THREE.Shape(); deck.moveTo(-7.3, TALL + 0.70); deck.quadraticCurveTo(-7.0, TALL + 0.02, -5.6, TALL); deck.lineTo(6.4, TALL); deck.quadraticCurveTo(9.2, TALL + 0.10, 10.4, TALL + 0.74); deck.quadraticCurveTo(1.5, TALL + 0.92, -7.3, TALL + 0.70);
    both(new THREE.ExtrudeGeometry(deck, { depth: 2.3, bevelEnabled: false, curveSegments: 20 }), bay, -1.15);

    // the observation wheel along the shore, turning very slowly
    const steel = (m) => new THREE.ShaderMaterial({ uniforms: u, ...opts(m), vertexShader: VP, fragmentShader: /* glsl */`varying vec3 vP; uniform float uT, uD; ${GLSL_NOISE} void main(){ vec3 c = mix(vec3(.020, .018, .020), vec3(.085, .034, .014), uD); ${fade(m, '11.')} }` });
    const lamp = (m) => new THREE.ShaderMaterial({ uniforms: u, ...opts(m), vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: /* glsl */`varying vec3 vP; uniform float uT, uD, uOn; ${GLSL_NOISE} void main(){ vec3 c = vec3(1.15, .62, .27) * smoothstep(.2, .6, uOn) * mix(1., .6, uD); ${fade(m, '11.')} }` });
    this.wheels = [];
    const RW = 3.7, n = 28, o1 = new THREE.Object3D();
    for (const m of [false, true]) {
      const hub = new THREE.Group(), turn = new THREE.Group(); hub.position.set(18.4, m ? -4.5 : 4.5, 1); if (m) hub.scale.y = -1; hub.add(turn); S.add(hub); this.wheels.push(turn);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RW, 0.055, 8, 90), steel(m)); ring.renderOrder = m ? 3 : 5; turn.add(ring);
      for (let i = 0; i < n / 2; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(RW * 2, 0.022, 0.022), steel(m)); s.rotation.z = (i / n) * Math.PI * 2; s.renderOrder = m ? 3 : 5; turn.add(s); }
      const cabins = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), lamp(m), n); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; o1.position.set(Math.cos(a) * (RW + 0.18), Math.sin(a) * (RW + 0.18), 0); o1.updateMatrix(); cabins.setMatrixAt(i, o1.matrix); } cabins.renderOrder = m ? 3 : 5; cabins.frustumCulled = false; turn.add(cabins);
      for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 4.9, 0.10), steel(m)); leg.position.set(s * 0.95, -2.25, 0); leg.rotation.z = s * 0.41; leg.renderOrder = m ? 3 : 5; hub.add(leg); }
    }

    const rnd = seeded(33), list = [], add = (...a) => list.push(a);
    for (let i = 0; i < 170; i++) {
      const z = -8 - rnd() * 38, x = (rnd() - 0.5) * 170, cbd = Math.exp(-((x + 27) ** 2) / 300) + 0.35 * Math.exp(-((x - 38) ** 2) / 420);
      const open = Math.abs(x) < 12 - z * 0.24 ? 0.34 : 1;                      // keep the sky clear behind the bay towers
      add(x, 0, z, 1.8 + rnd() * 2.4, (2.2 + rnd() * 3 + (0.35 + rnd() * 0.65) * 14 * cbd) * open, 1.8 + rnd() * 2);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 15; i++) add(s * (12.2 + i * 3.0 + rnd() * 1.2), 0, -3.5 - rnd() * 4, 2 + rnd() * 1.6, 1.0 + rnd() * (s > 0 && i < 4 ? 1.1 : 3.8), 2);
    for (let i = 0; i < 11; i++) add(-10.5 + i * 2.1, 0, 1.3, 1.9, 0.75 + rnd() * 0.45, 1.6);        // low halls along the water
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), o = new THREE.Object3D();
    for (const flip of [false, true]) {
      const m = new THREE.InstancedMesh(box, tower(flip), list.length); m.frustumCulled = false; m.renderOrder = flip ? 2 : 4;
      list.forEach(([x, y, z, w, h, d], i) => { o.position.set(x, y, z); o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      if (flip) m.scale.y = -1; S.add(m);
    }
  }

  resize(v) {
    this.v = v; this.tall = v.aspect < 1.12; const c = this.camera; c.aspect = v.aspect;
    const W = this.W = this.tall ? 29.5 : 52; c.fov = this.tall ? 46 : 30;
    this.D = W / 2 / (Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * v.aspect);
  }

  /** Keeps the rooftops clear of the contact text, however tall that text is on this screen. */
  _clear(view) {
    const l = document.querySelector('.contact .lede'), k = `${view.w}x${view.vh}x${l.offsetHeight}`;
    if (k !== this.key) {
      this.key = k;
      const under = ((l.offsetTop + l.offsetHeight) / view.vh + 0.03) * (view.vh / view.h), P = 1 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      this.lift = (P * (TOP - 1.9)) / this.D - 1 + 2 * clamp(under, this.tall ? 0.54 : 0.55, 0.74);
    }
    return this.lift;
  }

  update({ y, act, view, t, ptr, calm }) {
    const c = this.camera, at = (y - act.parts[1].top) / view.vh, open = clamp((y - act.top) / (act.h - view.vh));   // at: 0 when contact locks into place
    const d = calm ? (at > -0.3 ? 1 : 0) : smooth(-0.35, 1.15, at), u = this.u;
    u.uT.value = t; u.uD.value = d; u.uOn.value = calm ? 1.4 : smooth(-0.85, 0.35, at) * 1.4;
    this.wheels[0].rotation.z = this.wheels[1].rotation.z = -t * 0.022;
    const eye = lerp(3.4, 1.9, smooth(0.1, 0.85, open));
    c.position.set(ptr.x * 0.9 + (calm ? 0 : lerp(-5, 0, smooth(0, 0.85, open))), eye - ptr.y * 0.3, this.D * lerp(1.14, 1, smooth(0, 0.8, open))); c.rotation.set(0, 0, 0);
    const k = (c.position.z + 90) / c.position.z; u.uSunR.value = 1.02 * k;                // just narrower than the gap it rises in
    u.uSun.value.set(GAP_X * k, lerp(-u.uSunR.value * 1.6, eye + (5.3 - eye) * k, d));
    this.light.pos.set(u.uSun.value.x, u.uSun.value.y, -90); this.light.shafts = 0.9 * smooth(0.12, 0.9, d);
    lensShift(c, 0, this._clear(view)); c.updateMatrixWorld();
  }
}
