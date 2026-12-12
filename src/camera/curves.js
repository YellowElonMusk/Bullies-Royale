// Bullies Royale — camera math: easing, centripetal Catmull-Rom paths with arc-length tables, baked time
// channels and critically damped springs.
//
// No THREE dependency (plain numbers + Float64Array) so the same code runs in the browser and in the node self-test
// (src/camera/selftest.mjs). Everything that allocates happens at build time; every *sample* function writes into
// caller-owned storage and is allocation-free.

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
/** Quintic smootherstep on [0,1]: zero 1st and 2nd derivative at both ends (C2 blends, no acceleration spikes). */
export const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
export const smootherstep = (a, b, x) => smoother((x - a) / (b - a));
export function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

// ---------------------------------------------------------------------------------------------------------------
// Centripetal Catmull-Rom (alpha = 0.5, Barry–Goldman pyramid). Centripetal parametrisation never forms cusps or
// self-intersections inside a segment, which matters for a camera: a cusp is a stop-and-reverse = a visible pop.
// ---------------------------------------------------------------------------------------------------------------
function knot(ti, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  return ti + Math.max(1e-4, Math.pow(dx * dx + dy * dy + dz * dz, 0.25)); // |b-a|^0.5
}
/** Point on the centripetal CR segment p1->p2 at u in [0,1]; writes into out (array-like, 3). */
export function centripetalCR(p0, p1, p2, p3, u, out) {
  const t0 = 0, t1 = knot(t0, p0, p1), t2 = knot(t1, p1, p2), t3 = knot(t2, p2, p3);
  const t = t1 + (t2 - t1) * u;
  for (let k = 0; k < 3; k++) {
    const a1 = ((t1 - t) * p0[k] + (t - t0) * p1[k]) / (t1 - t0);
    const a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1);
    const a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
    const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
    out[k] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
  }
  return out;
}

/** Uniform Catmull-Rom between samples b and c (C1, passes through samples) for scalar channels. */
function cr1(a, b, c, d, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u3);
}

/**
 * A strided table of uniformly spaced samples (arc length or time) with C1 cubic interpolation.
 * data: Float64Array(n * stride); x0 = abscissa of sample 0; dx = spacing.
 */
export class Table {
  constructor(n, stride, x0, dx) {
    this.n = n; this.stride = stride; this.x0 = x0; this.dx = dx;
    this.data = new Float64Array(n * stride);
    this.end = x0 + (n - 1) * dx;
  }
  /** Interpolated channels [c, c+count) at abscissa x (clamped) into out[o..]. */
  sample(x, out, c = 0, count = this.stride, o = 0) {
    const { n, stride, data } = this;
    let f = (x - this.x0) / this.dx;
    if (!(f > 0)) f = 0; // also catches NaN
    if (f > n - 1) f = n - 1;
    let i = Math.floor(f);
    if (i > n - 2) i = n - 2;
    const u = f - i;
    const ib = i * stride, ic = (i + 1) * stride;
    // beyond the ends the neighbour is extrapolated linearly (a duplicated end sample would kink the curve's
    // second derivative inside the first/last interval: a visible jolt when a move comes to rest there)
    const lo = i > 0, hi = i + 2 <= n - 1;
    const ia = (i - 1) * stride, id = (i + 2) * stride;
    for (let k = 0; k < count; k++) {
      const ch = c + k, vb = data[ib + ch], vc = data[ic + ch];
      out[o + k] = cr1(lo ? data[ia + ch] : 2 * vb - vc, vb, vc, hi ? data[id + ch] : 2 * vc - vb, u);
    }
    return out;
  }
  /** Gaussian-smooth channels [c, c+count) in place (sigma in abscissa units). Ends are odd-reflected so the
   *  endpoints and their tangents survive (a plain clamp would bend the path toward its ends). */
  smooth(sigma, c = 0, count = this.stride, pinEnds = true) {
    const s = sigma / this.dx;
    if (!(s > 0.25)) return this;
    const { n, stride, data } = this;
    const r = Math.ceil(s * 3);
    const w = new Float64Array(r + 1);
    let wsum = 0;
    for (let k = 0; k <= r; k++) { w[k] = Math.exp(-0.5 * (k / s) * (k / s)); wsum += k ? 2 * w[k] : w[k]; }
    const tmp = new Float64Array(n);
    for (let ch = c; ch < c + count; ch++) {
      const v0 = data[ch], vn = data[(n - 1) * stride + ch];
      const at = (j) => {
        if (j < 0) return pinEnds ? 2 * v0 - data[-j * stride + ch] : data[-j * stride + ch];
        if (j > n - 1) { const m = 2 * (n - 1) - j; return pinEnds ? 2 * vn - data[m * stride + ch] : data[m * stride + ch]; }
        return data[j * stride + ch];
      };
      for (let i = 0; i < n; i++) {
        let acc = w[0] * data[i * stride + ch];
        for (let k = 1; k <= r; k++) acc += w[k] * (at(i - k) + at(i + k));
        tmp[i] = acc / wsum;
      }
      for (let i = 0; i < n; i++) data[i * stride + ch] = tmp[i];
    }
    return this;
  }
}

