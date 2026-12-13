// Bullies Royale — arena keep-out volumes for cameras (pure data: no three.js, no DOM, so node self-tests can import
// it). One source of truth for "where a camera must never be" on the rooftop: the ringside rig's safety net
// (camera/ringside.js constrain()) and the camera self-test (camera/selftest.mjs) both read this.
//
// At runtime arena.js calls arenaKeepOuts(layout, dims) with the builders' live dimensions (world/arena/rig.js RIG,
// rooftop.js, ring.js, tower.js) and publishes the result as ctx.arena.keepOuts. ARENA_DIMS below are those same
// numbers, used when the arena is not loaded (?only=..., node tests). Change a prop in a builder -> change it here.
//
// Shapes (world coordinates, metres):
//   { kind: 'cyl', name, x, z, r, y0, y1 }                 vertical cylinder (r already includes a camera margin)
//   { kind: 'box', name, x0, x1, z0, z1, y0, y1 }          axis-aligned box (margin included)
export const ARENA_DIMS = {
  trussLeg: 9.6, // truss towers at (±leg, ±leg)            (rig.js RIG.leg)
  trussTopAbove: 13.6, // top chord height above the deck    (rig.js RIG.topAbove)
  truss: 0.42, // truss section                              (rig.js RIG.truss)
  pyroInset: 1.15, // pyro launchers at ±(leg - inset)       (rig.js pyroAt)
  pyroTop: 8.8, // pyro jet flame top above the deck (h 7.8 + launcher), camera keep-out height
  speakerOut: 0.95, // speaker stacks at ±(leg + out)        (rig.js)
  jumbotron: { w: 8.4, h: 4.6, z: 9.25 }, // on the +Z truss, facing −Z (rig.js)
  barricade: 12.2, barricadeH: 1.12, // crowd barricade square (rooftop.js B, barH)
  crownSign: { w: 34, h: 17, tier: [262, 286, 25.5] }, // neon on the crown's −Z face (tower.js signTier)
};

/** Superellipse norm (|x|^5 + |z|^5)^(1/5) (matches camera/ringside.js seNorm). */
const seNorm5 = (x, z) => Math.pow(Math.abs(x) ** 5 + Math.abs(z) ** 5, 1 / 5);

