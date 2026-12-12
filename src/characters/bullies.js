// STUB — replaced by the Character builder. Contract: createBully(id, ctx) -> { rig, root, meta, update(dt,t) }
import { createRig, buildMannequin } from './rig.js';
const COLORS = { qb: 0x1f6bff, jock: 0xff2a3d, bosozoku: 0xb026ff, yakuza: 0xf2f2f2 };
export function createBully(id, ctx) {
  const rig = createRig({ height: 1.85, build: id === 'jock' ? 'heavy' : 'athletic', name: id });
  buildMannequin(rig, { color: COLORS[id] || 0x888888 });
  return { rig, root: rig.root, meta: { id, name: id }, update() {} };
}
