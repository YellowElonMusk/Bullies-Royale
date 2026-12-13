// Bullies Royale — rig-aware body shapes + skin weights (owned by the Character builder).
//
// All geometry is generated in rig-root space with the rig in REST pose (arms hanging, facing +Z, left = +X).
// Shapes are lofts: for the torso, rings around the vertical axis (theta = 0 points front/+Z, +PI/2 points
// to the character's left/+X); for limbs, rings around the (vertical, rest-pose) bone axis.
// Garments reuse the same shape functions with an `inflate` offset, so clothing hugs the anatomy.
import * as THREE from 'three';
import { JOINT_NAMES } from '../rig.js';
import { grid, sweep, splinePath, curve, stations, chain, mixWeights, smooth, gauss, agauss, clamp, lerp, capR, spow, TAU, JI } from './kit.js';

/**
 * Arc-length table of a torso shape's horizontal section at height y over [th0, th1]:
 * { length (m), thAt(u) -> theta with uniform arc length, uAt(theta) -> arc fraction }.
 */
export function arcTable(shape, y, th0, th1, inflate = 0, soften = 0, N = 160) {
  const th = new Float64Array(N + 1), s = new Float64Array(N + 1);
  let prev = shape(th0, y, inflate, soften);
  th[0] = th0;
  for (let i = 1; i <= N; i++) {
    const t = th0 + ((th1 - th0) * i) / N, p = shape(t, y, inflate, soften);
    s[i] = s[i - 1] + Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    th[i] = t; prev = p;
  }
  return {
    length: s[N],
    thAt(u) {
      const target = u * s[N];
      let i = 1;
      while (i < N && s[i] < target) i++;
      const f = (target - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1]);
      return th[i - 1] + (th[i] - th[i - 1]) * clamp(f, 0, 1);
    },
    uAt(t) {
      const f = ((t - th0) / (th1 - th0)) * N, i = Math.max(0, Math.min(N - 1, Math.floor(f))), fr = f - i;
      return (s[i] + (s[i + 1] - s[i]) * fr) / s[N];
    },
  };
}

export class Body {
  /** resolution helper: scales a segment count by the context LOD (set by makeCharacterContext). */
  lr(n) { return Math.max(4, Math.round(n * (this.lod ?? 1))); }
  /**
   * @param rig   createRig() result (rest pose)
   * @param spec  per-character proportions (see characters' files); missing values use athletic defaults
   */
  constructor(rig, spec = {}) {
    this.rig = rig;
    this.D = rig.dims;
    rig.root.updateMatrixWorld(true);
    const P = {};
    for (const n of JOINT_NAMES) P[n] = new THREE.Vector3().setFromMatrixPosition(rig.joints[n].matrixWorld);
    this.P = P;
    const k = this.D.height / 1.9;
    this.k = k;
    // Landmark heights
    const L = {
      k,
      hipX: P.thighL.x, hipY: P.thighL.y, kneeY: P.shinL.y, ankleY: P.footL.y,
      spineY: P.spine.y, chestY: P.chest.y, neckY: P.neck.y, neckZ: P.neck.z,
      headY: P.head.y, headZ: P.head.z,
      clavY: P.clavicleL.y, shX: P.upperArmL.x, elbowY: P.foreArmL.y, wristY: P.handL.y,
    };
    L.crotchY = L.hipY - 0.075 * k;
    L.waistY = L.spineY + 0.03 * k;
    L.pecY = L.chestY + 0.02 * k;
    L.armpitY = L.clavY - 0.12 * k;
    L.shoulderY = L.clavY + 0.035 * k;
    L.neckTopY = L.neckY + 0.05 * k;
    this.L = L;
    this.spec = spec;
  }