export function arenaKeepOuts(layout, dims = ARENA_DIMS) {
  const D = { ...ARENA_DIMS, ...dims };
  const { ROOF_Y, MAT_Y, RING, TOWER } = layout;
  const cx = RING.center[0], cz = RING.center[2];
  const L = D.trussLeg, top = ROOF_Y + D.trussTopAbove;
  const apronHalf = RING.inner / 2 + RING.apron;
  const postHalf = RING.inner / 2 + 0.24;
  const jumboBottom = top - D.truss / 2 - 0.35 - D.jumbotron.h;
  const deckHalf = TOWER.deckSize / 2;
  const [sox, , soz] = TOWER.spireOffset;
  const solids = [];
  const cyl = (name, x, z, r, y0, y1) => solids.push({ kind: 'cyl', name, x, z, r, y0, y1 });
  const box = (name, x0, x1, z0, z1, y0, y1) => solids.push({ kind: 'box', name, x0, x1, z0, z1, y0, y1 });

  const corners = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl('truss tower', cx + sx * L, cz + sz * L, 1.3, ROOF_Y - 1, ROOF_Y + 14.5);
    cyl('pyro jet', cx + sx * (L - D.pyroInset), cz + sz * (L - D.pyroInset), 1.2, ROOF_Y - 1, ROOF_Y + D.pyroTop);
    box('speaker stack', cx + sx * (L + D.speakerOut) - 0.75, cx + sx * (L + D.speakerOut) + 0.75, cz + sz * L - 0.7, cz + sz * L + 0.7, ROOF_Y - 1, ROOF_Y + 2.4);
    // camera safety-net disc around the whole corner cluster (truss leg + speakers + pyro jet)
    corners.push({ x: cx + sx * (L - 0.5), z: cz + sz * (L - 0.5), r: 2.2, y1: ROOF_Y + 14.5 });
  }
  // truss top frame (four chords + the key-light pipe at z = −3) with the moving heads hanging under it
  const qOut = L + 0.8, qIn = L - 0.8;
  for (const s of [-1, 1]) {
    box('truss top frame', cx - qOut, cx + qOut, cz + s * L - 0.8, cz + s * L + 0.8, top - 1.8, top + 1.0);
    box('truss top frame', cx + s * L - 0.8, cx + s * L + 0.8, cz - qOut, cz + qOut, top - 1.8, top + 1.0);
  }
  box('key light pipe', cx - qIn, cx + qIn, cz - 3.8, cz - 2.2, top - 1.8, top + 1.0);
  box('jumbotron', cx - D.jumbotron.w / 2 - 0.6, cx + D.jumbotron.w / 2 + 0.6, cz + D.jumbotron.z - 0.95, cz + D.jumbotron.z + 0.95, jumboBottom - 0.4, top);
  // spire / mast behind the ring (+Z)
  cyl('spire', sox, soz, 4.2, ROOF_Y - 1, ROOF_Y + TOWER.spireHeight + 5);
  // crowd barricades (a thin square wall, only matters for very low cameras)
  const B = D.barricade;
  for (const s of [-1, 1]) {
    box('barricade', cx - B - 0.4, cx + B + 0.4, cz + s * B - 0.4, cz + s * B + 0.4, ROOF_Y - 1, ROOF_Y + D.barricadeH + 0.3);
    box('barricade', cx + s * B - 0.4, cx + s * B + 0.4, cz - B - 0.4, cz + B + 0.4, ROOF_Y - 1, ROOF_Y + D.barricadeH + 0.3);
  }
  // tall deck props (rooftop.js): LED totems near the −Z corners, hard-camera riser, water tank, HVAC
  for (const sx of [-1, 1]) box('LED totem', sx * 13.6 - 2.0, sx * 13.6 + 2.0, -19.4, -17.8, ROOF_Y - 1, ROOF_Y + 6.6);
  box('camera riser', -5.1, -2.1, -15.9, -13.3, ROOF_Y - 1, ROOF_Y + 2.9);
  cyl('water tank', 16.8, 18.0, 2.8, ROOF_Y - 1, ROOF_Y + 8.0);
  for (const [x, z, w, d] of [[-18.6, -13.5, 3.0, 5.2], [18.6, -13.5, 3.0, 5.2], [18.6, 12.8, 3.0, 4.4], [-18.8, 1.5, 2.6, 3.6]]) {
    box('HVAC unit', x - w / 2 - 0.6, x + w / 2 + 0.6, z - d / 2 - 0.6, z + d / 2 + 0.6, ROOF_Y - 1, ROOF_Y + 3.0);
  }
  // deck edge: parapet + corner / mid-edge pylons with gargoyles
  box('deck / parapet', -deckHalf - 1, deckHalf + 1, -deckHalf - 1, deckHalf + 1, ROOF_Y - 40, ROOF_Y + 2.0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('corner pylon / gargoyle', sx * (deckHalf - 1.6) - 2.6, sx * (deckHalf - 1.6) + 2.6, sz * (deckHalf - 1.6) - 2.6, sz * (deckHalf - 1.6) + 2.6, ROOF_Y - 1, ROOF_Y + 8);
  // the crown's neon sign on the −Z face (seen by the approach)
  const [sy0, sy1, sh] = D.crownSign.tier;
  const signY = (sy0 + sy1) / 2 + 0.5, signZ = -(sh + 1.4);
  box('crown sign', -D.crownSign.w / 2 - 1.5, D.crownSign.w / 2 + 1.5, signZ - 2.1, -sh + 1.0, signY - D.crownSign.h / 2 - 3, signY + D.crownSign.h / 2 + 3);

  return {
    dims: D,
    solids,
    // scalar limits for the ringside rig (heights relative to the mat)
    ring: { cx, cz, apronHalf, postHalf, postTop: MAT_Y + RING.postHeight, ropeQ: apronHalf + 1.1, clearAbove: 3.6 },
    truss: { leg: L, top, q: seNorm5(L, L) + 0.17, camMaxH: Math.min(6.0, jumboBottom - MAT_Y - 1.2) },
    corners,
    spire: { x: sox, z: soz, r: 5.6, fadeFrom: 42, fadeTo: 46 }, // camera push radius (fades out high above the mat)
    deck: { y: ROOF_Y, half: deckHalf, inner: deckHalf - 1.4 },
  };
}

/** Name of the first solid containing p ({x,y,z}), or null. */
export function insideKeepOut(K, p) {
  for (const s of K.solids) {
    if (p.y < s.y0 || p.y > s.y1) continue;
    if (s.kind === 'cyl' ? Math.hypot(p.x - s.x, p.z - s.z) < s.r : p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1) {
      // the deck box is solid only below the deck surface + parapet, and only near the edge above the deck
      if (s.name === 'deck / parapet' && p.y > K.deck.y + 0.05 && Math.max(Math.abs(p.x), Math.abs(p.z)) < K.deck.half - 0.9) continue;
      return s.name;
    }
  }
  return null;
}
