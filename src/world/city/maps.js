// Bullies Royale — small CPU-baked light maps that let cheap shaders fake expensive light transport:
//   glow   (1024x128) the two avenue facade planes (|x| = 44), emissive radiance of signs / screens /
//          storefronts / windows in (z, y). Ground mirror reflections + facade canyon fill + glass mirroring.
//   ground (512x512)  top-down light on the street plane from lava rivers, the canal, lamps and fires.
//          Facade underglow (lava light climbing the walls) + distant street glow.
//   ave    (64x1024)  sharp light map of the avenue floor: lamp pools, kiosks, bridge under-lights.
// Values are linear HDR radiance stored sqrt-encoded in RGBA8 (v = (c/255)^2 * 8) with mipmaps
// (shaders blur by sampling higher LODs). All work happens once at build time.
import { AVE } from './layout.js';

const ENC = 8;

class Field {
  constructor(w, h, x0, x1, y0, y1) { Object.assign(this, { w, h, x0, x1, y0, y1 }); this.d = new Float32Array(w * h * 3); }
  // add colour c * weight over a world-space rectangle (fractional coverage on the edges)
  rect(ax, bx, ay, by, c, k = 1) {
    const sx = this.w / (this.x1 - this.x0), sy = this.h / (this.y1 - this.y0);
    const fx0 = (Math.min(ax, bx) - this.x0) * sx, fx1 = (Math.max(ax, bx) - this.x0) * sx;
    const fy0 = (Math.min(ay, by) - this.y0) * sy, fy1 = (Math.max(ay, by) - this.y0) * sy;
    for (let y = Math.max(0, Math.floor(fy0)); y < Math.min(this.h, Math.ceil(fy1)); y++) {
      const cy = Math.min(fy1, y + 1) - Math.max(fy0, y);
      for (let x = Math.max(0, Math.floor(fx0)); x < Math.min(this.w, Math.ceil(fx1)); x++) {
        const cov = cy * (Math.min(fx1, x + 1) - Math.max(fx0, x)) * k;
        const i = (y * this.w + x) * 3;
        this.d[i] += c[0] * cov; this.d[i + 1] += c[1] * cov; this.d[i + 2] += c[2] * cov;
      }
    }
  }
  // gaussian splat around a point (world units), sigma s
  splat(px, py, s, c, k = 1) {
    const sx = this.w / (this.x1 - this.x0), sy = this.h / (this.y1 - this.y0);
    const r = s * 3;
    const xa = Math.max(0, Math.floor((px - r - this.x0) * sx)), xb = Math.min(this.w - 1, Math.ceil((px + r - this.x0) * sx));
    const ya = Math.max(0, Math.floor((py - r - this.y0) * sy)), yb = Math.min(this.h - 1, Math.ceil((py + r - this.y0) * sy));
    for (let y = ya; y <= yb; y++) {
      const wy = this.y0 + (y + 0.5) / sy - py;
      for (let x = xa; x <= xb; x++) {
        const wx = this.x0 + (x + 0.5) / sx - px;
        const g = Math.exp(-(wx * wx + wy * wy) / (2 * s * s)) * k;
        if (g < 1e-3) continue;
        const i = (y * this.w + x) * 3;
        this.d[i] += c[0] * g; this.d[i + 1] += c[1] * g; this.d[i + 2] += c[2] * g;
      }
    }
  }
  // gaussian line along x or y axis (segment), sigma s
  line(axis, c0, a0, a1, s, c, k = 1) {
    const sx = this.w / (this.x1 - this.x0), sy = this.h / (this.y1 - this.y0);
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1), r = s * 3;
    // world bounding box of the line's footprint -> texel range
    const bx0 = axis === 'x' ? lo - r : c0 - r, bx1 = axis === 'x' ? hi + r : c0 + r;
    const by0 = axis === 'x' ? c0 - r : lo - r, by1 = axis === 'x' ? c0 + r : hi + r;
    const xa = Math.max(0, Math.floor((bx0 - this.x0) * sx)), xb = Math.min(this.w - 1, Math.ceil((bx1 - this.x0) * sx));
    const ya = Math.max(0, Math.floor((by0 - this.y0) * sy)), yb = Math.min(this.h - 1, Math.ceil((by1 - this.y0) * sy));
    for (let y = ya; y <= yb; y++) {
      const wy = this.y0 + (y + 0.5) / sy;
      for (let x = xa; x <= xb; x++) {
        const wx = this.x0 + (x + 0.5) / sx;
        const along = axis === 'x' ? wx : wy, perp = axis === 'x' ? wy - c0 : wx - c0;
        const da = along < lo ? lo - along : along > hi ? along - hi : 0;
        const g = Math.exp(-(perp * perp + da * da) / (2 * s * s)) * k;
        if (g < 1e-3) continue;
        const i = (y * this.w + x) * 3;
        this.d[i] += c[0] * g; this.d[i + 1] += c[1] * g; this.d[i + 2] += c[2] * g;
      }
    }
  }
  blur(passes = 1) {
    const { w, h } = this; const t = new Float32Array(this.d.length);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
        const i = (y * w + x) * 3 + c;
        const l = (y * w + Math.max(0, x - 1)) * 3 + c, r = (y * w + Math.min(w - 1, x + 1)) * 3 + c;
        t[i] = (this.d[l] + 2 * this.d[i] + this.d[r]) / 4;
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
        const i = (y * w + x) * 3 + c;
        const u = (Math.max(0, y - 1) * w + x) * 3 + c, d = (Math.min(h - 1, y + 1) * w + x) * 3 + c;
        this.d[i] = (t[u] + 2 * t[i] + t[d]) / 4;
      }
    }
  }
  texture(THREE, name) {
    const px = new Uint8Array(this.w * this.h * 4);
    for (let i = 0, j = 0; i < this.d.length; i += 3, j += 4) {
      px[j] = Math.round(Math.sqrt(Math.min(1, this.d[i] / ENC)) * 255);
      px[j + 1] = Math.round(Math.sqrt(Math.min(1, this.d[i + 1] / ENC)) * 255);
      px[j + 2] = Math.round(Math.sqrt(Math.min(1, this.d[i + 2] / ENC)) * 255);
      px[j + 3] = 255;
    }
    const tex = new THREE.DataTexture(px, this.w, this.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.name = name;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
}

// cheap deterministic hash in [0,1) for bake-time variation
const hash1 = (x) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export const GLOW = { w: 1024, h: 128, yMax: 256 };

export function bakeMaps(THREE, L, extent) {
  // ---------------- avenue walls ----------------
  // two fields stacked: rows [0, h/2) = left wall (x < 0), [h/2, h) = right wall. Each field spans y 0..yMax.
  const half = GLOW.h / 2;
  const walls = [-1, 1].map(() => new Field(GLOW.w, half, AVE.zFrom, AVE.zTo, 0, GLOW.yMax));
  for (const b of L.buildings) {
    if (!b.front) continue;
    const f = walls[b.side > 0 ? 1 : 0];
    const H = Math.min(b.H, GLOW.yMax);
    // average window radiance of the facade (~lit ratio x window area x gain) and the lit storefronts
    f.rect(b.z0, b.z1, 6.6, H, [1.0, 0.62, 0.32], 0.12 * (0.4 + (b.parts[0]?.lit ?? 0.5)));
    // storefronts: 6 m bays, some shuttered, warm / neon-tinted (matches the facade shader's lit stores)
    for (let z = b.z0; z < b.z1 - 0.5; z += 6) {
      const h = hash1(z * 0.37 + b.side * 11.3);
      if (h < 0.25) continue;
      const c = h > 0.9 ? [1.0, 0.25, 0.6] : h > 0.82 ? [0.3, 0.8, 1.0] : [1.0, 0.62, 0.35];
      f.rect(z, Math.min(z + 6, b.z1), 0, 6.4, c, 0.5 + 0.9 * hash1(z * 1.91 + 3.7));
    }
  }
  for (const g of L.glowRects) {
    const f = walls[g.side > 0 ? 1 : 0];
    const c = [g.c[0] * 2.2, g.c[1] * 2.2, g.c[2] * 2.2];
    f.rect(g.z0, g.z1, g.y0, g.y1, c, g.i);
  }
  for (const s of L.signs) {
    // low blades and storefront boards sticking out of the avenue walls
    if (Math.abs(s.x) > AVE.half + 6 || s.z < AVE.zFrom || s.z > AVE.zTo || s.y > 30) continue;
    const f = walls[s.x > 0 ? 1 : 0];
    const w = s.nz !== 0 ? 1.2 : s.w;
    f.rect(s.z - w / 2, s.z + w / 2, s.y - s.h / 2, s.y + s.h / 2, s.col, s.inten * 0.35);
  }
  for (const w of walls) w.blur(1);
  const glowF = new Field(GLOW.w, GLOW.h, 0, 1, 0, 1);
  glowF.d.set(walls[0].d, 0);
  glowF.d.set(walls[1].d, walls[0].d.length);
  const glow = glowF.texture(THREE, 'BR.city.glow');

  // ---------------- top-down ground light ----------------
  const G = new Field(512, 512, -extent, extent, -extent, extent);
  for (const gl of L.groundLights) {
    if (gl.line) G.line(gl.axis, gl.c, gl.a0, gl.a1, gl.r * 0.55, gl.c3, 1.4);
    else G.splat(gl.x, gl.z, gl.r * 0.7, gl.c, 0.25);
  }
  for (const fr of L.fires) if (fr.ground) G.splat(fr.x, fr.z, fr.s * 1.2, [1.0, 0.3, 0.05], 1.6);
  // faint sodium carpet along every street (distant city glow, facade underglow far from lava)
  for (let z = -extent; z <= extent; z += 100) G.line('x', z, -extent, extent, 9, [0.5, 0.24, 0.07], 0.22);
  G.blur(1);
  const ground = G.texture(THREE, 'BR.city.groundLight');

  // ---------------- avenue floor ----------------
  const A = new Field(64, 1024, -AVE.half, AVE.half, AVE.zFrom, AVE.zTo);
  for (const gl of L.groundLights) {
    if (gl.line) continue;
    if (Math.abs(gl.x) > AVE.half + gl.r || gl.z < AVE.zFrom - gl.r || gl.z > AVE.zTo + gl.r) continue;
    A.splat(gl.x, gl.z, gl.r * 0.42, gl.c, 1.0);
  }
  // storefront spill on the sidewalks
  for (const b of L.buildings) {
    if (!b.front) continue;
    const x = b.side * AVE.half;
    for (let z = b.z0 + 3; z < b.z1 - 3; z += 6) A.splat(x, z, 3.2, [1.0, 0.6, 0.32], 0.16 + 0.2 * hash1(z * 0.37 + b.side * 11.3));
  }
  A.blur(1);
  const ave = A.texture(THREE, 'BR.city.aveLight');
  return { glow, ground, ave };
}
