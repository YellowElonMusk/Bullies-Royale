// Bullies Royale — deterministic in-cloud lightning schedule. Pure function of time t, so `?time=T`
// screenshots are reproducible and update(dt=0) is safe. No allocations: writes into `out`.

// Integer hash -> [0,1)
function hash(n, salt) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const SLOT = 4.6; // seconds per schedule slot (at most one strike per slot)

/**
 * Lightning state at time t.
 * @param {number} t seconds
 * @param {{intensity:number, dir:THREE.Vector3, bolt:number}} out  dir is written in place
 */
export function lightningAt(t, out) {
  out.intensity = 0;
  // check the current and previous slot (a strike near a slot boundary may spill over)
  const s0 = Math.floor(t / SLOT);
  for (let s = s0; s >= s0 - 1; s--) {
    if (s < 0) continue;
    if (hash(s, 1) > 0.62) continue; // ~62% of slots have a strike
    const start = s * SLOT + 0.6 + hash(s, 2) * (SLOT - 1.6);
    const tau = t - start;
    if (tau < 0 || tau > 1.2) continue;
    // 2–4 flickers of decreasing strength
    const pulses = 2 + Math.floor(hash(s, 3) * 3);
    let I = 0;
    for (let k = 0; k < pulses; k++) {
      const tk = k * (0.09 + 0.12 * hash(s, 10 + k));
      const w = 0.035 + 0.05 * hash(s, 20 + k);
      const a = (k === 0 ? 1 : 0.45 + 0.55 * hash(s, 30 + k)) * (1 - k * 0.15);
      const x = (tau - tk) / w;
      if (x > -3 && x < 6) I += a * (x < 0 ? Math.exp(-x * x * 2) : Math.exp(-x * 0.9));
    }
    if (I > out.intensity) {
      out.intensity = I * (0.6 + 0.6 * hash(s, 4));
      const az = hash(s, 5) * Math.PI * 2;
      const el = 0.18 + hash(s, 6) * 0.45;
      const c = Math.cos(el);
      out.dir.set(Math.sin(az) * c, Math.sin(el), Math.cos(az) * c);
      out.bolt = hash(s, 7);
    }
  }
  if (out.intensity > 1.6) out.intensity = 1.6;
  return out;
}