  /* ------------------------------------------------------------------ weights */
  /** Torso: hips -> spine -> chest -> neck along y, plus clavicle/upper-arm near the shoulders and thighs at the pelvis floor. */
  torsoWeights({ thighBlend = 0.5, shoulderBlend = 0.7, armBlend = 0.35 } = {}) {
    const L = this.L, k = this.k;
    const base = chain(['hips', 'spine', 'chest', 'neck'], [L.spineY, L.chestY, L.neckY + 0.01 * k], [0.06 * k, 0.075 * k, 0.03 * k], (x, y) => y);
    return (x, y, z) => {
      const w = base(x, y, z);
      const ax = Math.abs(x), side = x >= 0 ? 'L' : 'R';
      const ex = [];
      const wc = shoulderBlend * smooth(0.05 * k, 0.2 * k, ax) * smooth(L.armpitY - 0.06 * k, L.armpitY + 0.1 * k, y);
      if (wc > 0) ex.push([JI['clavicle' + side], wc]);
      const wa = armBlend * smooth(L.shX - 0.07 * k, L.shX + 0.03 * k, ax) * smooth(L.armpitY - 0.03 * k, L.armpitY + 0.07 * k, y);
      if (wa > 0) ex.push([JI['upperArm' + side], wa]);
      const wt = thighBlend * smooth(L.hipY + 0.05 * k, L.hipY - 0.07 * k, y) * smooth(0.0, 0.09 * k, ax);
      if (wt > 0) ex.push([JI['thigh' + side], wt]);
      return ex.length ? mixWeights(w, ex) : w;
    };
  }
  armWeights(side, { clavBlend = 0.3 } = {}) {
    const L = this.L, k = this.k, S = side > 0 ? 'L' : 'R';
    const base = chain(['hand' + S, 'foreArm' + S, 'upperArm' + S], [L.wristY, L.elbowY], [0.022 * k, 0.045 * k], (x, y) => y);
    return (x, y, z) => {
      const w = base(x, y, z);
      const wc = clavBlend * smooth(L.clavY - 0.03 * k, L.clavY + 0.08 * k, y);
      return wc > 0 ? mixWeights(w, [[JI['clavicle' + S], wc]]) : w;
    };
  }
  legWeights(side, { hipBlend = 0.35 } = {}) {
    const L = this.L, k = this.k, S = side > 0 ? 'L' : 'R';
    const base = chain(['foot' + S, 'shin' + S, 'thigh' + S], [L.ankleY + 0.01 * k, L.kneeY], [0.03 * k, 0.05 * k], (x, y) => y);
    return (x, y, z) => {
      const w = base(x, y, z);
      const wh = hipBlend * smooth(L.hipY - 0.03 * k, L.hipY + 0.08 * k, y);
      return wh > 0 ? mixWeights(w, [[JI.hips, wh]]) : w;
    };
  }
  /** Shoes: rigid to the foot, collar above the ankle blends into the shin. */
  footWeights(side) {
    const L = this.L, k = this.k, S = side > 0 ? 'L' : 'R';
    const f = JI['foot' + S], s = JI['shin' + S];
    return (x, y, z) => {
      const t = smooth(L.ankleY + 0.015 * k, L.ankleY + 0.09 * k, y) * smooth(0.07 * k, 0.0, z);
      return [[f, 1 - t], [s, t]];
    };
  }
  neckWeights() {
    const L = this.L, k = this.k;
    return chain(['chest', 'neck', 'head'], [L.neckY - 0.005 * k, L.headY + 0.005 * k], [0.03 * k, 0.025 * k], (x, y) => y);
  }
  /** Long coat skirt: hips at the waist, increasingly following the thighs (front more than back) and a bit of shin. */
  skirtWeights({ front = 0.9, back = 0.35 } = {}) {
    const L = this.L, k = this.k;
    const torso = this.torsoWeights({ thighBlend: 0.5 });
    return (x, y, z) => {
      if (y > L.hipY + 0.06 * k) return torso(x, y, z);
      const th = Math.atan2(x, z);
      const fb = lerp(back, front, 0.5 + 0.5 * Math.cos(th));
      const f = smooth(L.hipY + 0.06 * k, L.kneeY + 0.05 * k, -y + 2 * (L.hipY + 0.06 * k) - (L.hipY + 0.06 * k)) || 0;
      const legF = smooth(L.hipY + 0.06 * k, L.kneeY + 0.1 * k, (L.hipY + 0.06 * k) + ((L.hipY + 0.06 * k) - y)) ; // 0 at waist -> 1 near the knee
      const infl = fb * Math.max(f, legF);
      const sl = smooth(-0.07 * k, 0.07 * k, x), sr = 1 - sl;
      const shinF = 0.45 * smooth(L.kneeY + 0.05 * k, L.kneeY - 0.3 * k, y);
      const out = [[JI.hips, 1 - infl]];
      out.push([JI.thighL, infl * sl * (1 - shinF)], [JI.shinL, infl * sl * shinF]);
      out.push([JI.thighR, infl * sr * (1 - shinF)], [JI.shinR, infl * sr * shinF]);
      return out;
    };
  }

