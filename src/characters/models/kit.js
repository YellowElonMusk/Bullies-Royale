// Bullies Royale — procedural modelling kit for skinned characters (owned by the Character builder).
//
// Everything is built once at load time (allocation is fine here, never in update()).
//  * grid(): a parametric surface sampled on a (rows x cols) lattice — the single primitive behind
//    torsos, limbs, fingers, shoes, hair clumps, coat panels, eyelids... (u wraps around, v runs along).
//  * shell(): gives an open surface thickness (inner lining + rims) for garments with open edges.
//  * MeshBuilder: accumulates surfaces for ONE material with per-vertex colour, atlas UV, detail UV (uv1,
//    arc-length metres), smooth skin weights (callbacks on rest-pose position) and optional morph targets,
//    then emits a single THREE.SkinnedMesh bound to the shared skeleton -> one draw call per material.
import * as THREE from 'three';
import { JOINT_NAMES } from '../rig.js';

export const JI = {};
JOINT_NAMES.forEach((n, i) => { JI[n] = i; });

/* ------------------------------------------------------------------ math helpers */
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const gauss = (x, c, w) => { const d = (x - c) / w; return Math.exp(-d * d); };
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Gaussian on a wrapped angle. */
export const agauss = (a, c, w) => { const d = wrapA(a - c) / w; return Math.exp(-d * d); };
/** Signed power, used for superellipses. */
export const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);
/** Rounded end profile: 1 in the middle, falls to 0 like a hemisphere within `cap` of either end of [0,len]. */
export function capR(s, len, capA, capB = capA) {
  if (s < capA) { const d = 1 - s / capA; return Math.sqrt(Math.max(0, 1 - d * d)); }
  if (s > len - capB) { const d = 1 - (len - s) / capB; return Math.sqrt(Math.max(0, 1 - d * d)); }
  return 1;
}

/**
 * Smooth 1D curve through keys [[x, y], ...] (sorted by x). Cubic Hermite with Catmull-Rom tangents,
 * tangents limited (Fritsch-Carlson style) so it does not overshoot. Clamped outside the key range.
 */
export function curve(keys) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const m = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (i === 0) m[i] = (ys[1] - ys[0]) / (xs[1] - xs[0]);
    else if (i === n - 1) m[i] = (ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2]);
    else {
      const d0 = (ys[i] - ys[i - 1]) / (xs[i] - xs[i - 1]), d1 = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
      m[i] = d0 * d1 <= 0 ? 0 : (d0 + d1) / 2;
      const lim = 3 * Math.min(Math.abs(d0), Math.abs(d1));
      if (Math.abs(m[i]) > lim) m[i] = Math.sign(m[i]) * lim;
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Sample n+1 stations in [a,b] with extra density where `density(x)` is large. */
export function stations(a, b, n, density = null) {
  if (!density) return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const N = 400, acc = [0];
  for (let i = 1; i <= N; i++) acc.push(acc[i - 1] + density(a + ((b - a) * (i - 0.5)) / N));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const target = (acc[N] * k) / n;
    let i = 1;
    while (i < N && acc[i] < target) i++;
    const f = (target - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]);
    out.push(a + ((b - a) * (i - 1 + f)) / N);
  }
  out[0] = a; out[n] = b;
  return out;
}

/* ------------------------------------------------------------------ surfaces */
/**
 * Parametric grid surface. fn(u, v) -> [x, y, z]. u in [0,1] across (cols), v in [0,1] along (rows).
 * opts.wrapU: u is periodic (closed ring); opts.us / opts.vs: explicit parameter stations.
 * opts.orient: 'centroid' (normals point away from each row's centroid), 'none', or [x,y,z] reference dir.
 */
export function grid(rows, cols, fn, opts = {}) {
  const { wrapU = false, us = null, vs = null, orient = 'centroid' } = opts;
  const W = cols + 1, H = rows + 1, n = W * H;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < H; i++) {
    const v = vs ? vs[i] : i / rows;
    for (let j = 0; j < W; j++) {
      const u = us ? us[j] : j / cols;
      const k = i * W + j;
      if (wrapU && j === cols) { pos[k * 3] = pos[(k - cols) * 3]; pos[k * 3 + 1] = pos[(k - cols) * 3 + 1]; pos[k * 3 + 2] = pos[(k - cols) * 3 + 2]; }
      else { const p = fn(u, v); pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2]; }
      uv[k * 2] = u; uv[k * 2 + 1] = v;
    }
  }
  const idx = new Uint32Array(rows * cols * 6);
  let q = 0;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b;
      idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
  }
  const s = { pos, uv, idx, n, rows, cols, wrapU, nor: new Float32Array(n * 3) };
  computeNormals(s);
  orientSurface(s, orient);
  return s;
}

