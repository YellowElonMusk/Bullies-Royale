// Bullies Royale — the opening cinematic (drone flythrough + approach), baked once at load into a 120 Hz table.
//
//   0 → TIMELINE.droneEnd      FPV/cinema drone down the hell avenue along DRONE_CORRIDOR: a gentle S-weave inside
//                              the corridor under the floating holograms, banking into the turns (≤ 4°), slow
//                              altitude undulation, a look-ahead that glances up at the PROMO hologram and at the
//                              eclipse corona burning behind the tower.
//   droneEnd → approachEnd     rise toward the tower, climb its −Z face past the BULLIES ROYALE crown sign (always
//                              in front of z = −45), crest the crown slowly, glide over the parapet, under the −Z
//                              truss beam, and settle on the ringside hero position.
//
// The whole move is a pure function of the cinematic clock tc, so fast-forward (?time=), dt = 0 and the skip
// time-warp are trivially consistent. Per-frame sampling is a table lookup (allocation-free).
//
// Pipeline: centripetal Catmull-Rom through the control points → arc-length table, Gaussian-smoothed so curvature
// is continuous → speed keys at control points joined by quintic smootherstep (C2 speed, so no acceleration steps),
// integrated to s(t) and fitted to the timeline → baked channels: position, look direction (look-ahead + glances,
// smoothed in time), banking roll (from lateral acceleration, smoothed, capped), lens FOV.
import { clamp, lerp, smoother, smootherstep, Table, bakePath } from './curves.js';

export const CH = { PX: 0, DX: 3, BX: 6, ROLL: 9, FOV: 10, SPEED: 11, STRIDE: 12 };
const HZ = 120;
const BANK_MAX = 0.07; // rad (4°): gentle; a drone gimbal keeps most of the horizon

/**
 * @param layout  config module
 * @param opts    { endPos:[x,y,z], sunDir:[x,y,z] }
 */
