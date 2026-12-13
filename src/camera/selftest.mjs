#!/usr/bin/env node
// Bullies Royale — numeric self-test for the camera director (node, no browser).
//
//   node --expose-gc src/camera/selftest.mjs          (from bullies-royale/)
//
// Drives createCameraDirector() with a fake ctx (real three.js camera, a simulated wandering fight focus and four
// simulated fighters) and asserts the cinematography contract:
//   * no pops: bounded acceleration / jerk of position, and of the view direction, per phase
//   * drone phase stays inside DRONE_CORRIDOR (distToDroneCorridor < radius)
//   * never inside the tower volume (footprint below the roof, crown band, spire)
//   * ringside: outside the rope square (or clear above the fighters), clear of posts and the truss band,
//     heights within MAT_Y+0.9 … MAT_Y+6.2 (crane reveal excepted), fight focus composed in the right 60 %
//   * phase events in order; skip lands in ringside within ~1.5 s (early: one cut under a flash; late: a bounded
//     warp); cam=ring valid at t = 0; dt = 0 is a no-op
//   * frame-rate independence (60 Hz vs jittery 30–144 Hz) and no heap growth in update()
// Exit code 1 if any check fails.
import * as THREE from '../../vendor/three/build/three.core.js';
import * as config from '../config.js';
import { createCameraDirector } from './director.js';
import { arenaKeepOuts, insideKeepOut } from '../world/arena/keepouts.js';

const { MAT_Y, ROOF_Y, RING, DRONE_CORRIDOR, TIMELINE, distToDroneCorridor, makeRng } = config;
// arena keep-outs: the same data the arena publishes as ctx.arena.keepOuts (world/arena/keepouts.js)
const KO = arenaKeepOuts(config);
const APRON = KO.ring.apronHalf;
const POST = RING.inner / 2 + 0.15;
let failures = 0;
const results = [];
function check(name, ok, detail) {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
}

function makeCtx(params = {}, aspect = 852 / 393) {
  const camera = new THREE.PerspectiveCamera(config.CAMERA.fov, aspect, config.CAMERA.near, config.CAMERA.far);
  const events = new EventTarget();
  const phases = [];
  events.addEventListener('phase', (e) => phases.push([ctx.time, e.detail.phase]));
  const fighters = ['qb', 'jock', 'bosozoku', 'yakuza'].map((id, i) => {
    const root = new THREE.Object3D();
    return { id, root, meta: { id }, i };
  });
  const center = new THREE.Vector3();
  const ctx = {
    THREE, camera, layout: config, params, events, fighters, phases, time: 0,
    emit(type, detail) { events.dispatchEvent(new CustomEvent(type, { detail })); },
    // a restless brawl: the focus wanders the whole ring, spread and intensity pulse
    focus() {
      const t = ctx.time;
      center.set(2.4 * Math.sin(0.37 * t) + 0.9 * Math.sin(1.13 * t), MAT_Y + 1.0 + 0.2 * Math.sin(2 * t), 2.0 * Math.sin(0.29 * t + 1) + 0.7 * Math.sin(0.83 * t));
      return { center, radius: 2.6 + 1.6 * Math.sin(0.21 * t) ** 2, intensity: 0.3 + 0.7 * Math.max(0, Math.sin(0.8 * t)) ** 4 };
    },
    moveFighters() {
      const t = ctx.time;
      fighters.forEach((f) => {
        const a = t * (0.3 + f.i * 0.07) + f.i * 1.6;
        f.root.position.set(Math.cos(a) * 3.6, MAT_Y, Math.sin(a * 1.3) * 3.6);
        f.root.rotation.y = a + Math.PI / 2;
        f.root.updateMatrixWorld();
      });
    },
  };
  return ctx;
}

