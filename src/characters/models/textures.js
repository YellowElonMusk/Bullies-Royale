// Bullies Royale — procedural character textures (owned by the Character builder).
//  * One colour atlas per character (canvas): torso unwrap, sleeves, face paint, iris, prints, badges.
//    Untextured parts sample the white block, so a single material covers many garments via vertex colours.
//  * Shared tiling detail normal maps (sampled with uv1 = arc-length metres x scale): cloth, skin, leather, hair.
// All deterministic (seeded RNG), power-of-two sizes, no float textures.
import * as THREE from 'three';
import { makeRng } from '../../config.js';

export const CJK_SERIF = "'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP','IPAMincho','IPAexMincho',serif";
export const CJK_SANS = "'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic','Noto Sans CJK JP','IPAGothic',sans-serif";

/** Wait (bounded) for the vendored web fonts the painters use. */
export async function loadFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  const wanted = ['400 64px "Russo One"', '400 64px "Black Ops One"', '400 64px "Bebas Neue"', '700 64px "Teko"'];
  try {
    await Promise.race([Promise.all(wanted.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]);
  } catch { /* fall back to system fonts */ }
}

/* ------------------------------------------------------------------ atlas */
// Region layout in canvas fractions [x0, y0, x1, y1] (canvas y grows downwards).
export const LAYOUT = {
  torso: [0, 0, 1, 0.5],
  armL: [0, 0.5, 0.5, 0.75],
  armR: [0.5, 0.5, 1, 0.75],
  face: [0, 0.75, 0.25, 1],
  eye: [0.25, 0.75, 0.375, 0.875],
  badge: [0.25, 0.875, 0.375, 1],
  extra: [0.375, 0.75, 0.75, 1],
  misc: [0.75, 0.75, 0.875, 1],
  white: [0.875, 0.75, 1, 1],
};

export class Atlas {
  /** @param size canvas size (px, power of two) @param layout optional region table (same format as LAYOUT, must contain 'white') */
  constructor(size = 1024, layout = null) {
    this.size = size;
    this.layout = layout || LAYOUT;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d');
    this.g.fillStyle = '#ffffff';
    this.g.fillRect(0, 0, size, size);
    const r = this.layout.white;
    this.white = [(r[0] + r[2]) / 2, 1 - (r[1] + r[3]) / 2];
  }
  /** Region in canvas pixels. */
  px(name) { const r = this.layout[name], S = this.size; return { x: r[0] * S, y: r[1] * S, w: (r[2] - r[0]) * S, h: (r[3] - r[1]) * S }; }
  /** Map local (s,t) in [0,1] (t=0 bottom of the region) to atlas UV, with a small inset against bleeding. */
  uv(name, s, t, inset = 0.004) {
    const r = this.layout[name];
    const ss = inset + Math.min(1, Math.max(0, s)) * (1 - 2 * inset), tt = inset + Math.min(1, Math.max(0, t)) * (1 - 2 * inset);
    return [r[0] + ss * (r[2] - r[0]), 1 - (r[3] - tt * (r[3] - r[1]))];
  }
  /** Run a painter with the context clipped & translated to a region: fn(g, w, h). */
  paint(name, fn) {
    const { x, y, w, h } = this.px(name);
    const g = this.g;
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y);
    fn(g, w, h);
    g.restore();
  }
  texture(anisotropy = 4) {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
}

