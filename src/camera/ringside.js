// Bullies Royale — ringside camera rig: a follow-cam outside the ropes that tracks the smoothed fight focus and
// changes shot every 6–10 s through smooth blends (no cuts, no shake, ever).
//
// Shots are described in *ring coordinates* (a, q, h): azimuth a around the ring centre (atan2(x, z), 0 = +Z),
// superellipse "radius" q (a rounded square that hugs the square ring, see ringXZ) and height h above the mat.
// The rooftop around the ring has two collision-free bands for a camera:
//   INNER  q 7.45–8.45 between the apron (6.1) and the truss towers/pyro jets at the corners (±9.6 / ±8.45):
//                      safe at every azimuth (diagonal max-coordinate 6.5–7.4) — rope-level and over-the-post shots.
//   OUTER  q 13.6–16.6 outside the truss: wide shots framed through the truss towers. Kept on the −Z half
//                      (|a − π| ≤ 1.45) so it never meets the mast/spire base on +Z, and shortest-arc blends between
//                      outer shots always sweep through −Z.
// Blends interpolate (a, q, h) so moves sweep *around* the ring, never through it; a blend lasts longer the further
// it travels. Changing band crosses the truss line, which is only safe near an axis (|a − axis| ≤ 0.35, between the
// corner towers), so the planner only schedules a band change when both shots sit near the same axis during the
// blend; otherwise it stays in band.
// A smooth (softplus, no cut-offs) safety net shapes the output as a last resort (rope square, corner towers, spire,
// truss band, deck edge) — scheduled shots stay clear of it, so in practice it moves the camera by millimetres.
//
// Allocation-free per frame: shots live in three pooled objects that rotate (prev / cur / spare).
import { clamp, lerp, smoother, smootherstep, wrapAngle, springVec, springScalar } from './curves.js';
import { arenaKeepOuts } from '../world/arena/keepouts.js';

export const SHOT = { HERO_LOW: 0, HIGH_WIDE: 1, TURNBUCKLE: 2, APRON_DOLLY: 3, SLOW_ORBIT: 4, WIDE_ORBIT: 5, CRANE: 6 };
export const SHOT_NAMES = ['heroLow', 'highWide', 'turnbuckle', 'apronDolly', 'slowOrbit', 'wideOrbit', 'craneReveal'];
const OUTER = [false, true, false, false, false, true, true];
// zoom-to-fit per shot kind: target bully height as a fraction of frame height, and how strongly the lens follows it.
// A phone screen needs big fighters (refs/hero, refs/motion: wrestlers fill 40–60 % of the frame height): close shots
// fit the headline group (the pair, or the trio of a double-team move), wide shots the whole ring.
const FIT_H = [0.5, 0.3, 0.46, 0.48, 0.42, 0.33, 0.22];
const FIT_W = [0.6, 0.8, 0.5, 0.6, 0.55, 0.8, 0.8];
const DESIGN_AR = 852 / 393;

// Ring-coordinate shape. Inner band: exponent 5 (hugs the square ring). Outer band: exponent 4 (rounder corners: a
// camera rounding a corner at ~15 m feels ~half the lateral acceleration of exponent 6). The exponent blends with q
// between the bands, so the (a, q) -> (x, z) map stays smooth.
const seExp = (q) => 5 - smootherstep(9.5, 13.5, q);
/** Superellipse direction scaled to "radius" q: writes x/z offsets from the ring centre into out. */
export function ringXZ(a, q, out) {
  const s = Math.sin(a), c = Math.cos(a), p = seExp(q);
  const k = Math.pow(Math.pow(Math.abs(s), p) + Math.pow(Math.abs(c), p), -1 / p);
  out.x = s * q * k;
  out.z = c * q * k;
  return out;
}
/** Superellipse norm (|x|^5 + |z|^5)^(1/5) = q of the inner band; used by the safety net. Smooth away from 0. */
export function seNorm(x, z) {
  const ax = Math.abs(x), az = Math.abs(z), m = Math.max(ax, az);
  if (m < 1e-9) return 0;
  const u = ax / m, v = az / m;
  return m * Math.pow(u * u * u * u * u + v * v * v * v * v, 1 / 5);
}

// u - tau*(1 - e^(-u/tau)): starts at rest, reaches a constant unit rate after ~2 tau. Used for every shot drift
// so a shot never stops dead at its end (the next shot blends over a still-moving camera = no stall).
const ramp = (u, tau = 1.6) => (u <= 0 ? 0 : u - tau * (1 - Math.exp(-u / tau)));
const BLEND_MAX = 5.0; // longest blend (s); band changes and the crane take BLEND_BAND
const BLEND_BAND = 3.6;
const AXIS_TOL = 0.35; // band changes only within this azimuth of an axis (rad)
const OUTER_SPAN = 1.45; // outer shots keep |wrap(a - π)| <= this (away from the +Z mast)

