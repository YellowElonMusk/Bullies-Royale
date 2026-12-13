// Bullies Royale — fight director: the 2v2 tornado-tag brawl in the ring (owned by the Animation builder).
//
// Contract: createFightDirector(ctx, fighters) -> { update(dt, t), getFocus() }
//   fighters[i] = { id, team, slot, rig, root, meta?, setExpression?, showProp?, sockets? }
//
// Layers
//   anim/pose.js      pose DSL (limb directions, body orientation) -> rig.js PoseBuffers
//   anim/moves.js     move library: paired timelines with roles, root motion in anchor space, contacts, events
//   anim/specials.js  the bullies' signature moves (stereotype comedy)
//   anim/compile.js   tables -> per-fighter compiled tracks (once, at load)
//   anim/animator.js  per fighter: track sampling + crossfades + additive layers + foot planting IK + hand IK
//   this file         the director: who fights whom, when, where; steering/spacing; move staging; focus for the camera
//
// Determinism: all decisions come from a private mulberry32 stream seeded from ?seed (independent of other
// modules' rng use, so `only=` test renders show the same fight as the full scene); everything else is dt-driven.
// update() is allocation-free (pooled move instances, module scratch vectors) and accepts dt = 0.
import * as THREE from 'three';
import { PoseBuffer } from './rig.js';
import { buildPose, POSES } from './anim/pose.js';
import { Animator } from './anim/animator.js';
import { PERSONA, DEFAULT_PERSONA } from './anim/persona.js';
import { MOVES, GETUPS, TAUNTS, HOLDS, SIGNATURE_TAUNT } from './anim/moves.js';
import { SPECIALS } from './anim/specials.js';
import { compileTrack, compileRoot, clipAsMove, sampleRoot } from './anim/compile.js';
import { clamp, saturate, smoothstep, wrap, approach, approachAngle, damp, damp3 } from './anim/util.js';

const PI = Math.PI;
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _rk = { x: 0, z: 0, yaw: 0 };

