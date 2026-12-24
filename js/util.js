// Small helpers shared by every scene.
import * as THREE from '../vendor/three.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

/** A repeatable random number generator, so the set looks the same every visit. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One tiling noise texture drives all the haze, steam, water and wear. */
export function makeNoise(size = 256) {
  const rnd = seeded(7);
  const layer = (cells) => {
    const g = new Float32Array(cells * cells).map(rnd);
    return (x, y) => {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const at = (i, j) => g[(j % cells) * cells + (i % cells)];
      return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
    };
  };
  const sets = [0, 1].map(() => [4, 8, 16, 32, 64].map(layer));
  const fine = layer(128);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      for (let c = 0; c < 2; c++) {
        let v = 0, amp = 0.5, sum = 0;
        for (const l of sets[c]) { v += l(x, y) * amp; sum += amp; amp *= 0.55; }
        data[i + c] = clamp((v / sum - 0.22) / 0.56) * 255;
      }
      data[i + 2] = fine(x, y) * 255;
      data[i + 3] = rnd() * 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Slides the picture inside the frame without tilting the camera (a lens shift). */
export function lensShift(cam, x, y) {
  cam.updateProjectionMatrix();
  cam.projectionMatrix.elements[8] += x;
  cam.projectionMatrix.elements[9] += y;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}

/** Vertical field of view that makes `width` units fit across the frame at `dist`. */
export const fovForWidth = (width, dist, aspect) =>
  THREE.MathUtils.radToDeg(2 * Math.atan(width / aspect / 2 / dist));

export function letterShapes(font) {
  const out = {};
  for (const [ch, g] of Object.entries(font.g)) {
    const p = new THREE.ShapePath();
    for (const [k, ...a] of g.c) {
      if (k === 'M') p.moveTo(...a);
      else if (k === 'L') p.lineTo(...a);
      else if (k === 'Q') p.quadraticCurveTo(...a);
      else if (k === 'C') p.bezierCurveTo(...a);
    }
    out[ch] = { shapes: p.toShapes(true), advance: g.a };
  }
  return out;
}

export const NAME = 'CHRISTAN';

/** The name as solid blocks standing on y = 0, centred on x = 0, `width` units across. */
export function buildName(font, { width, height, depth, bevel = 0.02, track = -0.008 }) {
  const glyphs = letterShapes(font);
  const total = [...NAME].reduce((s, c) => s + glyphs[c].advance + track, -track);
  const sx = width / total, sy = height ? height / font.cap : sx;
  let pen = -total / 2;
  return [...NAME].map((c) => {
    const g = glyphs[c];
    const geo = new THREE.ExtrudeGeometry(g.shapes, {
      depth: depth / sx, bevelEnabled: true, bevelThickness: bevel / 2, bevelSize: bevel / 2, bevelSegments: 2, curveSegments: 8,
    });
    geo.translate(-g.advance / 2, 0, -depth / sx / 2);
    geo.scale(sx, sy, sx);
    geo.computeVertexNormals();
    const x = (pen + g.advance / 2) * sx;
    pen += g.advance + track;
    return { char: c, geo, x };
  });
}

/** Screen colour to real light. Video textures need this done by hand; the stills beside them do it too, so they match. */
export const TRUE_COLOUR = /* glsl */`
vec3 true_(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
`;

export const GLSL_NOISE = /* glsl */`
uniform sampler2D uNoise;
float cloud(vec2 p){ return texture2D(uNoise, p).r * .62 + texture2D(uNoise, p * 2.7 + .31).g * .38; }
float grit(vec2 p){ return texture2D(uNoise, p).b; }
`;
