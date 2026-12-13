// Bullies Royale — caricature heads (owned by the Character builder).
//
// The head is sculpted as a signed-distance field (smooth union of ellipsoids/capsules: cranium, brow ridge,
// cheekbones, jaw, chin, nose...) in a REFERENCE frame (metres for a ~0.25 m head, origin = head joint pivot,
// +Y up, +Z forward), then shrink-wrapped by casting rays from an interior point through a front-weighted
// sphere grid. Eyes, lids, brows, lips, teeth and mouth interior are separate small lofts placed on that
// surface. Expressions are re-built with different parameters (identical topology) and stored as morph
// targets on the skin / eye meshes: smug | shout | hurt | laugh | blink.
import * as THREE from 'three';
import { grid, sweep, splinePath, curve, stations, smooth, gauss, clamp, lerp, TAU, capR, computeNormals } from './kit.js';

/* ------------------------------------------------------------------ SDF primitives (reference units) */
const sdEll = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const qx = px / rx, qy = py / ry, qz = pz / rz;
  const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const sdCap = (ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const bax = bx - ax, bay = by - ay, baz = bz - az, bb = bax * bax + bay * bay + baz * baz;
  return (x, y, z) => {
    const pax = x - ax, pay = y - ay, paz = z - az;
    const h = clamp((pax * bax + pay * bay + paz * baz) / bb, 0, 1);
    return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - lerp(ra, rb, h);
  };
};
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);

/** Reference head (athletic adult male caricature). Characters override fields. */
export const HEAD_DEFAULT = {
  scale: 1,
  k: 0.018,
  cranium: [0, 0.095, -0.012, 0.08, 0.097, 0.1],
  forehead: [0, 0.11, 0.028, 0.07, 0.066, 0.07],
  jaw: [0, -0.003, 0.036, 0.068, 0.054, 0.071],
  gonion: [0.058, -0.008, -0.002, 0.029, 0.03, 0.032],
  chin: [0, -0.04, 0.085, 0.031, 0.026, 0.026],
  cheek: [0.046, 0.05, 0.062, 0.024, 0.017, 0.026],
  hollow: [0.062, 0.012, 0.054, 0.022, 0.022, 0.03, 0.012],
  muzzle: [0, 0.014, 0.075, 0.042, 0.035, 0.037],
  brow: { y: 0.083, z: 0.089, halfW: 0.043, r: 0.014, drop: 0.004 },
  nose: { top: [0, 0.078, 0.096], tip: [0, 0.034, 0.124], rTop: 0.0105, rTip: 0.0165, wing: [0.016, 0.03, 0.108], rWing: 0.0118, k: 0.007 },
  eye: { c: [0.034, 0.061, 0.079], r: 0.0138, socket: [0.021, 0.0135, 0.014], tilt: 0.04, iris: 0.52 },
  mouth: { y: 0.005, w: 0.052, lip: 0.0038, lipLow: 0.0047, depth: 0.0018 },
  neck: [0, 0.03, -0.015, 0, -0.13, -0.015, 0.056],
  ear: { c: [0.078, 0.05, -0.012], h: 0.032, w: 0.02, t: 0.008, rotY: 0.42, rotZ: 0.06, scale: 1 },
  jawHinge: [0, 0.036, -0.004],
  browShape: { inner: [0.011, 0.075], mid: [0.034, 0.0805], outer: [0.058, 0.0765], thick: 0.0064, depth: 0.0038, taper: 0.45 },
  colors: { skin: 0xe8b796, lip: 0xb86a5e, brow: 0x3a2618, lash: 0x1a0f0a, lid: 0xd9a383, teeth: 0xf1ead8, mouth: 0x3a0b0e, tongue: 0x9a3a3a },
  center: [0, 0.062, 0.014],
  offset: [0, 0.028, 0.003],
};

/**
 * Stylised-realism preset (user design sheets: heroic, square-jawed, hooded eyes) — tighter blends, a U-shaped
 * jaw instead of a ball, subtle mouth barrel, deeper-set smaller eyes. Spread into opts.head and override per face.
 */