export function createFightDirector(ctx, fighters) {
  const { layout } = ctx;
  const params = ctx.params || {};
  const MAT_Y = layout.MAT_Y;
  const CX = layout.RING.center[0], CZ = layout.RING.center[2];
  const HALF = layout.FIGHT_HALF; // feet stay within this (root clamp leaves room for the stance width)
  const ROPE = layout.RING.inner / 2; // rope line (inner edge)
  const ROOT_HALF = HALF - 0.18;
  const seed = Number(params.seed) || 1337;
  const rng = layout.makeRng((Math.imul(seed, 2654435761) ^ 0x5f3759df) >>> 0);
  const rand = (a, b) => a + (b - a) * rng();

  /* ------------------------------------------------------------------ move table (generic + specials + clips) */
  // Debug staging (all optional, default off):
  //   ?fmove=<move>&fa=<attacker idx>&fv=<victim idx>[&fyaw=<anchor yaw>]  [&fmove2=..&fa2=..&fv2=..]
  // stages the move(s) at exactly t = 1 s (participants snapped to their marks, victims of ground moves start lying),
  // then repeats it whenever the pair is free again. Used for dense slow-motion still sequences.
  const stagings = [];
  let forced = null, forcedYaw = null;
  const DEFS = {};
  for (const [k, m] of Object.entries(MOVES)) DEFS[k] = { name: k, ...m };
  for (const [k, m] of Object.entries(SPECIALS)) DEFS[k] = { name: k, ...m };
  for (const [k, c] of Object.entries(HOLDS)) DEFS[k] = clipAsMove(k, { ...c, tags: ['hold'] });
  for (const [k, c] of Object.entries(GETUPS)) DEFS['getup_' + k] = clipAsMove('getup_' + k, { ...c, energy: 0.2, tags: ['getup'] });
  for (const [k, c] of Object.entries(TAUNTS)) DEFS['taunt_' + k] = clipAsMove('taunt_' + k, { ...c, energy: 0.5, tags: ['taunt'] });
  for (const d of Object.values(DEFS)) {
    d.roleNames = Object.keys(d.roles);
    d.rootC = {};
    for (const r of d.roleNames) d.rootC[r] = compileRoot(d.roles[r].root);
    d.hits = (d.hits || []).filter(Boolean).map((h) => {
      const [role, joint, mat] = h.at.split('.');
      return { ...h, role, joint, mat: mat === 'mat' || joint === 'mat', jointName: joint === 'mat' ? 'hips' : joint };
    }).sort((a, b) => a.t - b.t);
    d.ev = (d.ev || []).slice().sort((a, b) => a[0] - b[0]);
    d.end = d.end || {};
    d.tags = d.tags || [];
    d.energy = d.energy ?? 0.5;
    d.anchorRole = d.roleNames.find((r) => d.roles[r].anchor) || null;
    // footprint: every root key of every role, used to fit the move inside the ropes
    d.extent = 0;
    for (const r of d.roleNames) for (const k of d.rootC[r]) d.extent = Math.max(d.extent, Math.hypot(k.x, k.z));
  }
  for (const sfx of ['', '2']) {
    const d = DEFS[params['fmove' + sfx]];
    if (!d) continue;
    stagings.push({ def: d, a: Number(params['fa' + sfx] ?? (sfx ? 1 : 0)), v: Number(params['fv' + sfx] ?? (sfx ? 3 : 2)),
      b: params['fb' + sfx] !== undefined ? Number(params['fb' + sfx]) : -1 }); // fb: tag partner for double-team moves
  }
  if (stagings.length) { forced = stagings[0].def; forcedYaw = params.fyaw !== undefined ? Number(params.fyaw) : null; }
  const stagingOf = (i) => { for (const g of stagings) if (g.a === i || g.v === i || g.b === i) return g; return null; };
  const ATTACKS = Object.values(DEFS).filter((d) => !d.tags.includes('getup') && !d.tags.includes('taunt') && !d.tags.includes('double') && !d.tags.includes('hold'));
  const DOUBLES = Object.values(DEFS).filter((d) => d.tags.includes('double'));

  /* ------------------------------------------------------------------ fighters */
  const stanceSpec = (p) => p.stance;
  const F = fighters.map((f, i) => {
    const id = f.id || f.meta?.id || 'qb';
    const persona = PERSONA[id] || DEFAULT_PERSONA;
    const rig = f.rig;
    const dims = rig.dims;
    const anim = new Animator(rig, {
      stance: buildPose(stanceSpec(persona), dims),
      run: buildPose(POSES.run, dims),
      persona, floorY: MAT_Y,
    });
    anim.bounds = { cx: CX, cz: CZ, half: HALF - 0.12 }; // ankle limit: the toe still fits inside FIGHT_HALF
    // compile every role of every move for this rig (one-time)
    const lib = {};
    for (const d of Object.values(DEFS)) {
      lib[d.name] = {};
      for (const r of d.roleNames) {
        const keys = d.roles[r].keys;
        lib[d.name][r] = keys ? compileTrack(keys, dims, persona, r) : null;
      }
    }
    const rec = {
      i, f, id, rig, dims, persona, anim, lib, team: f.team || (i < 2 ? 'USA' : 'JPN'),
      pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), velS: new THREE.Vector3(),
      yaw: 0, runW: 0,
      mode: 'neutral', opp: -1, m: null, role: null, lie: null,
      think: rand(0.8, 2.2), downT: 0, strafe: rng() < 0.5 ? -1 : 1, strafeT: rand(1, 3), pause: 0,
      mark: { x: 0, z: 0, yaw: 0, look: -1 }, holdLook: -1,
      exprDefault: { qb: 'smug', jock: 'neutral', bosozoku: 'neutral', yakuza: 'smug' }[id] || 'neutral', expr: '', exprT: 0,
      lastMoveT: -10, lastMove: '', bx: 0, bz: 0, byaw: 0, groundHits: 0,
      chest: new THREE.Vector3(), head: new THREE.Vector3(),
      resolve: null,
    };
    rec.resolve = (spec, out) => resolveHand(rec, spec, out);
    return rec;
  });
  const N = F.length;
  const teamOf = (i) => F[i].team;

  // initial placement: teams on opposite sides, staggered so the first exchanges are already in frame
  const START = [[-1.3, -1.1], [-1.5, 1.4], [0.6, -1.2], [0.4, 1.5]];
  const usa = F.filter((r) => r.team === 'USA'), jpn = F.filter((r) => r.team !== 'USA');
  usa.forEach((r, k) => r.pos.set(CX + START[k % 2][0], MAT_Y, CZ + START[k % 2][1]));
  jpn.forEach((r, k) => r.pos.set(CX + START[2 + (k % 2)][0], MAT_Y, CZ + START[2 + (k % 2)][1]));
  // pairings: slot0 vs slot0, slot1 vs slot1 (swapped from time to time = tornado tag)
  function pairUp(swap) {
    for (let k = 0; k < usa.length; k++) {
      const a = usa[k], b = jpn[swap ? (k + 1) % jpn.length : k % jpn.length];
      if (!b) continue;
      a.opp = b.i; b.opp = a.i;
    }
  }
  let swapped = false;
  pairUp(false);
  for (const r of F) {
    const o = F[r.opp] || F[(r.i + 2) % N];
    r.yaw = Math.atan2(o.pos.x - r.pos.x, o.pos.z - r.pos.z);
    r.prev.copy(r.pos);
    r.f.setExpression?.(r.exprDefault);
  }

  /* ------------------------------------------------------------------ move instances (pooled) */
  const pool = [];
  for (let k = 0; k < 6; k++) pool.push({ active: false, def: null, t: 0, phase: 'run', wait: 0, ax: 0, az: 0, ayaw: 0, by: { A: null, V: null, B: null }, parts: [], hitI: 0, evI: 0, blend: 0.3, flags: 0 });
  const live = []; // active instances (array reused; at most pool.length)
  function grab() {
    for (const m of pool) if (!m.active) return m;
    return null;
  }

  /** Anchor-space -> world for the active anchor of m. */
  function toWorld(m, x, z, out) {
    const c = Math.cos(m.ayaw), s = Math.sin(m.ayaw);
    out.x = m.ax + x * c + z * s;
    out.z = m.az - x * s + z * c;
    return out;
  }

  /**
   * Stage a move. parts: list of [role, fighter]. Returns the instance or null (no pool slot / does not fit).
   * The anchor comes from (in order): the anchor role's current pose, the rope rule, or the best-scoring yaw around
   * the victim. Participants first walk to their start marks ('approach'), then the timeline runs.
   */
  function stage(def, A, V, B) {
    const m = grab();
    if (!m) return null;
    m.def = def; m.by.A = A || null; m.by.V = V || null; m.by.B = B || null;
    m.parts.length = 0;
    for (const r of def.roleNames) if (m.by[r]) m.parts.push(m.by[r]);
    if (!placeAnchor(m)) return null;
    m.active = true; m.t = 0; m.hitI = 0; m.evI = 0; m.phase = m.parts.length > 1 ? 'approach' : 'run'; m.wait = 0;
    for (const r of def.roleNames) {
      const P = m.by[r];
      if (!P) continue;
      P.m = m; P.role = r; P.mode = 'move';
      const k0 = def.rootC[r][0];
      toWorld(m, k0.x, k0.z, _rk);
      P.mark.x = _rk.x; P.mark.z = _rk.z; P.mark.yaw = m.ayaw + k0.yaw;
    }
    live.push(m);
    if (m.phase === 'run') begin(m);
    return m;
  }

  function placeAnchor(m) {
    const d = m.def;
    if (d.roleNames.length === 1 || d.anchorRole) { // from the anchoring fighter's own pose
      const r = d.anchorRole || 'A';
      const P = m.by[r];
      const k0 = d.rootC[r][0];
      m.ayaw = P.yaw - k0.yaw;
      const c = Math.cos(m.ayaw), s = Math.sin(m.ayaw);
      m.ax = P.pos.x - (k0.x * c + k0.z * s);
      m.az = P.pos.z - (-k0.x * s + k0.z * c);
      return d.roleNames.length === 1 || fits(m, 0.25); // solo clips always run (the root clamp keeps them inside)
    }
    const A = m.by.A, V = m.by.V;
    const kv = d.rootC.V[0];
    if (d.rope) {
      // rope moves: the anchor faces one of the four ropes, exactly d.rope + the run-in margin away from it
      let best = Infinity, bx = 0, bz = 0, byaw = 0;
      for (let q = 0; q < 4; q++) {
        const yaw = q * PI * 0.5; // facing +Z, +X, -Z, -X
        const fx = Math.round(Math.sin(yaw)), fz = Math.round(Math.cos(yaw));
        const along = ROOT_HALF - d.rope; // anchor coordinate along the facing axis: the victim's rope mark lands on the root limit
        // keep the lateral coordinate near the victim's, away from the corners
        const latV = fx !== 0 ? (V.pos.z - CZ) : (V.pos.x - CX);
        const lat = clamp(latV, -2.0, 2.0);
        const ax = CX + (fx !== 0 ? fx * along : lat), az = CZ + (fz !== 0 ? fz * along : lat);
        const cost = Math.hypot(A.pos.x - ax, A.pos.z - az) + Math.hypot(V.pos.x - ax - fx * kv.z, V.pos.z - az - fz * kv.z) + crowd(ax + fx * 2, az + fz * 2, m) * 3;
        if (cost < best) { best = cost; bx = ax; bz = az; byaw = yaw; }
      }
      m.ax = bx; m.az = bz; m.ayaw = byaw;
      return true;
    }
    // generic: keep the victim where it stands, choose the approach yaw that fits and is cheapest
    const base = forcedYaw !== null ? forcedYaw : Math.atan2(V.pos.x - A.pos.x, V.pos.z - A.pos.z);
    let best = Infinity, bestYaw = base;
    for (let q = 0; q < (forcedYaw !== null ? 1 : OFFS.length); q++) {
      const yaw = base + OFFS[q];
      m.ayaw = yaw;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      m.ax = V.pos.x - (kv.x * c + kv.z * s);
      m.az = V.pos.z - (-kv.x * s + kv.z * c);
      const out = overflow(m);
      if (out > 0.35) continue;
      // root path end: prefer set-ups whose action ends nearer the ring centre (keeps the show framed)
      const ke = d.rootC.V[d.rootC.V.length - 1];
      const ex = m.ax + ke.x * c + ke.z * s - CX, ez = m.az - ke.x * s + ke.z * c - CZ;
      const cost = Math.hypot(A.pos.x - m.ax, A.pos.z - m.az) * 0.6 + Math.abs(OFFS[q]) * 0.5 + out * 8 + crowd(m.ax, m.az, m) * 2 + Math.hypot(ex, ez) * 0.3;
      if (cost < best) { best = cost; bestYaw = yaw; }
    }
    if (best === Infinity) return false;
    m.ayaw = bestYaw;
    const c = Math.cos(bestYaw), s = Math.sin(bestYaw);
    m.ax = V.pos.x - (kv.x * c + kv.z * s);
    m.az = V.pos.z - (-kv.x * s + kv.z * c);
    // slide the whole set-up away from the other pair (both participants walk to their marks anyway)
    let px = 0, pz = 0;
    for (const Q of F) {
      if (Q === A || Q === V || Q === m.by.B) continue;
      const qx = Q.m && Q.m.phase === 'run' ? Q.m.ax : Q.pos.x, qz = Q.m && Q.m.phase === 'run' ? Q.m.az : Q.pos.z;
      const dx = m.ax - qx, dz = m.az - qz, dd = Math.hypot(dx, dz);
      if (dd < 2.6 && dd > 1e-3) { px += (dx / dd) * (2.6 - dd) * 0.6; pz += (dz / dd) * (2.6 - dd) * 0.6; }
    }
    const pl = Math.hypot(px, pz);
    if (pl > 1e-3) {
      const k = Math.min(1, 1.1 / pl), ox = m.ax, oz = m.az;
      m.ax += px * k; m.az += pz * k;
      if (!fits(m, 0.05)) { m.ax = ox; m.az = oz; }
    }
    return true;
  }
  const OFFS = [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2, PI];

  /** How far (m) the move's root path + lying bodies stick out of the allowed square. */
  function overflow(m) {
    const d = m.def;
    let worst = 0;
    for (const r of d.roleNames) {
      const keys = d.rootC[r];
      for (let k = 0; k < keys.length; k++) {
        toWorld(m, keys[k].x, keys[k].z, _rk);
        worst = Math.max(worst, Math.abs(_rk.x - CX) - ROOT_HALF, Math.abs(_rk.z - CZ) - ROOT_HALF);
      }
      if (d.end[r] === 'up' || d.end[r] === 'down') { // lying body: head/feet ~0.95 m along its axis, must stay off the ropes
        const kl = keys[keys.length - 1];
        const yaw = m.ayaw + kl.yaw;
        toWorld(m, kl.x, kl.z, _rk);
        for (let e = -1; e <= 1; e += 2) {
          const px = _rk.x + Math.sin(yaw) * 0.95 * e, pz = _rk.z + Math.cos(yaw) * 0.95 * e;
          worst = Math.max(worst, Math.abs(px - CX) - (ROPE - 0.2), Math.abs(pz - CZ) - (ROPE - 0.2));
        }
      }
    }
    return worst;
  }
  const fits = (m, tol) => overflow(m) <= tol;

  /** Crowding of a spot by fighters not in move m (0 = clear). */
  function crowd(x, z, m) {
    let c = 0;
    for (const P of F) {
      if (P.m === m || (m && (P === m.by.A || P === m.by.V || P === m.by.B))) continue;
      const dd = Math.hypot(P.pos.x - x, P.pos.z - z);
      c += Math.max(0, 1.8 - dd);
    }
    return c;
  }

  function begin(m) {
    m.phase = 'run'; m.t = 0;
    const d = m.def;
    for (const r of d.roleNames) {
      const P = m.by[r];
      if (!P) continue;
      const k0 = d.rootC[r][0];
      toWorld(m, k0.x, k0.z, _rk);
      // residual offset from the start mark, blended out over the first moments of the move
      P.bx = P.pos.x - _rk.x; P.bz = P.pos.z - _rk.z; P.byaw = wrap(P.yaw - (m.ayaw + k0.yaw));
      const tr = P.lib[d.name][r];
      if (tr) { P.anim.play(tr, 0.22, 0); P.anim.extTime = true; }
      else if (P.anim.track) { P.anim.play(null, 0.3); P.anim.extTime = false; }
      P.lie = null;
    }
  }

  function finish(m) {
    const d = m.def;
    for (const r of d.roleNames) {
      const P = m.by[r];
      if (!P) continue;
      P.m = null; P.role = null;
      const e = d.end[r] || 'loco';
      if (e === 'up' || e === 'down') {
        P.mode = 'down'; P.lie = e; P.downT = rand(1.6, 3.2) + (d.tags.includes('big') ? 0.8 : 0);
        P.anim.extTime = true; // hold the last (lying) key
        const turn = d.endTurn?.[r];
        if (turn) { // the last key was the standard lying pose turned by `turn`: re-root so it is the plain pose again
          P.yaw = wrap(P.yaw + turn);
          P.anim.play(P.lib[e === 'up' ? 'hold_up' : 'hold_down'].A, 0, 0);
        }
      } else {
        P.mode = 'neutral'; P.anim.extTime = false;
        if (P.anim.track) P.anim.play(null, 0.35);
        // neutral circling between exchanges; whoever just took a beating answers a little sooner
        P.think = r === 'V' ? rand(0.9, 2.0) : d.tags.includes('big') ? rand(2.0, 3.4) : rand(1.3, 2.6);
      }
      if (r === 'V' && (e === 'up' || e === 'down') && d.tags.includes('ground')) P.groundHits = (P.groundHits || 0) + 1;
      if (r === 'A' && d.tags.includes('getup')) P.groundHits = 0;
      P.lastMoveT = clock;
    }
    m.active = false;
    const k = live.indexOf(m);
    if (k >= 0) live.splice(k, 1);
  }

  function abort(m) { // approach failed: release everybody
    for (const r of m.def.roleNames) {
      const P = m.by[r];
      if (!P) continue;
      P.m = null; P.role = null; P.mode = P.lie ? 'down' : 'neutral'; P.think = rand(0.3, 1.0);
    }
    m.active = false;
    const k = live.indexOf(m);
    if (k >= 0) live.splice(k, 1);
  }

  /* ------------------------------------------------------------------ contacts, events, expressions */
  const impact = { position: new THREE.Vector3(), strength: 0, kind: 'hit' };
  function fireHit(m, h) {
    const P = m.by[h.role];
    if (P) {
      const j = P.rig.joints[h.jointName] || P.rig.joints.hips;
      j.updateWorldMatrix(true, false);
      impact.position.setFromMatrixPosition(j.matrixWorld);
      if (h.mat) impact.position.y = MAT_Y + 0.03;
      impact.strength = h.s; impact.kind = h.kind;
      if (h.s > 0) ctx.emit?.('impact', impact);
    }
    if (h.fl) { const T = m.by[h.fl[0]]; T?.anim.hit(h.fl[3] ?? 1, h.fl[1], h.fl[2]); }
    if (h.ex) { const T = m.by[h.ex[0]]; if (T) express(T, h.ex[1], 1.6); }
    if (h.kind !== 'rope' && h.s > 0.25) hype = Math.max(hype, h.s);
  }
  function fireEvent(m, e) {
    const P = m.by[e[1]];
    if (!P) return;
    if (e[2] === 'expr') express(P, e[3], 1.8);
    else if (e[2] === 'prop') P.f.showProp?.(e[3], e[4]);
  }
  function express(P, name, hold) {
    if (P.expr !== name) { P.f.setExpression?.(name); P.expr = name; }
    P.exprT = hold;
  }

  /* ------------------------------------------------------------------ hand IK target resolution */
  function resolveHand(P, spec, out) {
    let T = P;
    if (spec.who !== 'self') {
      const m = P.m;
      if (!m) return false;
      T = m.by[spec.who];
      if (!T) return false;
    }
    const j = T.rig.joints[spec.j];
    if (!j) return false;
    const k = T.dims.height / 1.9;
    out.set(spec.o[0] * k, spec.o[1] * k, spec.o[2] * k).applyMatrix4(j.matrixWorld);
    return true;
  }

  /* ------------------------------------------------------------------ decisions */
  let clock = 0, nextTaunt = rand(9, 13), tauntDue = false, nextSwap = rand(14, 20), nextDouble = rand(18, 26);
  let hype = 0;
  stagings.forEach((g, k) => {
    const A = F[g.a], V = F[g.v];
    if (!A || !V) return;
    A.opp = g.v; V.opp = g.a; A.think = 0; V.think = 1e9;
    g.spotX = CX + (stagings.length > 1 ? (k ? 1.9 : -1.9) : 0); g.spotZ = CZ + (stagings.length > 1 ? 0.3 : 0);
    V.pos.set(g.spotX, MAT_Y, g.spotZ); A.pos.set(g.spotX - 1.2, MAT_Y, g.spotZ);
    if (g.b >= 0 && F[g.b]) { F[g.b].pos.set(g.spotX - 1.2, MAT_Y, g.spotZ + 0.9); F[g.b].think = 1e9; }
    V.yaw = -PI / 2; A.yaw = PI / 2;
    if (g.def.need === 'up' || g.def.need === 'down') { // ground move: the victim starts lying
      V.mode = 'down'; V.lie = g.def.need; V.downT = 1e9;
      V.anim.play(V.lib[g.def.need === 'up' ? 'hold_up' : 'hold_down'].A, 0); V.anim.extTime = true;
    }
  });

  const available = (P) => P.mode === 'neutral';
  const canPerform = (d, P) => !d.who || d.who.includes(P.id);
  const pickBuf = [];

  function chooseAttack(A, V) {
    pickBuf.length = 0;
    let total = 0;
    const vDown = V.mode === 'down';
    for (const d of ATTACKS) {
      if (!canPerform(d, A)) continue;
      const need = d.need || 'stand';
      if (vDown ? need !== V.lie : need !== 'stand') continue;
      if (vDown && (V.downT < 1.6 || (V.groundHits || 0) >= 1)) continue; // one ground attack per knockdown
      let w = d.weight ?? 1;
      if (d.who) w *= 2.2; // signatures show up often (it is a demo loop)
      if (d.name === A.lastMove) w *= 0.15;
      if (d.tags.includes('big') && hype > 0.8) w *= 0.6;
      pickBuf.push(d, w); total += w;
    }
    let r = rng() * total;
    for (let k = 0; k < pickBuf.length; k += 2) { r -= pickBuf[k + 1]; if (r <= 0) return pickBuf[k]; }
    return pickBuf.length ? pickBuf[pickBuf.length - 2] : null;
  }

  function decide(dt) {
    clock += dt;
    // scheduler clocks
    if (clock > nextTaunt) tauntDue = true;
    if (clock > nextSwap) {
      let busy = 0;
      for (const P of F) if (P.mode === 'move') busy++;
      if (busy <= 2) { swapped = !swapped; pairUp(swapped); nextSwap = clock + rand(14, 22); }
    }
    for (const P of F) {
      if (P.mode === 'down') {
        P.downT -= dt;
        if (P.downT <= 0) { // get up
          const d = DEFS[P.lie === 'down' ? 'getup_fromFront' : 'getup_fromBack'];
          const m = stage(d, P);
          if (m) express(P, 'hurt', 1.2);
          else P.downT = 0.3;
        }
        continue;
      }
      if (P.mode !== 'neutral') continue;
      P.think -= dt;
      if (P.think > 0) continue;
      const O = F[P.opp];
      if (forced) {
        const g = stagingOf(P.i);
        if (!g || g.a !== P.i || !O || !(available(O) || O.mode === 'down')) { P.think = 0.5; continue; }
        if (clock < 1) { P.think = 1 - clock; continue; }
        const need = g.def.need || 'stand';
        if ((O.mode === 'down' ? O.lie : 'stand') !== need) { P.think = 0.4; continue; }
        const m = stage(g.def, P, O, g.b >= 0 ? F[g.b] : undefined);
        if (!m) { P.think = 0.5; continue; }
        // snap everyone to their marks and start right now (deterministic timing for still sequences)
        for (const Q of m.parts) { Q.pos.set(Q.mark.x, MAT_Y, Q.mark.z); Q.yaw = Q.mark.yaw; Q.vel.set(0, 0, 0); Q.anim.resetFeet(); }
        begin(m);
        g.t0 = clock;
        continue;
      }
      // big signature taunt when the opponent is down
      if (tauntDue && O && O.mode === 'down' && O.downT > 1.6) {
        const tn = SIGNATURE_TAUNT[P.id] || 'beckon';
        if (stage(DEFS['taunt_' + tn], P)) { tauntDue = false; nextTaunt = clock + rand(12, 18); hype = 1; continue; }
      }
      // double team: my opponent is down, my partner is busy with a standing opponent -> help out
      // (or, when long overdue, two fresh partners simply gang up on one opponent: tornado-tag chaos)
      if (clock > nextDouble && O && ((O.mode === 'down' && O.downT > 1.2) || clock > nextDouble + 8) && DOUBLES.length) {
        const mate = F.find((Q) => Q !== P && Q.team === P.team);
        const W = mate && F[mate.opp];
        if (mate && W && available(mate) && available(W) && W.team !== P.team) {
          const d = DOUBLES[Math.floor(rng() * DOUBLES.length)];
          if (stage(d, mate, W, P)) { nextDouble = clock + rand(22, 32); express(P, 'shout', 1.5); continue; }
        }
      }
      if (!O || !(available(O) || O.mode === 'down')) { P.think = rand(0.3, 0.8); continue; }
      // initiative: whoever was hit last is a bit more likely to answer
      if (O.mode !== 'down' && O.think < 0 && rng() < 0.5) { P.think = rand(0.2, 0.6); continue; }
      const d = chooseAttack(P, O);
      if (d && stage(d, P, O)) { P.lastMove = d.name; continue; }
      P.think = rand(0.6, 1.4);
    }
    if (tauntDue && clock > nextTaunt + 8) { // nobody went down for a while: taunt anyway
      const P = F.find((Q) => available(Q) && Q.think < 0.6);
      if (P) {
        const tn = rng() < 0.6 ? (SIGNATURE_TAUNT[P.id] || 'beckon') : 'beckon';
        if (stage(DEFS['taunt_' + tn], P)) { tauntDue = false; nextTaunt = clock + rand(12, 18); }
      }
    }
  }

  /* ------------------------------------------------------------------ locomotion steering */
  const des = new THREE.Vector3();
  function steer(P, dt) {
    const pers = P.persona;
    des.set(0, 0, 0);
    let face = P.yaw, run = 0, maxSp = pers.speed * 0.75;
    const O = F[P.opp];
    if (P.mode === 'neutral' && O) {
      const dx = P.pos.x - O.pos.x, dz = P.pos.z - O.pos.z;
      const dist = Math.hypot(dx, dz) || 1e-3;
      const gS = forced ? stagingOf(P.i) : null;
      if (gS && gS.v === P.i) { // debug staging: the victim waits on its spot
        des.set((gS.spotX - P.pos.x) * 2, 0, (gS.spotZ - P.pos.z) * 2);
        P.yaw = approachAngle(P.yaw, Math.atan2(O.pos.x - P.pos.x, O.pos.z - P.pos.z), 4, dt);
        P.vel.x = approach(P.vel.x, des.x, 4, dt); P.vel.z = approach(P.vel.z, des.z, 4, dt);
        P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.runW = 0;
        return;
      }
      const busy = O.mode === 'move' && O.m && !O.m.parts.includes(P);
      const want = O.mode === 'down' ? 1.7 : busy ? 2.4 : pers.neutralDist;
      const nx = dx / dist, nz = dz / dist;
      // radial: hold the circling distance; tangential: strafe around the opponent with pauses
      const radial = clamp((want - dist) * 1.6, -2.5, 1.2);
      P.strafeT -= dt;
      if (P.strafeT <= 0) {
        P.strafeT = rand(1.2, 3.2);
        P.pause = rng() < 0.3 ? rand(0.4, 1.1) : 0;
        if (rng() < 0.55) P.strafe = -P.strafe;
      }
      if (P.pause > 0) P.pause -= dt;
      const tang = P.pause > 0 ? 0 : 0.55 * P.strafe * pers.speed / 1.3;
      des.set(nx * radial - nz * tang, 0, nz * radial + nx * tang);
      if (forced && !stagingOf(P.i)) { // debug staging: bystanders keep to the far corner
        const px = CX + 3.3 - (P.i % 2) * 1.3, pz = CZ + 3.4;
        des.set((px - P.pos.x) * 1.5, 0, (pz - P.pos.z) * 1.5);
      }
      // drift toward the ring centre when far out (keeps the action framed and off the ropes)
      const cx = CX - P.pos.x, cz = CZ - P.pos.z, cd = Math.hypot(cx, cz);
      if (cd > 1.2) { des.x += (cx / cd) * (cd - 1.2) * 0.45; des.z += (cz / cd) * (cd - 1.2) * 0.45; }
      face = Math.atan2(O.pos.x - P.pos.x, O.pos.z - P.pos.z);
      if (dist > 3.6) { run = 1; maxSp = pers.speed * 2.1; }
    } else if (P.mode === 'move' && P.m && P.m.phase === 'approach') {
      const dx = P.mark.x - P.pos.x, dz = P.mark.z - P.pos.z;
      const dist = Math.hypot(dx, dz);
      const sp = Math.min(pers.speed * (dist > 2.2 ? 2.1 : 1.0), dist * 3.2);
      if (dist > 1e-3) des.set((dx / dist) * sp, 0, (dz / dist) * sp);
      if (dist > 2.2) run = 1;
      // face the partner while closing in, then the start yaw
      const other = P.role === 'V' ? P.m.by.A : P.m.by.V;
      const toOther = other ? Math.atan2(other.pos.x - P.pos.x, other.pos.z - P.pos.z) : P.mark.yaw;
      face = run ? Math.atan2(dx, dz) : (dist < 0.45 ? P.mark.yaw : toOther);
      maxSp = run ? pers.speed * 2.1 : pers.speed;
    } else if (P.mode === 'neutral') {
      face = P.yaw;
    }
    // separation from every other body (standing = disc, lying = three discs along the body)
    for (const Q of F) {
      if (Q === P) continue;
      if (P.m && Q.m === P.m) continue;
      sep(P, Q.pos.x, Q.pos.z, 0.82, 3.2);
      // walking to a mark: side-step around bodies in the way instead of pushing through them
      if (P.m && P.m.phase === 'approach') {
        const dx = Q.pos.x - P.pos.x, dz = Q.pos.z - P.pos.z, dd = Math.hypot(dx, dz), sp = Math.hypot(des.x, des.z);
        if (dd < 1.2 && sp > 1e-3 && (dx * des.x + dz * des.z) > 0) {
          const side = (des.x * dz - des.z * dx) > 0 ? 1 : -1, k = (1.2 - dd) * 2.4;
          des.x += (des.z / sp) * side * k; des.z -= (des.x / sp) * side * k;
        }
      }
      // pairs keep some room from each other (so two fights don't merge into one scrum)
      if (P.mode === 'neutral' && Q !== F[P.opp] && !forced) sep(P, Q.pos.x, Q.pos.z, 2.0, 0.9);
      if (Q.lie || (Q.mode === 'move' && Q.anim.groundW > 0.5)) {
        const s = Math.sin(Q.yaw), c = Math.cos(Q.yaw);
        sep(P, Q.pos.x + s * 0.65, Q.pos.z + c * 0.65, 0.72, 3.2);
        sep(P, Q.pos.x - s * 0.65, Q.pos.z - c * 0.65, 0.72, 3.2);
      }
    }
    // the ropes
    const lim = ROOT_HALF - 0.25;
    const ox = P.pos.x - CX, oz = P.pos.z - CZ;
    if (ox > lim) des.x -= (ox - lim) * 6; if (ox < -lim) des.x -= (ox + lim) * 6;
    if (oz > lim) des.z -= (oz - lim) * 6; if (oz < -lim) des.z -= (oz + lim) * 6;
    const sp = Math.hypot(des.x, des.z);
    if (sp > maxSp) des.multiplyScalar(maxSp / sp);
    // acceleration-limited velocity (weight): heavier bullies change direction more slowly
    const acc = run ? 5 : 3.6 / (P.dims.girth || 1);
    P.vel.x = approach(P.vel.x, des.x, acc, dt);
    P.vel.z = approach(P.vel.z, des.z, acc, dt);
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    P.yaw = approachAngle(P.yaw, face, run ? 7 : 5, dt);
    P.runW = approach(P.runW, run ? 1 : 0, 5, dt);
  }
  function sep(P, x, z, r, k) {
    const dx = P.pos.x - x, dz = P.pos.z - z, d = Math.hypot(dx, dz);
    if (d >= r || d < 1e-4) return;
    const push = ((r - d) / r) * k;
    des.x += (dx / d) * push; des.z += (dz / d) * push;
  }

  /* ------------------------------------------------------------------ move playback */
  function runMoves(dt) {
    for (let k = live.length - 1; k >= 0; k--) {
      const m = live[k];
      const d = m.def;
      if (m.phase === 'approach') {
        m.wait += dt;
        let ready = true, far = 0;
        for (const P of m.parts) {
          const e = Math.hypot(P.mark.x - P.pos.x, P.mark.z - P.pos.z);
          far = Math.max(far, e);
          if (e > 0.16 || Math.abs(wrap(P.mark.yaw - P.yaw)) > 0.35) ready = false;
        }
        if (ready || (m.wait > 2.6 && far < 0.7)) begin(m);
        else if (m.wait > 4) { abort(m); continue; }
        continue;
      }
      m.t += dt;
      const t = m.t;
      while (m.hitI < d.hits.length && d.hits[m.hitI].t <= t) fireHit(m, d.hits[m.hitI++]);
      while (m.evI < d.ev.length && d.ev[m.evI][0] <= t) fireEvent(m, d.ev[m.evI++]);
      const bw = 1 - smoothstep(0, m.blend, t);
      for (const r of d.roleNames) {
        const P = m.by[r];
        if (!P) continue;
        sampleRoot(d.rootC[r], t, _rk);
        const yaw = m.ayaw + _rk.yaw;
        toWorld(m, _rk.x, _rk.z, _rk);
        const nx = _rk.x + P.bx * bw, nz = _rk.z + P.bz * bw;
        if (dt > 0) { P.vel.x = (nx - P.pos.x) / dt; P.vel.z = (nz - P.pos.z) / dt; }
        P.pos.x = nx; P.pos.z = nz;
        P.yaw = yaw + P.byaw * bw;
        P.anim.time = t;
        P.runW = approach(P.runW, 0, 6, dt);
      }
      if (t >= d.dur) finish(m);
    }
  }

  /* ------------------------------------------------------------------ focus for the camera */
  // radius: every fighter around the centre (wide shots); heroRadius: the headline group only — the pair, or all
  // three bodies of a double-team move — so close shots can frame the action without zooming out for the whole ring
  const focus = { center: new THREE.Vector3(CX, MAT_Y + 1.1, CZ), radius: 3, heroRadius: 1.6, intensity: 0.4, heroes: [0, 2] };
  const fC = { v: new THREE.Vector3() }, fR = { x: 3, v: 0 }, fH = { x: 1.6, v: 0 }, fI = { x: 0.4, v: 0 };
  const fTarget = new THREE.Vector3();
  let heroM = null, heroHold = 0;
  function updateFocus(dt) {
    // headline: the most energetic running move (held for a while so the camera is not yanked around)
    heroHold -= dt;
    let best = null, be = -1;
    for (const m of live) {
      if (m.phase !== 'run' || m.parts.length < 2) continue;
      const e = m.def.energy + (m === heroM ? 0.25 : 0);
      if (e > be) { be = e; best = m; }
    }
    if (best && (heroHold <= 0 || !heroM || !heroM.active || best.def.energy > heroM.def.energy + 0.3)) {
      if (best !== heroM) { heroM = best; heroHold = 2.5; }
    }
    if (heroM && !heroM.active) heroM = null;
    let ha, hb;
    if (heroM) { ha = heroM.by.A.i; hb = (heroM.by.V || heroM.by.B || heroM.by.A).i; }
    else {
      ha = focus.heroes[0]; hb = F[ha] ? F[ha].opp : focus.heroes[1]; if (hb < 0) hb = (ha + 2) % N;
      // nobody headlining and both of the pair are on the mat: frame whoever is still on their feet (the next
      // attack comes from them) instead of two bodies lying in mid-frame with the live pair cut at the edge
      if (F[ha].mode === 'down' && F[hb].mode === 'down') {
        let s = -1;
        for (let i = 0; i < N; i++) if (F[i].mode !== 'down') { s = i; break; }
        if (s >= 0) {
          ha = s; hb = F[s].opp >= 0 && F[F[s].opp].mode !== 'down' ? F[s].opp : -1;
          for (let i = 0; i < N && hb < 0; i++) if (i !== s && F[i].mode !== 'down') hb = i;
          if (hb < 0) hb = F[s].opp >= 0 ? F[s].opp : (s + 2) % N;
        }
      }
    }
    focus.heroes[0] = ha; focus.heroes[1] = hb;
    // centre: headline pair's chests, with a little pull toward the whole group
    fTarget.set(0, 0, 0);
    for (const P of F) fTarget.addScaledVector(P.chest, 0.1 / N);
    fTarget.addScaledVector(F[ha].chest, 0.45).addScaledVector(F[hb].chest, 0.45);
    fTarget.y = clamp(fTarget.y, MAT_Y + 0.7, MAT_Y + 1.6);
    damp3(focus.center, fC.v, fTarget, 0.55, dt);
    let rad = 0;
    for (const P of F) rad = Math.max(rad, Math.hypot(P.pos.x - focus.center.x, P.pos.z - focus.center.z));
    focus.radius = damp(fR, clamp(rad + 0.6, 1.2, 7), 0.9, dt);
    let hr = Math.max(Math.hypot(F[ha].pos.x - focus.center.x, F[ha].pos.z - focus.center.z), Math.hypot(F[hb].pos.x - focus.center.x, F[hb].pos.z - focus.center.z));
    if (heroM) for (const P of heroM.parts) hr = Math.max(hr, Math.hypot(P.pos.x - focus.center.x, P.pos.z - focus.center.z));
    focus.heroRadius = damp(fH, clamp(hr + 0.6, 1.0, 7), 0.9, dt);
    let it = 0.25;
    for (const m of live) if (m.phase === 'run') it = Math.max(it, m.def.energy * (0.55 + 0.45 * smoothstep(0, 0.6, m.t)));
    it = Math.max(it, hype);
    focus.intensity = clamp(damp(fI, it, 0.5, dt), 0, 1);
    hype = Math.max(0, hype - dt * 0.6);
  }

  /* ------------------------------------------------------------------ per-frame */
  function update(dt, t) {
    dt = Math.min(dt || 0, 0.1);
    if (dt > 0) decide(dt);
    runMoves(dt);
    for (const P of F) {
      if (P.mode === 'neutral' || (P.mode === 'move' && P.m && P.m.phase === 'approach')) steer(P, dt);
      else if (P.mode === 'down' && dt > 0) { P.vel.set(0, 0, 0); }
      // feet within FIGHT_HALF: clamp the root (stance width is ~0.18 m either side)
      P.pos.x = clamp(P.pos.x, CX - ROOT_HALF, CX + ROOT_HALF);
      P.pos.z = clamp(P.pos.z, CZ - ROOT_HALF, CZ + ROOT_HALF);
      P.pos.y = MAT_Y;
      const root = P.f.root || P.rig.root;
      root.position.copy(P.pos);
      root.rotation.set(0, P.yaw, 0);
      // animator inputs
      const A = P.anim;
      if (dt > 0) P.velS.lerp(P.vel, 1 - Math.exp(-12 * dt));
      A.vel.copy(P.velS); A.speed = Math.hypot(P.velS.x, P.velS.z); A.yaw = P.yaw; A.runW = P.runW;
      // look at the opponent / partner
      const O = P.m ? (P.role === 'V' ? P.m.by.A : P.m.by.V) : F[P.opp];
      if (O) {
        const dx = O.head.x - P.pos.x, dz = O.head.z - P.pos.z;
        A.lookYaw = wrap(Math.atan2(dx, dz) - P.yaw);
        A.lookPitch = clamp(-Math.atan2(O.head.y - (P.head.y || MAT_Y + 1.7), Math.hypot(dx, dz) + 0.3), -0.6, 0.6);
      }
      if (P.exprT > 0 && dt > 0) { P.exprT -= dt; if (P.exprT <= 0 && P.mode !== 'down') express(P, P.exprDefault, 0); }
    }
    // FK + legs + body floor, then hands (hands read other bodies, so they go last)
    for (const P of F) {
      P.anim.pose(dt, t);
      P.anim.solveLegs(dt);
      P.anim.floorBody();
    }
    for (const P of F) {
      P.anim.solveHands(P.resolve);
      P.rig.joints.chest.getWorldPosition(P.chest);
      P.rig.joints.head.getWorldPosition(P.head);
    }
    updateFocus(dt);
  }

  // settle the first frame (feet planted, focus snapped)
  update(0, 0);
  focus.center.copy(fTarget);

  const api = {
    update,
    getFocus() { return focus; },
    // debug / inspection (not part of the contract)
    _state() { return F.map((P) => ({ id: P.id, mode: P.mode, move: P.m?.def.name, phase: P.m?.phase, mt: P.m ? +P.m.t.toFixed(2) : 0, role: P.role, lie: P.lie, pos: P.pos.toArray().map((v) => +v.toFixed(2)) })); },
  };
  if (typeof window !== 'undefined') window.__BR_FIGHT = api;
  return api;
}
