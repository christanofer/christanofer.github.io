// The screening room. The sun from the opening becomes the projector.
// Every screen on the curved wall plays real work, from one shared video file.
import * as THREE from '../vendor/three.js';
import { clamp, lerp, smooth, damp, lensShift, GLSL_NOISE, TRUE_COLOUR } from './util.js';
import { WORK, WALL } from './work.js';

const R = 9, EYE = 1.75;
// columns along the wall: which pieces, how wide and tall, and how high they hang
const COLS = [
  [[0, 5.1, 2.87, 2.45]],
  [[1, 2.12, 3.76, 2.45]], [[2, 2.12, 3.76, 2.45]], [[3, 2.12, 3.76, 2.45]],
  [[4, 3.3, 1.856, 3.47], [5, 3.3, 1.856, 1.43]],
  [[6, 2.12, 3.76, 2.45]], [[7, 2.12, 3.76, 2.45]], [[8, 2.12, 3.76, 2.45]],
  [[9, 5.1, 2.87, 2.45]],
  [[10, 2.35, 2.35, 3.72], [11, 2.35, 2.35, 1.22]],
];
const GAP = 0.42;

const MATCH = 1.06;                                     // how far the first picture overfills the frame before the camera pulls back

export class Cinema {
  constructor(res) {
    const S = this.scene = new THREE.Scene();
    this.res = res;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.exposure = 1.0; this.vignette = 0.85;
    this.light = { pos: new THREE.Vector3(0, 2.4, -R), shafts: 0.17, tint: new THREE.Color(1, 0.8, 0.62), length: 0.55, threshold: 0.42, glow: 0.3 };
    this.uT = { value: 0 }; this.uNoise = { value: res.noise };

    this.reel = res.reel; this.show = res.showreel; this.uWall = res.reel.map; this.uCarry = { value: 0 };

    const total = COLS.reduce((s, c) => s + c[0][1], 0) + GAP * (COLS.length - 1);
    this.items = []; this.hits = [];
    let s = -total / 2;
    for (const col of COLS) {
      const w = col[0][1], mid = (s + w / 2) / R;
      col.forEach(([k, iw, ih, y], n) => {
        const a = mid + (col.length > 1 ? (n ? 0.05 : -0.05) : 0);
        this._screen(WORK[k], k, mid, iw, ih, y, a);
      });
      s += w + GAP;
    }
    this.from = this.items[0].focus; this.to = this.items.at(-1).focus;
    this.order = [...this.items].sort((a, b) => a.focus - b.focus);

    // room: back wall and floor
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.35, R + 0.35, 14, 96, 1, true), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { uNoise: this.uNoise },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; ${GLSL_NOISE}
        void main(){ float a = atan(vP.x, vP.z); float fold = pow(abs(sin(a * 64.)), .6);
          float y = vP.y + 7.; vec3 c = vec3(.030, .0125, .0065) * (.25 + fold * .75) * (.7 + .5 * cloud(vec2(a * 2., y * .1)));
          c *= smoothstep(7., 1.2, y); gl_FragColor = vec4(c, 1.); }`,
    }));
    wall.position.y = 7; S.add(wall);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R + 0.35, 64), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uNoise: this.uNoise },
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; ${GLSL_NOISE}
        void main(){ float n = cloud(vP.xz * .06); gl_FragColor = vec4(vec3(.012, .007, .005), mix(.86, .97, smoothstep(.3, .7, n))); }`,
    }));
    floor.rotation.x = -Math.PI / 2; floor.renderOrder = 3; S.add(floor);

    this._seats(); this._beam();
    this.ray = new THREE.Raycaster(); this.v2 = new THREE.Vector2();
    this.lede = document.querySelector('.cine .lede'); this.hover = -1; this.pan = this.from;
  }

  _screen(work, k, a, w, h, y, focus) {
    const seg = 20, arc = w / R;
    const geo = new THREE.PlaneGeometry(w, h, seg, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = a + (p.getX(i) / w) * arc;
      p.setXYZ(i, Math.sin(t) * R, p.getY(i) + y, -Math.cos(t) * R);
    }
    geo.computeBoundingSphere();
    const c = work.cell || [0, 0, 1, 1], S = work.cell ? WALL : { w: 1, h: 1 }, in_ = work.cell ? 1.5 : 0;
    const u = {
      uMap: work.still ? { value: this.res.tex.poster } : this.uWall,
      uCell: { value: new THREE.Vector4((c[0] + in_) / S.w, 1 - (c[1] + c[3] - in_) / S.h, (c[2] - in_ * 2) / S.w, (c[3] - in_ * 2) / S.h) },
      uSize: { value: new THREE.Vector2(w, h) }, uOn: { value: 0.4 }, uHot: { value: 0 }, uMirror: { value: 0 }, uTime: this.uT, uShow: this.show.map, uCarry: k === 0 ? this.uCarry : { value: 0 },
    };
    const mat = (m) => new THREE.ShaderMaterial({
      uniforms: { ...u, uMirror: { value: m } }, transparent: true, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying float vY; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec2 vUv; varying float vY; uniform sampler2D uMap; uniform vec4 uCell; uniform vec2 uSize; uniform sampler2D uShow; uniform float uOn, uHot, uMirror, uTime, uCarry; ${TRUE_COLOUR}
        void main(){
          vec2 q = (vUv - .5) * uSize, b = uSize * .5 - .06;
          float d = length(max(abs(q) - b, 0.)) - .06;
          vec3 c = true_(texture2D(uMap, uCell.xy + vUv * uCell.zw).rgb);
          c = mix(c * uOn, true_(texture2D(uShow, vec2(vUv.x, (vUv.y - .5) * .6328 + .5)).rgb) * 1.25, uCarry);
          float e = smoothstep(-.045, 0., d);
          c = mix(c, vec3(3.2, 1.05, .22) * uHot + c * .4, e);
          float a = smoothstep(.012, -.004, d);
          if (uMirror > .5) { a *= smoothstep(-2.7, -.1, vY) * .7; c *= .7; }
          gl_FragColor = vec4(c, a);
        }`,
    });
    const m = new THREE.Mesh(geo, mat(0)); m.renderOrder = 1; m.userData.k = k; this.scene.add(m);
    const r = new THREE.Mesh(geo, mat(1)); r.scale.y = -1; r.renderOrder = 2; r.material.depthWrite = false; this.scene.add(r);
    this.hits.push(m);
    this.items.push({ k, a, w, h, y, focus, u, m, r, on: 0.4, hot: 0, dir: new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)) });
  }

  _seats() {
    const sh = new THREE.Shape();
    sh.moveTo(-0.27, 0); sh.lineTo(-0.29, 0.62); sh.quadraticCurveTo(-0.28, 0.86, -0.12, 0.88);
    sh.lineTo(0.12, 0.88); sh.quadraticCurveTo(0.28, 0.86, 0.29, 0.62); sh.lineTo(0.27, 0); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 6 });
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN, vP; varying float vH; void main(){ vH = position.y; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vN, vP; varying float vH;
        void main(){ vec3 V = normalize(cameraPosition - vP); float f = 1. - max(dot(normalize(vN), V), 0.);
          vec3 c = vec3(.012, .005, .004) + vec3(.34, .115, .035) * pow(f, 2.2) * smoothstep(.35, .92, vH);
          gl_FragColor = vec4(c, 1.); }`,
    });
    const rows = [[4.5, 0], [5.6, 0.5]], list = [];
    for (const [r, off] of rows) { const n = Math.floor((Math.PI * 2 * r) / 0.76); for (let i = 0; i < n; i++) list.push([r, ((i + off) / n) * Math.PI * 2]); }
    const inst = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach(([r, a], i) => { o.position.set(Math.sin(a) * r, -0.02, -Math.cos(a) * r); o.rotation.y = -a; o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
    inst.renderOrder = 4; inst.frustumCulled = false; this.scene.add(inst);
  }

  _beam() {
    // light from the projection booth behind you to the screen you are facing
    const g = new THREE.BufferGeometry();
    this.bp = new THREE.BufferAttribute(new Float32Array(15), 3); g.setAttribute('position', this.bp);
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
    this.uBeam = { value: 0 };
    this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uNoise: this.uNoise, uTime: this.uT, uBeam: this.uBeam },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; uniform float uTime, uBeam; ${GLSL_NOISE}
        void main(){ float n = cloud(vP.xy * .12 + vec2(uTime * .012, vP.z * .05)); float far = length(vP) / 9.;
          gl_FragColor = vec4(vec3(1., .62, .36) * uBeam * (.012 + .055 * n * n) * smoothstep(1.02, .3, far), 1.); }`,
    }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 6; this.scene.add(this.beam);
  }

  enter() { this.reel.use('cinema', true); }
  leave() { this.reel.use('cinema', false); this.show.use('cinema', false); this.setHover(-1); }

  resize(v) {
    this.v = v; const c = this.camera; c.aspect = v.aspect;
    const across = v.aspect < 1.12 ? Math.max(5.5, 11 * v.aspect) : 9.6;
    c.fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(across / v.aspect / 2 / R)), 38, 82);
    this.tall = v.aspect < 1.12; c.updateProjectionMatrix();
  }

  setHover(k) { if (k !== this.hover) { this.hover = k; document.body.style.cursor = k >= 0 ? 'pointer' : ''; } }

  pick(x, y) {
    this.v2.set((x / this.v.w) * 2 - 1, -(y / this.v.h) * 2 + 1);
    this.ray.setFromCamera(this.v2, this.camera);
    return this.ray.intersectObjects(this.hits, false)[0]?.object.userData.k ?? -1;
  }

  click(x, y) { const k = this.pick(x, y); if (k >= 0) this.onPlay?.(k); }

  update({ p, t, dt, ptr, calm, y, act, view }) {
    this.uT.value = t;
    const c = this.camera;
    const m = clamp((p - 0.13) / 0.80), q = smooth(0, 1, m) * 0.35 + m * 0.65;
    const at = (y - act.top) / view.vh, near1 = calm ? 0 : 1 - smooth(-0.42, 0.34, at);   // 1 while the picture still fills the frame
    this.show.use('cinema', near1 > 0 && !calm); this.uCarry.value = calm ? 0 : 1 - smooth(0.02, 0.5, at);
    const aside = (1 - smooth(0.10, 0.24, p)) * (1 - smooth(0.02, 0.4, near1));            // the intro text steps aside as the pan begins
    if (aside !== this.aside) { this.aside = aside; const s = this.lede.style; s.opacity = aside; s.visibility = aside > 0.02 ? '' : 'hidden'; }
    this.pan = lerp(this.from, this.to, calm ? Math.round(q * 9) / 9 : q);
    const look = this.pan + ptr.x * 0.05;
    c.position.set(-Math.sin(this.pan) * 0.9, EYE + ptr.y * -0.12, Math.cos(this.pan) * 0.9 * (this.tall ? 0.2 : 1));
    const pitch = this.tall ? 0.045 : 0.03;
    c.rotation.set(pitch - ptr.y * 0.012, -look, 0, 'YXZ');
    if (near1 > 0) {                                    // ease out of the first screen, straight back along its own line
      const s0 = this.items[0], T = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)), d = Math.min(s0.h / (2 * T), s0.w / (c.aspect * 2 * T)) / MATCH;
      const home = c.position.clone(), far = R + 0.9, k = Math.exp(lerp(Math.log(far), Math.log(d), near1)), u = (far - k) / (far - d);
      c.position.set(lerp(home.x, Math.sin(s0.a) * (R - d), u), lerp(home.y, s0.y, u), lerp(home.z, -Math.cos(s0.a) * (R - d), u));
      c.rotation.set(c.rotation.x * (1 - u), lerp(c.rotation.y, -s0.a, u), 0, 'YXZ');
    }
    this.light.shafts = 0.17 * (1 - near1); this.light.glow = 0.3 * (1 - near1);
    let drop = 0;                                       // on narrow screens the wall hangs below the text until it goes
    if (this.tall && aside > 0) {
      const P = 1 / Math.tan(THREE.MathUtils.degToRad(c.fov / 2)), under = (this.lede.offsetTop + this.lede.offsetHeight + 14) / this.v.h;
      drop = Math.max(0, 0.196 * P - 1 + 2 * under) * aside;
    }
    lensShift(c, this.tall ? 0 : -0.30 * aside, drop);
    c.updateMatrixWorld();

    let best = this.order[0];
    for (const it of this.order) if (Math.abs(it.focus - this.pan) < Math.abs(best.focus - this.pan)) best = it;
    if (ptr.over) this.setHover(this.pick(ptr.px, ptr.py)); else this.setHover(-1);
    const lead = this.hover >= 0 ? this.hover : best.k;
    if (lead !== this.lead) { this.lead = lead; this.onLead?.(lead); }
    for (const it of this.items) {
      const near = Math.exp(-(((it.a - this.pan) * R) ** 2) / 14), is = it.k === lead;
      it.on = damp(it.on, is ? 1.25 : 0.14 + near * 0.46, 6, dt); it.hot = damp(it.hot, is ? 1 : 0, 8, dt);
      it.u.uOn.value = it.on; it.u.uHot.value = it.hot * (1 - near1);
      const s = 1 + it.hot * -0.035 * (1 - near1);                    // the lead screen leans towards the seats
      it.m.scale.set(s, 1, s); it.r.scale.set(s, -1, s);
      if (is) {
        this.light.pos.set(Math.sin(it.a) * R, it.y, -Math.cos(it.a) * R);
        const w = it.w / 2 / R, b = this.bp.array, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        b.set([-Math.sin(this.pan) * 2.5, 4.4, Math.cos(this.pan) * 2.5]);
        o.forEach(([i, j], n) => b.set([Math.sin(it.a + i * w) * R * 0.98, it.y + (j * it.h) / 2, -Math.cos(it.a + i * w) * R * 0.98], 3 + n * 3));
        this.bp.needsUpdate = true;
      }
    }
    this.uBeam.value = 1 - near1;
  }
}