/** Area-weighted smooth normals; seam columns share normals; collapsed rows (poles) are averaged. */
export function computeNormals(s) {
  const { pos, idx, n, rows, cols, wrapU } = s;
  const W = cols + 1;
  const acc = new Float32Array(n * 3);
  const canon = (k) => (wrapU && k % W === cols ? k - cols : k);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const vi of [idx[t], idx[t + 1], idx[t + 2]]) {
      const k = canon(vi) * 3;
      acc[k] += nx; acc[k + 1] += ny; acc[k + 2] += nz;
    }
  }
  if (wrapU) for (let i = 0; i <= rows; i++) { const k = (i * W + cols) * 3, k0 = i * W * 3; acc[k] = acc[k0]; acc[k + 1] = acc[k0 + 1]; acc[k + 2] = acc[k0 + 2]; }
  if (rows !== undefined) {
    for (let i = 0; i <= rows; i++) {
      // collapsed ring (pole) -> average its normals so the tip is smooth
      const k0 = i * W * 3;
      let maxd = 0;
      for (let j = 1; j < W; j++) {
        const k = (i * W + j) * 3;
        maxd = Math.max(maxd, Math.abs(pos[k] - pos[k0]) + Math.abs(pos[k + 1] - pos[k0 + 1]) + Math.abs(pos[k + 2] - pos[k0 + 2]));
      }
      if (maxd < 1e-6) {
        let x = 0, y = 0, z = 0;
        for (let j = 0; j < W; j++) { const k = (i * W + j) * 3; x += acc[k]; y += acc[k + 1]; z += acc[k + 2]; }
        for (let j = 0; j < W; j++) { const k = (i * W + j) * 3; acc[k] = x; acc[k + 1] = y; acc[k + 2] = z; }
      }
    }
  }
  const nor = s.nor;
  for (let k = 0; k < n; k++) {
    const x = acc[k * 3], y = acc[k * 3 + 1], z = acc[k * 3 + 2];
    const l = Math.hypot(x, y, z);
    if (l < 1e-14) { nor[k * 3] = 0; nor[k * 3 + 1] = 0; nor[k * 3 + 2] = 1; continue; } // collapsed patch (e.g. closed mouth)
    nor[k * 3] = x / l; nor[k * 3 + 1] = y / l; nor[k * 3 + 2] = z / l;
  }
}