export function bakeCinematic(layout, opts = {}) {
  const { ROOF_Y, MAT_Y, TIMELINE } = layout;
  const TD = TIMELINE.droneEnd, TE = TIMELINE.approachEnd;
  const end = opts.endPos || [-3.1, MAT_Y + 1.25, -7.3];
  const sun = opts.sunDir || [0.24, 0.154, 0.96];
  // landmarks (world/city/layout.js floating holograms, world/arena/tower.js crown sign)
  const HOLO_NOODLE = [0, 205, -1240], HOLO_PROMO = [0, 196, -820];
  const SIGN = [0, 277, -26.4];

  // ---- the path: [x, y, z, speed key (m/s, relative; optional)] ------------------------------------------------
  // x weave within ±13 m of the corridor axis (radius 38); y a little under the corridor in the canyon so the walls
  // fill the frame (avenue refs: buildings >= 75 % of the frame, the sky only a wedge).
  const P = [
    [-6, 44, -1645, 74],
    [9, 50, -1395],
    [13, 57, -1150, 95],
    [-7, 68, -895],
    [-12, 86, -655],
    [1, 109, -455],
    [5, 136, -320, 92],
    [3, 166, -222],
    [1, 196, -156, 60, 'droneEnd'], // end of the drone phase (inside the corridor)
    // facade climb: the slope steepens evenly 30° -> 40° -> 48° -> 57° -> 66° (constant-ish curvature: at ~50 m/s
    // a bend concentrated at one control point read as a jolt)
    [0, 222, -110],
    [0, 241.3, -87],
    [0, 262.1, -68.3],     // the crown sign fills the frame (no speed key: one long even deceleration into the crest)
    [0, 283.9, -54.1],
    [0, 300.4, -46.8],
    [-0.4, 308.6, -40.6, 15], // crest, slow: the climb rolls over into a glide ~8 m above the parapet
    [-1.1, 311.0, -31.5],
    [-1.9, 310.0, -22.0, 17], // over the parapet (deck edge z = −23)
    [-2.6, 306.6, -14.6],     // under the −Z truss beam (bottom ≈ ROOF_Y + 13.4), over the camera riser
    [end[0], end[1], end[2], 0],
  ];
  const { table: path, length: L } = bakePath(P, { step: 0.5, sigma: 4 });

  // arc length of each control point = nearest table sample
  const sAt = (p) => {
    let best = Infinity, bi = 0;
    const d = path.data;
    for (let i = 0; i < path.n; i++) {
      const dx = d[i * 3] - p[0], dy = d[i * 3 + 1] - p[1], dz = d[i * 3 + 2] - p[2];
      const e = dx * dx + dy * dy + dz * dz;
      if (e < best) { best = e; bi = i; }
    }
    return bi * path.dx;
  };
  // Speed keys → segment durations: a smootherstep between keys covers Δs = T (va + vb) / 2. The keys are fitted in
  // two parts so the timeline lands exactly: the avenue (keys up to the 'drone end' key) on TIMELINE.droneEnd and
  // the approach on TIMELINE.approachEnd. The shared key's speed comes from the approach fit; the avenue keys are
  // scaled around it (bisection), so the speed curve stays continuous.
  const keys = P.map((p, i) => [i, p[3], p[4]]).filter(([, v]) => v !== undefined)
    .map(([i, v, tag]) => ({ s: i === P.length - 1 ? L : i === 0 ? 0 : sAt(P[i]), v, tag }));
  const jd = keys.findIndex((k) => k.tag === 'droneEnd');
  const segT = (a, b) => (2 * (b.s - a.s)) / (a.v + b.v);
  let Ta = 0;
  for (let k = jd; k < keys.length - 1; k++) Ta += segT(keys[k], keys[k + 1]);
  const fa = Ta / (TE - TD);
  for (let k = jd; k < keys.length; k++) keys[k].v *= fa;
  const v0 = keys.slice(0, jd).map((k) => k.v);
  const avenueT = (f) => { let T = 0; for (let k = 0; k < jd; k++) T += (2 * (keys[k + 1].s - keys[k].s)) / (v0[k] * f + (k + 1 === jd ? keys[jd].v : v0[k + 1] * f)); return T; };
  let lo = 0.2, hi = 5;
  for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (avenueT(m) > TD) lo = m; else hi = m; }
  for (let k = 0; k < jd; k++) keys[k].v = v0[k] * (lo + hi) / 2;
  let tk = 0;
  for (let k = 0; k < keys.length; k++) { keys[k].t = tk; if (k < keys.length - 1) tk += segT(keys[k], keys[k + 1]); }
  const vAt = (t) => {
    if (t <= 0) return keys[0].v;
    for (let k = 0; k < keys.length - 1; k++) {
      const a = keys[k], b = keys[k + 1];
      if (t <= b.t) return lerp(a.v, b.v, smoother((t - a.t) / (b.t - a.t)));
    }
    return keys[keys.length - 1].v;
  };

  const N = Math.round(TE * HZ) + 1, dt = 1 / HZ, SUB = 16;
  const S = new Float64Array(N);
  for (let i = 1; i < N; i++) {
    let acc = 0; // midpoint rule inside each sample interval
    for (let k = 0; k < SUB; k++) acc += vAt((i - 1 + (k + 0.5) / SUB) * dt);
    S[i] = S[i - 1] + (acc * dt) / SUB;
  }
  const sFix = L / S[N - 1]; // integration residual only (≈ 1.0000)

  const tab = new Table(N, CH.STRIDE, 0, dt);
  const D = tab.data, st = CH.STRIDE;
  const p = [0, 0, 0], q = [0, 0, 0];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
  const nlerp = (a, b, w) => { a[0] = lerp(a[0], b[0], w); a[1] = lerp(a[1], b[1], w); a[2] = lerp(a[2], b[2], w); return norm(a); };
  const toward = (x, y, z) => norm([x - p[0], y - p[1], z - p[2]]);
  const win = (t, a, b, c, d) => smootherstep(a, b, t) * (1 - smootherstep(c, d, t)); // rise a→b, fall c→d
  const TA = (f) => TD + (TE - TD) * f;

  for (let i = 0; i < N; i++) {
    const t = i * dt, s = S[i] * sFix, v = vAt(t);
    path.sample(s, p);
    // buttery altitude undulation (a real drone holding altitude in moving air), fading before the climb
    p[1] += 1.5 * Math.sin((t / 5.8) * Math.PI * 2 + 0.6) * (1 - smootherstep(11.5, 15.0, t));
    D[i * st] = p[0]; D[i * st + 1] = p[1]; D[i * st + 2] = p[2];

    // base look: a point ahead on the path (look-ahead grows with speed)
    path.sample(Math.min(L, s + clamp(v * 1.5, 18, 150)), q);
    const base = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
    // early on, tilt up a few degrees so the NOODLE hologram floats in the top of frame over the lava canal; then
    // settle a little below the horizon so the hot street (the brightest band in the avenue refs) stays in shot
    base[1] += 0.06 * (1 - smootherstep(2.0, 4.5, t)) - 0.05 * win(t, 4.0, 6.5, 11, 13);
    norm(base);
    D[i * st + CH.BX] = base[0]; D[i * st + CH.BX + 1] = base[1]; D[i * st + CH.BX + 2] = base[2];

    const d = [base[0], base[1], base[2]];
    // glance 1: the NOODLE hologram as it slides overhead (only while it is still well ahead)
    nlerp(d, toward(...HOLO_NOODLE), 0.22 * win(t, 0.0, 0.01, 1.4, 3.2));
    // glance 2: the PROMO hologram over the avenue
    nlerp(d, toward(...HOLO_PROMO), 0.36 * win(t, 4.4, 6.0, 7.2, 8.6));
    // glance 3: the hell-sun corona burning behind the tower (and the tower's silhouette against it)
    nlerp(d, norm([sun[0], sun[1], sun[2]]), 0.5 * win(t, 9.6, 11.2, 12.6, 14.2));
    // the crown sign pulls the eye as the tower fills the frame, and holds it while we rise toward it — framed low
    // (aim lifted over it, more as it grows: the sign rides in the bottom fifth of the frame), because the UI's title
    // card ("BULLIES ROYALE", centre of the screen until the first tap) must not sit on top of the same name
    { const sd = toward(...SIGN); sd[1] += 0.1 + 0.3 * smootherstep(15.2, 17.6, t); norm(sd); nlerp(d, sd, win(t, 13.0, 15.2, TA(0.26), TA(0.4))); }
    // rising past the sign: look up the crown at the mast and the eclipse beyond
    nlerp(d, toward(0, ROOF_Y + 34, 12), win(t, TA(0.26), TA(0.4), TA(0.5), TA(0.62)));
    // crest: tip over and find the ring
    nlerp(d, toward(0, MAT_Y + 1.1, 0), smootherstep(TA(0.5), TA(0.76), t));
    D[i * st + CH.DX] = d[0]; D[i * st + CH.DX + 1] = d[1]; D[i * st + CH.DX + 2] = d[2];

    // lens: wide in the canyon for speed, tightening over the climb toward the ringside lens
    D[i * st + CH.FOV] = lerp(lerp(lerp(56, 52, smootherstep(5, 14, t)), 47, smootherstep(TD - 1, TA(0.5), t)), 40, smootherstep(TA(0.5), TE, t));
    D[i * st + CH.SPEED] = v;
  }
  tab.smooth(0.22, CH.DX, 3, true);
  for (let i = 0; i < N; i++) { const o = i * st + CH.DX; const l = Math.hypot(D[o], D[o + 1], D[o + 2]) || 1; D[o] /= l; D[o + 1] /= l; D[o + 2] /= l; }

  // banking: roll into the turn from the lateral acceleration (coordinated turn), scaled down and capped
  for (let i = 0; i < N; i++) {
    const j = clamp(i, 1, N - 2);
    const ax = (D[(j + 1) * st] - 2 * D[j * st] + D[(j - 1) * st]) / (dt * dt);
    const az = (D[(j + 1) * st + 2] - 2 * D[j * st + 2] + D[(j - 1) * st + 2]) / (dt * dt);
    const dx = D[i * st + CH.DX], dz = D[i * st + CH.DX + 2];
    const rl = Math.hypot(dz, dx) || 1;
    const aLat = ax * (-dz / rl) + az * (dx / rl); // along the view's horizontal right vector (dir x up)
    const roll = Math.atan(aLat / 9.81) * 0.3;
    D[i * st + CH.ROLL] = -BANK_MAX * Math.tanh(roll / BANK_MAX) * (1 - smootherstep(14.5, 17.0, i * dt)); // soft cap
  }
  tab.smooth(0.4, CH.ROLL, 1, false);

  return {
    table: tab, path, length: L, keys, TD, TE,
    /** Sample all channels at cinematic time tc into out (Float64Array(STRIDE)). */
    sample(tc, out) { return tab.sample(tc, out, 0, CH.STRIDE, 0); },
  };
}
