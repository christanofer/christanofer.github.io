// The kitchen pass. One set, two shots: a hundred takeaway boxes under the heat
// lamps (each one is 1% of the stock), then the order rail with a ticket per tool.
import * as THREE from '../vendor/three.js';
import { clamp, lerp, smooth, damp, seeded, lensShift, GLSL_NOISE } from './util.js';
import { TOOLS, GROUPS } from './tools.js';

const STEP = 0.66, TOP = 1.0;                 // box spacing, height of the counter
const RAIL = { y: 3.42, z: 0.2, x0: 8.2, gap: 1.42, space: 1.5 };
const HOT = [23, 41, 67, 12, 78, 36, 85];     // seven boxes; the first two stay lit
const LAMPS = [-2.4, 0, 2.4];

export class Pass {
  constructor(res) {
    const S = this.scene = new THREE.Scene();
    this.res = res;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
    this.exposure = 1.05; this.vignette = 0.8;
    this.light = { pos: new THREE.Vector3(0, 4.1, 0), shafts: 0.2, tint: new THREE.Color(1, 0.62, 0.32), length: 0.6, threshold: 1.1, glow: 0.24, reach: 0.42 };
    this.uT = { value: 0 }; this.uNoise = { value: res.noise }; this.uOn = { value: 1 };

    // where the tickets hang
    let x = RAIL.x0, g = 0;
    this.spots = TOOLS.map((t) => { if (t.g !== g) { g = t.g; x += RAIL.space; } const at = x; x += RAIL.gap; return at; });
    this.mid = GROUPS.map((_, i) => { const xs = this.spots.filter((_, k) => TOOLS[k].g === i); return (xs[0] + xs.at(-1)) / 2; });
    this.ends = [this.spots[0], this.spots.at(-1)];
    const railLamps = []; for (let lx = RAIL.x0 - 1.2; lx < x + 2; lx += 3.1) railLamps.push(lx);
    this.lampX = [...LAMPS, ...railLamps];
    this.uLamps = { value: this.lampX.slice(0, 6) };
    const LIGHT = /* glsl */`
      uniform float uLamps[6]; uniform float uOn;
      // warm pools under a line of heat lamps
      vec3 heat(vec3 p, vec3 n){
        float s = 0.;
        for (int i = 0; i < 6; i++) { vec3 d = vec3(uLamps[i], 4.15, .1) - p; float r2 = dot(d, d); vec3 l = d / sqrt(r2);
          s += max(dot(n, l), 0.) * smoothstep(.42, .92, l.y) / (1. + r2 * .22); }
        return vec3(2.5, 1.12, .40) * s * uOn;
      }`;
    this.LIGHT = LIGHT;
    const base = { uNoise: this.uNoise, uLamps: this.uLamps, uOn: this.uOn, uTime: this.uT };

    // steel counter and tiled wall
    const counter = new THREE.Mesh(new THREE.PlaneGeometry(90, 9), new THREE.ShaderMaterial({
      uniforms: base,
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; ${GLSL_NOISE}${LIGHT}
        void main(){
          float brush = grit(vec2(vP.x * .06, vP.z * 1.9)) * .6 + grit(vec2(vP.x * .11, vP.z * 3.7)) * .4;
          vec3 c = heat(vP, vec3(0., 1., 0.)) * (.045 + .085 * brush);
          vec3 V = normalize(vP - cameraPosition), R = reflect(V, normalize(vec3((brush - .5) * .02, 1., (brush - .5) * .22)));
          float hit = 0.;
          for (int i = 0; i < 6; i++) { vec3 d = normalize(vec3(uLamps[i], 4.15, .1) - vP); hit += pow(max(dot(R, d), 0.), 60.); }
          c += vec3(2.4, 1., .32) * hit * .5 * uOn;
          vec2 g = vP.xz / ${STEP.toFixed(2)}; vec2 q = abs(fract(g) - .5);
          float inside = step(abs(vP.x), ${(STEP * 5).toFixed(2)}) * step(abs(vP.z), ${(STEP * 5).toFixed(2)});
          float ao = smoothstep(.62, .32, max(q.x, q.y));
          c *= mix(1., mix(.65, .16, ao), inside);
          c *= smoothstep(4.5, 3.6, abs(vP.z)) * .9 + .1;
          gl_FragColor = vec4(c + vec3(.004, .0025, .002), 1.);
        }`,
    }));
    counter.rotation.x = -Math.PI / 2; counter.position.set(18, TOP, 0); S.add(counter);
    const lip = new THREE.Mesh(new THREE.PlaneGeometry(90, 1.4), new THREE.ShaderMaterial({
      uniforms: base, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec2 vUv; void main(){ gl_FragColor = vec4(vec3(.05,.024,.012) * smoothstep(.55, 1., vUv.y) + vec3(.004,.0025,.002), 1.); }',
    }));
    lip.position.set(18, TOP - 0.7, 4.5); S.add(lip);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(110, 16), new THREE.ShaderMaterial({
      uniforms: base,
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
      fragmentShader: /* glsl */`varying vec3 vP; ${GLSL_NOISE}${LIGHT}
        void main(){
          vec2 g = vP.xy * vec2(1.05, 2.3); g.x += step(1., mod(g.y, 2.)) * .5;
          vec2 id = floor(g), q = abs(fract(g) - .5); float r = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5);
          float joint = max(smoothstep(.475, .50, q.x), smoothstep(.445, .49, q.y));
          vec3 L = heat(vec3(vP.x, vP.y, -2.2), vec3(0., .25, .97));
          float gloss = pow(max(0., 1. - abs(fract(g.y) - .74) * 5.), 2.) * .8;
          vec3 c = L * mix(.13 + r * .05 + gloss * .16 * r, .035, joint) * vec3(.95, .85, .78);
          c *= smoothstep(7.5, 3., vP.y);
          gl_FragColor = vec4(c + vec3(.005, .003, .0025), 1.);
        }`,
    }));
    wall.position.set(18, 5, -4.5); S.add(wall);

    this._boxes(LIGHT, base); this._lamps(); this._rail(LIGHT, base); this._steam();
    this.waste = document.getElementById('waste');
    this.groups = [...document.querySelectorAll('.group')];
    this.sway = 0; this.lastX = 0;
  }

  _boxes(LIGHT, base) {
    // a takeaway carton: narrow foot, wide shoulders, folded lid with a handle
    const b = 0.19, w = 0.235, h = 0.36, r = 0.10, v = [], quad = (p) => { const [a, c, d, e] = p; v.push(...a, ...c, ...d, ...a, ...d, ...e); };
    const P = (x, y, z) => [x, y, z];
    const lo = [P(-b, 0, b), P(b, 0, b), P(b, 0, -b), P(-b, 0, -b)], up = [P(-w, h, w), P(w, h, w), P(w, h, -w), P(-w, h, -w)];
    for (let i = 0; i < 4; i++) quad([lo[i], lo[(i + 1) % 4], up[(i + 1) % 4], up[i]]);
    const L = P(-w, h + r, 0), Rr = P(w, h + r, 0);
    quad([up[0], up[1], Rr, L]); quad([up[2], up[3], L, Rr]);
    v.push(...up[1], ...up[2], ...Rr, ...up[3], ...up[0], ...L);
    for (const z of [0.008, -0.008]) quad(z > 0 ? [P(-0.12, h + r, z), P(0.12, h + r, z), P(0.10, h + r + 0.09, z), P(-0.10, h + r + 0.09, z)] : [P(0.12, h + r, z), P(-0.12, h + r, z), P(-0.10, h + r + 0.09, z), P(0.10, h + r + 0.09, z)]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
    this.hotAttr = new THREE.InstancedBufferAttribute(new Float32Array(100), 1);
    this.seedAttr = new THREE.InstancedBufferAttribute(new Float32Array(100), 1);
    geo.setAttribute('aHot', this.hotAttr); geo.setAttribute('aSeed', this.seedAttr);
    const mat = new THREE.ShaderMaterial({
      uniforms: base,
      vertexShader: /* glsl */`attribute float aHot, aSeed; varying vec3 vP, vN, vL; varying float vHot, vSeed;
        void main(){ vHot = aHot; vSeed = aSeed; vL = position; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vP = w.xyz;
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`varying vec3 vP, vN, vL; varying float vHot, vSeed; ${GLSL_NOISE}${LIGHT}
        void main(){
          vec3 N = normalize(vN); float low = clamp(vL.y / .46, 0., 1.);
          vec3 card = vec3(.62, .47, .33) * (.82 + .3 * vSeed) * (.9 + .2 * grit(vP.xz * 1.7 + vP.y));
          vec3 c = card * (heat(vP, N) * 1.05 + heat(vP, vec3(0., 1., 0.)) * .10) * mix(.22, 1., low);
          float core = .55 + .45 * low + .25 * (cloud(vP.xy * .8 + uNoiseShift) - .5);
          c = mix(c, vec3(2.2, .27, .012) * core * (.62 + .5 * max(N.y, 0.) + .22 * max(N.z, 0.)), vHot);
          gl_FragColor = vec4(c, 1.);
        }`.replace('uNoiseShift', 'vec2(vSeed, vSeed * 2.)'),
    });
    this.boxes = new THREE.InstancedMesh(geo, mat, 100); this.boxes.frustumCulled = false;
    const rnd = seeded(11); this.cells = [];
    for (let i = 0; i < 100; i++) {
      this.cells.push({ x: ((i % 10) - 4.5) * STEP, z: (Math.floor(i / 10) - 4.5) * STEP, r: (rnd() - 0.5) * 0.13, hot: HOT.indexOf(i), lift: 0 });
      this.seedAttr.array[i] = rnd();
    }
    this.o = new THREE.Object3D(); this.scene.add(this.boxes);
  }

  _lamps() {
    const pts = [[0.05, 0.62], [0.07, 0.5], [0.12, 0.44], [0.30, 0.34], [0.43, 0.16], [0.47, 0], [0.45, 0], [0.40, 0.14], [0.27, 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
    const shade = new THREE.InstancedMesh(new THREE.LatheGeometry(pts, 40), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uOn: this.uOn },
      vertexShader: 'varying vec3 vN, vP; varying float vR; void main(){ vR = position.y; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vP = w.xyz; vN = normalize(normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec3 vN, vP; varying float vR; uniform float uOn;
        void main(){ vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (!gl_FrontFacing) N = -N;
          float f = pow(1. - max(dot(N, V), 0.), 3.); vec3 H = normalize(V + normalize(vec3(-.5, .9, .6)));
          vec3 c = vec3(.10, .040, .018) + vec3(.5, .2, .085) * f + vec3(1.1, .62, .34) * pow(max(dot(N, H), 0.), 40.) * .5;
          c += vec3(1.9, .62, .13) * smoothstep(.05, 0., vR) * uOn;
          gl_FragColor = vec4(c, 1.); }`,
    }), this.lampX.length);
    const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 24, 16), new THREE.ShaderMaterial({
      uniforms: { uOn: this.uOn }, vertexShader: 'void main(){ gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform float uOn; void main(){ gl_FragColor = vec4(vec3(7.5, 3.1, .85) * uOn, 1.); }',
    }), this.lampX.length);
    const cord = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 6, 6), new THREE.MeshBasicMaterial({ color: 0x120a07 }), this.lampX.length);
    const cone = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.40, 1.5, 3.1, 40, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uOn: this.uOn, uNoise: this.uNoise, uTime: this.uT },
      vertexShader: 'varying vec3 vP, vN; varying float vY; void main(){ vY = uv.y; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vP = w.xyz; vN = normalize(normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`varying vec3 vP, vN; varying float vY; uniform float uOn, uTime; ${GLSL_NOISE}
        void main(){ float e = pow(abs(dot(normalize(vN), normalize(cameraPosition - vP))), 1.6);
          gl_FragColor = vec4(vec3(1., .42, .13) * uOn * .10 * e * vY * vY * (.5 + cloud(vP.xy * .2 + vec2(0., -uTime * .02))), 1.); }`,
    }), this.lampX.length);
    const o = new THREE.Object3D();
    this.lampX.forEach((x, i) => {
      const set = (m, y) => { o.position.set(x, y, 0.1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
      set(shade, 4.15); set(bulb, 4.27); set(cord, 7.7); set(cone, 2.62);
    });
    for (const m of [shade, bulb, cord, cone]) { m.frustumCulled = false; this.scene.add(m); }
    cone.renderOrder = 8;
  }

  _ticket(t) {
    const W = 512, H = 768, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), B = '"Hanken Grotesk",sans-serif', D = '"Big Shoulders",Impact,sans-serif';
    g.fillStyle = '#efe4d2'; g.fillRect(0, 0, W, H);
    const wrap = (txt, font, max) => { g.font = font; const out = []; let l = ''; for (const w of txt.split(' ')) { if (l && g.measureText(`${l} ${w}`).width > max) { out.push(l); l = w; } else l = l ? `${l} ${w}` : w; } out.push(l); return out; };
    g.fillStyle = '#6b4c36'; g.font = `600 29px ${B}`; g.fillText(GROUPS[t.g], 40, 116);
    g.fillStyle = '#1c0f08'; g.fillRect(40, 140, W - 80, 5);
    let size = 128, lines;
    do { size -= 6; lines = wrap(t.name, `800 ${size}px ${D}`, 1e4 && W - 80); } while (size > 60 && (lines.length > 2 || lines.some((l) => (g.font = `800 ${size}px ${D}`, g.measureText(l).width > W - 80))));
    let y = 168 + size * 0.86; g.font = `800 ${size}px ${D}`;
    for (const l of lines) { g.fillText(l, 38, y); y += size * 0.94; }
    y = Math.max(y - size * 0.25, 330);
    g.fillStyle = '#3a2415';
    for (const l of wrap(t.use, `500 38px ${B}`, W - 80)) { g.fillText(l, 40, y + 24); y += 48; }
    if (t.note) {
      g.setLineDash([9, 9]); g.strokeStyle = '#6b4c36'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 676); g.lineTo(W - 40, 676); g.stroke();
      g.fillStyle = '#c14a0c'; g.font = `700 34px ${B}`; g.fillText(t.note, 40, 724);
    }
    const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x;
  }

  _rail(LIGHT, base) {
    const len = this.ends[1] - this.ends[0] + 5, cx = (this.ends[0] + this.ends[1]) / 2;
    const steel = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec3 vN; void main(){ float t = normalize(vN).y; gl_FragColor = vec4(vec3(.030,.018,.012) + vec3(1.5,.68,.27) * pow(max(t, 0.), 7.) + vec3(.22,.10,.05) * pow(max(-t, 0.), 3.), 1.); }',
    });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 20).rotateZ(Math.PI / 2), steel); bar.position.set(cx, RAIL.y + 0.03, RAIL.z); this.scene.add(bar);
    const geo = new THREE.PlaneGeometry(1.2, 1.8, 6, 14); geo.translate(0, -0.9, 0);
    const rnd = seeded(5);
    this.tickets = TOOLS.map((t, i) => {
      const u = { ...base, uMap: { value: this._ticket(t) }, uSwing: { value: 0 }, uCurl: { value: 0.05 + rnd() * 0.10 } };
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: u, side: THREE.DoubleSide, transparent: true,
        vertexShader: /* glsl */`uniform float uSwing, uCurl; varying vec3 vP, vN; varying vec2 vUv;
          void main(){ vUv = uv; float d = 1. - uv.y; vec3 p = position;
            float a = uSwing * (.55 + .7 * d); p.z = sin(a) * d * 1.8 + uCurl * d * d * d + (uv.x - .5) * (uv.x - .5) * .16 * d; p.y = -cos(a) * d * 1.8;
            vN = normalize(mat3(modelMatrix) * vec3((uv.x - .5) * -.3 * d, sin(a) + uCurl * d * d * 1.6, 1.));
            vec4 w = modelMatrix * vec4(p, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */`varying vec3 vP, vN; varying vec2 vUv; uniform sampler2D uMap; ${GLSL_NOISE}${LIGHT}
          void main(){
            float teeth = abs(fract(vUv.x * 22.) - .5) * .022; if (vUv.y < teeth) discard;
            vec3 t = texture2D(uMap, vUv).rgb; float fib = .93 + .14 * grit(vUv * 2.3 + uLamps[3]);
            vec3 L = heat(vP + vec3(0., 0., .3), normalize(vN + vec3(0., .55, 0.)));
            vec3 c = t * fib * (L * .95 + vec3(.30, .23, .175));
            c *= smoothstep(1.02, .90, vUv.y) * .55 + .45;
            gl_FragColor = vec4(c, 1.);
          }`,
      }));
      m.position.set(this.spots[i], RAIL.y - 0.03, RAIL.z + 0.075); m.rotation.y = (rnd() - 0.5) * 0.12; m.rotation.z = (rnd() - 0.5) * 0.045;
      this.scene.add(m); return { m, u, s: rnd() * 9, v: 0, a: 0 };
    });
  }

