// Bullies Royale — move compiler (owned by the Animation builder).
// Turns the authored move tables (moves.js / specials.js) into per-fighter tracks: every pose spec is resolved
// against the fighter's persona tokens ('@stance', ...) and built into a PoseBuffer for that fighter's rig
// dimensions ONCE at load time, so the runtime only slerps prebuilt quaternions (no allocation per frame).
import { buildPose, POSES } from './pose.js';
import { EASE } from './util.js';

/** Flatten a spec (token | object | nested arrays) into a list of plain spec objects. */
function flatten(spec, persona, out) {
  if (spec == null) return out;
  if (typeof spec === 'string') {
    const name = spec.slice(1);
    const tok = name === 'stance' ? persona.stance : POSES[name];
    if (!tok) throw new Error('unknown pose token ' + spec);
    return flatten(tok, persona, out);
  }
  if (Array.isArray(spec)) { for (const s of spec) flatten(s, persona, out); return out; }
  out.push(spec);
  return out;
}

const DEFAULT_WHO = { A: 'V', B: 'V', V: 'A' };

function handSpec(h, role) {
  if (!h) return null;
  return { j: h.j, o: h.o || [0, 0, 0], w: h.w ?? 1, who: h.who || DEFAULT_WHO[role] || 'V' };
}

/**
 * Compile one role's keys for a fighter.
 * @returns {{ keys: Array<{t,pose,ease,lk,gw,lw,hL,hR}>, dur:number }}
 */
export function compileTrack(keys, dims, persona, role = 'A') {
  const out = [];
  for (const k of keys) {
    const [t, spec, ease, o = {}] = k;
    const lying = (o.gw ?? 0) > 0.5;
    out.push({
      t,
      pose: buildPose(flatten(spec, persona, []), dims),
      ease: EASE[ease] || EASE.io,
      lk: o.lk ?? 1,
      gw: o.gw ?? 0,
      lw: o.lw ?? (lying ? 0 : 0.85),
      hL: handSpec(o.hL, role),
      hR: handSpec(o.hR, role),
    });
  }
  return { keys: out, dur: out.length ? out[out.length - 1].t : 0 };
}

/** Root keys -> flat numeric form [t, x, z, yaw, easeFn] (shared by every fighter). */
export function compileRoot(root) {
  return (root && root.length ? root : [[0, 0, 0, 0, 'io']]).map(([t, x, z, yaw = 0, e = 'io']) => ({ t, x, z, yaw, ease: EASE[e] || EASE.io }));
}

/**
 * Normalise a single-role clip (get-up, taunt) into the move format: { dur, roles: { A: {...} }, hits, ev, end }.
 */
export function clipAsMove(name, c) {
  const ev = (c.ev || []).map((e) => (e[1] === 'A' || e[1] === 'V' || e[1] === 'B') ? e : [e[0], 'A', ...e.slice(1)]);
  if (c.ex) ev.unshift([0.05, 'A', 'expr', c.ex]);
  const hits = c.hits ? c.hits.slice() : [];
  if (c.hit) hits.push({ ...c.hit, at: c.hit.at.replace(/^self\./, 'A.') });
  return {
    name, dur: c.dur, energy: c.energy ?? 0.45, tags: c.tags || ['solo'], who: c.who,
    roles: { A: { keys: c.keys, root: c.root } },
    hits, ev, end: c.end || { A: 'loco' },
  };
}

/** Sample compiled root keys at time t -> writes { x, z, yaw } into out. */
export function sampleRoot(keys, t, out) {
  let i = 0;
  const n = keys.length;
  while (i < n - 2 && t >= keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[Math.min(i + 1, n - 1)];
  let u = 0;
  if (k1 !== k0 && k1.t > k0.t) u = k1.ease(Math.min(1, Math.max(0, (t - k0.t) / (k1.t - k0.t))));
  if (t >= k1.t) u = 1;
  if (t <= k0.t) u = 0;
  out.x = k0.x + (k1.x - k0.x) * u;
  out.z = k0.z + (k1.z - k0.z) * u;
  out.yaw = k0.yaw + (k1.yaw - k0.yaw) * u;
  return out;
}
