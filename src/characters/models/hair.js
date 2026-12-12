// Bullies Royale — hair, headwear and face accessories built on the head SDF (owned by the Character builder).
// Works in the head's REFERENCE frame (see head.js) and converts to rig space with refToRig().
import * as THREE from 'three';
import { grid, sweep, splinePath, curve, stations, smooth, gauss, clamp, lerp, TAU, capR, computeNormals } from './kit.js';
import { rayHit } from './head.js';

/** Direction from the projection centre for longitude phi (0 = front, +PI/2 = left/+X) and latitude lat. */
export function dir(phi, lat) { return [Math.cos(lat) * Math.sin(phi), Math.sin(lat), Math.cos(lat) * Math.cos(phi)]; }

/** Point on the head surface (+offset outwards) in the reference frame. */
export function surf(info, phi, lat, offset = 0) {
  const C = info.C, d = dir(phi, lat);
  const t = info.rayHit(C, d, offset);
  return [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t];
}

export function refToRig(info, s) {
  const pos = new Float32Array(s.pos.length), nor = new Float32Array(s.nor.length);
  for (let k = 0; k < s.n; k++) {
    const r = info.toRig([s.pos[k * 3], s.pos[k * 3 + 1], s.pos[k * 3 + 2]]);
    pos[k * 3] = r[0]; pos[k * 3 + 1] = r[1]; pos[k * 3 + 2] = r[2];
    const q = info.toRigN ? info.toRigN([s.nor[k * 3], s.nor[k * 3 + 1], s.nor[k * 3 + 2]]) : [s.nor[k * 3], s.nor[k * 3 + 1], s.nor[k * 3 + 2]];
    nor[k * 3] = q[0]; nor[k * 3 + 1] = q[1]; nor[k * 3 + 2] = q[2];
  }
  return { ...s, pos, nor };
}

/** Default male hairline: latitude (from the projection centre) of the hair edge vs |longitude|. */
export const HAIRLINE = [[0, 0.84], [0.35, 0.9], [0.7, 0.8], [1.05, 0.6], [1.3, 0.3], [1.45, -0.12], [1.58, -0.12], [1.68, 0.34], [2.05, 0.36], [2.35, 0.0], [2.75, -0.5], [Math.PI, -0.62]];

/**
 * Hair cap: the head surface pushed out by thick(phi, lat) inside the hairline, slightly inside the skin outside it,
 * so hairlines are clean intersections. opts: { hairline, thick(phi,lat,mask), feather, latMin, rows, cols, bump(phi,lat) }
 */
export function hairCap(info, o = {}) {
  const hl = curve(o.hairline || HAIRLINE);
  const feather = o.feather ?? 0.05;
  const latMin = o.latMin ?? -0.8;
  const rows = o.rows ?? 30, cols = o.cols ?? 56;
  const lats = stations(latMin, Math.PI / 2, rows, (l) => 1 + 0.8 * gauss(l, 0.4, 0.5));
  const vs = lats.map((l) => (l - latMin) / (Math.PI / 2 - latMin));
  const cap = grid(rows, cols, (u, v) => {
    const sArg = u * TAU - Math.PI;
    const phi = sArg - 0.3 * Math.sin(sArg);
    const lat = latMin + v * (Math.PI / 2 - latMin);
    const edge = hl(Math.abs(phi));
    const mask = smooth(edge - feather, edge + feather * 0.3, lat);
    let off = o.thick(phi, lat, mask);
    off = lerp(-0.0025, off, mask);
    if (o.bump) off += o.bump(phi, lat) * mask;
    return surf(info, phi, lat, off);
  }, { wrapU: true, vs });
  cap.mask = (phi, lat) => { const e = hl(Math.abs(phi)); return smooth(e - feather, e + feather * 0.3, lat); };
  return cap;
}

/**
 * A tapered hair clump: root on the scalp, swept along control points (reference frame), elliptical section
 * (w across, t thick) tapering to a point. pts: array of [x,y,z].
 */
export function clump(pts, { w = 0.014, t = 0.006, rows = 10, cols = 7, up = [0, 1, 0], taper = 1 } = {}) {
  const path = splinePath(pts);
  return sweep(rows, cols, path, (u, v) => {
    const f = Math.pow(1 - v, 0.75 * taper) * capR(v, 1, 0.05, 0.001) + 0.0004;
    return [w * f, t * (0.7 + 0.3 * f) * capR(v, 1, 0.05, 0.02)];
  }, { up0: up });
}

/** Band hugging the head between two latitude curves (e.g. headband, cap band). */
export function band(info, { latLo, latHi, offset = 0.004, rows = 4, cols = 48, phi0 = -Math.PI, phi1 = Math.PI, wrap = true }) {
  return grid(rows, cols, (u, v) => {
    const phi = lerp(phi0, phi1, u);
    const lat = lerp(latLo(phi), latHi(phi), v);
    // keep the band's outer face at a constant offset; rows at the edges dip slightly in (rounded edge)
    const edge = Math.min(v, 1 - v);
    return surf(info, phi, lat, offset * (0.55 + 0.45 * smooth(0, 0.35, edge)));
  }, { wrapU: wrap });
}