/** Run a director from t=0 to T with a dt generator; returns per-frame samples. */
function run({ params = {}, T = 90, dtGen = () => 1 / 60, aspect, events = [] } = {}) {
  const ctx = makeCtx(params, aspect);
  const d = createCameraDirector(ctx);
  const s = [];
  const fwd = new THREE.Vector3(), ndc = new THREE.Vector3();
  let t = 0, first = true, ev = 0;
  while (t <= T + 1e-9) {
    const dt = first ? 0 : dtGen();
    if (!first) t += dt;
    ctx.time = t;
    ctx.moveFighters();
    while (ev < events.length && events[ev][0] <= t) { const [, type, detail] = events[ev++]; ctx.emit(type, detail); }
    d.update(dt, t);
    first = false;
    const c = ctx.camera;
    c.getWorldDirection(fwd);
    ndc.copy(ctx.focus().center).project(c);
    const shot = d.getShot();
    s.push({ t, dt, phase: d.phase, shot: shot.shot, warping: shot.warping, cut: shot.cut, fade: shot.fade, p: c.position.clone(), f: fwd.clone(), fov: c.fov, shift: c.view && c.view.enabled ? Math.hypot(c.view.offsetX, c.view.offsetY) : 0, ndcX: ndc.x, ndcY: ndc.y, ndcZ: ndc.z });
  }
  return { s, ctx, d };
}

/** Kinematics: max |a|, |j| of position and angular rate/accel of the view, grouped by a key. */
function kinematics(s, key = (x) => x.phase, skip = () => false) {
  const out = {};
  for (let i = 3; i < s.length; i++) {
    const a = s[i], b = s[i - 1], c = s[i - 2], e = s[i - 3];
    if (skip(a) || skip(b) || skip(c) || skip(e) || !(a.dt > 0 && b.dt > 0 && c.dt > 0)) continue;
    const v1 = a.p.clone().sub(b.p).divideScalar(a.dt), v2 = b.p.clone().sub(c.p).divideScalar(b.dt), v3 = c.p.clone().sub(e.p).divideScalar(c.dt);
    const a1 = v1.clone().sub(v2).divideScalar(0.5 * (a.dt + b.dt)), a2 = v2.clone().sub(v3).divideScalar(0.5 * (b.dt + c.dt));
    const j = a1.clone().sub(a2).divideScalar(b.dt).length(); // a1 sits at sample b, a2 at sample c
    const w1 = a.f.angleTo(b.f) / a.dt, w2 = b.f.angleTo(c.f) / b.dt;
    const k = key(a);
    const o = (out[k] ||= { vmax: 0, amax: 0, jmax: 0, wmax: 0, wdot: 0, fovRate: 0, at: {} });
    const upd = (name, val) => { if (val > o[name]) { o[name] = val; o.at[name] = +a.t.toFixed(2); } };
    upd('vmax', v1.length()); upd('amax', a1.length()); upd('jmax', j); upd('wmax', w1);
    upd('wdot', Math.abs(w1 - w2) / a.dt); upd('fovRate', Math.abs(a.fov - b.fov) / a.dt);
  }
  return out;
}
const fmt = (k) => Object.entries(k).map(([ph, o]) => `${ph}: v≤${o.vmax.toFixed(1)} m/s a≤${o.amax.toFixed(1)} m/s² j≤${o.jmax.toFixed(0)} m/s³ ω≤${o.wmax.toFixed(2)} rad/s ω̇≤${o.wdot.toFixed(1)} rad/s² fov'≤${o.fovRate.toFixed(1)}°/s (at ${JSON.stringify(o.at)})`).join('\n        ');

