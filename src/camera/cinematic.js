// Bullies Royale — the opening cinematic (drone flythrough + approach), baked once at load into a 120 Hz table.
//
//   0 → TIMELINE.droneEnd      FPV/cinema drone down the hell avenue along DRONE_CORRIDOR: gentle S-weave inside the
//                              corridor, banking into the turns, slow altitude undulation, look-ahead that glances at
//                              a giant hologram and at the eclipse corona behind the tower.
//   droneEnd → approachEnd     rise toward the tower, climb its −Z facade (z < −45 at all times), crest the crown,
//                              glide over the parapet and swoop down to the ringside hero position.
//
// Because the whole move is a pure function of the cinematic clock tc, fast-forward (?time=), dt = 0 and the
// skip time-warp are trivially consistent. Per-frame sampling is a table lookup (allocation-free).
//
// Pipeline: centripetal Catmull-Rom through hand-placed control points → arc-length table (Gaussian smoothed so the
// curvature is continuous) → speed profile v(t) built from C2 smootherstep segments and integrated to s(t) → baked
// channels: position, look direction (look-ahead + glances, smoothed in time), banking roll (from lateral
// acceleration, smoothed), lens FOV.
import { clamp, lerp, smoother, smootherstep, Table, bakePath } from './curves.js';

export const CH = { PX: 0, DX: 3, BX: 6, ROLL: 9, FOV: 10, SPEED: 11, STRIDE: 12 };
const HZ = 120;

/**
 * @param layout  config module
 * @param opts    { endPos:[x,y,z], endLook:[x,y,z], sunDir:[x,y,z], landmarks:{ holo:[x,y,z] } }
 */
