// A silent looping video used as a texture. Shows its still image until it can play.
import * as THREE from '../vendor/three.js';

export class Reel {
  constructor(src, poster, calm) {
    this.calm = calm; this.users = new Set(); this.map = { value: poster };
    const v = this.video = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'none', crossOrigin: 'anonymous' }); this.src = src;
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    const moving = new THREE.VideoTexture(v);           // colours are converted in the shaders, see TRUE_COLOUR
    if (!calm) v.addEventListener('playing', () => { this.map.value = moving; });
  }
  /** A scene says it needs the video, or no longer does. It never stutters when passed from one to the next. */
  use(who, on) { this.users[on ? 'add' : 'delete'](who); if (this.users.size) { if (this.video.paused) this.play(); } else this.pause(); }
  load() { if (this.video.src || this.calm) return; this.video.preload = 'auto'; this.video.src = this.src; }
  play() { this.load(); if (!this.calm) this.video.play().catch(() => addEventListener('pointerdown', () => this.video.play().catch(() => {}), { once: true })); }
  pause() { this.video.pause(); }
}