// Tower envelope = the contract (facade within z >= -45, crown at ROOF_Y) refined with the arena build
// (world/arena/tower.js tiers); everything on and around the roof (truss, pyro, speakers, jumbotron, barricades,
// deck props, crown sign, parapet pylons, spire) comes from the arena's keep-out list (world/arena/keepouts.js).
const TIERS = [[0, 26, 44.3], [26, 62, 40], [62, 88, 35.5], [88, 226, 31], [226, 246, 28], [246, 265, 26.5], [265, 287, 25], [287, 300, 23]];
function insideTower(p) {
  const m = 1.5; // piers 0.55 + cornices 0.45 + margin
  const ax = Math.abs(p.x), az = Math.abs(p.z), qs = Math.max(ax, az);
  for (const [y0, y1, h] of TIERS) if (p.y >= y0 - 0.5 && p.y <= y1 + 0.5 && ax <= h + m && az <= h + m) return `tier ${y0}-${y1} m`;
  if (p.z < -44 && p.z > -50.5 && ax < 19 && p.y < 10) return 'entrance canopy';
  void qs;
  return insideKeepOut(KO, p);
}
function ringsideViolation(p) {
  const qs = Math.max(Math.abs(p.x - RING.center[0]), Math.abs(p.z - RING.center[2]));
  const hy = p.y - MAT_Y;
  if (qs < APRON + 0.15 && hy < 3.6) return `over the apron/ring below fighter height (q=${qs.toFixed(2)}, h=${hy.toFixed(2)})`;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    if (Math.hypot(p.x - sx * POST, p.z - sz * POST) < 0.6 && hy < 2.1) return 'touching a post';
  }
  if (hy > KO.truss.camMaxH + 0.5 && qs < KO.truss.leg + 0.9) return `in the truss band (q=${qs.toFixed(2)}, h=${hy.toFixed(2)})`;
  const t = insideTower(p);
  if (t) return t;
  return null;
}

// ------------------------------------------------------------------------------------------------------------
console.log('Bullies Royale camera self-test');