  /* ------------------------------------------------------------------ torso */
  /**
   * Torso shape from key tables. keys: { a: [[y, halfWidth]...], b: [[y, halfDepth]...], zc: [[y, z]...], n?: [[y, exp]...] }
   * feat: { pec, lat, glute, blade, belly, groove } amplitudes in metres.
   * Returns shape(theta, y, inflate=0, soften=0) -> [x, y, z].
   */
  torsoShape(keys, feat = {}) {
    const A = curve(keys.a), B = curve(keys.b), Z = curve(keys.zc), N = curve(keys.n || [[0, 2.4], [3, 2.4]]);
    const L = this.L, k = this.k;
    const f = { pec: 0, lat: 0, glute: 0, blade: 0, belly: 0, groove: 0.006, abs: 0, ...feat };
    const shape = (th, y, inflate = 0, soften = 0) => {
      const a = Math.max(0, A(y) + inflate * (A(y) > 0.002 ? 1 : 0)), b = Math.max(0, B(y) + inflate * (B(y) > 0.002 ? 1 : 0));
      const n = N(y);
      const s = Math.sin(th), c = Math.cos(th);
      const x0 = a * spow(s, 2 / n), z0 = b * spow(c, 2 / n);
      let nx = x0 / Math.max(1e-6, a * a), nz = z0 / Math.max(1e-6, b * b);
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const sf = 1 - soften;
      let bump = 0;
      if (f.pec) {
        const wy = y < L.pecY ? 0.035 * k : 0.065 * k;
        bump += f.pec * gauss(y, L.pecY, wy) * (agauss(th, 0.46, 0.42) + agauss(th, -0.46, 0.42));
      }
      if (f.belly) bump += f.belly * gauss(y, L.waistY - 0.01 * k, 0.09 * k) * agauss(th, 0, 0.75);
      if (f.abs) bump += f.abs * gauss(y, L.waistY + 0.06 * k, 0.07 * k) * agauss(th, 0, 0.35) * (0.6 + 0.4 * Math.cos((y - L.waistY) / (0.045 * k) * Math.PI * 2));
      if (f.lat) bump += f.lat * gauss(y, L.armpitY - 0.06 * k, 0.085 * k) * (agauss(th, 1.85, 0.45) + agauss(th, -1.85, 0.45));
      if (f.glute) bump += f.glute * gauss(y, L.hipY - 0.015 * k, 0.06 * k) * (agauss(th, Math.PI - 0.5, 0.48) + agauss(th, Math.PI + 0.5, 0.48));
      if (f.blade) bump += f.blade * gauss(y, L.armpitY + 0.03 * k, 0.065 * k) * (agauss(th, Math.PI - 0.55, 0.35) + agauss(th, Math.PI + 0.55, 0.35));
      if (f.groove) bump -= f.groove * agauss(th, Math.PI, 0.12) * smooth(L.hipY, L.waistY, y) * smooth(L.neckY, L.chestY, y);
      bump *= sf * (a > 0.002 ? 1 : 0);
      return [x0 + nx * bump, y, Z(y) + z0 + nz * bump];
    };
    shape.A = A; shape.B = B; shape.Z = Z;
    return shape;
  }

  /**
   * Loft a torso-like surface between y0 (bottom) and y1 (top).
   * open(y) -> half-angle of a front opening (0 = closed ring). capBottom/capTop collapse the end rings.
   */
  torsoSurface(shape, { y0, y1, rows = 34, cols = 40, inflate = 0, soften = 0, open = null, capBottom = false, capTop = false, density = null, inflateFn = null, arcU = false }) {
    const dens = density || ((y) => {
      const e = 0.004;
      const da = Math.abs(shape.A(y + e) - shape.A(y - e)) / (2 * e);
      return 1 + 2.2 * da;
    });
    const ys = stations(y0, y1, rows, dens);
    if (capBottom) ys[0] = y0;
    const closed = !open;
    // arcU: u is proportional to arc length around each row (undistorted lettering / prints); cached per row
    let rowY = NaN, rowT = null;
    return grid(ys.length - 1, cols, (u, y) => {
      const infl = inflate + (inflateFn ? inflateFn(y) : 0);
      let th;
      const th0 = closed ? -Math.PI : open(y), th1 = closed ? Math.PI : TAU - open(y);
      if (arcU) {
        if (y !== rowY) { rowY = y; rowT = arcTable(shape, y, th0, th1, infl, soften); }
        th = rowT.thAt(u);
      } else th = th0 + u * (th1 - th0); // closed: seam at the back
      const isBot = capBottom && y === ys[0], isTop = capTop && y === ys[ys.length - 1];
      if (isBot || isTop) { const p = shape(0, y, infl, soften); return [0, y, shape.Z(y)]; }
      return shape(th, y, infl, soften);
    }, { wrapU: closed, vs: ys });
  }

