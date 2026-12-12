// Bullies Royale — ringside camera rig: a follow-cam outside the ropes that tracks the smoothed fight focus and
// changes shot every 6–10 s through smooth blends (no cuts, no shake, ever).
//
// Shots are described in *ring coordinates* (a, q, h): azimuth a around the ring centre (atan2(x, z), 0 = +Z),
// superellipse "radius" q, and height h above the mat. The superellipse (exponent 6) is a rounded square, so any
// q >= Q_MIN keeps the camera outside the apron on every side — including the corners — and blending two shots in
// (a, q, h) sweeps *around* the ring instead of cutting through it. A smooth (softplus) safety net then enforces
// the hard keep-outs (rope square, posts, truss, deck edge) in case a focus bias pushes a shot too far.
//
// Allocation-free per frame: shots live in three pooled objects that rotate (prev / cur / next).
import { clamp, lerp, smoother, smootherstep, wrapAngle, springVec, springScalar } from './curves.js';

export const SHOT = { HERO_LOW: 0, HIGH_WIDE: 1, TURNBUCKLE: 2, APRON_DOLLY: 3, SLOW_ORBIT: 4, CRANE: 5 };
export const SHOT_NAMES = ['heroLow', 'highWide', 'turnbuckle', 'apronDolly', 'slowOrbit', 'craneReveal'];

const SE_P = 6;
/** Superellipse direction scaled to "radius" q: writes x/z offsets from the ring centre into out. */
export function ringXZ(a, q, out) {
  const s = Math.sin(a), c = Math.cos(a);
  const k = Math.pow(Math.pow(Math.abs(s), SE_P) + Math.pow(Math.abs(c), SE_P), -1 / SE_P);
  out.x = s * q * k;
  out.z = c * q * k;
  return out;
}

// u - tau*(1 - e^(-u/tau)): starts at rest, reaches a constant unit rate after ~2 tau. Used for every shot drift
// so a shot never stops dead at its end (the next shot blends over a still-moving camera = no stall).
const ramp = (u, tau = 1.6) => (u <= 0 ? 0 : u - tau * (1 - Math.exp(-u / tau)));

/**
 * @param ctx   main ctx (THREE, layout, focus(), fighters, params)
 * @param opts  { seed, sunAz } — sunAz = azimuth of the hell-sun (atan2(x,z)); the "money" side looks toward it.
 */