/** Flip winding + normals if they point the wrong way. */
export function orientSurface(s, orient) {
  if (orient === 'none') return;
  const { pos, nor, n, cols } = s;
  const W = cols + 1;
  let score = 0;
  if (Array.isArray(orient)) {
    for (let k = 0; k < n; k++) score += nor[k * 3] * orient[0] + nor[k * 3 + 1] * orient[1] + nor[k * 3 + 2] * orient[2];
  } else {
    const H = n / W;
    for (let i = 0; i < H; i++) {
      let cx = 0, cy = 0, cz = 0;
      for (let j = 0; j < W; j++) { const k = (i * W + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
      cx /= W; cy /= W; cz /= W;
      for (let j = 0; j < W; j++) {
        const k = (i * W + j) * 3;
        score += nor[k] * (pos[k] - cx) + nor[k + 1] * (pos[k + 1] - cy) + nor[k + 2] * (pos[k + 2] - cz);
      }
    }
  }
  if (score < 0) flipSurface(s);
}

export function flipSurface(s) {
  const { idx, nor } = s;
  for (let t = 0; t < idx.length; t += 3) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  for (let k = 0; k < nor.length; k++) nor[k] = -nor[k];
}

/** Generic surface from raw arrays (normals computed unless given). */
export function rawSurface(posArr, idxArr, uvArr = null, norArr = null) {
  const n = posArr.length / 3;
  const s = { pos: Float32Array.from(posArr), idx: Uint32Array.from(idxArr), uv: uvArr ? Float32Array.from(uvArr) : new Float32Array(n * 2), n, nor: norArr ? Float32Array.from(norArr) : new Float32Array(n * 3) };
  if (!norArr) {
    s.cols = n - 1; s.rows = 0; // computeNormals tolerates this shape (no pole pass meaningful)
    const acc = new Float32Array(n * 3), pos = s.pos, idx = s.idx;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      for (const k of [a, b, c]) { acc[k] += nx; acc[k + 1] += ny; acc[k + 2] += nz; }
    }
    for (let k = 0; k < n; k++) { const l = Math.hypot(acc[k * 3], acc[k * 3 + 1], acc[k * 3 + 2]) || 1; s.nor[k * 3] = acc[k * 3] / l; s.nor[k * 3 + 1] = acc[k * 3 + 1] / l; s.nor[k * 3 + 2] = acc[k * 3 + 2] / l; }
  }
  return s;
}

/**
 * Thickness for an open grid surface: returns { outer, inner } where inner = offset copy (flipped) plus rims
 * on the open boundaries (rows 0/rows when not collapsed, cols 0/cols when not wrapped).
 */
export function shell(s, t, { rimV0 = true, rimV1 = true, rimU = !s.wrapU, innerRows = null } = {}) {
  const { pos, nor, n, rows, cols } = s;
  const W = cols + 1;
  const ip = [], inn = [], iuv = [], iidx = [];
  for (let k = 0; k < n; k++) {
    ip.push(pos[k * 3] - nor[k * 3] * t, pos[k * 3 + 1] - nor[k * 3 + 1] * t, pos[k * 3 + 2] - nor[k * 3 + 2] * t);
    inn.push(-nor[k * 3], -nor[k * 3 + 1], -nor[k * 3 + 2]);
    iuv.push(s.uv[k * 2], s.uv[k * 2 + 1]);
  }
  // innerRows [lo, hi]: only grid rows lo..hi get an inside face (e.g. a lining band at an open hem: the rest of
  // the inside of a tube can never be seen, and the full copy doubled the triangle count)
  for (let q = 0; q < s.idx.length; q += 3) {
    if (innerRows) { const row = Math.floor(q / 3 / (2 * cols)); if (row < innerRows[0] || row > innerRows[1]) continue; }
    iidx.push(s.idx[q], s.idx[q + 2], s.idx[q + 1]);
  }
  // rims: quads between an outer boundary loop and its inner copy
  const rim = (list) => {
    const base = ip.length / 3;
    for (let m = 0; m < list.length; m++) {
      const k = list[m].k, dir = list[m].d;
      ip.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
      ip.push(pos[k * 3] - nor[k * 3] * t, pos[k * 3 + 1] - nor[k * 3 + 1] * t, pos[k * 3 + 2] - nor[k * 3 + 2] * t);
      inn.push(dir[0], dir[1], dir[2], dir[0], dir[1], dir[2]);
      iuv.push(s.uv[k * 2], s.uv[k * 2 + 1], s.uv[k * 2], s.uv[k * 2 + 1]);
    }
    for (let m = 0; m < list.length - 1; m++) {
      const a = base + m * 2, b = a + 1, c = a + 2, d = a + 3;
      // winding fixed below by checking against the rim direction
      const ax = ip[a * 3], ay = ip[a * 3 + 1], az = ip[a * 3 + 2];
      const e1 = [ip[b * 3] - ax, ip[b * 3 + 1] - ay, ip[b * 3 + 2] - az], e2 = [ip[c * 3] - ax, ip[c * 3 + 1] - ay, ip[c * 3 + 2] - az];
      const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
      const dd = list[m].d;
      if (cx * dd[0] + cy * dd[1] + cz * dd[2] >= 0) iidx.push(a, b, c, b, d, c);
      else iidx.push(a, c, b, b, c, d);
    }
  };
  const edgeDir = (k, kIn) => {
    const d = [pos[k * 3] - pos[kIn * 3], pos[k * 3 + 1] - pos[kIn * 3 + 1], pos[k * 3 + 2] - pos[kIn * 3 + 2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  if (rimV0) rim(Array.from({ length: W }, (_, j) => ({ k: j, d: edgeDir(j, W + j) })));
  if (rimV1) rim(Array.from({ length: W }, (_, j) => ({ k: rows * W + j, d: edgeDir(rows * W + j, (rows - 1) * W + j) })));
  if (rimU) {
    rim(Array.from({ length: rows + 1 }, (_, i) => ({ k: i * W, d: edgeDir(i * W, i * W + 1) })));
    rim(Array.from({ length: rows + 1 }, (_, i) => ({ k: i * W + cols, d: edgeDir(i * W + cols, i * W + cols - 1) })));
  }
  const inner = { pos: Float32Array.from(ip), nor: Float32Array.from(inn), uv: Float32Array.from(iuv), idx: Uint32Array.from(iidx), n: ip.length / 3 };
  return { outer: s, inner };
}

/** Mirror a surface across x=0 (fixes winding). */
export function mirrorX(s) {
  const pos = Float32Array.from(s.pos), nor = Float32Array.from(s.nor), idx = Uint32Array.from(s.idx);
  for (let k = 0; k < s.n; k++) { pos[k * 3] = -pos[k * 3]; nor[k * 3] = -nor[k * 3]; }
  for (let t = 0; t < idx.length; t += 3) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  return { ...s, pos, nor, idx };
}

/** Apply a 4x4 matrix to a surface (positions + normals), returns a new surface. */
export function transformSurface(s, m) {
  const pos = Float32Array.from(s.pos), nor = Float32Array.from(s.nor);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let k = 0; k < s.n; k++) {
    v.fromArray(pos, k * 3).applyMatrix4(m).toArray(pos, k * 3);
    v.fromArray(nor, k * 3).applyMatrix3(nm).normalize().toArray(nor, k * 3);
  }
  return { ...s, pos, nor };
}

/**
 * Tube swept along a path. path(v) -> [x,y,z]; radius(u, v) -> r or [rx, ry] (rx along frame side, ry along
 * frame up). Frames by parallel transport starting from `up0`. Caps: radius should go to 0 at the ends.
 */
export function sweep(rows, cols, path, radius, { up0 = [0, 0, 1], vs = null, closedEnds = true, twist = null } = {}) {
  const V = vs || Array.from({ length: rows + 1 }, (_, i) => i / rows);
  const P = V.map((v) => new THREE.Vector3().fromArray(path(v)));
  const T = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(b, a);
    if (t.lengthSq() < 1e-14) {
      // degenerate end: look further along
      const c = P[Math.min(P.length - 1, i + 2)], d = P[Math.max(0, i - 2)];
      t.subVectors(c, d);
    }
    return t.normalize();
  });
  const N = [], B = [];
  let up = new THREE.Vector3().fromArray(up0);
  for (let i = 0; i < P.length; i++) {
    const t = T[i];
    const side = new THREE.Vector3().crossVectors(up, t);
    if (side.lengthSq() < 1e-10) side.set(1, 0, 0).cross(t);
    side.normalize();
    const nrm = new THREE.Vector3().crossVectors(t, side).normalize();
    N.push(side); B.push(nrm);
    up = nrm.clone(); // parallel transport-ish
  }
  return grid(V.length - 1, cols, (u, v) => {
    const i = V.indexOf(v);
    const a = u * TAU + (twist ? twist(v) : 0);
    let r = radius(u, v);
    let rx = r, ry = r;
    if (Array.isArray(r)) { rx = r[0]; ry = r[1]; }
    const c = Math.cos(a), sn = Math.sin(a);
    return [
      P[i].x + N[i].x * c * rx + B[i].x * sn * ry,
      P[i].y + N[i].y * c * rx + B[i].y * sn * ry,
      P[i].z + N[i].z * c * rx + B[i].z * sn * ry,
    ];
  }, { wrapU: true, vs: V });
}

/** Catmull-Rom polyline path through points (array of [x,y,z]) -> path(v). */
export function splinePath(pts) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3().fromArray(p)), false, 'centripetal');
  const tmp = new THREE.Vector3();
  return (v) => c.getPoint(clamp(v, 0, 1), tmp).toArray();
}