/**
 * Bake a 3D path through control points: centripetal Catmull-Rom → dense polyline → uniform arc-length resample
 * (spacing `step` m) → optional Gaussian smoothing (sigma metres, end-pinned) → resample again so the table's
 * abscissa is true arc length. The smoothing turns the C1 spline into an effectively C2 curve, so a camera moving
 * along it at speed has continuous acceleration (no bank / pan kinks at control points).
 * Returns { table: Table(stride 3, abscissa = arc length), length }.
 */
export function bakePath(points, { step = 1, sigma = 0, sub = 96 } = {}) {
  const P = points.map((p) => [p[0], p[1], p[2]]);
  const n = P.length;
  const ext = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
  const pts = [ext(P[0], P[1]), ...P, ext(P[n - 1], P[n - 2])];
  const dense = [];
  const q = [0, 0, 0];
  for (let i = 1; i < pts.length - 2; i++) {
    for (let k = 0; k < sub; k++) {
      centripetalCR(pts[i - 1], pts[i], pts[i + 1], pts[i + 2], k / sub, q);
      dense.push(q[0], q[1], q[2]);
    }
  }
  dense.push(P[n - 1][0], P[n - 1][1], P[n - 1][2]);
  let table = resample(dense, step);
  if (sigma > 0) {
    table.smooth(sigma, 0, 3, true);
    table = resample(table.data, step);
  }
  return { table, length: table.end };
}

/** Resample a flat xyz polyline to uniform arc-length spacing (linear between dense points). */
function resample(flat, step) {
  const m = flat.length / 3;
  const cum = new Float64Array(m);
  for (let i = 1; i < m; i++) {
    const dx = flat[i * 3] - flat[i * 3 - 3], dy = flat[i * 3 + 1] - flat[i * 3 - 2], dz = flat[i * 3 + 2] - flat[i * 3 - 1];
    cum[i] = cum[i - 1] + Math.hypot(dx, dy, dz);
  }
  const L = cum[m - 1];
  const count = Math.max(2, Math.ceil(L / step) + 1);
  const dx = L / (count - 1);
  const t = new Table(count, 3, 0, dx);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = i * dx;
    while (j < m - 2 && cum[j + 1] < s) j++;
    const seg = cum[j + 1] - cum[j];
    const u = seg > 1e-9 ? clamp((s - cum[j]) / seg, 0, 1) : 0;
    for (let k = 0; k < 3; k++) t.data[i * 3 + k] = flat[j * 3 + k] + (flat[(j + 1) * 3 + k] - flat[j * 3 + k]) * u;
  }
  return t;
}

// ---------------------------------------------------------------------------------------------------------------
// Critically damped spring (exact solution for a target held constant over dt). Never overshoots a fixed target,
// frame-rate independent, and dt = 0 leaves the state untouched.
// state: Float64Array/array [x, v]; for vectors use springVec with separate pos/vel arrays.
// ---------------------------------------------------------------------------------------------------------------
export function springScalar(st, target, omega, dt) {
  const e = Math.exp(-omega * dt);
  const d = st[0] - target;
  const tmp = (st[1] + omega * d) * dt;
  st[0] = target + (d + tmp) * e;
  st[1] = (st[1] - omega * tmp) * e;
  return st[0];
}
/** Vector3-like spring: x, v are objects with x/y/z (THREE.Vector3), target likewise. */
export function springVec(x, v, target, omega, dt) {
  const e = Math.exp(-omega * dt);
  const dx = x.x - target.x, dy = x.y - target.y, dz = x.z - target.z;
  const tx = (v.x + omega * dx) * dt, ty = (v.y + omega * dy) * dt, tz = (v.z + omega * dz) * dt;
  x.x = target.x + (dx + tx) * e; x.y = target.y + (dy + ty) * e; x.z = target.z + (dz + tz) * e;
  v.x = (v.x - omega * tx) * e; v.y = (v.y - omega * ty) * e; v.z = (v.z - omega * tz) * e;
}

/**
 * Time warp for "skip": maps real time u in [0, D] to cinematic time offset in [0, span] with slope 1 at both ends
 * (cubic Hermite), so the move leaves at the current speed, rushes the remaining path, and arrives at normal speed.
 * Monotonic whenever span >= D / 3 (the director only warps when span >> D).
 */
export function warpHermite(u, D, span) {
  const x = clamp(u / D, 0, 1), x2 = x * x, x3 = x2 * x;
  return (x3 - 2 * x2 + x) * D + (-2 * x3 + 3 * x2) * span + (x3 - x2) * D;
}