export function createRingsideRig(ctx, { seed = 1337, sunAz = Math.atan2(0.25, 1) } = {}) {
  const { THREE, layout } = ctx;
  const { MAT_Y, RING, FIGHT_HALF } = layout;
  const CX = RING.center[0], CZ = RING.center[2];
  const ROPE_HALF = RING.inner / 2; // 5.3
  const APRON_HALF = ROPE_HALF + RING.apron; // 6.1
  const POST_HALF = ROPE_HALF + 0.15; // posts sit on the rope corners (arena may differ by a few cm)
  const A0 = wrapAngle(sunAz + Math.PI); // camera azimuth that looks straight at the eclipse over the ring
  const TRUSS_LOW = 6.4; // camera never above this (relative to the mat) while over the truss footprint
  const TRUSS_HALF = 10.5; // conservative truss footprint (square half size, metres)
  const DECK_HALF = layout.TOWER.deckSize / 2 - 1.2;

  const rng = layout.makeRng((seed ^ 0x5eed_ca3) >>> 0);
  const rr = (a, b) => a + (b - a) * rng();
  const sgn = () => (rng() < 0.5 ? -1 : 1);

  // ---- shot pool ---------------------------------------------------------------------------------------------
  const mkShot = () => ({ kind: 0, t0: 0, dur: 8, blend: 2.4, a0: 0, aRate: 0, q0: 8, qRate: 0, h0: 2, hRate: 0, ly: 0, fov0: 40, fovRate: 0, lat0: 0, latRate: 0, index: 0 });
  let prev = mkShot(), cur = mkShot(), spare = mkShot();
  const deck = [SHOT.HIGH_WIDE, SHOT.TURNBUCKLE, SHOT.APRON_DOLLY, SHOT.SLOW_ORBIT, SHOT.HERO_LOW];
  let deckPos = deck.length, nextCrane = 60;

  function shuffleDeck(avoid) {
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp; }
    if (deck[0] === avoid) { const tmp = deck[0]; deck[0] = deck[deck.length - 1]; deck[deck.length - 1] = tmp; }
    deckPos = 0;
  }

  /** Pick an azimuth for a shot near the previous camera azimuth: big swings around the ring read as whips. */
  function nearAz(prevA, base, spread) {
    const want = base + rr(-spread, spread);
    const d = wrapAngle(want - prevA);
    return prevA + clamp(d, -1.25, 1.25);
  }

  /** Fill shot s (kind chosen here) to start at ring time t0 after shot p. */
  function planShot(s, p, t0, first) {
    let kind;
    if (first) kind = SHOT.HERO_LOW;
    else if (t0 >= nextCrane) { kind = SHOT.CRANE; nextCrane = t0 + 180; }
    else {
      if (deckPos >= deck.length) shuffleDeck(p.kind);
      kind = deck[deckPos++];
      if (kind === p.kind) { if (deckPos >= deck.length) shuffleDeck(p.kind); kind = deck[deckPos++]; }
    }
    const pa = first ? A0 : p.a0 + p.aRate * ramp(p.dur);
    s.kind = kind; s.t0 = t0; s.index = first ? 0 : p.index + 1;
    s.dur = rr(6.2, 9.6); s.qRate = 0; s.hRate = 0; s.fovRate = 0; s.lat0 = 0; s.latRate = 0; s.ly = 0;
    switch (kind) {
      case SHOT.HERO_LOW: // low 3/4 at rope height looking slightly up, eclipse + skyline behind, slow lateral dolly
        s.a0 = first ? A0 + 0.16 : nearAz(pa, A0, 0.4);
        s.aRate = sgn() * rr(0.012, 0.022); s.q0 = rr(7.4, 7.9); s.qRate = -0.035; s.h0 = rr(1.15, 1.35); s.hRate = 0.02;
        s.ly = 0.42; s.fov0 = 35; s.fovRate = -0.08;
        if (first) { s.dur = 9.5; s.aRate = 0.016; s.h0 = 1.25; s.q0 = 7.6; }
        break;
      case SHOT.HIGH_WIDE: // crane-high establishing view of the whole ring, truss glow and city beyond
        s.a0 = nearAz(pa, A0, 0.85); s.aRate = sgn() * rr(0.02, 0.035);
        s.q0 = rr(12, 13); s.qRate = 0.02; s.h0 = rr(5.0, 5.6); s.hRate = 0.012; s.ly = -0.35; s.fov0 = 45;
        break;
      case SHOT.TURNBUCKLE: { // just behind and above a corner post: turnbuckle pad in the near ground
        const cA = Math.abs(wrapAngle(-0.75 * Math.PI - pa)) < Math.abs(wrapAngle(0.75 * Math.PI - pa)) ? -0.75 * Math.PI : 0.75 * Math.PI;
        s.a0 = cA + sgn() * rr(0.06, 0.12); s.aRate = -Math.sign(s.a0 - cA) * 0.012;
        s.q0 = 7.75; s.h0 = rr(2.35, 2.55); s.hRate = -0.025; s.ly = 0.12; s.fov0 = 38; s.fovRate = -0.06;
        break;
      }
      case SHOT.APRON_DOLLY: { // tracking dolly along one side, just off the apron, at shoulder height
        const side = Math.round(wrapAngle(nearAz(pa, A0, 0.9)) / (Math.PI / 2)) * (Math.PI / 2);
        s.a0 = side; s.aRate = 0; s.lat0 = rr(-2.2, 2.2); s.latRate = -Math.sign(s.lat0 || 1) * rr(0.35, 0.55);
        s.q0 = 7.35; s.h0 = rr(1.6, 1.85); s.ly = 0.25; s.fov0 = 37;
        break;
      }
      case SHOT.SLOW_ORBIT:
        s.a0 = nearAz(pa, A0, 0.7); s.aRate = sgn() * rr(0.055, 0.075);
        s.q0 = rr(10, 11); s.h0 = rr(2.8, 3.4); s.hRate = 0.02; s.ly = 0.05; s.fov0 = 41;
        break;
      case SHOT.CRANE: // long crane-up reveal of the city behind the ring, and back down
        s.a0 = nearAz(pa, A0, 0.25); s.aRate = 0.006; s.q0 = 11; s.h0 = 4.2; s.fov0 = 44; s.dur = 19;
        break;
    }
    const da = Math.abs(wrapAngle(s.a0 - pa));
    s.blend = first ? 0 : clamp(2.1 + da * 1.1, 2.2, 3.4);
    return s;
  }

  // Crane profile (u = seconds into the shot): out past the deck edge low, up and out, hold, back down and in.
  function crane(u, o) {
    const up = smootherstep(2.5, 8.5, u) * (1 - smootherstep(12.5, 17.5, u));
    const out1 = smootherstep(0.0, 3.0, u) * (1 - smootherstep(16.5, 19.0, u)); // 11 -> 16 m (stays low)
    o.q = 11 + 5 * out1 + 30 * up;
    o.h = 4.2 + 1.4 * out1 + 33 * smootherstep(3.2, 8.8, u) * (1 - smootherstep(12.0, 16.8, u));
    o.tilt = up; // 0 = look at the fight, 1 = look out over the ring to the city/eclipse
  }

  // ---- state -------------------------------------------------------------------------------------------------
  const V = () => new THREE.Vector3();
  const ringC = new THREE.Vector3(CX, MAT_Y + 1.0, CZ);
  const focusRaw = V(), focusS = V(), focusV = V(), favPos = V(), tmp = V(), xz = { x: 0, z: 0 };
  const radiusS = [3, 0], intensS = [0.5, 0], favW = [0, 0];
  const desPos = V(), desLook = V(), pos = V(), posV = V(), look = V(), lookV = V();
  const fovS = [40, 0];
  const evA = { a: 0, q: 0, h: 0, lx: 0, ly: 0, lz: 0, fov: 40 }, evB = { a: 0, q: 0, h: 0, lx: 0, ly: 0, lz: 0, fov: 40 }, cr = { q: 0, h: 0, tilt: 0 };
  let favId = null, favFighter = null, favSearched = false, active = false;
  const out = { pos, look, fov: 40, shot: 'heroLow', shotIndex: 0, blend: 1 };
  const fin = { r: 3, it: 0.5, favTarget: 0 }; // readFocus result (reused)
  focusS.copy(ringC);

  // initial schedule
  planShot(cur, prev, 0, true);
  prev.kind = cur.kind; prev.a0 = cur.a0; prev.dur = cur.dur;

  function readFocus() {
    const f = ctx.focus ? ctx.focus() : null;
    const c = f && f.center;
    if (c && Number.isFinite(c.x)) focusRaw.set(c.x, c.y, c.z); else focusRaw.copy(ringC);
    // keep the focus inside the ring and at body height (fight focus may be a hip or a head)
    focusRaw.x = clamp(focusRaw.x, CX - FIGHT_HALF - 0.4, CX + FIGHT_HALF + 0.4);
    focusRaw.z = clamp(focusRaw.z, CZ - FIGHT_HALF - 0.4, CZ + FIGHT_HALF + 0.4);
    focusRaw.y = clamp(focusRaw.y, MAT_Y + 0.6, MAT_Y + 1.7);
    const r = f && Number.isFinite(f.radius) ? clamp(f.radius, 1, 7) : 3;
    const it = f && Number.isFinite(f.intensity) ? clamp(f.intensity, 0, 1) : 0.5;
    // favoured fighter (roster UI highlight): pull the focus toward them
    let favTarget = 0;
    if (favId) {
      if (!favSearched) { favSearched = true; favFighter = findFighter(favId); }
      if (favFighter && favFighter.root) {
        favFighter.root.getWorldPosition(favPos);
        favPos.y = MAT_Y + 1.15;
        favPos.x = clamp(favPos.x, CX - FIGHT_HALF - 0.4, CX + FIGHT_HALF + 0.4);
        favPos.z = clamp(favPos.z, CZ - FIGHT_HALF - 0.4, CZ + FIGHT_HALF + 0.4);
        favTarget = 1;
      }
    }
    fin.r = r; fin.it = it; fin.favTarget = favTarget;
    return fin;
  }
  function findFighter(id) {
    const list = ctx.fighters || [];
    for (let i = 0; i < list.length; i++) { const b = list[i]; if (b && (b.id === id || (b.meta && b.meta.id === id))) return b; }
    return null;
  }

  /** Evaluate shot s at ring time tau into o (ring coordinates + look point + fov). */
  function evalShot(s, tau, o) {
    const u = Math.max(0, tau - s.t0);
    const R = radiusS[0], I = intensS[0], W = favW[0];
    const rz = ramp(u);
    // adapt to the spread of the action: wider fight -> step back and open up; big moments -> ease in a touch
    const qAdapt = clamp((R - 3) * 0.75, -0.6, 2.4) - 0.35 * I - 0.5 * W;
    const fovAdapt = clamp((R - 3) * 1.8, -2, 5) - 1.5 * I - 2.5 * W;
    o.a = s.a0 + s.aRate * rz;
    o.q = s.q0 + s.qRate * rz + qAdapt;
    o.h = s.h0 + s.hRate * rz;
    o.fov = s.fov0 + s.fovRate * rz + fovAdapt;
    o.lx = focusS.x; o.ly = focusS.y + s.ly; o.lz = focusS.z;
    if (s.kind === SHOT.APRON_DOLLY) {
      // lateral position along the side follows the action at half rate plus a slow dolly
      const sa = Math.sin(s.a0), ca = Math.cos(s.a0);
      const lateralFocus = (focusS.x - CX) * ca - (focusS.z - CZ) * sa; // focus offset along the side
      const lat = clamp(s.lat0 + s.latRate * rz + 0.55 * lateralFocus, -4.2, 4.2);
      o.a = s.a0 + Math.atan2(lat, s.q0);
      o.q = Math.hypot(lat, s.q0) + Math.max(0, qAdapt) * 0.6;
    } else if (s.kind === SHOT.CRANE) {
      crane(u, cr);
      o.q = cr.q + Math.max(0, qAdapt) * (1 - cr.tilt);
      o.h = cr.h;
      // look out over the ring toward the eclipse side and the skyline, ring stays in the lower part of frame
      const dir = s.a0 + Math.PI;
      const far = 26 * cr.tilt;
      o.lx = lerp(focusS.x, CX + Math.sin(dir) * far, cr.tilt);
      o.lz = lerp(focusS.z, CZ + Math.cos(dir) * far, cr.tilt);
      o.ly = lerp(focusS.y + 0.2, MAT_Y + 1.5, cr.tilt);
      o.fov = s.fov0 + 6 * cr.tilt + fovAdapt * (1 - cr.tilt);
    } else if (W > 0.001 && favFighter) {
      // favour the highlighted fighter: swing a little toward the side they face so we see their front
      const ry = favFighter.root.rotation.y;
      const faceA = Math.atan2(favPos.x - CX + Math.sin(ry) * 6, favPos.z - CZ + Math.cos(ry) * 6);
      o.a += clamp(wrapAngle(faceA - o.a), -0.45, 0.45) * 0.5 * W;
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

  // ---- safety net (smooth) -----------------------------------------------------------------------------------
  const softMax = (a, b, k) => b + k * Math.log1p(Math.exp((a - b) / k));
  const softMin = (a, b, k) => -softMax(-a, -b, k);
  /** Push p out of keep-out volumes: rope square (unless clear above fighters), truss band, deck edge. */
  function constrain(p) {
    let x = p.x - CX, z = p.z - CZ;
    let hy = p.y - MAT_Y;
    hy = softMax(hy, 0.95, 0.08); // never below rope 2 height off the deck
    // rope square: below MAT_Y+2 the camera must be outside the apron; it may only cross over the ring when it
    // is clear above the tallest lift (MAT_Y+3.6). Required square radius fades between those heights.
    const need = (APRON_HALF + 0.45) * (1 - smootherstep(2.0, 3.6, hy));
    const qs = Math.max(Math.abs(x), Math.abs(z));
    if (need > 0.01 && qs < need + 1.5) {
      const target = softMax(qs, need, 0.12);
      const sc = qs > 1e-4 ? target / qs : 1;
      x *= sc; z *= sc;
    }
    // truss band: over the truss footprint stay below it
    const qs2 = Math.max(Math.abs(x), Math.abs(z));
    const overTruss = 1 - smootherstep(TRUSS_HALF, TRUSS_HALF + 1.5, qs2);
    if (overTruss > 0) hy = lerp(hy, softMin(hy, TRUSS_LOW - 0.4, 0.15), overTruss);
    // stay above the deck (inside the parapet) while low
    const low = 1 - smootherstep(9, 14, hy);
    if (low > 0) {
      x = lerp(x, clamp(x, -DECK_HALF, DECK_HALF), low);
      z = lerp(z, clamp(z, -DECK_HALF, DECK_HALF), low);
    }
    p.set(CX + x, MAT_Y + hy, CZ + z);
    return p;
  }

  // ---- public ------------------------------------------------------------------------------------------------
  function step(dt, tau, snap) {
    const f = readFocus();
    if (snap) {
      focusS.copy(f.favTarget ? favPos : focusRaw); focusV.set(0, 0, 0);
      radiusS[0] = f.r; radiusS[1] = 0; intensS[0] = f.it; intensS[1] = 0; favW[0] = f.favTarget; favW[1] = 0;
    } else {
      springScalar(favW, f.favTarget, 2.2, dt);
      // blended focus target: fight focus pulled toward the favoured fighter
      const w = 0.65 * clamp(favW[0], 0, 1);
      tmp.copy(focusRaw);
      if (w > 0.001 && favFighter) tmp.lerp(favPos, w);
      springVec(focusS, focusV, tmp, 1.7, dt);
      springScalar(radiusS, f.r, 1.2, dt);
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
    constrain(pos);
    out.fov = fovS[0];
  }

  return {
    out,
    A0,
    get active() { return active; },
    /** Snap all springs to the pose at ring time tau (first use / cam=ring). */
    reset(tau) { active = true; step(0, tau, true); },
    update(dt, tau) { if (!active) { this.reset(tau); return out; } step(dt, tau, false); return out; },
    setFavourite(id) { favId = id || null; favSearched = false; if (!favId) favFighter = null; },
    constrain,
    /** For tests: (a, q, h) -> world, and the pure blended desired pose without springs. */
    _debug: { ringXZ, desired, desPos, desLook, get cur() { return cur; } },
  };
}