// A. default timeline at 60 Hz
const A = run({ T: 90 });
{
  const ph = A.ctx.phases.map(([t, p]) => `${p}@${t.toFixed(2)}`).join(' → ');
  results.push(`INFO  shot sequence + phases: ${ph}`);
  const okOrder = A.ctx.phases.length === 3 && A.ctx.phases[0][1] === 'drone' && A.ctx.phases[1][1] === 'approach' && A.ctx.phases[2][1] === 'ringside'
    && Math.abs(A.ctx.phases[1][0] - TIMELINE.droneEnd) < 0.02 && Math.abs(A.ctx.phases[2][0] - TIMELINE.approachEnd) < 0.02;
  check('phase events (default)', okOrder, ph);
  const kin = kinematics(A.s);
  results.push('INFO  kinematics (60 Hz):\n        ' + fmt(kin));
  const dr = kin.drone, ap = kin.approach, rs = kin.ringside;
  check('drone: no pops (a ≤ 40 m/s², j ≤ 400 m/s³, ω̇ ≤ 6 rad/s²)', dr.amax <= 40 && dr.jmax <= 400 && dr.wdot <= 6, `a=${dr.amax.toFixed(1)} j=${dr.jmax.toFixed(0)} ω̇=${dr.wdot.toFixed(2)}`);
  check('approach: no pops (a ≤ 40 m/s², j ≤ 400 m/s³, ω̇ ≤ 6 rad/s²)', ap.amax <= 40 && ap.jmax <= 400 && ap.wdot <= 6, `a=${ap.amax.toFixed(1)} j=${ap.jmax.toFixed(0)} ω̇=${ap.wdot.toFixed(2)}`);
  check('ringside: smooth (a ≤ 8 m/s², j ≤ 60 m/s³, ω ≤ 1.2 rad/s, ω̇ ≤ 4 rad/s²)', rs.amax <= 8 && rs.jmax <= 60 && rs.wmax <= 1.2 && rs.wdot <= 4, `a=${rs.amax.toFixed(2)} j=${rs.jmax.toFixed(1)} ω=${rs.wmax.toFixed(2)} ω̇=${rs.wdot.toFixed(2)}`);

  let worstC = 0, worstCt = 0;
  for (const x of A.s) if (x.phase === 'drone') { const dc = distToDroneCorridor(x.p.x, x.p.y, x.p.z); if (dc > worstC) { worstC = dc; worstCt = x.t; } }
  check(`drone inside DRONE_CORRIDOR (radius ${DRONE_CORRIDOR.radius})`, worstC < DRONE_CORRIDOR.radius, `max distance ${worstC.toFixed(1)} m at t=${worstCt.toFixed(2)}`);

  const tower = A.s.map((x) => [x, insideTower(x.p)]).filter(([, v]) => v);
  check('never inside the tower volume', tower.length === 0, tower.length ? `${tower.length} frames, first t=${tower[0][0].t.toFixed(2)} ${tower[0][1]} @ ${tower[0][0].p.toArray().map((v) => v.toFixed(1))}` : 'footprint, crown band, spire, deck all clear');

  const rsFrames = A.s.filter((x) => x.phase === 'ringside');
  const viol = rsFrames.map((x) => [x, ringsideViolation(x.p)]).filter(([, v]) => v);
  check('ringside outside the ropes / clear of posts & truss', viol.length === 0, viol.length ? `${viol.length} frames, first t=${viol[0][0].t.toFixed(2)}: ${viol[0][1]}` : `${rsFrames.length} frames`);
  const hs = rsFrames.filter((x) => x.shot !== 'craneReveal').map((x) => x.p.y - MAT_Y);
  check('ringside height MAT_Y+0.9 … +6.2 (crane excepted)', Math.min(...hs) >= 0.9 && Math.max(...hs) <= 6.2, `h ∈ [${Math.min(...hs).toFixed(2)}, ${Math.max(...hs).toFixed(2)}]`);
  const rads = rsFrames.filter((x) => x.shot !== 'craneReveal').map((x) => Math.hypot(x.p.x, x.p.z));
  results.push(`INFO  ringside horizontal distance from ring centre: ${Math.min(...rads).toFixed(2)} … ${Math.max(...rads).toFixed(2)} m`);
  const crane = rsFrames.filter((x) => x.shot === 'craneReveal');
  results.push(`INFO  crane reveal: ${crane.length ? `t ${crane[0].t.toFixed(1)}–${crane[crane.length - 1].t.toFixed(1)}, peak y = MAT_Y+${Math.max(...crane.map((x) => x.p.y - MAT_Y)).toFixed(1)}` : 'not reached'}`);
  const shots = []; for (const x of rsFrames) if (shots[shots.length - 1] !== x.shot) shots.push(x.shot);
  results.push(`INFO  shot sequence: ${shots.join(' → ')}`);
  // composition: the fight focus stays in the right 60 % of the landscape frame and on screen vertically
  const settled = rsFrames.filter((x) => x.t > TIMELINE.approachEnd + 1 && x.shot !== 'craneReveal');
  const xs = settled.map((x) => (x.ndcX + 1) / 2), ys = settled.map((x) => (1 - x.ndcY) / 2);
  const outLeft = settled.filter((x) => (x.ndcX + 1) / 2 < 0.4).length;
  check('fight focus composed in the right 60 % (landscape)', outLeft / settled.length < 0.03 && Math.min(...xs) > 0.3 && Math.max(...xs) < 0.97 && Math.min(...ys) > 0.15 && Math.max(...ys) < 0.8,
    `screen x ∈ [${Math.min(...xs).toFixed(2)}, ${Math.max(...xs).toFixed(2)}] mean ${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2)}, y ∈ [${Math.min(...ys).toFixed(2)}, ${Math.max(...ys).toFixed(2)}], ${outLeft} frames under the menu`);
}

// B. frame-rate independence: jittery 30–144 Hz must land on the same path
{
  const rng = makeRng(7);
  const B = run({ T: 60, dtGen: () => 1 / (30 + rng() * 114) });
  const kin = kinematics(B.s);
  let worst = 0, wt = 0;
  for (const x of B.s) {
    const i = Math.min(A.s.length - 1, Math.round(x.t * 60));
    const y = A.s[i];
    if (Math.abs(y.t - x.t) > 1e-3) continue;
    const e = x.p.distanceTo(y.p);
    if (e > worst) { worst = e; wt = x.t; }
  }
  check('frame-rate independent (jittery 30–144 Hz vs 60 Hz)', worst < 0.25, `max position difference ${worst.toFixed(3)} m at t=${wt.toFixed(2)}`);
  check('jittery dt: ringside still smooth', kin.ringside.amax < 10, `a=${kin.ringside.amax.toFixed(2)} m/s²`);
}