export function bakeCinematic(layout, opts = {}) {
  const { ROOF_Y, MAT_Y, TIMELINE } = layout;
  const T0 = 0, TD = TIMELINE.droneEnd, TE = TIMELINE.approachEnd;
  const TA = (f) => TD + (TE - TD) * f; // approach-relative time
  const end = opts.endPos || [-3.2, MAT_Y + 1.25, -7.4];
  const sun = opts.sunDir || [0.24, 0.154, 0.96];
  const holo = (opts.landmarks && opts.landmarks.holo) || [58, 118, -1020];

  // ---- the path ------------------------------------------------------------------------------------------------
  // x weave stays within ±13 m (corridor radius 38); y follows the corridor's rise but a little lower in the
  // canyon so the walls fill the frame (avenue refs: buildings >= 75 % of frame, sky only a wedge).
  const P = [
    [-6, 44, -1645],
    [9, 50, -1395],
    [13, 57, -1150],
    [-7, 68, -895],
    [-12, 86, -655],
    [1, 109, -455],
    [5, 136, -320],
    [3, 166, -222],
    [1, 198, -156],
    [0, 230, -110],    // closing on the tower, still rising
    [0, 258, -82],
    [0, 284, -66],     // climbing the −Z facade (facade never in front of z = −45)
    [0, 304, -57],
    [-0.4, 316, -45],  // crest: 16 m above the deck before crossing the crown line
    [-1.4, 316.5, -32],
    [-2.6, 312.5, -22],// over the parapet
    [-3.4, 307, -14],
    [end[0], end[1], end[2]],
  ];
  const { table: path, length: L } = bakePath(P, { step: 1, sigma: 6 });

  // ---- speed profile (C2): plateaus joined by smootherstep -----------------------------------------------------
  const VK = [[T0, 0.7], [4.2, 1.0], [10.5, 1.0], [TD, 0.55], [TA(0.47), 0.42], [TA(0.73), 0.26], [TE, 0.0]];
  const vShape = (t) => {
    if (t <= VK[0][0]) return VK[0][1];
    for (let i = 0; i < VK.length - 1; i++) {
      const [ta, va] = VK[i], [tb, vb] = VK[i + 1];
      if (t <= tb) return lerp(va, vb, smoother((t - ta) / (tb - ta)));
    }
    return VK[VK.length - 1][1];
  };
  const N = Math.round((TE - T0) * HZ) + 1, dt = 1 / HZ, SUB = 16;
  const S = new Float64Array(N);
  for (let i = 1; i < N; i++) {
    let acc = 0; // midpoint rule inside each sample interval
    for (let k = 0; k < SUB; k++) acc += vShape(T0 + (i - 1 + (k + 0.5) / SUB) * dt);
    S[i] = S[i - 1] + acc * dt / SUB;
  }
  const scale = L / S[N - 1];

  const tab = new Table(N, CH.STRIDE, T0, dt);
  const D = tab.data, st = CH.STRIDE;
  const p = [0, 0, 0], q = [0, 0, 0];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
  const nlerp = (a, b, w) => { a[0] = lerp(a[0], b[0], w); a[1] = lerp(a[1], b[1], w); a[2] = lerp(a[2], b[2], w); return norm(a); };
  const win = (t, a, b, c, d) => smootherstep(a, b, t) * (1 - smootherstep(c, d, t)); // rise a→b, fall c→d

  for (let i = 0; i < N; i++) {
    const t = T0 + i * dt, s = S[i] * scale, v = vShape(t) * scale;
    path.sample(s, p);
    // buttery altitude undulation (a real drone holding altitude in moving air), fading before the climb
    p[1] += 1.6 * Math.sin((t / 5.8) * Math.PI * 2 + 0.6) * (1 - smootherstep(11.5, 15.0, t));
    D[i * st] = p[0]; D[i * st + 1] = p[1]; D[i * st + 2] = p[2];

    // base look: a point ahead on the path (look-ahead grows with speed), pitched down early so the lava street
    // (the brightest band of the frame in the avenue refs) is in shot
    path.sample(Math.min(L, s + clamp(v * 1.5, 22, 150)), q);
    const base = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
    const pitchDown = 0.1 * (1 - smootherstep(3.0, 7.5, t));
    base[1] -= pitchDown; norm(base);
    D[i * st + CH.BX] = base[0]; D[i * st + CH.BX + 1] = base[1]; D[i * st + CH.BX + 2] = base[2];

    const d = [base[0], base[1], base[2]];
    // glance 1: a big hologram on the right wall of the canyon
    nlerp(d, norm([holo[0] - p[0], holo[1] - p[1], holo[2] - p[2]]), 0.5 * win(t, 3.4, 5.0, 6.4, 8.0));
    // glance 2: the hell-sun corona burning behind the tower (and the tower's silhouette against it)
    nlerp(d, norm([sun[0], sun[1], sun[2]]), 0.6 * win(t, 9.6, 11.2, 12.6, 14.2));
    // the tower crown pulls the eye as it fills the frame
    nlerp(d, norm([0 - p[0], ROOF_Y + 4 - p[1], -12 - p[2]]), win(t, 13.2, 15.4, TA(0.2), TA(0.36)));
    // climbing: look up the facade at the crown and the mast/eclipse above it
    nlerp(d, norm([0 - p[0], Math.min(p[1] + 46, ROOF_Y + 26) - p[1], -24 - p[2]]), win(t, TA(0.2), TA(0.36), TA(0.52), TA(0.66)));
    // crest: tip over and find the ring
    nlerp(d, norm([0 - p[0], MAT_Y + 1.1 - p[1], 0 - p[2]]), smootherstep(TA(0.52), TA(0.72), t));
    D[i * st + CH.DX] = d[0]; D[i * st + CH.DX + 1] = d[1]; D[i * st + CH.DX + 2] = d[2];

    // lens: wide in the canyon for speed, tightening on the climb toward the ringside lens
    D[i * st + CH.FOV] = lerp(lerp(lerp(55, 51, smootherstep(5, 14, t)), 46, smootherstep(TD - 1, TA(0.5), t)), 40, smootherstep(TA(0.5), TE, t));
    D[i * st + CH.SPEED] = v;
  }
  tab.smooth(0.22, CH.DX, 3, true);
  for (let i = 0; i < N; i++) { const o = i * st + CH.DX; const l = Math.hypot(D[o], D[o + 1], D[o + 2]) || 1; D[o] /= l; D[o + 1] /= l; D[o + 2] /= l; }

  // banking: roll into the turn from the lateral acceleration (coordinated turn), heavily scaled down and capped
  for (let i = 0; i < N; i++) {
    const a = Math.max(1, i - 1), b = Math.min(N - 2, i + 1) ;
    const j = clamp(i, a, b);
    const ax = (D[(j + 1) * st] - 2 * D[j * st] + D[(j - 1) * st]) / (dt * dt);
    const az = (D[(j + 1) * st + 2] - 2 * D[j * st + 2] + D[(j - 1) * st + 2]) / (dt * dt);
    // right vector of the view (dir x up), horizontal
    const dx = D[i * st + CH.DX], dz = D[i * st + CH.DX + 2];
    const rl = Math.hypot(dz, dx) || 1;
    const rx = -dz / rl, rz = dx / rl;
    const aLat = ax * rx + az * rz;
    const t = T0 + i * dt;
    D[i * st + CH.ROLL] = -clamp(Math.atan(aLat / 9.81) * 0.3, -0.12, 0.12) * (1 - smootherstep(15.0, 17.5, t));
  }
  tab.smooth(0.35, CH.ROLL, 1, false);

  return {
    table: tab, path, length: L, T0, TD, TE,
    /** Sample all channels at cinematic time tc into out (Float64Array(STRIDE)). */
    sample(tc, out) { return tab.sample(tc, out, 0, CH.STRIDE, 0); },
  };
}