  /* ------------------------------------------------------------------ limbs */
  /**
   * Vertical limb tube (rest pose) centred at (cx, *, cz). radius(y, th) -> r (th: 0 front, +PI/2 outward).
   * topY/botY: extents (caps collapse to the axis). side: +1 left, -1 right.
   */
  limb(side, { cx, cz = 0, topY, botY, radius, rows = 30, cols = 20, capTop = 0, capBot = 0, density = null, center = null }) {
    const ys = stations(botY, topY, rows, density);
    return grid(rows, cols, (u, y) => {
      const th = u * TAU - Math.PI;
      let r = radius(y, th);
      if (capTop > 0 && y > topY - capTop) { const d = (y - (topY - capTop)) / capTop; r *= Math.sqrt(Math.max(0, 1 - d * d)); }
      if (capBot > 0 && y < botY + capBot) { const d = ((botY + capBot) - y) / capBot; r *= Math.sqrt(Math.max(0, 1 - d * d)); }
      const c = center ? center(y) : [0, 0];
      return [side * (cx + c[0]) + side * Math.sin(th) * r, y, cz + c[1] + Math.cos(th) * r];
    }, { wrapU: true, vs: ys });
  }

  /** Default anatomical arm radius function from a spec { delt, bicep, tricep, elbow, fore, wrist } (metres). */
  armRadius(a) {
    const L = this.L, k = this.k;
    const top = L.clavY;
    const R = curve([
      [L.wristY - 0.01 * k, a.wrist], [L.wristY + 0.05 * k, a.wrist * 1.12], [L.elbowY - 0.07 * k, a.fore], [L.elbowY - 0.01 * k, a.elbow * 1.05],
      [L.elbowY + 0.03 * k, a.elbow], [L.elbowY + 0.13 * k, a.bicep], [top - 0.07 * k, a.bicep * 1.02], [top - 0.02 * k, a.delt], [top + 0.02 * k, a.delt],
    ]);
    return (y, th) => {
      let r = R(y);
      // wrist / forearm flattened front-back (palm faces the thigh in rest pose)
      const flat = smooth(L.elbowY - 0.05 * k, L.wristY, y);
      r *= 1 - 0.22 * flat * Math.abs(Math.sin(th));
      r += (a.bicepPeak ?? 0.012) * gauss(y, L.elbowY + 0.1 * k, 0.055 * k) * agauss(th, 0.15, 0.7);
      r += (a.tricepPeak ?? 0.01) * gauss(y, L.elbowY + 0.15 * k, 0.07 * k) * agauss(th, Math.PI - 0.3, 0.8);
      r += (a.foreBulge ?? 0.008) * gauss(y, L.elbowY - 0.06 * k, 0.05 * k) * agauss(th, 0.9, 0.9);
      r += (a.deltPeak ?? 0.008) * gauss(y, top - 0.03 * k, 0.05 * k) * agauss(th, Math.PI / 2, 0.9);
      return r;
    };
  }