/* ------------------------------------------------------------------ mesh builder */
const _col = new THREE.Color();
const colorCache = new Map();
function linearRGB(c) {
  if (typeof c === 'number') {
    let v = colorCache.get(c);
    if (!v) { _col.setHex(c); v = [_col.r, _col.g, _col.b]; colorCache.set(c, v); }
    return v;
  }
  if (c && c.isColor) return [c.r, c.g, c.b];
  return c; // [r,g,b] linear
}

/** Per-row / per-column cumulative arc length (metres) for detail UVs. */
function arcLengths(s) {
  const out = new Float32Array(s.n * 2);
  if (s.rows === undefined || !s.rows) {
    for (let k = 0; k < s.n; k++) { out[k * 2] = s.pos[k * 3] + s.pos[k * 3 + 2] * 0.7; out[k * 2 + 1] = s.pos[k * 3 + 1]; }
    return out;
  }
  const W = s.cols + 1, H = s.rows + 1, p = s.pos;
  const d = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  for (let i = 0; i < H; i++) { let acc = 0; for (let j = 0; j < W; j++) { const k = i * W + j; if (j) acc += d(k, k - 1); out[k * 2] = acc; } }
  // v: use the column-average length so stripes along u stay straight
  const rowAcc = new Float32Array(H);
  for (let i = 1; i < H; i++) { let sum = 0; for (let j = 0; j < W; j++) sum += d(i * W + j, (i - 1) * W + j); rowAcc[i] = rowAcc[i - 1] + sum / W; }
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) out[(i * W + j) * 2 + 1] = rowAcc[i];
  return out;
}