/**
 * @param ctx   main ctx (THREE, layout, focus(), fighters, params)
 * @param opts  { seed, sunAz } — sunAz = azimuth of the hell-sun (atan2(x,z)); the "money" side looks toward it.
 */
export function createRingsideRig(ctx, { seed = 1337, sunAz = Math.atan2(0.25, 1), frame = null } = {}) {
  // action-safe part of the frame (fractions of width / height), kept up to date by the director from the UI layout
  const safe = frame || { w: 0.55, h: 0.64 };
  const { THREE, layout } = ctx;
  const { MAT_Y, RING, FIGHT_HALF } = layout;
  const CX = RING.center[0], CZ = RING.center[2];
  const A0 = wrapAngle(sunAz + Math.PI); // camera azimuth that looks straight at the eclipse over the ring
  // Keep-outs come from the arena (ctx.arena.keepOuts, built from the arena builders' live dimensions); the same
  // pure-data module supplies them when the arena is not loaded (?only=..., node self-test).
  const K = ctx.arena?.keepOuts || arenaKeepOuts(layout);
  const TRUSS_LOW = K.truss.camMaxH; // camera never above this (relative to the mat) while over the truss footprint
  const TRUSS_Q = K.truss.q; // truss towers at ±9.6 = q 11.03 on the diagonals, 9.6 on the axes (+ margin)
  const ROPE_Q = K.ring.ropeQ; // keep-out (q) around the ring below fighter height: apron 6.1 -> 1.1 m clear on the axes, 0.17 m on the diagonals
  const CORNERS = K.corners.map((c) => ({ x: c.x - CX, z: c.z - CZ, r: c.r, top: c.y1 - MAT_Y })); // truss tower + speakers + pyro jet
  const SPIRE = K.spire;
  const DECK_HALF = K.deck.inner;
  // tall deck props (totems, riser, water tank, HVAC): smooth radial pushes below their tops (pure insurance —
  // the scheduled shots never come near them)
  const PROPS = K.solids.filter((o) => /totem|riser|water tank|HVAC/.test(o.name)).map((o) => (o.kind === 'cyl'
    ? { x: o.x - CX, z: o.z - CZ, r: o.r, top: o.y1 - MAT_Y }
    : { x: (o.x0 + o.x1) / 2 - CX, z: (o.z0 + o.z1) / 2 - CZ, r: 0.5 * Math.hypot(o.x1 - o.x0, o.z1 - o.z0), top: o.y1 - MAT_Y }));

  const rng = layout.makeRng((seed ^ 0x5eedca3) >>> 0);
  const rr = (a, b) => a + (b - a) * rng();
  const sgn = () => (rng() < 0.5 ? -1 : 1);
  const nearestAxis = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
  /** Nearest axis an OUTER shot may use (−Z, +X, −X; never +Z where the mast stands). */
  const outerAxis = (a) => {
    let ax = nearestAxis(wrapAngle(a));
    if (Math.abs(wrapAngle(ax)) < 0.1) ax = wrapAngle(a) >= 0 ? Math.PI / 2 : -Math.PI / 2;
    return ax;
  };
  // Corner posts stand on the diagonals (top MAT_Y+1.75). A low camera must never sweep across a diagonal: the post
  // would wipe through the frame at arm's length. diagBelow = the diagonal at or just below azimuth a.
  const DIAG = Math.PI / 4, QUAD = Math.PI / 2;
  const diagBelow = (a) => Math.floor((wrapAngle(a) - DIAG) / QUAD) * QUAD + DIAG;
  /** The over-the-post shot sits just on the + side of its diagonal: the previous camera must already be there. */
  const turnbuckleOK = (pa0, pa1) => {
    const d = diagBelow(pa1);
    return wrapAngle(pa1 - d) <= 0.95 && wrapAngle(pa0 - d) >= 0 && wrapAngle(pa0 - d) <= QUAD;
  };

  // ---- shot pool ---------------------------------------------------------------------------------------------
  const mkShot = () => ({ kind: 0, t0: 0, dur: 8, blend: 2.4, a0: 0, aRate: 0, q0: 8, qRate: 0, h0: 2, hRate: 0, ly: 0, fov0: 40, fovRate: 0, lat0: 0, latRate: 0, index: 0 });
  let prev = mkShot(), cur = mkShot(), spare = mkShot();
  // biased toward the close shots (low hero, over-the-turnbuckle, apron dolly): on a phone the wides read small,
  // so they come up about one shot in five and are kept short (see planShot)
  const deck = [SHOT.HERO_LOW, SHOT.TURNBUCKLE, SHOT.APRON_DOLLY, SHOT.HERO_LOW, SHOT.SLOW_ORBIT, SHOT.APRON_DOLLY, SHOT.HERO_LOW, SHOT.WIDE_ORBIT, SHOT.TURNBUCKLE, SHOT.HIGH_WIDE];
  let deckPos = deck.length, nextCrane = 60;

  function drawKind(avoid) {
    if (deckPos >= deck.length) {
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
      deckPos = 0;
    }
    let k = deck[deckPos++];
    if (k === avoid) { if (deckPos >= deck.length) deckPos = 0; k = deck[deckPos++]; }
    return k;
  }
  /** Azimuth of a planned shot at shot time u (without the live focus terms). */
  const azAt = (s, u) => (s.kind === SHOT.APRON_DOLLY ? s.a0 + Math.atan2(clamp(s.lat0 + s.latRate * ramp(u), -2.5, 2.5), s.q0) : s.a0 + s.aRate * ramp(u));

  /** Fill shot s to start at ring time t0 after shot p. */
  function planShot(s, p, t0, first) {
    const pa0 = first ? A0 : azAt(p, p.dur), pa1 = first ? A0 : azAt(p, p.dur + BLEND_MAX);
    const pOuter = first ? false : OUTER[p.kind];
    let kind = first ? SHOT.HERO_LOW : -1, axis = 0;
    if (!first) {
      const wantCrane = t0 >= nextCrane;
      for (let tries = 0; tries < 8 && kind < 0; tries++) {
        const k = wantCrane && tries === 0 ? SHOT.CRANE : drawKind(p.kind);
        if (OUTER[k] === pOuter) {
          // same band: inner may go anywhere; outer must stay on the −Z half
          if (k === SHOT.TURNBUCKLE && (pOuter || !turnbuckleOK(pa0, pa1))) {
            // not from here: defer it one slot (the next card is drawn now, the turnbuckle comes up after it)
            if (deckPos < deck.length) { deck[deckPos - 1] = deck[deckPos]; deck[deckPos] = k; deckPos--; }
            continue;
          }
          kind = k; axis = OUTER[k] ? outerAxis(pa1) : nearestAxis(pa1);
        } else {
          // band change: only near an axis, at both ends of the blend window; never via a diagonal shot
          if (k === SHOT.TURNBUCKLE) continue;
          const ax = outerAxis(pa0);
          if (Math.abs(wrapAngle(pa0 - ax)) <= AXIS_TOL && Math.abs(wrapAngle(pa1 - ax)) <= AXIS_TOL) { kind = k; axis = ax; }
        }
      }
      if (kind < 0) kind = pOuter ? SHOT.HIGH_WIDE : SHOT.HERO_LOW; // fallback: stay in band
      if (kind === SHOT.CRANE) nextCrane = t0 + 150;
    }
    const bandChange = !first && OUTER[kind] !== pOuter;
    s.kind = kind; s.t0 = t0; s.index = first ? 0 : p.index + 1;
    s.dur = OUTER[kind] ? rr(4.6, 6.0) : rr(6.2, 9.6); s.aRate = 0; s.qRate = 0; s.hRate = 0; s.fovRate = 0; s.lat0 = 0; s.latRate = 0; s.ly = 0;
    // azimuth helpers: near the previous camera (inner) / on the band-change axis / inside the outer span
    // (an outer move travels twice the distance per radian: keep its swing shorter)
    const maxSwing = OUTER[kind] ? 0.7 : 1.0;
    const nearPrev = (base, spread) => { const want = base + rr(-spread, spread); return pa1 + clamp(wrapAngle(want - pa1), -maxSwing, maxSwing); };
    const onAxis = (spread) => axis + rr(-spread, spread);
    const clampOuter = (a) => Math.PI + clamp(wrapAngle(a - Math.PI), -OUTER_SPAN + 0.25, OUTER_SPAN - 0.25);
    switch (kind) {
      case SHOT.HERO_LOW: // rope-height low 3/4 looking slightly up, eclipse + skyline behind, slow lateral dolly
        s.a0 = bandChange ? onAxis(0.15) : nearPrev(A0, 0.4);
        // eye on the middle rope (1.0): it collapses to a thin line on the horizon, and close to the ropes the top
        // rope (1.45) rides above the fighters' heads instead of cutting through them
        s.aRate = sgn() * rr(0.012, 0.022); s.q0 = rr(7.45, 7.7); s.qRate = -0.015; s.h0 = rr(0.97, 1.03); s.hRate = 0;
        s.ly = 0.12; s.fov0 = 35; s.fovRate = -0.08;
        if (bandChange) s.aRate = -Math.sign(s.a0 - axis || 1) * 0.012; // drift back toward the axis
        if (first) { s.dur = 9.5; s.a0 = A0 + 0.16; s.aRate = 0.016; s.h0 = 1.0; s.q0 = 7.55; }
        else {
          // at rope height a corner post (top 1.75 m, ~1.5 m away on the diagonal) would fill the frame: keep the
          // eye ≥ 0.36 rad off every diagonal (post out of frame even with the menu lens shift), push toward the
          // previous camera (shorter swing) and drift away from the post
          // (and never across a diagonal from the previous camera: stay in pa1's quadrant)
          const lo = diagBelow(pa1);
          if (wrapAngle(s.a0 - lo) < 0.36) { s.a0 = lo + 0.36; s.aRate = Math.abs(s.aRate); }
          else if (wrapAngle(s.a0 - lo) > QUAD - 0.36) { s.a0 = lo + QUAD - 0.36; s.aRate = -Math.abs(s.aRate); }
          const end = wrapAngle(s.a0 + s.aRate * s.dur - lo);
          if (end < 0.3 || end > QUAD - 0.3) s.aRate = -s.aRate; // the drift turns back into the quadrant
        }
        break;
      case SHOT.TURNBUCKLE: { // just behind and above a corner post (refs/hero/02): post + pad in the near ground,
        // ropes running diagonally into depth. A camera at azimuth (diagonal + δ) sees the post ≈ 7.8·sin δ m to
        // the LEFT of its line to the ring centre: δ ≈ 0.05 puts it just right of the menu (x ≈ 0.48) instead of in
        // front of the action, and the slow drift slides it out under the menu (parallax reveal).
        const cA = diagBelow(pa1); // the diagonal the previous camera is already on the + side of (turnbuckleOK)
        s.a0 = cA + rr(0.04, 0.06); s.aRate = 0.008;
        s.q0 = 7.85; s.h0 = rr(2.3, 2.5); s.hRate = -0.025; s.ly = -0.05; s.fov0 = 38; s.fovRate = -0.06;
        break;
      }
      case SHOT.APRON_DOLLY: { // tracking dolly along one side, just off the apron, just above the top rope
        s.a0 = bandChange ? axis : nearestAxis(wrapAngle(nearPrev(A0, 0.9)));
        s.lat0 = rr(-2.0, 2.0); s.latRate = -Math.sign(s.lat0 || 1) * rr(0.3, 0.45);
        s.q0 = 7.5; s.h0 = rr(2.05, 2.3); s.ly = 0.0; s.fov0 = 37; // eye above the top rope (1.45): ropes pass under the action
        break;
      }
      case SHOT.SLOW_ORBIT: // tight orbit above rope height, inside the truss towers
        s.a0 = bandChange ? onAxis(0.15) : nearPrev(A0, 0.7);
        s.aRate = sgn() * rr(0.05, 0.065); s.q0 = rr(7.9, 8.2); s.h0 = rr(2.8, 3.3); s.hRate = 0.02; s.ly = -0.15; s.fov0 = 40;
        if (bandChange) s.aRate = -Math.sign(s.a0 - axis || 1) * 0.02;
        break;
      case SHOT.HIGH_WIDE: // crane-high establishing view framed between the truss towers, city beyond
        s.a0 = clampOuter(bandChange ? onAxis(0.12) : nearPrev(Math.PI, 0.9));
        s.aRate = bandChange ? -Math.sign(s.a0 - axis || 1) * 0.008 : sgn() * rr(0.012, 0.022);
        s.q0 = rr(14.4, 15.6); s.qRate = 0.03; s.h0 = rr(4.6, 5.6); s.hRate = 0.015; s.ly = -0.45; s.fov0 = 36;
        break;
      case SHOT.WIDE_ORBIT: // slow orbit outside the truss: the towers wipe through the foreground
        s.a0 = clampOuter(bandChange ? onAxis(0.12) : nearPrev(Math.PI, 0.8));
        s.aRate = bandChange ? -Math.sign(s.a0 - axis || 1) * 0.01 : (wrapAngle(s.a0 - Math.PI) > 0 ? -1 : 1) * rr(0.035, 0.05);
        s.q0 = rr(14.6, 15.4); s.h0 = rr(3.6, 4.3); s.hRate = 0.02; s.ly = -0.25; s.fov0 = 34; // longer lens: compressed skyline
        break;
      case SHOT.CRANE: // long crane-up reveal of the city behind the ring, and back down
        s.a0 = clampOuter(bandChange ? onAxis(0.1) : nearPrev(A0, 0.2)); s.aRate = 0.004; s.q0 = 15; s.h0 = 4.4; s.fov0 = 44; s.dur = CRANE_DUR;
        break;
    }
    // blend length grows with the distance travelled around the ring (≈ arc length at the mean radius), so the
    // peak sweep speed — and the lateral acceleration when a sweep rounds a corner — stays bounded
    const arc = Math.abs(wrapAngle(s.a0 - pa0)) * 0.5 * (s.q0 + (first ? s.q0 : p.q0));
    s.blend = first ? 0 : bandChange || kind === SHOT.CRANE ? BLEND_BAND : clamp(1.6 + arc * 0.3, 2.2, BLEND_MAX);
    return s;
  }

  // Crane profile (u = seconds into the shot; the first 3.6 s are the blend in from the previous shot): rise and
  // drift out over the deck edge to ~35 m above the mat, hold on the city + eclipse, come back down the same way.
  // Peak speed ≈ 7 m/s, acceleration ≤ ~2 m/s².
  const CRANE_DUR = 26, CRANE_FAR = 45, CRANE_LOOK_AZ = wrapAngle(sunAz + 0.08);
  function crane(u, o) {
    const up = smootherstep(3.5, 12.0, u) * (1 - smootherstep(15.5, 23.5, u));
    o.q = 15 + 24 * smootherstep(4.5, 12.5, u) * (1 - smootherstep(15.5, 23.0, u));
    o.h = 4.4 + 30 * up;
    o.tilt = up; // 0 = look at the fight, 1 = look out over the ring to the city/eclipse
  }

  // ---- state -------------------------------------------------------------------------------------------------
  const V = () => new THREE.Vector3();
  const ringC = new THREE.Vector3(CX, MAT_Y + 1.0, CZ);
  const focusRaw = V(), focusS = V(), focusV = V(), favPos = V(), tmp = V(), xz = { x: 0, z: 0 };
  const radiusS = [3, 0], heroS = [1.6, 0], intensS = [0.5, 0], favW = [0, 0], favBias = [0, 0];
  const desPos = V(), desLook = V(), pos = V(), posV = V(), look = V(), lookV = V(), camPos = V();
  const fovS = [40, 0];
  const xzFit = { x: 0, z: 0 };
  const evA = { a: 0, q: 0, h: 0, lx: 0, ly: 0, lz: 0, fov: 40 }, evB = { a: 0, q: 0, h: 0, lx: 0, ly: 0, lz: 0, fov: 40 }, cr = { q: 0, h: 0, tilt: 0 };
  let favId = null, favFighter = null, favSearched = false, active = false;
  const out = { pos: camPos, look, fov: 40, shot: 'heroLow', shotIndex: 0, blend: 1 };
  const fin = { r: 3, hr: 1.6, it: 0.5, favTarget: 0 }; // readFocus result (reused)
  focusS.copy(ringC);

  // initial schedule
  planShot(cur, prev, 0, true);
  prev.kind = cur.kind; prev.a0 = cur.a0; prev.dur = cur.dur;

  function findFighter(id) {
    const list = ctx.fighters || [];
    for (let i = 0; i < list.length; i++) { const b = list[i]; if (b && (b.id === id || (b.meta && b.meta.id === id))) return b; }
    return null;
  }

  function readFocus() {
    const f = ctx.focus ? ctx.focus() : null;
    const c = f && f.center;
    if (c && Number.isFinite(c.x)) focusRaw.set(c.x, c.y, c.z); else focusRaw.copy(ringC);
    // keep the focus inside the ring and at body height (fight focus may be a hip or a head)
    focusRaw.x = clamp(focusRaw.x, CX - FIGHT_HALF - 0.4, CX + FIGHT_HALF + 0.4);
    focusRaw.z = clamp(focusRaw.z, CZ - FIGHT_HALF - 0.4, CZ + FIGHT_HALF + 0.4);
    focusRaw.y = clamp(focusRaw.y, MAT_Y + 0.6, MAT_Y + 1.7);
    fin.r = f && Number.isFinite(f.radius) ? clamp(f.radius, 1, 7) : 3;
    fin.hr = f && Number.isFinite(f.heroRadius) ? clamp(f.heroRadius, 1, fin.r) : fin.r;
    fin.it = f && Number.isFinite(f.intensity) ? clamp(f.intensity, 0, 1) : 0.5;
    // favoured fighter (roster UI highlight): keep tracking after release so the focus glides back
    fin.favTarget = 0;
    if (favId && !favSearched) { favSearched = true; favFighter = findFighter(favId); }
    if (!favId && favFighter && favW[0] < 0.002) favFighter = null; // released and faded out
    if (favFighter && favFighter.root) {
      favFighter.root.getWorldPosition(favPos);
      favPos.y = MAT_Y + 1.15;
      favPos.x = clamp(favPos.x, CX - FIGHT_HALF - 0.4, CX + FIGHT_HALF + 0.4);
      favPos.z = clamp(favPos.z, CZ - FIGHT_HALF - 0.4, CZ + FIGHT_HALF + 0.4);
      fin.favTarget = favId ? 1 : 0;
    }
    return fin;
  }

  /** Evaluate shot s at ring time tau into o (ring coordinates + look point + fov). */
  function evalShot(s, tau, o) {
    const u = Math.max(0, tau - s.t0);
    const outer = OUTER[s.kind];
    // close shots frame the headline group (pair / double-team trio), wide shots everybody
    const R = outer || s.kind === SHOT.CRANE ? radiusS[0] : heroS[0], I = intensS[0], W = favW[0];
    const rz = ramp(u);
    // adapt to the spread of the action: wider fight -> step back and open up; big moments -> ease in a touch.
    // Inner shots adapt mostly with the lens (their band is narrow), outer shots with distance.
    const spread = outer ? clamp((R - 3) / 3, -0.4, 1.2) : clamp((R - 2.2) / 2.5, -0.4, 1.2);
    const qAdapt = outer ? spread * 1.0 - 0.4 * I : clamp(spread * 0.35 - 0.15 * I - 0.25 * W, -0.15, 0.25);
    const fovAdapt = spread * (outer ? 2.5 : 5.0) - 1.5 * I - 2.5 * W;
    o.a = s.a0 + s.aRate * rz;
    o.q = s.q0 + s.qRate * rz + qAdapt;
    o.h = s.h0 + s.hRate * rz;
    o.fov = s.fov0 + s.fovRate * rz + fovAdapt;
    o.lx = focusS.x; o.ly = focusS.y + s.ly; o.lz = focusS.z;
    if (s.kind === SHOT.APRON_DOLLY) {
      // lateral position along the side follows the action at half rate plus a slow dolly
      const sa = Math.sin(s.a0), ca = Math.cos(s.a0);
      const lateralFocus = (focusS.x - CX) * ca - (focusS.z - CZ) * sa; // focus offset along the side
      const lat = clamp(s.lat0 + s.latRate * rz + 0.5 * lateralFocus, -2.5, 2.5);
      o.a = s.a0 + Math.atan2(lat, s.q0);
      o.q = Math.hypot(lat, s.q0) + qAdapt;
    } else if (s.kind === SHOT.CRANE) {
      crane(u, cr);
      o.q = cr.q + qAdapt * (1 - cr.tilt);
      o.h = cr.h;
      // at the top the view leaves the fight and looks out across the ring at the eclipse and the skyline: the look
      // azimuth sits just left of the hell-sun (so the eclipse lands right of the action point, x ≈ 0.7) and tilts
      // ~2.5° down — with the lens shift the horizon lands at ~40 % from the top (refs/wide: 40–64 %), the eclipse
      // at ~24 % (clear of the top bar), the mast needle beside it, the city carpet below
      ringXZ(o.a, o.q, xzFit);
      const dl = cr.q + CRANE_FAR;
      o.lx = lerp(focusS.x, CX + xzFit.x + Math.sin(CRANE_LOOK_AZ) * dl, cr.tilt);
      o.lz = lerp(focusS.z, CZ + xzFit.z + Math.cos(CRANE_LOOK_AZ) * dl, cr.tilt);
      o.ly = lerp(focusS.y + 0.2, MAT_Y + cr.h - dl * 0.045, cr.tilt);
      o.fov = s.fov0 + 8 * cr.tilt + fovAdapt * (1 - cr.tilt);
    } else if (!outer) {
      o.a += favBias[0]; // favoured fighter: swing a little toward the side they face (springed, see step)
    }
    if (outer) o.a = Math.PI + clamp(wrapAngle(o.a - Math.PI), -OUTER_SPAN, OUTER_SPAN);
    // Zoom to fit (a broadcast operator riding the zoom): the lens follows the camera-to-action distance so the
    // fighters keep a steady size — FIT_H[kind] of the frame height for a 2.2 m bully, and the group (radius R)
    // inside the UI's action-safe width (safe.w, from ctx.ui.safeRect via the director; 55 % by default) and a
    // standing bully inside its height. Outer shots lean on it hard (the action can be 9 or 21 m away), close shots
    // a little less. Inputs are springed, so the zoom breathes slowly.
    const fitW = FIT_W[s.kind];
    if (fitW > 0) {
      ringXZ(o.a, o.q, xzFit);
      const dist = Math.max(2.5, Math.hypot(CX + xzFit.x - focusS.x, MAT_Y + o.h - focusS.y, CZ + xzFit.z - focusS.z));
      const frameH = Math.max(2.2 / FIT_H[s.kind], (2 * R + 1.6) / (safe.w * DESIGN_AR), 2.4 / Math.max(0.3, safe.h));
      const fitFov = (2 * Math.atan(frameH / (2 * dist)) * 180) / Math.PI;
      o.fov = lerp(o.fov, clamp(fitFov, 24, 46), fitW * (s.kind === SHOT.CRANE ? 1 - cr.tilt : 1));
    }
  }

  function toWorld(o, p, l) {
    ringXZ(o.a, o.q, xz);
    p.set(CX + xz.x, MAT_Y + o.h, CZ + xz.z);
    l.set(o.lx, o.ly, o.lz);
  }

  /** Compute the blended desired pose at ring time tau. */
  function desired(tau) {
    // advance the schedule (deterministic: shot boundaries are fixed ring times, independent of dt)
    while (tau >= cur.t0 + cur.dur) {
      const old = prev; prev = cur; cur = planShot(spare, prev, prev.t0 + prev.dur, false); spare = old;
    }
    evalShot(cur, tau, evB);
    let w = 1;
    if (cur.blend > 0) {
      w = smoother((tau - cur.t0) / cur.blend);
      if (w < 1) {
        evalShot(prev, tau, evA);
        evB.a = evA.a + wrapAngle(evB.a - evA.a) * w;
        evB.q = lerp(evA.q, evB.q, w); evB.h = lerp(evA.h, evB.h, w); evB.fov = lerp(evA.fov, evB.fov, w);
        evB.lx = lerp(evA.lx, evB.lx, w); evB.ly = lerp(evA.ly, evB.ly, w); evB.lz = lerp(evA.lz, evB.lz, w);
      }
    }
    toWorld(evB, desPos, desLook);
    out.blend = w;
    out.shot = SHOT_NAMES[cur.kind];
    out.shotIndex = cur.index;
    return evB.fov;
  }

  // ---- safety net (smooth; a last resort — scheduled shots are designed never to need it) --------------------
  // softplus max/min (numerically stable). No hard cut-offs anywhere below: a push that switches off at a radius,
  // however small, is a position step = an acceleration spike when a moving camera crosses that radius.
  const softMax = (a, b, k) => Math.max(a, b) + k * Math.log1p(Math.exp(-Math.abs(a - b) / k));
  const softMin = (a, b, k) => -softMax(-a, -b, k);
  /** Radial softplus push of (x, z) away from a disc (centre cx/cz, radius r), faded out by weight w. */
  function pushDisc(cx, cz, r, k, w) {
    const ddx = cnX - cx, ddz = cnZ - cz, dd = Math.hypot(ddx, ddz);
    if (dd < 1e-4 || w <= 0) return;
    const sc = 1 + w * (softMax(dd, r, k) / dd - 1);
    cnX = cx + ddx * sc; cnZ = cz + ddz * sc;
  }
  let cnX = 0, cnZ = 0;
  /** Push p out of keep-out volumes: rope square (unless clear above fighters), corner towers, spire, truss band,
   *  deck edge. Every push is a softplus, so the result stays smooth when a moving camera grazes a boundary. */
  function constrain(p) {
    cnX = p.x - CX; cnZ = p.z - CZ;
    let hy = softMax(p.y - MAT_Y, 0.95, 0.08); // never below rope-2 height
    // rope square: below MAT_Y+2 the camera must be outside the apron; it may only cross over the ring when it is
    // clear above the tallest lift (MAT_Y+3.6). The required radius fades between those heights. Measured with a
    // superellipse norm, which is smooth everywhere — a max(|x|,|z|) norm has a kink on the diagonals and the push
    // would turn it into a velocity step when a move rounds a corner.
    const need = ROPE_Q * (1 - smootherstep(2.0, 3.6, hy));
    let qs = seNorm(cnX, cnZ);
    if (need > 0.01 && qs > 1e-4) {
      const sc = softMax(qs, need, 0.15) / qs;
      cnX *= sc; cnZ *= sc;
    }
    // corner towers (truss leg + speakers + pyro jet): push out radially from each corner centre (the far corners
    // are > 9 m away, where the softplus push is ~1e-7 m, so evaluating all four is seamless)
    for (let i = 0; i < CORNERS.length; i++) {
      const c = CORNERS[i];
      pushDisc(c.x, c.z, c.r, 0.45, 1 - smootherstep(c.top - 1, c.top + 1, hy));
    }
    for (let i = 0; i < PROPS.length; i++) {
      const o = PROPS[i];
      pushDisc(o.x, o.z, o.r, 0.45, 1 - smootherstep(o.top + 0.3, o.top + 1.3, hy));
    }
    // mast / spire base behind the ring (+Z)
    pushDisc(SPIRE.x - CX, SPIRE.z - CZ, SPIRE.r, 0.45, 1 - smootherstep(SPIRE.fadeFrom, SPIRE.fadeTo, hy));
    // truss band: over the truss footprint stay below it
    qs = seNorm(cnX, cnZ);
    const overTruss = 1 - smootherstep(TRUSS_Q, TRUSS_Q + 1.5, qs);
    if (overTruss > 0) hy = lerp(hy, softMin(hy, TRUSS_LOW, 0.2), overTruss);
    // stay above the deck (inside the parapet) while low
    const low = 1 - smootherstep(9, 14, hy);
    if (low > 0) {
      cnX = lerp(cnX, softMin(softMax(cnX, -DECK_HALF, 0.3), DECK_HALF, 0.3), low);
      cnZ = lerp(cnZ, softMin(softMax(cnZ, -DECK_HALF, 0.3), DECK_HALF, 0.3), low);
    }
    p.set(CX + cnX, MAT_Y + hy, CZ + cnZ);
    return p;
  }

  // ---- public ------------------------------------------------------------------------------------------------
  function step(dt, tau, snap) {
    const f = readFocus();
    if (snap) {
      focusS.copy(f.favTarget ? favPos : focusRaw); focusV.set(0, 0, 0);
      radiusS[0] = f.r; radiusS[1] = 0; heroS[0] = f.hr; heroS[1] = 0; intensS[0] = f.it; intensS[1] = 0; favW[0] = f.favTarget; favW[1] = 0; favBias[0] = 0; favBias[1] = 0;
    } else {
      springScalar(favW, f.favTarget, 2.2, dt);
      // blended focus target: fight focus pulled toward the favoured fighter
      const w = 0.65 * clamp(favW[0], 0, 1);
      tmp.copy(focusRaw);
      if (w > 0.001 && favFighter) tmp.lerp(favPos, w);
      springVec(focusS, focusV, tmp, 2.1, dt);
      // favour bias: rotate toward the favoured fighter's front. Fades to 0 when they face away from the camera
      // (no ±π flip) and is springed, so it can never pop.
      let biasT = 0;
      if (favFighter && favW[0] > 0.001) {
        const ry = favFighter.root.rotation.y;
        const faceA = Math.atan2(favPos.x - CX + Math.sin(ry) * 6, favPos.z - CZ + Math.cos(ry) * 6);
        const dA = wrapAngle(faceA - Math.atan2(pos.x - CX, pos.z - CZ));
        biasT = 0.2 * Math.tanh(dA / 0.45) * (1 - smootherstep(1.6, 2.6, Math.abs(dA))) * clamp(favW[0], 0, 1);
      }
      springScalar(favBias, biasT, 1.1, dt);
      springScalar(radiusS, f.r, 1.2, dt);
      springScalar(heroS, f.hr, 1.2, dt);
      springScalar(intensS, f.it, 1.5, dt);
    }
    const fov = desired(tau);
    if (snap) {
      pos.copy(desPos); posV.set(0, 0, 0); look.copy(desLook); lookV.set(0, 0, 0); fovS[0] = fov; fovS[1] = 0;
    } else {
      springVec(pos, posV, desPos, 6.0, dt);
      springVec(look, lookV, desLook, 6.5, dt);
      springScalar(fovS, fov, 4.0, dt);
    }
    // the safety net shapes the *output* only: projecting the spring state itself would make the result depend on
    // the frame rate (the spring would fight the projection differently at every dt)
    constrain(camPos.copy(pos));
    out.fov = fovS[0];
  }

  return {
    out,
    A0,
    get active() { return active; },
    /** Snap all springs to the pose at ring time tau (first use / cam=ring). */
    reset(tau) { active = true; step(0, tau, true); },
    update(dt, tau) { if (!active) { this.reset(tau); return out; } step(dt, tau, false); return out; },
    setFavourite(id) { favId = id || null; favSearched = false; },
    constrain,
    /** For tests and the director's hand-off: the pure blended desired pose (no springs, no safety net). */
    _debug: { ringXZ, desired, desPos, desLook, get cur() { return cur; } },
  };
}
