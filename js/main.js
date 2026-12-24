// The projectionist: works out where you are in the film from the scroll
// position, keeps one scene running at a time, and hides each change of set
// inside the light (or inside the dark).
import * as THREE from '../vendor/three.js';
import { Film } from './post.js';
import { makeNoise, clamp, smooth, damp } from './util.js';
import { Reel } from './reel.js';
import { Hero } from './hero.js';
import { Cinema } from './cinema.js';
import { Pass } from './pass.js';
import { Globe } from './globe.js';
import { Skyline } from './skyline.js';
import { initUI, onWork } from './ui.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const canvas = $('film');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WARM = new THREE.Color(3.4, 1.42, 0.36), DARK = new THREE.Color(0, 0, 0);
// what the change into each scene looks like: swallowed by light, or lights off
const CHANGE = { pass: DARK, cinema: WARM, globe: WARM, skyline: DARK };

initUI(cutTo);

const texture = (url, srgb = true) => new Promise((ok) => {
  new THREE.TextureLoader().load(url, (t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4; ok(t);
  }, undefined, () => ok(new THREE.Texture()));
});

let film, renderer, running = false, reels = null, scenes = {}, acts = [], view, active = null;
let fade = 0, cut = 0, cutting = null, quality = 1, slow = 0, frames = 0, heldFrame = false, paused = false, was = '', still = 0;
const ptr = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, over: false };
let y = scrollY, last = 0, bornAt = 0;

async function start() {
  const opened = performance.now();
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch { return; }                       // no WebGL: the page reads as a normal page
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // the film pass does its own conversion
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);
  document.body.classList.add('gl');
  // the headline waits for the opening shot, but never for long
  const words = document.querySelector('.hero .pane');
  if (!calm && scrollY < 20) { words.style.opacity = 0; setTimeout(() => { if (!scenes.hero) words.style.opacity = ''; }, 3500); }

  const [font, land, wall, still0, poster, worker] = await Promise.all([
    fetch('assets/gl/letters.json').then((r) => r.json()),
    fetch('assets/gl/land.json').then((r) => r.json()).then((d) => Uint8Array.from(atob(d.points), (c) => c.charCodeAt(0)).buffer),
    texture('assets/gl/wall.jpg', false), texture('assets/gl/showreel.jpg', false), texture('assets/img/poster-business-management-sm.jpg', false), texture('assets/img/worker.webp', false),
    ...['800 60px "Big Shoulders"', '500 30px "Hanken Grotesk"'].map((f) => document.fonts.load(f)),
  ]);
  const noise = makeNoise();
  film = new Film(renderer, noise);
  const res = { noise, font, land, calm, renderer, reel: new Reel('assets/gl/wall.mp4', wall, calm), showreel: new Reel('assets/gl/showreel.mp4', still0, calm), tex: { poster, worker } };
  scenes.hero = new Hero(res); if (!calm) reels = [res.showreel, res.reel];
  measure();
  // a link straight to one part, including the names the old site used
  const names = { creative: 'work', projects: 'results', experience: 'journey', ops: 'results' }, name = location.hash.slice(1), aim = name ? $(names[name] || name) : null;
  if (aim?.closest('main')) arrive(aim);
  // a slow line, or a reader already on the way down, skips the opening
  const skip = performance.now() - opened > 3500 || scrollY > 20;
  tick(0, 0.016); await drawn();             // the clock starts once the first frame is really on screen
  bornAt = performance.now() - (skip ? 2900 : 0);
  running = true; requestAnimationFrame(loop);

  // build the other sets one at a time so the opening never stutters
  const sets = [['pass', Pass], ['cinema', Cinema], ['globe', Globe], ['skyline', Skyline]], here = acts.find((a) => scrollY + view.vh / 2 < a.top + a.h)?.key;
  sets.sort((a, b) => (b[0] === here) - (a[0] === here));    // whoever arrives halfway gets that set first
  for (const [k, C] of sets) {
    await new Promise((r) => setTimeout(r, 60));
    scenes[k] = new C(res);
    scenes[k].resize(view);
    try { await renderer.compileAsync(scenes[k].scene, scenes[k].camera); await rehearse(scenes[k]); } catch { /* prepared on first use instead */ }
  }
  onWork(scenes.cinema);
}