export const HEAD_HERO = {
  k: 0.012,
  // projection centre well forward so rays meet the eye sockets / nose sides squarely; rays toward the jaw, neck
  // and back of the skull start from further back (centerShift) so the under-jaw doesn't fold over
  center: [0, 0.054, 0.05],
  centerShift: [0, 0.006, -0.02],
  hairCenter: [0, 0.06, 0.03],
  cranium: [0, 0.094, -0.014, 0.076, 0.096, 0.1],
  forehead: [0, 0.108, 0.024, 0.067, 0.064, 0.072],
  jaw: [0, -0.006, 0.03, 0.05, 0.038, 0.056], // soft face mass (cheeks/mouth region); bones below give the shape
  gonion: [0.054, -0.03, -0.02, 0.015, 0.019, 0.02],
  mandible: [0.015, -0.047, 0.066, 0.054, -0.032, -0.018, 0.013, 0.015],
  ramus: [0.056, -0.03, -0.02, 0.062, 0.025, -0.014, 0.014, 0.013],
  zygo: [0.042, 0.058, 0.055, 0.066, 0.052, 0.008, 0.006, 0.0065],
  chin: [0, -0.046, 0.071, 0.023, 0.018, 0.018],
  cheek: [0.046, 0.038, 0.046, 0.013, 0.01, 0.014],
  hollow: null,
  muzzle: [0, 0.006, 0.064, 0.029, 0.026, 0.027],
  brow: { y: 0.085, z: 0.086, halfW: 0.044, r: 0.0125, drop: 0.004 },
  nose: { top: [0, 0.08, 0.092], tip: [0, 0.037, 0.114], rTop: 0.0072, rTip: 0.0108, wing: [0.0122, 0.032, 0.099], rWing: 0.0082, k: 0.011 },
  eye: { c: [0.032, 0.062, 0.076], r: 0.0118, socket: [0.0155, 0.0115, 0.0095], tilt: 0.03, iris: 0.5 },
  mouth: { y: 0.004, w: 0.048, lip: 0.0034, lipLow: 0.0046, depth: 0.0018 },
  // neck blended wide and forward: gives the sloped under-jaw / throat instead of a ledge onto a cylinder
  neck: [0, 0.0, -0.012, 0, -0.13, -0.022, 0.05], neckBlend: 2.4,
  browShape: { inner: [0.011, 0.0745], mid: [0.034, 0.078], outer: [0.058, 0.0745], thick: 0.0055, depth: 0.0032, taper: 0.35 },
};

export const EXPR_BASE = { jaw: 0, smileL: 0, smileR: 0, sneerL: 0, sneerR: 0, liftU: 0, dropL: 0, wide: 0, browInL: 0, browInR: 0, browOutL: 0, browOutR: 0, lidU: 0.16, lidL: 0.12, cheekL: 0, cheekR: 0 };
export const EXPRESSIONS = {
  smug: { smileL: 1.0, smileR: 0.15, browOutR: 0.75, browInR: 0.15, browInL: -0.35, lidU: 0.32, lidL: 0.22, cheekL: 0.7, jaw: 0.0 },
  shout: { jaw: 0.36, wide: 0.6, liftU: 0.005, dropL: 0.003, browInL: -1, browInR: -1, browOutL: 0.25, browOutR: 0.25, lidU: 0.02, lidL: 0.05, sneerL: 0.8, sneerR: 0.8 },
  hurt: { jaw: 0.07, wide: 1.0, liftU: 0.005, dropL: 0.006, smileL: -0.5, smileR: -0.5, browInL: 1, browInR: 1, browOutL: -0.5, browOutR: -0.5, lidU: 0.68, lidL: 0.5, cheekL: 0.5, cheekR: 0.5 },
  laugh: { jaw: 0.3, smileL: 1.1, smileR: 1.1, wide: 0.35, liftU: 0.004, browInL: 0.45, browInR: 0.45, lidU: 0.55, lidL: 0.55, cheekL: 1, cheekR: 1 },
  blink: { lidU: 1.0, lidL: 0.22 },
};
export const MORPHS = ['smug', 'shout', 'hurt', 'laugh', 'blink'];

function merge(a, b) {
  const o = { ...a };
  for (const k of Object.keys(b || {})) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) o[k] = merge(a[k], b[k]);
    else o[k] = b[k];
  }
  return o;
}