  /** Default leg radius from spec { hip, thigh, knee, calf, ankle }. */
  legRadius(g) {
    const L = this.L, k = this.k;
    const R = curve([
      [L.ankleY - 0.02 * k, g.ankle], [L.ankleY + 0.06 * k, g.ankle * 1.1], [L.kneeY - 0.24 * k, g.calf * 0.78], [L.kneeY - 0.1 * k, g.calf],
      [L.kneeY - 0.02 * k, g.knee * 1.04], [L.kneeY + 0.04 * k, g.knee], [L.kneeY + 0.16 * k, g.thigh * 0.9], [L.hipY - 0.12 * k, g.thigh], [L.hipY, g.hip],
    ]);
    return (y, th) => {
      let r = R(y);
      r += (g.quad ?? 0.01) * gauss(y, L.kneeY + 0.2 * k, 0.09 * k) * agauss(th, 0.35, 0.8);
      r += (g.vmo ?? 0.006) * gauss(y, L.kneeY + 0.07 * k, 0.04 * k) * agauss(th, -0.9, 0.5);
      r += (g.calfPeak ?? 0.01) * gauss(y, L.kneeY - 0.1 * k, 0.07 * k) * agauss(th, Math.PI + 0.35, 0.75);
      r -= 0.18 * r * smooth(L.kneeY - 0.15 * k, L.ankleY + 0.02 * k, y) * Math.abs(Math.sin(th)) * 0.4;
      // inner thighs flatten where they would press together
      r *= 1 - (g.inner ?? 0.14) * Math.max(0, -Math.sin(th)) * smooth(L.kneeY, L.hipY - 0.05 * k, y);
      return r;
    };
  }

  /* ------------------------------------------------------------------ neck */
  neckSurface({ r0, r1, rTop, rows = 10, cols = 20, inflate = 0, yBot = null, yTop = null }) {
    const L = this.L, k = this.k;
    const y0 = yBot ?? L.clavY - 0.05 * k, y1 = yTop ?? L.headY + 0.075 * k;
    const R = curve([[y0, r0], [L.neckY + 0.02 * k, r1], [y1, rTop]]);
    const Zc = curve([[y0, L.neckZ - 0.005 * k], [L.neckY, L.neckZ], [y1, L.headZ - 0.012 * k]]);
    return grid(rows, cols, (u, y) => {
      const th = u * TAU - Math.PI;
      const r = R(y) + inflate;
      // wider side-to-side at the base (sternocleidomastoid / trap blend), throat slightly flatter
      const rx = r * (1 + 0.18 * smooth(L.neckY + 0.03 * k, y0, y));
      const rz = r * (0.92 - 0.05 * Math.max(0, Math.cos(th)));
      return [Math.sin(th) * rx, y, Zc(y) + Math.cos(th) * rz];
    }, { wrapU: true, vs: stations(y0, y1, rows) });
  }

  /* ------------------------------------------------------------------ hands */
  /**
   * A chunky stylised hand (palm + 4 fingers + thumb), curled by `curl` (0 open .. 1 fist). Returns surfaces in
   * rig space at the wrist of `side`. Palm faces the body (-X for the left hand), thumb forward (+Z).
   */
  hand(side, { scale = 1.1, curl = 0.85, fingerR = 0.0095, palmW = 0.042, palmT = 0.019, palmL = 0.088 } = {}) {
    const L = this.L, k = this.k * scale;
    const cx = side * L.shX, cy = L.wristY;
    const out = [];
    // palm: rounded box loft from the wrist down to the knuckles (x thickness, z width)
    const pl = palmL * k, pw = palmW * k, pt = palmT * k;
    out.push(grid(this.lr(10), this.lr(18), (u, v) => {
      const th = u * TAU - Math.PI;
      const y = cy + 0.006 * k - v * pl;
      const w = pw * (0.78 + 0.22 * smooth(0, 0.45, v)) * capR(v, 1, 0.08, 0.16);
      const t = pt * (1.0 - 0.15 * v) * capR(v, 1, 0.08, 0.16);
      const sx = spow(Math.sin(th), 0.55), cz = spow(Math.cos(th), 0.45);
      return [cx + side * (sx * t - 0.002 * k), y, cz * w + 0.004 * k];
    }, { wrapU: true }));
    // fingers: index (front, +z) -> pinky (back)
    const fz = [0.028, 0.01, -0.008, -0.025], fl = [0.95, 1.0, 0.95, 0.78], fr = [1.0, 1.02, 0.96, 0.84];
    for (let f = 0; f < 4; f++) {
      const len = 0.046 * k * fl[f];
      const z0 = fz[f] * k, y0 = cy - pl + 0.012 * k;
      const c1 = curl * 1.35, c2 = curl * 1.75, c3 = curl * 1.3;
      // phalanx chain in the (y, -x) plane (curling towards the palm = -X*side)
      const p0 = [0, 0], a1 = c1, p1 = [p0[0] + Math.sin(a1) * len * 0.5, p0[1] - Math.cos(a1) * len * 0.5];
      const a2 = c1 + c2 * 0.6, p2 = [p1[0] + Math.sin(a2) * len * 0.34, p1[1] - Math.cos(a2) * len * 0.34];
      const a3 = c1 + c2 * 0.6 + c3 * 0.55, p3 = [p2[0] + Math.sin(a3) * len * 0.28, p2[1] - Math.cos(a3) * len * 0.28];
      const pts = [p0, p1, p2, p3].map(([ix, iy]) => [cx - side * ix + side * 0.002 * k, y0 + iy, z0 + 0.004 * k]);
      const path = splinePath(pts);
      const r0 = fingerR * k * fr[f];
      out.push(sweep(this.lr(12), this.lr(10), path, (u, v) => {
        const base = r0 * (1 - 0.18 * v) * capR(v, 1, 0.07, 0.12);
        return base * (1 + 0.08 * gauss(v, 0.36, 0.06) + 0.06 * gauss(v, 0.7, 0.05));
      }, { up0: [side, 0, 0] }));
    }
    // thumb: from the palm's inner-front edge, wrapping over the curled index/middle fingers
    const tb = [cx - side * 0.012 * k, cy - 0.022 * k, 0.03 * k];
    const tc = curl;
    const tpts = [tb, [tb[0] - side * 0.01 * k, tb[1] - 0.03 * k, tb[2] + 0.018 * k],
      [tb[0] - side * (0.014 + 0.012 * tc) * k, tb[1] - (0.055 + 0.01 * tc) * k, tb[2] + (0.012 - 0.01 * tc) * k],
      [tb[0] - side * (0.016 + 0.02 * tc) * k, tb[1] - (0.07 + 0.008 * tc) * k, tb[2] - (0.002 + 0.02 * tc) * k]];
    out.push(sweep(this.lr(12), this.lr(10), splinePath(tpts), (u, v) => fingerR * k * 1.2 * (1 - 0.15 * v) * capR(v, 1, 0.06, 0.12) * (1 + 0.15 * gauss(v, 0.15, 0.12)), { up0: [side, 0, 0] }));
    return out;
  }