const nrm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/**
 * Spiky hair clump rooted at (phi, lat) on the scalp. heading = [normal, up, forward, left] weights for the initial
 * direction; the clump then bends towards `bend` (unit-ish vector) by bendAmt per segment.
 */
export function spike(info, phi, lat, o = {}) {
  const { len = 0.045, w = 0.02, t = 0.01, heading = [0.6, 0.5, 0.3, 0.2], bend = [0, 0, -1], bendAmt = 0.4, rootOff = -0.003, rows = 10, cols = 7 } = o;
  const R0 = surf(info, phi, lat, rootOff);
  const n = dir(phi, lat);
  const d = nrm3([n[0] * heading[0] + heading[3], n[1] * heading[0] + heading[1], n[2] * heading[0] + heading[2]]);
  const P1 = [R0[0] + d[0] * len * 0.4, R0[1] + d[1] * len * 0.4, R0[2] + d[2] * len * 0.4];
  const d2 = nrm3([d[0] + bend[0] * bendAmt, d[1] + bend[1] * bendAmt, d[2] + bend[2] * bendAmt]);
  const P2 = [P1[0] + d2[0] * len * 0.33, P1[1] + d2[1] * len * 0.33, P1[2] + d2[2] * len * 0.33];
  const d3 = nrm3([d2[0] + bend[0] * bendAmt, d2[1] + bend[1] * bendAmt, d2[2] + bend[2] * bendAmt]);
  const P3 = [P2[0] + d3[0] * len * 0.3, P2[1] + d3[1] * len * 0.3, P2[2] + d3[2] * len * 0.3];
  return clump([R0, P1, P2, P3], { w, t, up: n, rows, cols });
}

/* ------------------------------------------------------------------ SDF hair masses (regent, perm, ...) */
export const sdEllipsoid = (cx, cy, cz, rx, ry, rz, pitch = 0) => {
  const c = Math.cos(pitch), sn = Math.sin(pitch);
  return (x, y, z) => {
    // rotate the query point about X by -pitch around the centre (pitch > 0 tips the front end up)
    const dy = y - cy, dz = z - cz;
    const ly = dy * c - dz * sn, lz = dy * sn + dz * c;
    const px = (x - cx) / rx, py = ly / ry, pz = lz / rz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz);
    const qx = px / rx, qy = py / ry, qz = pz / rz;
    const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
};
export const sminH = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };

/**
 * Hair cap whose outer surface is the smooth union of the scalp (offset by `base`) and an extra SDF mass
 * (`blob(x,y,z)`, reference frame), shrink-wrapped by rays from the head's projection centre. Inside the hairline
 * the hair surface is used, outside it the surface sinks just below the skin, so the regent rises straight out of
 * a clean hairline and its visor can overhang the forehead. o.ridge(dirVec, mask) adds small comb grooves (metres).
 */
export function blobCap(info, o = {}) {
  const hl = curve(o.hairline || HAIRLINE);
  const feather = o.feather ?? 0.05;
  const latMin = o.latMin ?? -0.8;
  const rows = o.rows ?? 40, cols = o.cols ?? 64;
  const base = o.base ?? 0.012, k = o.k ?? 0.03;
  const hairSDF = (x, y, z) => sminH(info.sdf(x, y, z) - base, o.blob(x, y, z), k);
  const lats = stations(latMin, Math.PI / 2, rows, o.density || ((l) => 1 + 1.2 * gauss(l, 0.85, 0.35)));
  const vs = lats.map((l) => (l - latMin) / (Math.PI / 2 - latMin));
  const C = info.C;
  const cap = grid(rows, cols, (u, v) => {
    const sArg = u * TAU - Math.PI;
    const phi = sArg - 0.3 * Math.sin(sArg);
    const lat = latMin + v * (Math.PI / 2 - latMin);
    const d = dir(phi, lat);
    const edge = hl(Math.abs(phi));
    const mask = smooth(edge - feather, edge + feather * 0.3, lat);
    const tSkin = rayHit(info.sdf, C[0], C[1], C[2], d[0], d[1], d[2], -0.0025, 0.4);
    const tHair = mask > 0 ? rayHit(hairSDF, C[0], C[1], C[2], d[0], d[1], d[2], 0, 0.42) : tSkin;
    // away from the hairline the (hidden) cap is pulled well inside the head, so its chords can never poke
    // through concave skin (eye sockets / nose sides) when the face was wrapped from a different centre
    const tIn = lerp(tSkin * 0.6, tSkin, smooth(edge - feather - 0.22, edge - feather, lat));
    let t = lerp(tIn, tHair, mask);
    if (o.ridge) t += o.ridge(d, mask) * mask;
    return [C[0] + d[0] * t, C[1] + d[1] * t, C[2] + d[2] * t];
  }, { wrapU: true, vs });
  cap.mask = (phi, lat) => { const e = hl(Math.abs(phi)); return smooth(e - feather, e + feather * 0.3, lat); };
  return cap;
}