export function headSDF(h) {
  const parts = [];
  const U = (f, k = h.k) => parts.push([f, k, 0]);
  const S = (f, k) => parts.push([f, k, 1]);
  U(sdEll(...h.cranium));
  U(sdEll(...h.forehead));
  U(sdEll(...h.jaw));
  U(sdEll(...h.chin), h.k * 0.9);
  U(sdEll(...h.muzzle));
  for (const s of [-1, 1]) {
    U(sdEll(s * h.gonion[0], h.gonion[1], h.gonion[2], h.gonion[3], h.gonion[4], h.gonion[5]));
    if (h.cheek) U(sdEll(s * h.cheek[0], h.cheek[1], h.cheek[2], h.cheek[3], h.cheek[4], h.cheek[5]), h.k * 0.8);
  }
  // optional bony structure (HEAD_HERO): mandible bars chin -> jaw angle, ramus up to the ear, zygomatic arches
  const bar = (m, k) => { for (const sd of [-1, 1]) U(sdCap(sd * m[0], m[1], m[2], sd * m[3], m[4], m[5], m[6], m[7] ?? m[6]), k); };
  if (h.mandible) bar(h.mandible, h.k * 1.4);
  if (h.ramus) bar(h.ramus, h.k * 1.2);
  if (h.zygo) bar(h.zygo, h.k * 0.7);
  const b = h.brow;
  U(sdCap(-b.halfW, b.y - b.drop, b.z - 0.006, 0, b.y, b.z, b.r * 0.9, b.r), h.k * 0.6);
  U(sdCap(b.halfW, b.y - b.drop, b.z - 0.006, 0, b.y, b.z, b.r * 0.9, b.r), h.k * 0.6);
  const n = h.nose;
  U(sdCap(n.top[0], n.top[1], n.top[2], n.tip[0], n.tip[1], n.tip[2], n.rTop, n.rTip * 0.8), n.k);
  U(sdEll(n.tip[0], n.tip[1], n.tip[2] - 0.002, n.rTip, n.rTip * 0.9, n.rTip * 0.95), n.k);
  for (const s of [-1, 1]) U(sdEll(s * n.wing[0], n.wing[1], n.wing[2], n.rWing, n.rWing * 0.85, n.rWing), n.k * 1.2);
  U(sdCap(...h.neck), h.k * (h.neckBlend ?? 1.5));
  const e = h.eye;
  for (const s of [-1, 1]) S(sdEll(s * e.c[0], e.c[1] + 0.001, e.c[2] + 0.009, e.socket[0], e.socket[1], e.socket[2]), 0.006);
  if (h.hollow) { const o = h.hollow; for (const s of [-1, 1]) S(sdEll(s * o[0], o[1], o[2], o[3], o[4], o[5]), o[6]); }
  return (x, y, z) => {
    let d = parts[0][0](x, y, z);
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i], di = p[0](x, y, z);
      d = p[2] ? smax(d, -di, p[1]) : smin(d, di, p[1]);
    }
    return d;
  };
}

/** Outermost surface hit along a ray travelling from far outside (o + d*tMax) back towards o. */
export function rayHit(sdf, ox, oy, oz, dx, dy, dz, offset = 0, tMax = 0.32) {
  let t = tMax, prev = tMax;
  for (let i = 0; i < 200 && t > 0; i++) {
    const d = sdf(ox + dx * t, oy + dy * t, oz + dz * t) - offset;
    if (d < 0) {
      let a = t, b = prev;
      for (let j = 0; j < 22; j++) { const m = (a + b) / 2; if (sdf(ox + dx * m, oy + dy * m, oz + dz * m) - offset < 0) a = m; else b = m; }
      return (a + b) / 2;
    }
    prev = t;
    t -= Math.max(d * 0.85, 0.0007);
  }
  return Math.max(0, t);
}

/** Face-tile UV (cylindrical about the head's vertical axis): front +-PI/2 spans the tile. */
export function faceTileUV(x, y, z) {
  const phi = Math.atan2(x, z);
  return [clamp(0.5 + phi / Math.PI, 0.002, 0.998), clamp((y + 0.08) / 0.3, 0.002, 0.998)];
}