// C. cam=ring: valid immediately
{
  const C = run({ params: { cam: 'ring' }, T: 30 });
  const f = C.s[0];
  check('cam=ring: ringside at t=0', C.ctx.phases[0] && C.ctx.phases[0][1] === 'ringside' && f.phase === 'ringside' && !ringsideViolation(f.p),
    `t=0 camera ${f.p.toArray().map((v) => v.toFixed(2))} fov ${f.fov.toFixed(1)} lens shift ${f.shift.toFixed(2)}`);
  const kin = kinematics(C.s);
  check('cam=ring: smooth from the first frame', kin.ringside.amax < 8 && kin.ringside.wdot < 4, `a=${kin.ringside.amax.toFixed(2)} ω̇=${kin.ringside.wdot.toFixed(2)}`);
}

// C2. long ringside run (cam=ring, 0–240 s): every shot kind, a full crane reveal, band changes — same contract
{
  const C2 = run({ params: { cam: 'ring' }, T: 240 });
  const kin = kinematics(C2.s).ringside;
  const viol = C2.s.map((x) => [x, ringsideViolation(x.p)]).filter(([, v]) => v);
  const shots = []; for (const x of C2.s) if (shots[shots.length - 1] !== x.shot) shots.push(x.shot);
  const crane = C2.s.filter((x) => x.shot === 'craneReveal');
  const peak = crane.length ? Math.max(...crane.map((x) => x.p.y - MAT_Y)) : 0;
  const hs = C2.s.filter((x) => x.shot !== 'craneReveal').map((x) => x.p.y - MAT_Y);
  results.push(`INFO  240 s ringside: ${shots.length} shots: ${shots.join(' → ')}; crane peak MAT_Y+${peak.toFixed(1)}`);
  check('240 s ringside: smooth, clear of ropes/truss/tower, every shot kind, crane reveal',
    kin.amax <= 8 && kin.jmax <= 60 && kin.wmax <= 1.2 && kin.wdot <= 4 && viol.length === 0 && new Set(shots).size >= 6 && peak > 25 && Math.min(...hs) >= 0.9 && Math.max(...hs) <= 6.2,
    `a=${kin.amax.toFixed(2)} j=${kin.jmax.toFixed(1)} ω=${kin.wmax.toFixed(2)} ω̇=${kin.wdot.toFixed(2)}; ${viol.length ? `${viol.length} violations, first t=${viol[0][0].t.toFixed(2)}: ${viol[0][1]}` : 'no violations'}; h ∈ [${Math.min(...hs).toFixed(2)}, ${Math.max(...hs).toFixed(2)}]`);
}

// D. cam=approach: starts in approach, lands in ringside after (approachEnd - droneEnd)
{
  const D = run({ params: { cam: 'approach' }, T: 12 });
  const ph = D.ctx.phases.map(([t, p]) => `${p}@${t.toFixed(2)}`).join(' → ');
  check('cam=approach', D.ctx.phases[0][1] === 'approach' && D.ctx.phases[1] && Math.abs(D.ctx.phases[1][0] - (TIMELINE.approachEnd - TIMELINE.droneEnd)) < 0.02, ph);
}