export class MeshBuilder {
  /** @param {string} name  @param {string[]} morphNames */
  constructor(name, morphNames = []) {
    this.name = name;
    this.morphNames = morphNames;
    this.parts = [];
  }
  /**
   * opts: color (hex | [r,g,b] linear | fn(p,u,v,n)->hex/[rgb]), uv (fn(u,v,p)->[U,V] | null -> white),
   * weights (fn(x,y,z,u,v) -> [[jointIndexOrName, w], ...]), detail (uv1 scale, default 1 = metres),
   * detailUV (fn(x,y,z) -> [s,t] metres: overrides the arc-length uv1, e.g. a smooth projection for ray-cast heads),
   * morphs ({name: surfaceWithSameTopology}).
   */
  add(s, opts = {}) { if (s) this.parts.push({ s, o: opts }); return this; }
  get vertexCount() { return this.parts.reduce((a, p) => a + p.s.n, 0); }

  build({ material, skeleton, white = [0.97, 0.03], castShadow = true, receiveShadow = true, bounds = null }) {
    const nV = this.vertexCount;
    if (!nV) return null;
    const nI = this.parts.reduce((a, p) => a + p.s.idx.length, 0);
    const position = new Float32Array(nV * 3), normal = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), uv1 = new Float32Array(nV * 2);
    const color = new Float32Array(nV * 3), skinIndex = new Uint16Array(nV * 4), skinWeight = new Float32Array(nV * 4);
    const index = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
    const morphP = this.morphNames.map(() => new Float32Array(nV * 3));
    const morphN = this.morphNames.map(() => new Float32Array(nV * 3));
    let vo = 0, io = 0;
    const wTmp = [];
    for (const { s, o } of this.parts) {
      const arc = arcLengths(s);
      const dScale = o.detail ?? 1;
      const colorFn = typeof o.color === 'function' ? o.color : null;
      const colorConst = colorFn ? null : linearRGB(o.color ?? 0xffffff);
      for (let k = 0; k < s.n; k++) {
        const x = s.pos[k * 3], y = s.pos[k * 3 + 1], z = s.pos[k * 3 + 2];
        const u = s.uv[k * 2], v = s.uv[k * 2 + 1];
        const g = vo + k;
        position[g * 3] = x; position[g * 3 + 1] = y; position[g * 3 + 2] = z;
        normal[g * 3] = s.nor[k * 3]; normal[g * 3 + 1] = s.nor[k * 3 + 1]; normal[g * 3 + 2] = s.nor[k * 3 + 2];
        const c = colorFn ? linearRGB(colorFn([x, y, z], u, v, [s.nor[k * 3], s.nor[k * 3 + 1], s.nor[k * 3 + 2]])) : colorConst;
        color[g * 3] = c[0]; color[g * 3 + 1] = c[1]; color[g * 3 + 2] = c[2];
        if (o.uv) { const t = o.uv(u, v, [x, y, z]); uv[g * 2] = t[0]; uv[g * 2 + 1] = t[1]; }
        else { uv[g * 2] = white[0]; uv[g * 2 + 1] = white[1]; }
        if (o.detailUV) { const t = o.detailUV(x, y, z); uv1[g * 2] = t[0] * dScale; uv1[g * 2 + 1] = t[1] * dScale; }
        else { uv1[g * 2] = arc[k * 2] * dScale; uv1[g * 2 + 1] = arc[k * 2 + 1] * dScale; }
        // skin weights: top 4, normalised
        const ws = o.weights ? o.weights(x, y, z, u, v) : [[0, 1]];
        wTmp.length = 0;
        for (const [j, w] of ws) if (w > 1e-4) wTmp.push([typeof j === 'string' ? JI[j] : j, w]);
        // merge duplicates
        wTmp.sort((a, b) => a[0] - b[0]);
        for (let m = wTmp.length - 1; m > 0; m--) if (wTmp[m][0] === wTmp[m - 1][0]) { wTmp[m - 1][1] += wTmp[m][1]; wTmp.splice(m, 1); }
        wTmp.sort((a, b) => b[1] - a[1]);
        if (!wTmp.length) wTmp.push([0, 1]);
        let sum = 0;
        for (let m = 0; m < Math.min(4, wTmp.length); m++) sum += wTmp[m][1];
        for (let m = 0; m < 4; m++) {
          if (m < wTmp.length) { skinIndex[g * 4 + m] = wTmp[m][0]; skinWeight[g * 4 + m] = wTmp[m][1] / sum; }
          else { skinIndex[g * 4 + m] = 0; skinWeight[g * 4 + m] = 0; }
        }
      }
      if (o.morphs) {
        this.morphNames.forEach((name, mi) => {
          const ms = o.morphs[name];
          if (!ms) return;
          for (let k = 0; k < s.n * 3; k++) {
            morphP[mi][vo * 3 + k] = ms.pos[k] - s.pos[k];
            morphN[mi][vo * 3 + k] = ms.nor[k] - s.nor[k];
          }
        });
      }
      for (let q = 0; q < s.idx.length; q++) index[io + q] = s.idx[q] + vo;
      vo += s.n; io += s.idx.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    const usedMorphs = this.morphNames.map((_, i) => morphP[i].some((x) => x !== 0));
    if (usedMorphs.some(Boolean)) {
      geo.morphAttributes.position = morphP.map((a) => new THREE.BufferAttribute(a, 3));
      geo.morphAttributes.normal = morphN.map((a) => new THREE.BufferAttribute(a, 3));
      geo.morphTargetsRelative = true;
    }
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = this.name;
    if (geo.morphAttributes.position) {
      mesh.updateMorphTargets();
      mesh.morphTargetDictionary = {};
      this.morphNames.forEach((n, i) => { mesh.morphTargetDictionary[n] = i; });
    }
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.bind(skeleton, new THREE.Matrix4());
    // Generous fixed bounds (rig-local) so posed/lifted characters are never wrongly culled and no
    // per-frame skinned bounding-sphere computation happens.
    mesh.boundingSphere = bounds ? bounds.clone() : new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6);
    geo.boundingSphere = mesh.boundingSphere.clone();
    return mesh;
  }
}