  _steam() {
    this.steam = [[0, 2.4, 0.4, 14], [22, 2.2, 1.3, 40]].map(([x, y, z, w]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 4.2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNoise: this.uNoise, uTime: this.uT, uOn: this.uOn },
        vertexShader: 'varying vec3 vP; varying vec2 vUv; void main(){ vUv = uv; vP = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.); }',
        fragmentShader: /* glsl */`varying vec3 vP; varying vec2 vUv; uniform float uTime, uOn; ${GLSL_NOISE}
          void main(){ float n = cloud(vP.xy * vec2(.13, .07) + vec2(sin(uTime * .05) * .06, -uTime * .022));
            n = smoothstep(.5, 1., n) * smoothstep(0., .3, vUv.y) * smoothstep(1., .5, vUv.y) * smoothstep(0., .12, vUv.x) * smoothstep(1., .88, vUv.x);
            gl_FragColor = vec4(vec3(1., .56, .28) * n * .16 * uOn, 1.); }`,
      }));
      m.position.set(x, y, z); m.renderOrder = 9; this.scene.add(m); return m;
    });
  }

  resize(v) { this.v = v; this.tall = v.aspect < 1.12; this.camera.aspect = v.aspect; }

  update({ parts, y, act, view, t, dt, ptr, calm }) {
    const [pa, pb] = parts, tall = this.tall, c = this.camera;
    this.uT.value = t;
    // lights click on as the scene opens
    const open = (y + view.vh * 0.5 - act.top) / view.vh;
    this.lit = calm ? 9 : open > 0.24 ? (this.lit || 0) + clamp(t - (this.was ?? t), dt, 0.3) : 0; this.was = t; const since = this.lit;                // seconds since the lights came on
    this.uOn.value = since > 1.05 ? 1 : since <= 0 ? 0 : [0.9, 0.12, 0.05, 0.75, 0.2, 0.95, 0.7, 1][Math.min(7, Math.floor(since * 8))] * smooth(0, 0.5, since + 0.2);

    this.light.shafts = 0.2 * smooth(1.3, 2.3, since);

    // 7% down to 2%
    const k = smooth(0.30, 0.72, pa) * 5, left = 7 - Math.round(calm ? (pa > 0.5 ? 5 : 0) : k);
    if (left !== this.left) { this.left = left; this.waste.textContent = `${left}%`; this.waste.classList.remove('turn'); void this.waste.offsetWidth; this.waste.classList.add('turn'); }
    this.cells.forEach((b, i) => {
      const on = b.hot >= 0 && b.hot < left ? 1 : 0;
      b.lift = damp(b.lift, on, 5, dt); this.hotAttr.array[i] = b.lift;
      const land = clamp((since - 0.45 - (Math.hypot(b.x + 3, b.z + 3) * 0.075)) / 0.42), fall = land >= 1 ? 0 : (1 - land * land) * 3.2, hop = land >= 1 && since < 3 ? Math.abs(Math.sin(clamp((since - 0.87 - Math.hypot(b.x + 3, b.z + 3) * 0.075) / 0.22) * Math.PI)) * 0.07 : 0;
      this.o.position.set(b.x, TOP + b.lift * 0.20 + fall + hop, b.z); this.o.rotation.y = b.r + fall * b.r * 3; this.o.scale.setScalar(land > 0 ? 1 : 0.0001); this.o.updateMatrix(); this.boxes.setMatrixAt(i, this.o.matrix);
    });
    this.hotAttr.needsUpdate = true; this.boxes.instanceMatrix.needsUpdate = true;

    // the shot: over the boxes, then up and along the rail
    const secTop = act.parts[1].top, move = smooth(-0.95, 0.12, (y - secTop) / view.vh);
    const run = clamp((pb - 0.17) / 0.72), n = calm ? Math.round(run * 2) / 2 : run;
    const pad = tall ? 0.1 : 1.9, rx = lerp(this.ends[0] + pad, this.ends[1] - pad, n);
    const fovA = tall ? THREE.MathUtils.radToDeg(2 * Math.atan(8.4 / view.aspect / 2 / 12.6)) : 34;
    const fovB = tall ? THREE.MathUtils.radToDeg(2 * Math.atan(1.95 / view.aspect / 2 / 5.2)) : 37.5;
    c.fov = lerp(Math.min(fovA, 62), Math.min(fovB, 56), move);
    const A = tall ? [0, 7.4, 10.8] : [0.4, 5.7, 10.2], Bp = [rx, tall ? 2.5 : 2.62, RAIL.z + (tall ? 5.2 : 5.9)];
    const drift = calm ? 0 : Math.sin(pa * 2.2) * 0.5;
    c.position.set(lerp(A[0] + drift + ptr.x * 0.4, Bp[0] + ptr.x * 0.25, move), lerp(A[1] - ptr.y * 0.2, Bp[1] - ptr.y * 0.1, move) + Math.sin(move * Math.PI) * 0.5, lerp(A[2], Bp[2], move) + Math.sin(move * Math.PI) * 1.6);
    c.up.set(0, 1, 0); c.lookAt(lerp(0, rx, move), lerp(tall ? 1.0 : 1.35, tall ? 2.3 : 2.62, move), lerp(tall ? -0.2 : 0, RAIL.z, move));
    const up = calm ? 0 : smooth(-0.95, -0.06, (y + view.vh * 0.5 - act.top - act.h) / view.vh);
    const words = (1 - smooth(0, 0.16, up)).toFixed(3); if (words !== this.words) { this.words = words; this.groups[0].parentElement.style.opacity = words === '1.000' ? '' : words; }
    if (up > 0) {                                       // into the lamp, which becomes the sun behind the earth
      const L = this.lampX.reduce((a, b) => (Math.abs(b - rx) < Math.abs(a - rx) ? b : a)), e = up * up;
      c.position.lerp(new THREE.Vector3(L, 3.62, 1.05), e); const q = c.quaternion.clone(); c.lookAt(L, 4.27, 0.1); c.quaternion.slerpQuaternions(q, c.quaternion.clone(), smooth(0, 0.8, up));
    }
    lensShift(c, tall ? 0 : lerp(-0.36, 0, move), (tall ? lerp(-0.42, -0.10, move) : lerp(0, -0.10, move)) * (1 - up));
    c.updateMatrixWorld();

    // tickets catch the draught of the camera and the pointer
    const vx = clamp((c.position.x - this.lastX) / Math.max(dt, 0.001), -9, 9); this.lastX = c.position.x;
    for (const q of this.tickets) {
      const near = Math.exp(-((q.m.position.x - c.position.x - ptr.x * 3) ** 2) * 0.6);
      const push = calm ? 0 : Math.abs(vx) * 0.05 + near * Math.abs(ptr.tx - ptr.x) * 0.9;
      q.v += (-q.a * 26 - q.v * 2.6 + push * 9) * dt; q.a = clamp(q.a + q.v * dt, -0.6, 0.6);
      q.u.uSwing.value = q.a + (calm ? 0 : Math.sin(t * 0.9 + q.s) * 0.018);
    }
    // which group is in front of the camera
    let g = 0; this.mid.forEach((m, i) => { if (i && c.position.x > this.spots.find((_, z) => TOOLS[z].g === i) - 0.9) g = i; });
    if (g !== this.g) { this.g = g; this.groups.forEach((e, i) => e.classList.toggle('on', i === g)); }

    // only the six nearest lamps are worth calculating
    const eye = lerp(0, c.position.x, move);
    this.uLamps.value = [...this.lampX].sort((a, b) => Math.abs(a - eye) - Math.abs(b - eye)).slice(0, 6);
    let lx = this.lampX[1], best = 1e9;
    for (const l of this.lampX) { const d = Math.abs(l - lerp(0, c.position.x, move)); if (d < best) { best = d; lx = l; } }
    this.light.pos.set(damp(this.light.pos.x, lx, 5, dt), 4.2, 0.1);
  }
}
