// Bullies Royale — animation math helpers (owned by the Animation builder).
// Pure functions + allocation-free springs. Everything here is deterministic and dt-driven (dt = 0 is a no-op).

export const PI = Math.PI;
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const saturate = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a, b, x) => { const t = saturate((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Wrap an angle to (-PI, PI]. */
export function wrap(a) {
  a = (a + PI) % TAU;
  if (a < 0) a += TAU;
  return a - PI;
}

/**
 * Easing curves (u in 0..1 -> 0..1). Each keyframe names the curve used to arrive at it from the previous key.
 * 'snap' is the strike curve (fast out of the wind-up, long settle); 'back' overshoots (follow-through / bounce);
 * 'hold' keeps the previous key until the next one (a pose cut, used sparingly for hit-stops).
 */
export const EASE = {
  lin: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  io: (u) => u * u * (3 - 2 * u),
  in3: (u) => u * u * u,
  out3: (u) => 1 - (1 - u) * (1 - u) * (1 - u),
  io3: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  snap: (u) => 1 - Math.pow(1 - u, 4),
  back: (u) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); },
  bounce: (u) => { // gravity drop with one small bounce at the end (slams)
    if (u < 0.78) { const x = u / 0.78; return x * x; }
    const x = (u - 0.78) / 0.22; return 1 - 0.06 * Math.sin(x * PI);
  },
  hold: (u) => (u < 1 ? 0 : 1),
};

/**
 * Critically damped spring toward `target` (Unity-style SmoothDamp). `s` = { x, v } is mutated.
 * smoothTime ~ time to (mostly) arrive. Exact for dt = 0 (nothing changes).
 */
export function damp(s, target, smoothTime, dt) {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = s.x - target;
  const temp = (s.v + omega * change) * dt;
  s.v = (s.v - omega * temp) * e;
  s.x = target + (change + temp) * e;
  return s.x;
}

/** Same as damp() for a THREE.Vector3 value with a Vector3 velocity. */
export function damp3(x, v, target, smoothTime, dt) {
  const omega = 2 / Math.max(1e-4, smoothTime);
  const k = omega * dt;
  const e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
  let change = x.x - target.x, temp = (v.x + omega * change) * dt;
  v.x = (v.x - omega * temp) * e; x.x = target.x + (change + temp) * e;
  change = x.y - target.y; temp = (v.y + omega * change) * dt;
  v.y = (v.y - omega * temp) * e; x.y = target.y + (change + temp) * e;
  change = x.z - target.z; temp = (v.z + omega * change) * dt;
  v.z = (v.z - omega * temp) * e; x.z = target.z + (change + temp) * e;
}

/** Frame-rate independent exponential approach (rate in 1/s). */
export const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Angle version of approach() that takes the short way round. */
export const approachAngle = (cur, target, rate, dt) => cur + wrap(target - cur) * (1 - Math.exp(-rate * dt));

/** Cheap deterministic hash noise in [-1, 1] (smooth 1D value noise) for idle variation. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { const s = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