/**
 * Build a head. Returns { skin: [{s, morphs}], eye: [{s, morphs}], info } — surfaces already in rig space.
 * opts: { head: overrides, expr: { neutral, smug, ... } per-character expression overrides, headP: Vector3,
 *         faceRect, eyeRect (atlas rects [u0,v0,u1,v1]), lod }
 */
export function buildHead(opts) {
  const h = merge(HEAD_DEFAULT, opts.head || {});
  const sdf = headSDF(h);
  const s = h.scale;
  // geometry origin = head joint + offset (lifting the head above the pivot lengthens the visible neck)
  const off = h.offset || [0, 0, 0];
  const HP = new THREE.Vector3(opts.headP.x + off[0] * s, opts.headP.y + off[1] * s, opts.headP.z + off[2] * s);
  const C = h.center;
  // chinUp (radians, > 0 tilts the face up about the head-geometry origin): attitude baked into the rest pose
  const cu = Math.cos(-(h.chinUp || 0)), su = Math.sin(-(h.chinUp || 0));
  const toRig = (p) => [HP.x + p[0] * s, HP.y + (p[1] * cu - p[2] * su) * s, HP.z + (p[1] * su + p[2] * cu) * s];
  const toRigN = (n) => [n[0], n[1] * cu - n[2] * su, n[1] * su + n[2] * cu];
  const toRef = (p) => { const x = (p[0] - HP.x) / s, y = (p[1] - HP.y) / s, z = (p[2] - HP.z) / s; return [x, y * cu + z * su, -y * su + z * cu]; };
  const col = h.colors;
  const lod = opts.lod ?? 1;

  const expr = {};
  const neutral = { ...EXPR_BASE, ...(opts.expr?.neutral || {}) };
  expr.neutral = neutral;
  for (const m of MORPHS) expr[m] = { ...neutral, ...EXPRESSIONS[m], ...(opts.expr?.[m] || {}) };

  // ---- surface lookup from the front (for decals: brows, mouth)
  const zCache = new Map();
  const frontZ = (x, y) => {
    const key = Math.round(x * 20000) * 100000 + Math.round(y * 20000);
    let z = zCache.get(key);
    if (z === undefined) { const t = rayHit(sdf, x, y, 0.0, 0, 0, 1, 0, 0.3); z = t; zCache.set(key, z); }
    return z;
  };

  // ---- expression deformation field on the skin (jaw rotation, smile, sneer)
  const hinge = h.jawHinge, my = h.mouth.y;
  const jawRot = (p, a, m) => {
    if (!a || !m) return p;
    const ang = a * m;
    const y = p[1] - hinge[1], z = p[2] - hinge[2];
    const c = Math.cos(ang), sn = Math.sin(ang);
    return [p[0], hinge[1] + y * c - z * sn, hinge[2] + y * sn + z * c];
  };
  const mw = h.mouth.w / 2;
  const deform = (p, e) => {
    let [x, y, z] = p;
    const front = smooth(-0.02, 0.04, z);
    // jaw: everything below the mouth line in front of the ears
    const mJ = smooth(my + 0.006, my - 0.01, y) * front * (1 - 0.6 * smooth(0.055, 0.085, Math.abs(x)));
    let q = jawRot([x, y, z], e.jaw, mJ);
    // mouth-line skin recedes into the cavity when open
    const lineM = gauss(y, my, 0.006) * gauss(x, 0, mw * 1.1) * front;
    q[2] -= (e.jaw * 0.03 + (e.liftU + e.dropL) * 0.5) * lineM;
    // smile / frown: corners + cheek apples
    for (const sd of [1, -1]) {
      const sm = sd > 0 ? e.smileL : e.smileR, ch = sd > 0 ? e.cheekL : e.cheekR, sn = sd > 0 ? e.sneerL : e.sneerR;
      const mc = gauss(x, sd * mw * 1.05, 0.016) * gauss(y, my, 0.016) * front;
      q[1] += sm * 0.0055 * mc; q[0] += sd * Math.max(0, sm) * 0.003 * mc; q[2] -= Math.abs(sm) * 0.002 * mc;
      const mk = gauss(x, sd * 0.036, 0.018) * gauss(y, 0.036, 0.016) * front;
      q[1] += (ch * 0.004 + Math.max(0, sm) * 0.0015) * mk; q[2] += (ch * 0.0035) * mk;
      const ms = gauss(x, sd * 0.016, 0.01) * gauss(y, 0.024, 0.008) * front;
      q[1] += sn * 0.003 * ms; q[2] += sn * 0.0015 * ms;
    }
    return q;
  };

  const out = { skin: [], eye: [] };

  // ================================================================ head skin (shrink-wrapped sphere grid)
  const cols = Math.round(60 * lod), rows = Math.round(46 * lod);
  const us = Array.from({ length: cols + 1 }, (_, j) => j / cols);
  const lat = stations(-Math.PI / 2, Math.PI / 2, rows, (l) => 0.55 + 1.3 * gauss(l, -0.05, 0.55));
  const vs = lat.map((l) => (l + Math.PI / 2) / Math.PI);
  const dirOf = (u, v) => {
    const sArg = u * TAU - Math.PI; // 0 at the front
    const phi = sArg - 0.48 * Math.sin(sArg); // front-dense longitude
    const l = v * Math.PI - Math.PI / 2;
    return [Math.cos(l) * Math.sin(phi), Math.sin(l), Math.cos(l) * Math.cos(phi)];
  };
  // NOTE: u=0.5 maps to the front (phi+PI = 0), the seam sits at the back of the skull.
  const CS = h.centerShift || [0, 0, 0];
  const headRef = grid(rows, cols, (u, v) => {
    const d = dirOf(u, v);
    const w = 1 - smooth(-0.36, -0.02, v * Math.PI - Math.PI / 2) * Math.pow(Math.max(0, d[2] / Math.max(1e-6, Math.hypot(d[0], d[2]))), 2);
    const o0 = C[0] + CS[0] * w, o1 = C[1] + CS[1] * w, o2 = C[2] + CS[2] * w;
    const t = rayHit(sdf, o0, o1, o2, d[0], d[1], d[2]);
    return [o0 + d[0] * t, o1 + d[1] * t, o2 + d[2] * t];
  }, { wrapU: true, us, vs });
  const toRigSurface = (sr) => {
    const pos = new Float32Array(sr.pos.length), nor = new Float32Array(sr.nor.length);
    for (let k = 0; k < sr.n; k++) {
      const r = toRig([sr.pos[k * 3], sr.pos[k * 3 + 1], sr.pos[k * 3 + 2]]); pos[k * 3] = r[0]; pos[k * 3 + 1] = r[1]; pos[k * 3 + 2] = r[2];
      const q = toRigN([sr.nor[k * 3], sr.nor[k * 3 + 1], sr.nor[k * 3 + 2]]); nor[k * 3] = q[0]; nor[k * 3 + 1] = q[1]; nor[k * 3 + 2] = q[2];
    }
    return { ...sr, pos, nor };
  };
  const deformSurface = (sr, e, fn = deform) => {
    const pos = new Float32Array(sr.pos.length);
    for (let k = 0; k < sr.n; k++) { const q = fn([sr.pos[k * 3], sr.pos[k * 3 + 1], sr.pos[k * 3 + 2]], e); pos[k * 3] = q[0]; pos[k * 3 + 1] = q[1]; pos[k * 3 + 2] = q[2]; }
    const o = { ...sr, pos, nor: new Float32Array(sr.nor.length) };
    computeNormals(o);
    return o;
  };
  {
    const base = deformSurface(headRef, neutral);
    const morphs = {};
    for (const m of MORPHS) morphs[m] = toRigSurface(deformSurface(headRef, expr[m]));
    const ref = base; // reference-space positions for colour/uv callbacks
    out.skin.push({
      s: toRigSurface(base), morphs, part: 'head',
      refPos: ref.pos,
      color: col.skin,
      faceUV: true,
    });
  }

  // ================================================================ ears (static)
  for (const sd of [-1, 1]) {
    const E = h.ear, es = E.scale;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -E.rotY, E.rotZ, 'YXZ'));
    const ear = grid(Math.round(12 * Math.min(1, lod + 0.15)), Math.round(16 * Math.min(1, lod + 0.15)), (u, v) => {
      const a = u * TAU;
      const pv = v * Math.PI;
      const sv = Math.sin(pv);
      // C-shaped outline: wider at the top, lobe at the bottom
      const ca = Math.cos(a), sa = Math.sin(a);
      const ry = E.h * es * (ca > 0 ? 1.0 : 0.95), rz = E.w * es * (1 + 0.18 * ca);
      let ox = -Math.cos(pv) * E.t * es; // -: towards head, +: outward
      // concha bowl on the outer face, raised helix rim
      const inner = smooth(0.55, 0.95, v);
      ox -= inner * E.t * es * 1.1 * (1 - 0.6 * gauss(ca, 0.9, 0.35));
      const rimLift = gauss(sv, 0.92, 0.12) * (v > 0.5 ? 1 : 0) * 0.003 * es;
      const yy = ca * ry * sv, zz = sa * rz * sv - 0.004 * es * ca;
      const p = new THREE.Vector3(ox + rimLift, yy, zz).applyMatrix4(m);
      return [sd * (E.c[0] + p.x), E.c[1] + p.y, E.c[2] + p.z];
    }, { wrapU: true, orient: 'none' });
    // orient outward from the ear centre
    ensureOutward(ear, [sd * E.c[0], E.c[1], E.c[2]]);
    const pos = toRigSurface(ear);
    out.skin.push({ s: pos, part: 'ear', color: col.skin });
  }

  // ================================================================ eyes + lids
  const e0 = h.eye;
  const eyeSurf = [];
  for (const sd of [1, -1]) {
    const E = [sd * e0.c[0], e0.c[1], e0.c[2]], r = e0.r;
    const ball = grid(Math.round(14 * Math.min(1, lod + 0.15)), Math.round(18 * Math.min(1, lod + 0.15)), (u, v) => {
      const a = u * TAU, l = v * Math.PI - Math.PI / 2;
      return [E[0] + Math.cos(l) * Math.sin(a) * r, E[1] + Math.sin(l) * r, E[2] + Math.cos(l) * Math.cos(a) * r];
    }, { wrapU: true });
    eyeSurf.push({ s: toRigSurface(ball), E, r, sd });
  }
  out.eyeInfo = eyeSurf.map((e) => ({ E: e.E, r: e.r, sd: e.sd }));
  for (const e of eyeSurf) {
    const E = e.E, r = e.r;
    out.eye.push({ s: e.s, part: 'eyeball', eyeUV: { E, r, toRef } });
  }
  const lidSurf = (sd, ex, upper) => {
    const E = [sd * e0.c[0], e0.c[1], e0.c[2]], r = e0.r;
    const tilt = e0.tilt * sd;
    const nr = 10, nc = 18;
    return grid(nr, nc, (u, v) => {
      const phi = (u * 2 - 1) * 1.38;
      const pn = phi / 1.38;
      const lidU = ex.lidU;
      let edge;
      if (upper) edge = lerp(0.62 * (1 - pn * pn) - 0.06, -0.16 + 0.05 * (1 - pn * pn), clamp(lidU, 0, 1.05)) + tilt * pn;
      else edge = lerp(-0.62 * (1 - 0.35 * pn * pn), -0.2 * (1 - 0.3 * pn * pn), clamp(ex.lidL, 0, 1)) + tilt * pn * 0.6;
      const far = upper ? 1.35 : -1.25;
      // rows 0..1 round the lid margin, rows 2.. cover the eyeball
      let el, rr;
      if (v < 0.1) { el = edge + (upper ? 0.05 : -0.05); rr = r * 1.01; }
      else if (v < 0.2) { el = edge + (upper ? 0.0 : 0.0); rr = r * 1.09; }
      else { el = lerp(edge + (upper ? 0.06 : -0.06), far, (v - 0.2) / 0.8); rr = r * (1.11 + 0.05 * (v - 0.2)); }
      const phiW = phi * (1 - 0.15 * Math.abs(el));
      return [E[0] + Math.cos(el) * Math.sin(phiW) * rr, E[1] + Math.sin(el) * rr, E[2] + Math.cos(el) * Math.cos(phiW) * rr];
    }, { vs: Array.from({ length: nr + 1 }, (_, i) => i / nr), orient: 'none' });
  };
  for (const sd of [1, -1]) {
    for (const upper of [true, false]) {
      const build = (ex) => { const g = lidSurf(sd, ex, upper); ensureOutward(g, [sd * e0.c[0], e0.c[1], e0.c[2]]); return toRigSurface(g); };
      const base = build(neutral);
      const morphs = {};
      for (const m of MORPHS) morphs[m] = build(expr[m]);
      out.skin.push({ s: base, morphs, part: 'lid', color: (p, u, v) => (v < 0.15 ? col.lash : v < 0.3 ? col.lid : col.skin) });
    }
  }

  // ================================================================ brows
  const bs = h.browShape;
  const browSurf = (sd, ex) => {
    const bi = sd > 0 ? ex.browInL : ex.browInR, bo = sd > 0 ? ex.browOutL : ex.browOutR;
    const inner = [bs.inner[0] - Math.min(0, bi) * 0.003, bs.inner[1] + bi * 0.0072];
    const mid = [bs.mid[0], bs.mid[1] + bi * 0.003 + bo * 0.004];
    const outer = [bs.outer[0], bs.outer[1] + bo * 0.0065 - Math.max(0, bi) * 0.002];
    const pts2 = [inner, [lerp(inner[0], mid[0], 0.5), lerp(inner[1], mid[1], 0.55) + 0.0015], mid, outer];
    const c2 = new THREE.SplineCurve(pts2.map((p) => new THREE.Vector2(p[0], p[1])));
    const path = (v) => {
      const p = c2.getPoint(v);
      const z = frontZ(p.x, p.y);
      return [sd * p.x, p.y, z + bs.depth * 0.3];
    };
    return sweep(14, 8, path, (u, v) => {
      const t = 1 - bs.taper * v;
      return [bs.thick * t * capR(v, 1, 0.06, 0.12), bs.depth * t * capR(v, 1, 0.06, 0.12)];
    }, { up0: [0, 0, 1] });
  };
  for (const sd of [1, -1]) {
    const base = toRigSurface(browSurf(sd, neutral));
    const morphs = {};
    for (const m of MORPHS) morphs[m] = toRigSurface(browSurf(sd, expr[m]));
    out.skin.push({ s: base, morphs, part: 'brow', color: col.brow });
  }

  // ================================================================ mouth (lips, interior, teeth)
  const M = h.mouth;
  const mouthLines = (ex) => {
    const hw = mw * (1 + 0.1 * (Math.max(0, ex.smileL) + Math.max(0, ex.smileR)) / 2 + 0.16 * ex.wide);
    const p = 2 + 5 * ex.wide;
    const shape = (x) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x / hw), p)), 0.8);
    const corner = (x) => { const t = clamp(x / hw, -1, 1); const sm = t > 0 ? ex.smileL : ex.smileR; return sm * 0.0075 * t * t * Math.abs(t); };
    const sneer = (x) => (ex.sneerL * gauss(x, 0.012, 0.009) + ex.sneerR * gauss(x, -0.012, 0.009)) * 0.0028;
    const up = (x) => my + corner(x) + ex.liftU * shape(x) + sneer(x);
    const lo = (x) => my + corner(x) - ex.dropL * shape(x);
    return { hw, up, lo, shape };
  };
  const jawAt = (ex, p, m) => jawRot(p, ex.jaw, m);
  const facePt = (x, y, off) => [x, y, frontZ(x, y) + off];
  // lips: tubes along the upper and lower lines (corner to corner)
  const lipSurf = (ex, lower) => {
    const L = mouthLines(ex);
    const path = (v) => {
      const x = (v * 2 - 1) * L.hw;
      const y = lower ? L.lo(x) - M.lipLow * 0.55 : L.up(x) + M.lip * 0.45;
      const edge = Math.abs(x / L.hw);
      let p = facePt(x, y, M.lip * 0.55 * (1 - 0.5 * edge * edge));
      if (lower) p = jawAt(ex, p, 1 - 0.5 * Math.pow(edge, 6));
      else p = jawAt(ex, p, 0.5 * Math.pow(edge, 8));
      return p;
    };
    const rv = lower ? M.lipLow : M.lip;
    return sweep(20, 8, path, (u, v) => {
      const e = Math.abs(v * 2 - 1);
      const t = (1 - 0.65 * e * e) * capR(v, 1, 0.04, 0.04) + 0.12;
      const full = lower ? 1 + 0.15 * gauss(v, 0.5, 0.25) : 1 + 0.12 * (gauss(v, 0.36, 0.1) + gauss(v, 0.64, 0.1));
      return [rv * t * full * 0.85, rv * t * full * 0.62];
    }, { up0: [0, 0, 1] });
  };
  for (const lower of [false, true]) {
    const base = toRigSurface(lipSurf(neutral, lower));
    const morphs = {};
    for (const m of MORPHS) morphs[m] = toRigSurface(lipSurf(expr[m], lower));
    out.skin.push({ s: base, morphs, part: 'lip', color: col.lip });
  }
  // interior
  const interior = (ex) => {
    const L = mouthLines(ex);
    return grid(6, 16, (u, v) => {
      const x = (u * 2 - 1) * L.hw * 0.97;
      const y = lerp(L.up(x), L.lo(x), v);
      return jawAt(ex, facePt(x, y, M.depth * 0.45), v);
    }, { orient: [0, 0, 1] });
  };
  {
    const base = toRigSurface(interior(neutral));
    const morphs = {};
    for (const m of MORPHS) morphs[m] = toRigSurface(interior(expr[m]));
    out.skin.push({ s: base, morphs, part: 'mouth', color: (p, u, v) => (v > 0.7 ? col.tongue : col.mouth) });
  }
  // teeth (eye material: glossy)
  const teeth = (ex, lower) => {
    const L = mouthLines(ex);
    return grid(3, 22, (u, v) => {
      const x = (u * 2 - 1) * L.hw * 0.8;
      const yU = L.up(x), yL = L.lo(x);
      // final gap after the jaw opens (approx. at the front of the mouth)
      const gap = Math.max(0, yU - yL) + ex.jaw * 0.1 * L.shape(x);
      const hT = Math.min(lower ? 0.0068 : 0.0085, gap * (lower ? 0.38 : 0.52));
      if (!lower) return facePt(x, yU - 0.0008 - v * hT, M.depth);
      return jawAt(ex, facePt(x, yL + 0.0008 + (1 - v) * hT, M.depth), 1);
    }, { orient: [0, 0, 1] });
  };
  for (const lower of [false, true]) {
    const base = toRigSurface(teeth(neutral, lower));
    const morphs = {};
    for (const m of MORPHS) morphs[m] = toRigSurface(teeth(expr[m], lower));
    out.eye.push({ s: base, morphs, part: 'teeth', color: (p, u) => (Math.abs(Math.sin(u * Math.PI * 7)) < 0.12 ? 0xb8ad98 : col.teeth) });
  }

  // hair / accessories cast rays from their own (further back) centre so hairlines read the same on every preset
  out.info = { h, sdf, s, HP, C: h.hairCenter || C, toRig, toRigN, toRef, frontZ, expr, rayHit: (o, d, off, tMax) => rayHit(sdf, o[0], o[1], o[2], d[0], d[1], d[2], off, tMax) };
  return out;
}

/** Flip a surface whose normals point towards `c` on average. */
export function ensureOutward(sf, c) {
  let score = 0;
  for (let k = 0; k < sf.n; k++) score += sf.nor[k * 3] * (sf.pos[k * 3] - c[0]) + sf.nor[k * 3 + 1] * (sf.pos[k * 3 + 1] - c[1]) + sf.nor[k * 3 + 2] * (sf.pos[k * 3 + 2] - c[2]);
  if (score < 0) {
    for (let t = 0; t < sf.idx.length; t += 3) { const tmp = sf.idx[t + 1]; sf.idx[t + 1] = sf.idx[t + 2]; sf.idx[t + 2] = tmp; }
    for (let k = 0; k < sf.nor.length; k++) sf.nor[k] = -sf.nor[k];
  }
}