  /* ------------------------------------------------------------------ shoes */
  /**
   * Shoe loft along +Z (heel -> toe). opts: len, width, height (toe box), collar (ankle collar height), toeUp,
   * pointy (0..1, loafers), sole (thickness), boot (shaft height above the ankle). Returns a closed surface.
   */
  shoe(side, o = {}) {
    const L = this.L, k = this.k;
    const len = (o.len ?? 0.3) * k, wid = (o.width ?? 0.05) * k, hToe = (o.height ?? 0.06) * k, collar = (o.collar ?? 0.11) * k;
    const pointy = o.pointy ?? 0, z0 = -(o.heel ?? 0.065) * k, cx = side * L.hipX;
    const boot = (o.boot ?? 0) * k;
    const rows = this.lr(24), cols = this.lr(22);
    const topH = curve([[0, collar + boot], [0.28, collar + boot], [0.48, hToe + 0.022 * k], [0.78, hToe], [1, hToe * 0.65]]);
    const halfW = curve([[0, wid * 0.72], [0.25, wid * 0.82], [0.62, wid * (1.02 - 0.12 * pointy)], [0.84, wid * (0.92 - 0.25 * pointy)], [1, wid * (0.6 - 0.45 * pointy)]]);
    const cen = curve([[0, 0], [0.6, 0.004], [1, 0.012 - 0.02 * pointy]]); // toes drift slightly inward
    return grid(rows, cols, (u, v) => {
      const th = u * TAU - Math.PI;
      const zz = z0 + v * len;
      const endR = capR(v, 1, 0.09, 0.14 + 0.2 * pointy);
      const w = halfW(v) * Math.max(endR, 0.0001);
      const h = topH(v) * (0.35 + 0.65 * Math.max(endR, 0.0001));
      const s = Math.sin(th), c = Math.cos(th);
      // flat-bottomed superellipse cross-section (sole at y=0)
      const yy = c < 0 ? (1 + spow(c, 0.35)) * 0.12 * h : (0.12 + 0.88 * spow(c, 0.8)) * h;
      const x = spow(s, 0.6) * w * (c < 0 ? 1.02 : 1 - 0.18 * c * c);
      return [cx + side * (x + cen(v) * k * 0), Math.max(0.0, yy) + (endR < 0.001 ? 0.02 * k : 0), zz];
    }, { wrapU: true });
  }
}
