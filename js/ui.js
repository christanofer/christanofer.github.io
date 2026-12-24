// Everything that is ordinary page: menu, panels, the video player, small text switches.
import { WORK } from './work.js';
import { TOOLS } from './tools.js';

const $ = (id) => document.getElementById(id);
const img = (w) => `assets/img/${w.id}${w.still ? '-sm' : ''}.jpg`;
let at = 0;

function show(id) { const d = $(`d-${id}`); if (!d.open) d.showModal(); d.scrollTop = 0; }

export function play(k) {
  at = (k + WORK.length) % WORK.length;
  const w = WORK[at], box = $('screen');
  box.replaceChildren();
  $('playerTitle').textContent = w.title; $('playerKind').textContent = w.kind;
  if (w.still) {
    const i = new Image(); i.src = `assets/img/${w.id}.jpg`; i.alt = `${w.title}, a social poster made for ENS`; box.append(i);
  } else {
    const v = document.createElement('video');
    Object.assign(v, { src: `assets/video/${w.id}.mp4`, poster: img(w), controls: true, playsInline: true, autoplay: true });
    v.setAttribute('aria-label', w.title); box.append(v); v.play().catch(() => {});
  }
  show('player');
}

export function initUI(cutTo) {
  const body = document.body;
  // panels
  document.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]'); if (open) return show(open.dataset.open);
    const close = e.target.closest('[data-close]'); if (close) return close.closest('dialog').close();
    const step = e.target.closest('[data-step]'); if (step) return play(at + Number(step.dataset.step));
    if (e.target.matches?.('dialog.sheet')) {       // a click outside the sheet closes it
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });
  $('d-player').addEventListener('close', () => $('screen').replaceChildren());
  $('d-player').addEventListener('keydown', (e) => {
    if (e.target.tagName === 'VIDEO') return;
    if (e.key === 'ArrowRight') play(at + 1); if (e.key === 'ArrowLeft') play(at - 1);
  });
  $('grid').append(...WORK.map((w, k) => {
    const b = document.createElement('button'), i = new Image(), t = document.createElement('b'), s = document.createElement('span');
    i.src = img(w); i.alt = ''; i.loading = 'lazy';
    [i.width, i.height] = { wide: [1280, 720], tall: [540, 960], square: [540, 540] }[w.shape];
    t.textContent = w.title; s.textContent = w.kind; b.append(i, t, s); b.onclick = () => play(k); return b;
  }));
  $('nowPlay').onclick = () => play(Number($('now').dataset.k || 0));

  // the same tools that hang as tickets in the kitchen, for screen readers and simple browsers
  $('toolList').append(...TOOLS.map((t) => {
    const li = document.createElement('li'), b = document.createElement('b');
    b.textContent = t.name; li.append(b, `: ${t.use}${t.note ? ` (${t.note})` : ''}`); return li;
  }));

  // menu
  const burger = $('burger');
  const menu = (on) => { body.classList.toggle('menu', on); burger.setAttribute('aria-expanded', on); burger.textContent = on ? 'Close' : 'Menu'; };
  burger.onclick = () => menu(!body.classList.contains('menu'));
  addEventListener('keydown', (e) => e.key === 'Escape' && menu(false));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const el = $(a.hash.slice(1)); if (!el) return;
    e.preventDefault(); menu(false); cutTo(el);
    el.tabIndex = -1; el.focus({ preventScroll: true });
  });
  const links = [...document.querySelectorAll('nav a')];
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) links.forEach((a) => (a.hash === `#${e.target.id}` ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }), { rootMargin: '-50% 0px -49% 0px' });
  document.querySelectorAll('section[id]').forEach((s) => seen.observe(s));

  // headings: each word is a flap that turns over the first time you reach it
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const turn = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { turn.unobserve(e.target); setTimeout(() => e.target.classList.remove('wait'), 120); } }), { threshold: 0.6 });
    document.querySelectorAll('main h2:not(.sr), article h3').forEach((h) => {
      const words = h.textContent.split(' '); h.replaceChildren(...words.flatMap((w, n) => { const s = document.createElement('span'); s.className = 'flap'; s.style.setProperty('--n', n); s.textContent = w; return n ? [' ', s] : [s]; }));
      h.classList.add('wait'); turn.observe(h);
    });
  }

  // the wording changes by itself at midnight on 1 January 2027 in Singapore
  if (Date.now() >= Date.UTC(2026, 11, 31, 16)) document.querySelectorAll('[data-avail]').forEach((e) => { e.textContent = e.dataset.avail; });

  $('copy').onclick = async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText('christanchristofera@gmail.com'); b.textContent = 'Email copied'; }
    catch { getSelection().selectAllChildren(document.querySelector('.mail a')); b.textContent = 'Email selected'; }
    setTimeout(() => { b.textContent = 'Copy email'; }, 2400);
  };
}

/** Ties the caption under the wall to whichever screen is lit. */
export function onWork(cinema) {
  cinema.onPlay = play;
  cinema.onLead = (k) => { $('now').dataset.k = k; $('nowTitle').textContent = WORK[k].title; $('nowKind').textContent = WORK[k].kind; $('nowPlay').textContent = WORK[k].still ? 'View poster' : 'Play with sound'; };
}
