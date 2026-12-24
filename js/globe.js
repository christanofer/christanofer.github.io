// The journey. The earth is the face of a clock: the hand on the rim points at
// the year while the globe turns to the place. The sun sits just behind the limb.
import * as THREE from '../vendor/three.js';
import { clamp, lerp, smooth, damp, seeded, lensShift, GLSL_NOISE } from './util.js';

const R = 3, Y0 = 2019, Y1 = 2027, A0 = -140, A1 = 140;      // dial from lower left, clockwise, to lower right
const rad = THREE.MathUtils.degToRad;
const place = (lat, lon, r = 1) => new THREE.Vector3(Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.sin(rad(lat)), -Math.cos(rad(lat)) * Math.sin(rad(lon))).multiplyScalar(r);
const dial = (year) => rad(90 - lerp(A0, A1, (year - Y0) / (Y1 - Y0)));

export class Globe {
  constructor(res) {
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    this.exposure = 1.0; this.vignette = 0.7;
    this.light = { pos: new THREE.Vector3(1.6, 4.4, -16), shafts: 0.55, tint: new THREE.Color(1, 0.52, 0.2), length: 0.8, threshold: 1.7, glow: 0.2, reach: 0.6 };
    this.uT = { value: 0 }; this.uPx = { value: 1 }; this.uNoise = { value: res.noise };

    this.cards = [...document.querySelectorAll('#stops article')];
    this.stops = this.cards.slice(1).map((el) => ({ el, lat: +el.dataset.lat, lon: +el.dataset.lon, year: +el.dataset.year, name: el.querySelector('h3').textContent }));

    // stars
    const rnd = seeded(3), sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - u * u); sp.set([Math.cos(a) * q * 80, u * 80, -Math.abs(Math.sin(a) * q) * 80], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    S.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.16, color: 0x8a6a54, transparent: true, opacity: 0.55, depthWrite: false })));

    // the sun
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec2 vP; void main(){ float r = length(vP); vec3 c = vec3(7., 3.6, 1.35) * smoothstep(1.75, 1.45, r);
        c += vec3(1.6, .46, .08) * exp(-max(r - 1.5, 0.) * .62) + vec3(.34, .075, .012) * exp(-r * .13);
        gl_FragColor = vec4(c * smoothstep(35., 18., r), 1.); }`,
    }));
    this.sun.position.copy(this.light.pos); S.add(this.sun);

    const world = this.world = new THREE.Group(), tilt = this.tilt = new THREE.Group(); tilt.add(world); S.add(tilt);

    // dark body with a lit rim on the sun's side
    S.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.988, 96, 64), new THREE.ShaderMaterial({
      uniforms: { uSun: { value: this.light.pos } },
      vertexShader: 'varying vec3 vN, vP; void main(){ vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 vN, vP; uniform vec3 uSun;
        void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vP), L = normalize(uSun - vP);
          float f = 1. - max(dot(N, V), 0.); float s = smoothstep(-.35, .6, dot(N, L));
          vec3 c = vec3(.0085, .0052, .0042) + vec3(.05, .017, .006) * pow(f, 2.);
          c += vec3(3.4, 1.05, .20) * pow(f, 7.) * s * 1.5 + vec3(.6, .17, .03) * pow(f, 2.6) * s;
          gl_FragColor = vec4(c, 1.); }`,
    })));
    S.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.16, 64, 48), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSun: { value: this.light.pos } },
      vertexShader: 'varying vec3 vN, vP; void main(){ vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 vN, vP; uniform vec3 uSun;
        void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float e = max(dot(-N, V), 0.);
          float s = smoothstep(-.7, .9, dot(N, normalize(uSun)));
          gl_FragColor = vec4(vec3(1.3, .40, .075) * pow(e, 3.4) * (.10 + 1.7 * s * s) * 5., 1.); }`,
    })));

    // land, as points of light
    const raw = new Int16Array(res.land), n = raw.length / 3, pos = new Float32Array(raw.length), sd = new Float32Array(n);
    for (let i = 0; i < raw.length; i++) pos[i] = (raw[i] / 32767) * R;
    for (let i = 0; i < n; i++) sd[i] = rnd();
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aS', new THREE.BufferAttribute(sd, 1));
    this.uHere = { value: new THREE.Vector3(0, 0, 1) };
    world.add(new THREE.Points(pg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uPx: this.uPx, uT: this.uT, uHere: this.uHere, uSun: { value: this.light.pos } },
      vertexShader: /* glsl */`attribute float aS; uniform float uPx, uT; uniform vec3 uHere, uSun; varying vec3 vC; varying float vA;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec3 N = normalize(w.xyz); vec4 v = viewMatrix * w; gl_Position = projectionMatrix * v;
          float face = dot(N, normalize(cameraPosition - w.xyz)); vA = smoothstep(-.02, .35, face);
          float near = exp(-(1. - dot(normalize(position), uHere)) * 260.); float s = smoothstep(-.1, .8, dot(N, normalize(uSun)));
          float tw = .72 + .28 * sin(uT * (.5 + aS) + aS * 50.);
          vC = mix(vec3(.46, .27, .165), vec3(1.0, .52, .22), aS * aS) * (.55 + .5 * tw) + vec3(2.4, .85, .2) * s * .9 + vec3(.9, .34, .09) * near;
          gl_PointSize = uPx * (.0155 + .012 * near) * (.75 + .5 * aS) / -v.z; }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC, vA * smoothstep(.5, .32, d)); }',
    })));

    // the route
    this.legs = [];
    for (let i = 1; i < this.stops.length; i++) {
      const a = this.stops[i - 1], b = this.stops[i]; if (a.name === b.name) { this.legs.push(null); continue; }
      const A = place(a.lat, a.lon), B = place(b.lat, b.lon), ang = A.angleTo(B), pts = [];
      const side = new THREE.Vector3().crossVectors(A, B).normalize().multiplyScalar(i === 5 ? 0.16 : 0);   // the way home bows the other way
      for (let k = 0; k <= 64; k++) {
        const t = k / 64, h = Math.sin(t * Math.PI), p = A.clone().multiplyScalar(Math.sin((1 - t) * ang)).add(B.clone().multiplyScalar(Math.sin(t * ang))).divideScalar(Math.sin(ang));
        pts.push(p.add(side.clone().multiplyScalar(h)).normalize().multiplyScalar(R * (1.004 + h * Math.min(0.24, ang * 0.17))));
      }
      const u = { uK: { value: 0 }, uT: this.uT, uDim: { value: 1 } };
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.0125, 6), new THREE.ShaderMaterial({
        transparent: true, uniforms: u, vertexShader: 'varying float vX; void main(){ vX = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying float vX; uniform float uK, uT, uDim; void main(){ if (vX > uK) discard;
          float head = exp(-(uK - vX) * 16.) * step(uK, .999) + .35 * exp(-abs(fract(vX - uT * .16) - .5) * 26.);
          gl_FragColor = vec4(vec3(1.5, .46, .09) * uDim + vec3(1.2, .8, .4) * head, 1.); }`,
      }));
      world.add(tube); this.legs.push(u);
    }

    // places
    const seen = new Map(); this.pins = [];
    for (const s of this.stops) if (!seen.has(s.name)) { seen.set(s.name, 1); this.pins.push(this._pin(s)); }

    this._dial(); this.at = 0;
  }

  _label(txt, size, weight = 700, color = '#f8eee4') {
    const c = document.createElement('canvas'), g = c.getContext('2d'), f = `${weight} ${size}px "Big Shoulders",Impact,sans-serif`;
    g.font = f; c.width = Math.ceil(g.measureText(txt).width) + 12; c.height = Math.ceil(size * 1.2); g.font = f; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(txt, 6, c.height * 0.54);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); m.userData.r = c.width / c.height; return m;
  }

  _pin(s) {
    const p = place(s.lat, s.lon, R * 1.005), dot = new THREE.Sprite(new THREE.ShaderMaterial({
      transparent: true, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.uT, uA: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 v = modelViewMatrix * vec4(0.,0.,0.,1.); v.xy += position.xy * .62; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec2 vUv; uniform float uT, uA; void main(){ float d = length(vUv - .5) * 2.; float w = fract(uT * .45);
        float a = smoothstep(.17, .10, d) * 1.1 + smoothstep(.05, 0., abs(d - w)) * (1. - w) * .9 * step(.001, uT) + exp(-d * 5.) * .45;
        gl_FragColor = vec4(vec3(1., .50, .18) * a * uA * smoothstep(1., .8, d), 1.); }`,
    }));
    dot.position.copy(p); dot.renderOrder = 5; this.world.add(dot);
    const l = this._label(s.name, 84); l.renderOrder = 6; this.world.add(l); l.position.copy(p);
    return { s, dot, l, p, n: p.clone().normalize() };
  }

  _dial() {
    const g = this.ring = new THREE.Group(); this.scene.add(g);
    const P = [], C = [], months = (Y1 - Y0) * 12;
    for (let m = 0; m <= months; m++) {
      const a = dial(Y0 + m / 12), y = m % 12 === 0, r0 = 3.62, r1 = y ? 3.86 : m % 3 === 0 ? 3.74 : 3.69, w = y ? 0.013 : 0.006;
      const cs = Math.cos(a), sn = Math.sin(a), nx = -sn * w, ny = cs * w;
      const q = [[cs * r0 - nx, sn * r0 - ny], [cs * r0 + nx, sn * r0 + ny], [cs * r1 + nx, sn * r1 + ny], [cs * r1 - nx, sn * r1 - ny]];
      for (const k of [0, 1, 2, 0, 2, 3]) { P.push(q[k][0], q[k][1], 0); C.push(Y0 + m / 12); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aY', new THREE.Float32BufferAttribute(C, 1));
    this.uYear = { value: Y0 };
    g.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, uniforms: { uYear: this.uYear }, vertexShader: 'attribute float aY; varying float vY; void main(){ vY = aY; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying float vY; uniform float uYear; void main(){ float past = smoothstep(.04, -.04, vY - uYear); gl_FragColor = vec4(mix(vec3(.20,.13,.095), vec3(2.1,.70,.15), past), 1.); }',
    })));
    this.years = []; this.hand = new THREE.Group();
    for (let y = Y0; y <= Y1; y++) { const l = this._label(String(y), 72, 700), a = dial(y); l.position.set(Math.cos(a) * 4.17, Math.sin(a) * 4.17, 0); l.scale.set(0.27 * l.userData.r, 0.27, 1); g.add(l); this.years.push({ y, l }); }
    const tri = new THREE.Shape(); tri.moveTo(3.60, 0); tri.lineTo(3.24, 0.085); tri.lineTo(3.24, -0.085); tri.closePath();
    this.hand.add(new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.85, 0.35), side: THREE.DoubleSide })));
    const sweep = new THREE.Mesh(new THREE.RingGeometry(3.12, 3.6, 40, 1, -0.5, 0.5), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec3 vP; void main(){ float a = -atan(vP.y, vP.x) / .5; gl_FragColor = vec4(vec3(1.2,.36,.07) * (1. - a) * (1. - a) * .5, 1.); }',
    }));
    sweep.scale.y = -1; this.hand.add(sweep); g.add(this.hand);
  }

  resize(v) {
    this.v = v; this.tall = v.aspect < 1.12; const c = this.camera; c.aspect = v.aspect;
    c.fov = this.tall ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(9.5 / v.aspect, 19.5) / 2 / 13)) : Math.max(41, THREE.MathUtils.radToDeg(2 * Math.atan(15 / v.aspect / 2 / 13)));
    this.uPx.value = (v.h * v.dpr) / Math.tan(rad(c.fov / 2)) / 2;
  }

  update({ y, act, view, t, dt, ptr, calm }) {
    this.uT.value = t;
    // each stop holds still while you read it; the globe travels in the gaps between
    if (this.h !== act.h || this.w !== view.w) {
      this.h = act.h; this.w = view.w;
      this.holds = this.cards.map((el) => {
        const d = el.firstElementChild, r = el.getBoundingClientRect(), top = parseFloat(getComputedStyle(d).top) || 0;
        const from = r.top + scrollY - top; return { from, len: Math.max(1, r.height - d.offsetHeight), mid: from + (r.height - d.offsetHeight) / 2 };
      });
      this.mids = this.holds.slice(1).map((q) => q.mid);
    }
    let k = 0;
    while (k < this.mids.length - 1 && y > this.mids[k + 1]) k++;
    let f = k < this.mids.length - 1 ? clamp((y - this.mids[k]) / (this.mids[k + 1] - this.mids[k])) : 0;
    f = calm ? Math.round(f) : smooth(0.22, 0.78, f);
    const a = this.stops[k], b = this.stops[Math.min(k + 1, this.stops.length - 1)], at = k + f;

    const lon = lerp(a.lon, b.lon, f), lat = lerp(a.lat, b.lat, f), far = Math.hypot(a.lat - b.lat, a.lon - b.lon) > 5;
    const p = place(lat, lon);
    this.world.rotation.y = -Math.atan2(p.x, p.z) + ptr.x * 0.10 + (this.tall ? 0 : -0.10);
    this.tilt.rotation.x = rad(lat) * 0.72 + ptr.y * 0.06;
    this.uHere.value.copy(p);
    this.legs.forEach((u, i) => { if (u) { u.uK.value = clamp(at - i); u.uDim.value = i === Math.floor(at - 0.001) ? 1 : 0.42; } });
    this.uYear.value = lerp(a.year, b.year, f);
    this.hand.rotation.z = dial(this.uYear.value);
    for (const q of this.years) { const n = Math.exp(-((q.y - this.uYear.value) ** 2) * 3); q.l.material.opacity = q.y <= this.uYear.value + 0.05 ? 0.75 + n * 0.25 : 0.38; }

    const c = this.camera, pull = far ? Math.sin(f * Math.PI) * 1.5 : 0;
    c.position.set(ptr.x * 0.25, -ptr.y * 0.2, 13 + pull); c.rotation.set(0, 0, 0);
    const fall = calm ? 0 : smooth(-0.95, -0.04, (y + view.vh * 0.5 - act.top - act.h) / view.vh), e = fall * fall;
    this.scene.updateMatrixWorld();
    if (fall > 0) { const g = this.pins.at(-1).dot.getWorldPosition(this.tmp ||= new THREE.Vector3()); c.position.lerp(g.multiplyScalar(1.28), e); }
    lensShift(c, this.tall ? 0 : -0.40 * (1 - e), (this.tall ? -0.44 : 0.075) * (1 - e)); c.updateMatrixWorld();

    const name = this.stops[Math.round(at)].name, w = new THREE.Vector3();
    for (const q of this.pins) {
      w.copy(q.n).transformDirection(this.world.matrixWorld);
      const on = q.s.name === name ? 1 : 0, face = smooth(0.05, 0.3, w.z);
      q.k = damp(q.k ?? on, on, 6, dt);
      // Leicester and Birmingham are neighbours, so only the current one keeps its name
      const crowd = (q.s.name === 'Leicester' || q.s.name === 'Birmingham') && !on ? 0 : 1;
      q.l.material.opacity = face * lerp(0.6 * crowd, 1, q.k); q.dot.material.uniforms.uA.value = face * lerp(0.22, 1, q.k);
      const h = lerp(0.25, 0.42, q.k); q.l.scale.set(h * q.l.userData.r, h, 1);
      q.l.center.set(-0.19 / (h * q.l.userData.r), 0.5);
    }
    this.light.pos.set(lerp(-3.4, 3.2, at / (this.stops.length - 1)) * (this.tall ? 0.6 : 1), 4.7, -16);
    this.sun.position.copy(this.light.pos);
    const v = view.vh;
    this.cards.forEach((el, i) => {
      const q = this.holds[i], o = smooth(-0.30, -0.04, (y - q.from) / v) * (1 - smooth(-0.10, 0.10, (y - q.from - q.len) / v));
      el.style.opacity = o.toFixed(3); el.style.visibility = o > 0.01 ? '' : 'hidden';
    });
  }
}