/* ------------------------------------------------------------------ painting helpers */
export function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }
export function shade(c, f) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const m = (v) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
  return (m(r) << 16) | (m(g) << 8) | m(b);
}
/** Speckle noise over a rect (fabric / leather / skin grain), deterministic. */
export function speckle(g, w, h, seed, count, alpha, light = true, size = 1.5) {
  const rng = makeRng(seed);
  g.save();
  for (let i = 0; i < count; i++) {
    const v = rng();
    g.fillStyle = (light ? (v > 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') : 'rgba(0,0,0,') + (alpha * rng()).toFixed(3) + ')';
    const s = size * (0.5 + rng());
    g.fillRect(rng() * w, rng() * h, s, s);
  }
  g.restore();
}
/** Draw text with outline layers (outer first). layers: [{color, width}] */
export function outlinedText(g, text, x, y, font, fill, layers = []) {
  g.save();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.miterLimit = 2;
  for (const l of layers) { g.strokeStyle = l.color; g.lineWidth = l.width; g.strokeText(text, x, y); }
  g.fillStyle = fill; g.fillText(text, x, y);
  g.restore();
}
/** Vertical stack of CJK characters (centred column). */
export function verticalText(g, text, cx, top, size, font, fill, stroke = null, strokeW = 0, gap = 1.04) {
  g.save();
  g.font = `${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((ch, i) => {
    const y = top + size * gap * (i + 0.5);
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = strokeW; g.lineJoin = 'round'; g.strokeText(ch, cx, y); }
    g.fillStyle = fill; g.fillText(ch, cx, y);
  });
  g.restore();
}

/** Iris tile: sclera, iris with radial fibres, limbal ring, pupil, painted catchlight. irisFrac = iris radius / eyeball radius. */
export function paintEye(atlas, { iris = 0x4a7fbf, irisFrac = 0.52, pupil = 0.42, seed = 3 } = {}) {
  atlas.paint('eye', (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = (w / 2) * irisFrac;
    // sclera: warm off-white with vignette towards the corners (reads as wet ball)
    const sg = g.createRadialGradient(cx, cy, R * 0.8, cx, cy, w * 0.62);
    sg.addColorStop(0, '#f4efe9'); sg.addColorStop(0.65, '#e7d6cf'); sg.addColorStop(1, '#b98f86');
    g.fillStyle = sg; g.fillRect(0, 0, w, h);
    const ig = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
    ig.addColorStop(0, hex(shade(iris, 0.35))); ig.addColorStop(0.55, hex(iris)); ig.addColorStop(0.9, hex(shade(iris, -0.45))); ig.addColorStop(1, '#0d0b0a');
    g.fillStyle = ig; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    const rng = makeRng(seed);
    g.save(); g.globalAlpha = 0.35;
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2, r0 = R * (0.3 + rng() * 0.2), r1 = R * (0.75 + rng() * 0.2);
      g.strokeStyle = rng() > 0.5 ? hex(shade(iris, 0.5)) : hex(shade(iris, -0.6));
      g.lineWidth = 0.6 + rng() * 0.8;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
    }
    g.restore();
    g.fillStyle = '#050505'; g.beginPath(); g.arc(cx, cy, R * pupil, 0, Math.PI * 2); g.fill();
    // catchlight (upper left) + small secondary
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(cx - R * 0.38, cy - R * 0.4, R * 0.2, R * 0.16, -0.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(cx + R * 0.3, cy + R * 0.32, R * 0.07, 0, Math.PI * 2); g.fill();
  });
}

/** Face paint tile (cylindrical unwrap, see head.js faceTileUV): soft shading for depth + per-character extras. */
export function paintFaceBase(atlas, { extra = null } = {}) {
  atlas.paint('face', (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    // map reference head coords (x across the face, y up) to tile px: u = 0.5 + atan2(x,z)/PI, v = (y+0.08)/0.3
    const P = (u, v) => [u * w, (1 - v) * h];
    const uvAt = (x, y, z = 0.085) => { const phi = Math.atan2(x, z); return P(0.5 + phi / Math.PI, (y + 0.08) / 0.3); };
    // under-eye / socket shadow and cheek warmth (multiply-ish via dark translucent paint)
    for (const s of [-1, 1]) {
      const [ex, ey] = uvAt(s * 0.033, 0.052);
      let gr = g.createRadialGradient(ex, ey, 0, ex, ey, w * 0.07);
      gr.addColorStop(0, 'rgba(120,60,60,0.22)'); gr.addColorStop(1, 'rgba(120,60,60,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const [cx, cy] = uvAt(s * 0.045, 0.03);
      gr = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.09);
      gr.addColorStop(0, 'rgba(230,110,100,0.22)'); gr.addColorStop(1, 'rgba(230,110,100,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    // nose tip / ears warmth
    const [nx, ny] = uvAt(0, 0.035, 0.12);
    const ng = g.createRadialGradient(nx, ny, 0, nx, ny, w * 0.05);
    ng.addColorStop(0, 'rgba(220,100,90,0.25)'); ng.addColorStop(1, 'rgba(220,100,90,0)');
    g.fillStyle = ng; g.fillRect(0, 0, w, h);
    if (extra) extra(g, w, h, uvAt);
  });
}

/* ------------------------------------------------------------------ shared detail normal maps */
const detailCache = new Map();
function heightToNormal(hf, S, strength) {
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const hl = hf[y * S + ((x - 1 + S) % S)], hr = hf[y * S + ((x + 1) % S)];
      const hu = hf[((y - 1 + S) % S) * S + x], hd = hf[((y + 1) % S) * S + x];
      let nx = (hl - hr) * strength, ny = (hd - hu) * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const k = (y * S + x) * 4;
      data[k] = ((nx / l) * 0.5 + 0.5) * 255; data[k + 1] = ((ny / l) * 0.5 + 0.5) * 255; data[k + 2] = ((nz / l) * 0.5 + 0.5) * 255; data[k + 3] = 255;
    }
  }
  return data;
}
/** Tileable value noise. */
function tileNoise(S, cells, rng) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const out = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * cells, fy = (y / S) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      out[y * S + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}
function makeDetail(kind) {
  const S = 256, rng = makeRng({ cloth: 11, skin: 12, leather: 13, hair: 14, knit: 15, curl: 16 }[kind]);
  const hf = new Float32Array(S * S);
  const add = (n, w) => { for (let i = 0; i < hf.length; i++) hf[i] += n[i] * w; };
  let strength = 2;
  if (kind === 'cloth') {
    // fine fabric: mostly small-scale fibre noise + a faint weave (large blotches read as stains under hard light)
    add(tileNoise(S, 4, rng), 0.5); add(tileNoise(S, 8, rng), 0.6); add(tileNoise(S, 16, rng), 0.45); add(tileNoise(S, 64, rng), 0.25);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) hf[y * S + x] += 0.04 * Math.sin((x / S) * Math.PI * 2 * 48) * Math.sin((y / S) * Math.PI * 2 * 48);
    strength = 2.6;
  } else if (kind === 'skin') {
    add(tileNoise(S, 8, rng), 0.6); add(tileNoise(S, 32, rng), 0.25); add(tileNoise(S, 64, rng), 0.12);
    strength = 1.6;
  } else if (kind === 'leather') {
    add(tileNoise(S, 6, rng), 1.2); add(tileNoise(S, 48, rng), 0.6); add(tileNoise(S, 96, rng), 0.35);
    strength = 2.6;
  } else if (kind === 'hair') {
    // strands: noise stretched along y
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = Math.sin((x / S) * Math.PI * 2 * 12 + Math.sin((y / S) * Math.PI * 2 * 2) * 2.0);
      const b = Math.sin((x / S) * Math.PI * 2 * 29 + Math.sin((y / S) * Math.PI * 2 * 3 + 1) * 3.0);
      hf[y * S + x] = 0.6 * a + 0.25 * b;
    }
    add(tileNoise(S, 16, rng), 0.3);
    strength = 1.4;
  } else if (kind === 'curl') {
    // punch-perm: a jittered lattice of tight round curls (hemispherical bumps), tileable
    const n = 16, cell = S / n;
    const jit = Array.from({ length: n * n }, () => [rng() * 0.5 - 0.25, rng() * 0.5 - 0.25, 0.75 + rng() * 0.4]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let best = 0;
      const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = (ci + di + n) % n, j = (cj + dj + n) % n, jt = jit[j * n + i];
        const cx = (ci + di + 0.5 + jt[0]) * cell, cy = (cj + dj + 0.5 + jt[1]) * cell;
        const d = Math.hypot(x - cx, y - cy) / (cell * 0.62 * jt[2]);
        if (d < 1) best = Math.max(best, Math.sqrt(1 - d * d));
      }
      hf[y * S + x] = best;
    }
    strength = 5;
  } else if (kind === 'knit') {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) hf[y * S + x] = Math.abs(Math.sin((x / S) * Math.PI * 16)) * 1.0;
    add(tileNoise(S, 64, rng), 0.15);
    strength = 4;
  }
  const tex = new THREE.DataTexture(heightToNormal(hf, S, strength), S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2;
  tex.channel = 1; // sampled with uv1 (arc-length metres)
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
export function detailMap(kind) {
  if (!detailCache.has(kind)) detailCache.set(kind, makeDetail(kind));
  return detailCache.get(kind);
}