/* ------------------------------------------------------------------ skin weight helpers */
/**
 * Chain weights along a scalar coordinate. joints[i] owns the band between bounds[i-1] and bounds[i]
 * (bounds sorted ascending); blends are smoothsteps of half-width widths[i] around each bound.
 */
export function chain(joints, bounds, widths, coord) {
  const J = joints.map((j) => (typeof j === 'string' ? JI[j] : j));
  return (x, y, z) => {
    const s = coord(x, y, z);
    const out = [];
    let carry = 1;
    for (let i = 0; i < bounds.length; i++) {
      const t = smooth(bounds[i] - widths[i], bounds[i] + widths[i], s); // fraction beyond bound i
      out.push([J[i], carry * (1 - t)]);
      carry *= t;
    }
    out.push([J[J.length - 1], carry]);
    return out;
  };
}

/** Blend extra influences on top of base weights: extras = [[joint, w], ...] with total <= 1. */
export function mixWeights(base, extras) {
  let tot = 0;
  for (const e of extras) tot += e[1];
  tot = Math.min(1, tot);
  const out = base.map(([j, w]) => [j, w * (1 - tot)]);
  for (const e of extras) out.push([e[0], e[1]]);
  return out;
}

export const rigid = (joint) => { const j = typeof joint === 'string' ? JI[joint] : joint; const r = [[j, 1]]; return () => r; };