/** Resolves when the graphics chip has finished everything asked of it so far (or after two seconds). */
function drawn() {
  const gl = renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now(); gl.flush();
  return new Promise((ok) => { const look = () => (gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 2000 ? setTimeout(look, 8) : ok(gl.deleteSync(f))); look(); });
}

/** Graphics drivers only finish preparing a material the first time it is drawn, which freezes the page for a moment on a
    first visit. So each new set is drawn once where nobody can see it, 4 pixels wide, one kind of material at a time. */
let backstage;
async function rehearse({ scene, camera }) {
  backstage ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const kinds = new Map(), mask = camera.layers.mask;
  scene.updateMatrixWorld(true);
  scene.traverseVisible((o) => { for (const m of [o.material].flat()) if (m) { const k = `${m.vertexShader}${m.fragmentShader}${m.type}${o.type}${!!o.isInstancedMesh}`; if (!kinds.has(k)) kinds.set(k, o); } });
  const shoot = () => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(backstage); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(was); };
  for (const o of kinds.values()) {
    const m = o.layers.mask, c = o.frustumCulled;
    o.layers.set(31); camera.layers.set(31); o.frustumCulled = false;
    try { shoot(); } finally { o.layers.mask = m; o.frustumCulled = c; camera.layers.mask = mask; }
    await drawn(); await new Promise((ok) => setTimeout(ok, 24));
  }
  shoot(); await drawn();
}

function measure() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, w < 700 ? 2 : 1.5) * quality;
  view = { w, h, dpr, aspect: w / h, vh: innerHeight };
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
  film.resize(Math.round(w * dpr), Math.round(h * dpr), quality < 0.7 ? 2 : 4);
  for (const s of Object.values(scenes)) s.resize(view);
  layout();
}

function layout() {
  acts = [...document.querySelectorAll('[data-act]')].map((el) => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height }; };
    return { key: el.dataset.act, el, ...box(el), parts: [...el.querySelectorAll(':scope > section')].map((s) => ({ id: s.id, ...box(s) })) };
  });
}

/** Where a tall section is in its own scroll: 0 as it locks to the top, 1 as it lets go. */
const through = (b, s) => clamp((s - b.top) / Math.max(1, b.h - view.vh));

function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  // nothing to draw behind an open panel, or when motion is off and nothing has moved
  const panel = !!document.querySelector('dialog[open]');
  if (panel !== paused) { paused = panel; if (panel) active?.leave?.(); else active?.enter?.(); }
  if (panel) return;
  if (calm) { const k = `${scrollY}|${view.w}|${view.h}|${ptr.px}|${ptr.py}|${Object.keys(scenes).length}`; still = k === was ? still + 1 : 0; was = k; if (still > 40) return; }
  adapt(dt);
  tick((now - bornAt) / 1000, dt);
}

function tick(t, dt) {
  y = calm || Math.abs(scrollY - y) > view.vh * 3 ? scrollY : damp(y, scrollY, 10, dt);
  ptr.x = damp(ptr.x, calm ? 0 : ptr.tx, 3, dt); ptr.y = damp(ptr.y, calm ? 0 : ptr.ty, 3, dt);

  const mid = y + view.vh / 2;
  let i = acts.findIndex((a) => mid < a.top + a.h); if (i < 0) i = acts.length - 1;
  const act = acts[i];

  // the change of set, on either side of a boundary
  let flood = 0, color = DARK;
  const span = view.vh * 0.46;
  for (const [edge, key] of [[act.top, i ? act.key : null], [act.top + act.h, acts[i + 1]?.key]]) {
    if (!key) continue;
    const f = 1 - Math.abs(mid - edge) / span;
    if (f > flood) { flood = f; color = CHANGE[key]; }
  }
  flood = smooth(0, 1, flood);
  if (cutting) { cut = Math.min(1, cut + dt / 0.32); if (cut >= 1) cutting(); } else cut = Math.max(0, cut - dt / 0.6);
  root.style.setProperty('--flood', Math.max(flood, cut).toFixed(3));

  document.body.classList.toggle('deep', scrollY > view.vh * 0.5);
  // the two big videos are only fetched once the screening room is near
  if (reels) { const room = acts.find((a) => a.key === 'cinema'); if (room && y > room.top - view.vh * 2.5) { reels.forEach((r) => r.load()); reels = null; } }


  const sc = scenes[act.key];
  fade = damp(fade, sc ? 1 : 0, 4, dt);
  if (!sc) { if (renderer) { renderer.setRenderTarget(null); renderer.clear(); } return; }
  if (sc !== active) { sc.enter?.(); active?.leave?.(); active = sc; }

  const intro = calm ? 9 : t;
  if (act.key === 'hero') sc.update({ p: clamp((y - act.top) / (act.h - view.vh * 0.5)), t: calm ? 0 : t, dt, ptr, intro, calm });
  else sc.update({ y, act, view, parts: act.parts.map((b) => through(b, y)), p: through(act, y), t: calm ? 0 : t, dt, ptr, calm });

  film.render(sc, calm ? 0 : t, { flood: color ? flood : 0, floodColor: color || DARK, fade: (calm ? 1 : fade) * (1 - smooth(0, 1, cut)) });
}