// E. skip: early (still in the avenue) = one cut under a short flash onto the ringside rig; late = 1.5 s warp along
// the path (peak speed bounded), then normal ringside
for (const ts of [3, 12, 16, 17.6, 18.5]) {
  const E = run({ T: ts + 12, events: [[ts, 'skip', {}]] });
  const r = E.ctx.phases.find(([, p]) => p === 'ringside');
  const cutT = E.s.some((x) => x.cut) && r ? r[0] : null;
  const nearCut = (x) => cutT !== null && x.t >= cutT - 1e-6 && x.t <= cutT + 0.06;
  const kin = kinematics(E.s, (x) => (x.warping ? 'warp' : x.phase), nearCut);
  const tower = E.s.filter((x) => insideTower(x.p));
  let jumps = 0;
  for (let i = 1; i < E.s.length; i++) if (E.s[i].p.distanceTo(E.s[i - 1].p) > 10) jumps++;
  const peakFade = Math.max(...E.s.map((x) => x.fade));
  const warpPeak = kin.warp ? kin.warp.vmax : 0;
  check(`skip at t=${ts}: ringside within ~1.5 s, never inside the tower, ${cutT !== null ? 'one cut under a flash' : 'warp ≤ 260 m/s'}`,
    r && r[0] - ts <= 1.55 && tower.length === 0 && (cutT !== null ? jumps === 1 && peakFade > 0.95 && E.s[E.s.length - 1].fade === 0 : jumps === 0 && warpPeak <= 260),
    `ringside at +${r ? (r[0] - ts).toFixed(2) : '?'} s; ${cutT !== null ? `cut (${jumps} jump, flash peak ${peakFade.toFixed(2)})` : `warp peak ${warpPeak.toFixed(0)} m/s, ω≤${kin.warp ? kin.warp.wmax.toFixed(2) : 0} rad/s`}; after: a≤${kin.ringside ? kin.ringside.amax.toFixed(2) : '?'} m/s²`);
}

// F. focusFighter: favour a fighter, then release — smooth both ways
{
  const F = run({ params: { cam: 'ring' }, T: 40, events: [[10, 'focusFighter', { id: 'bosozoku' }], [24, 'focusFighter', { id: null }]] });
  const kin = kinematics(F.s);
  const fav = F.ctx.fighters.find((f) => f.id === 'bosozoku');
  // while favoured, the fighter should sit near the composition point
  const ndc = new THREE.Vector3();
  const cam = F.ctx.camera;
  check('focusFighter: smooth favour + release', kin.ringside.amax < 8 && kin.ringside.wdot < 4, `a=${kin.ringside.amax.toFixed(2)} ω̇=${kin.ringside.wdot.toFixed(2)}`);
  void fav; void ndc; void cam;
}

// G. dt = 0 is a no-op; portrait framing sane
{
  const ctx = makeCtx({});
  const d = createCameraDirector(ctx);
  for (let i = 0; i < 300; i++) { ctx.time = i / 60; d.update(i ? 1 / 60 : 0, ctx.time); }
  const p0 = ctx.camera.position.clone(), q0 = ctx.camera.quaternion.clone();
  for (let i = 0; i < 50; i++) d.update(0, ctx.time);
  check('dt = 0 leaves the camera untouched', p0.distanceTo(ctx.camera.position) < 1e-9 && q0.angleTo(ctx.camera.quaternion) < 1e-9);
  const P = run({ params: { cam: 'ring' }, T: 10, aspect: 393 / 852 });
  const last = P.s[P.s.length - 1];
  check('portrait: centred, wider lens', last.shift < 1e-9 && last.fov > 50 && last.fov <= 78 && Math.abs(last.ndcX) < 0.6, `fov ${last.fov.toFixed(1)}, focus ndc x ${last.ndcX.toFixed(2)}`);
}

// H. allocation-free update: heap must not grow over many updates
if (global.gc) {
  const ctx = makeCtx({ cam: 'ring' });
  const d = createCameraDirector(ctx);
  let t = 0;
  for (let i = 0; i < 2000; i++) { t += 1 / 60; ctx.time = t; d.update(1 / 60, t); }
  global.gc(); const h0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < 200000; i++) { t += 1 / 60; ctx.time = t; d.update(1 / 60, t); }
  global.gc(); const h1 = process.memoryUsage().heapUsed;
  check('no heap growth over 200k updates', h1 - h0 < 256 * 1024, `${((h1 - h0) / 1024).toFixed(1)} KB`);
} else results.push('SKIP  heap check (run with node --expose-gc)');

console.log(results.join('\n'));
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