/** If the machine is struggling, draw fewer pixels rather than dropping frames. */
function adapt(dt) {
  if (heldFrame) return;
  frames++; slow += dt;
  if (frames < 36) return;
  const avg = slow / frames; frames = 0; slow = 0;
  if (performance.now() - bornAt > 4800 && avg > 0.025 && view.dpr > 0.9) { quality *= Math.max(avg > 0.04 ? 0.7 : 0.84, 0.85 / view.dpr); measure(); }
}

function arrive(el) {
  const into = { home: 0, work: 0.42, results: 0.06, skills: 0.18, about: 0.2, contact: 1 }[el.id] ?? 0.04;   // how far inside the scene to land
  scrollTo(0, el.getBoundingClientRect().top + scrollY + into * innerHeight);
  y = scrollY;
}

/** Menu links cut to a scene like an edit, instead of rushing the film past. */
function cutTo(el) {
  const go = () => arrive(el);
  if (!view || calm) return go();
  cutting = () => { cutting = null; go(); };
}

addEventListener('pointermove', (e) => {
  ptr.tx = (e.clientX / innerWidth) * 2 - 1; ptr.ty = (e.clientY / innerHeight) * 2 - 1;
  ptr.px = e.clientX; ptr.py = e.clientY; ptr.over = e.pointerType === 'mouse' && !e.target.closest?.('a,button,dialog,header');
}, { passive: true });
document.addEventListener('pointerleave', () => { ptr.tx = ptr.ty = 0; ptr.over = false; });
addEventListener('click', (e) => {
  if (e.target.closest('a,button,dialog,header') || !active?.click) return;
  active.click(e.clientX, e.clientY);
});
let rw = innerWidth, rh = innerHeight, timer;
addEventListener('resize', () => {
  // phones change the window height as the address bar hides; ignore that
  if (innerWidth === rw && Math.abs(innerHeight - rh) < 130) return;
  rw = innerWidth; rh = innerHeight; clearTimeout(timer); timer = setTimeout(() => film && measure(), 120);
});
new ResizeObserver(() => film && layout()).observe(document.querySelector('main'));

// For checking single frames: draws the film at a scroll position and time.
window.__film = {
  hold() { heldFrame = true; }, rehearse, ready: () => Object.keys(scenes).length === 5,
  at(pos, t = 8, w = null) { scrollTo(0, pos); y = scrollY; fade = 1; cut = 0; if (w) Object.assign(ptr, w); for (let i = 0; i < (window.__steps||24); i++) tick(t + i * 0.05, 0.05); },
  view: () => view, acts: () => acts,
  run(from, to) { fade = 1; y = scrollY; const r = film.render; film.render = () => {}; for (let k = from; k < to - 0.034; k += 0.0333) tick(k, 0.0333); film.render = r; tick(to, 0.0333); },
  point(x, y0) { ptr.px = x; ptr.py = y0; ptr.over = true; ptr.tx = (x / innerWidth) * 2 - 1; ptr.ty = (y0 / innerHeight) * 2 - 1; },
};

start().catch((e) => {           // anything missing: fall back to the plain, readable page
  console.warn('The film could not start:', e.message);
  if (!running) { document.body.classList.remove('gl'); document.querySelector('.hero .pane').style.opacity = ''; }
});
