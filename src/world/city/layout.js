// Bullies Royale — city layout (pure JS, no three.js, so tools can import and validate it from Node).
//
// Produces, deterministically from a seed and a density (quality.cityDensity):
//   buildings[]  each { cx, cz, chunk, parts[] }  — parts are primitives (box / prism / twist / sphere / slant)
//                tagged with a facade STYLE and a surface KIND; geo.js turns them into vertices
//   signs[]      neon boards / blades on facades (atlas slot, normal, size, colour, animation)
//   screens[]    giant animated billboards (opaque LED screens) + holos (additive, floating)
//   lava[]       lava strips (avenue canal, cross-street rivers) in metres along the flow
//   fires[]      flame billboards (smokestacks, hell-spire crown, distant burning lots)
//   steam[]      street steam puffs (manholes near the avenue)
//   lanes[]      flying-car lanes (segments / circles), every sample verified clear of the drone corridor
//   glowRects[]  emissive rectangles on the two avenue walls (feeds the wet-street reflection map)
//   groundLights[] point/line light sources on the ground plane (feeds the facade underglow map)
//
// Rules from config.js are enforced here and re-checked by validateLayout():
//   * AVENUE: nothing with |x| < halfWidth for z in [zFrom, zTo] except the canal, bridges (< 25 m),
//     street furniture and signs overhanging below 25 m / above 150 m.
//   * DRONE_CORRIDOR: every part / sign / lane sample keeps distToDroneCorridor() > radius (+ margin).
//   * Inside CITY.nearRadius everything stays below ROOF_Y - 25; hero supertalls only beyond megaMinRadius.
import { AVENUE, CITY, ROOF_Y, DRONE_CORRIDOR, distToDroneCorridor, makeRng } from '../../config.js';

export const STYLE = { DECO: 0, GLASS: 1, BRUTAL: 2, RESI: 3, TWIST: 4, CONCRETE: 5, PLAIN: 6, SPHERE: 7, GOTHIC: 8 };
export const KIND = { WALL: 0, ROOF: 1, TRIM: 2, BEACON: 3, FLOOD: 4 };

// Street grid. Columns of blocks run parallel to the avenue (along z), rows are separated by cross streets.
export const GRID = {
  colPitch: 120, colBlock: 96, // x: 96 m blocks + 24 m N–S streets
  rowPitch: 100, rowBlock: 78, // z: 78 m blocks + 22 m cross streets (street centres at z = 100 j)
  firstCol: AVENUE.halfWidth, // block line of the avenue (facades at |x| >= 44)
  centralHalf: 32, // central blocks (|x| < 32) where the avenue does not run (behind the tower / beyond zFrom)
};
// Avenue cross-section (|x|): lava canal | basalt bank | roadway | sidewalk | facades.
export const AVE = {
  half: AVENUE.halfWidth,
  canal: 8, // lava half width
  bank: 10.5, // bank (curb wall) outer edge
  curb: 35, // roadway edge, sidewalk 35..44
  zFrom: AVENUE.zFrom,
  zTo: AVENUE.zTo,
  canalEnd: -96, // canal ends in a round basin before the plaza
  lampX: 37.2,
};
// Lava rivers in cross streets (z of the street centre, x extent per side) — they flow into the canal.
export const RIVERS = [
  { z: -500, x0: AVE.bank, x1: 1500, side: 1 },
  { z: -900, x0: AVE.bank, x1: 1900, side: -1 },
  { z: -1300, x0: AVE.bank, x1: 2100, side: 1 },
  { z: -1300, x0: AVE.bank, x1: 900, side: -1 },
  { z: -1900, x0: AVE.bank, x1: 1600, side: -1 },
];
export const RIVER_HALF = 4.5;
// One N–S lava river on the far east side (x centre), flowing toward -z into the z=-1300 river.
export const NS_RIVER = { x: 632, z0: -1300, z1: 700, half: 4.5 };

export const NEAR_CAP = ROOF_Y - 25 - 6; // 269 m: hard cap for anything inside CITY.nearRadius (6 m margin)
export const CORRIDOR_MARGIN = 4; // extra clearance on top of DRONE_CORRIDOR.radius

// Hero supertalls (original designs). Positions chosen for the drone silhouette against the eclipse
// (twist + needle behind the tower), the canyon flank (gate) and the rooftop away view (spire).
export const HEROES = [
  { type: 'twist', x: 430, z: 900, h: 640 },
  { type: 'needle', x: -690, z: 720, h: 600 },
  { type: 'gate', x: -600, z: -1180, h: 560 },
  { type: 'spire', x: 590, z: -780, h: 600 },
];

// Neon colours (linear-ish sRGB 0..1) — magenta, cyan, purple, amber, warm white, red, acid (rare).
export const NEON = [
  [1.0, 0.16, 0.43], // 0 magenta
  [0.02, 0.85, 0.91], // 1 cyan
  [0.69, 0.15, 1.0], // 2 purple
  [1.0, 0.69, 0.0], // 3 amber
  [1.0, 0.86, 0.7], // 4 warm white
  [1.0, 0.12, 0.05], // 5 red
  [0.22, 1.0, 0.08], // 6 acid green (rare)
  [0.25, 0.45, 1.0], // 7 electric blue
];
// weights for random neon picks (acid rare, amber/warm common like Times Square, magenta/cyan counterweight)
const NEON_W = [0.2, 0.17, 0.08, 0.2, 0.13, 0.13, 0.02, 0.07];

// Sign atlas slot catalogue (atlas drawing lives in signs.js and must use the same order).
// kind: 'v' vertical blade (1:4.4), 'h' horizontal board (4:1), 'r' rooftop/huge board (2.4:1)
export const SIGN_SLOTS = {
  v: 20, // vertical slots in the atlas
  h: 24, // horizontal slots
};
export const SCREEN_TYPES = { PROMO: 0, NOODLE: 1, DOC: 2, KANJI: 3, TICKER: 4, EYE: 5 };

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;

// Small seeded value noise (build-time only) for district fields.
function makeNoise(rng) {
  const N = 256, perm = new Uint16Array(512), val = new Float32Array(N);
  for (let i = 0; i < N; i++) { perm[i] = i; val[i] = rng(); }
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < N; i++) perm[i + N] = perm[i];
  const h = (x, y) => val[perm[(perm[x & 255] + (y & 255)) & 511]];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function pickW(rng, w) {
  let s = 0; for (const x of w) s += x;
  let r = rng() * s;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; }
  return w.length - 1;
}

// Smallest |x| over the interval [a, b].
const minAbs = (a, b) => (a <= 0 && b >= 0 ? 0 : Math.min(Math.abs(a), Math.abs(b)));

// Distance from origin to the nearest point of an axis-aligned rectangle.
function rectMinR(x0, x1, z0, z1) {
  const dx = Math.max(x0, 0, -x1), dz = Math.max(z0, 0, -z1);
  return Math.hypot(dx, dz);
}

// AABB of a part: [x0, y0, z0, x1, y1, z1]
export function partBounds(p) {
  switch (p.t) {
    case 'box': case 'slant': return [p.x0, p.y0, p.z0, p.x1, p.y1, p.z1];
    case 'prism': { const r = Math.max(p.r0, p.r1); return [p.cx - r, p.y0, p.cz - r, p.cx + r, p.y1, p.cz + r]; }
    case 'twist': { const r = p.s * 0.7072 + 1.5; return [p.cx - r, p.y0, p.cz - r, p.cx + r, p.y1, p.cz + r]; }
    case 'sphere': return [p.cx - p.r, p.cy - p.r, p.cz - p.r, p.cx + p.r, p.cy + p.r, p.cz + p.r];
    default: return [0, 0, 0, 0, 0, 0];
  }
}

// Min distance from an AABB to the corridor (sampled: corners, edges and faces every ~4 m; exact enough
// for clearance checks with a few metres of margin). Quick reject: the polyline lies on x = 0.
export function aabbCorridorDist(b) {
  const ax = Math.min(Math.abs(b[0]), Math.abs(b[3]));
  const straddle = b[0] <= 0 && b[3] >= 0;
  const xGap = straddle ? 0 : ax;
  if (xGap > DRONE_CORRIDOR.radius + 30) return xGap;
  const n = (a, c) => Math.max(1, Math.min(40, Math.ceil((c - a) / 4)));
  const nx = n(b[0], b[3]), ny = n(b[1], b[4]), nz = n(b[2], b[5]);
  let best = Infinity;
  for (let i = 0; i <= nx; i++) {
    const x = lerp(b[0], b[3], i / nx);
    for (let j = 0; j <= ny; j++) {
      const y = lerp(b[1], b[4], j / ny);
      for (let k = 0; k <= nz; k++) {
        // only the surface of the box matters
        if (i > 0 && i < nx && j > 0 && j < ny && k > 0 && k < nz) continue;
        const z = lerp(b[2], b[5], k / nz);
        const d = distToDroneCorridor(x, y, z);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

export function chunkOf(x, z) {
  const r = Math.hypot(x, z);
  const sector = Math.floor(((Math.atan2(x, z) + Math.PI) / TAU) * 8) & 7;
  return (r < 950 ? 0 : 8) + sector;
}
export const CHUNKS = 16;

// ---------------------------------------------------------------------------------------------------
export function buildLayout({ seed = 7, density = 0.75 } = {}) {
  const rng = makeRng(seed * 7919 + 13);
  const rngS = makeRng(seed * 104729 + 7); // signs: independent stream so building tweaks don't reshuffle them
  const noise = makeNoise(makeRng(seed + 991));
  const district = (x, z) => noise(x / 640 + 11.3, z / 640 - 4.1);
  const heightField = (x, z) => noise(x / 380 - 7.7, z / 380 + 2.9);

  const R = CITY.radius * (0.84 + 0.16 * density); // med: 2496 m, high: 2600 m
  const detailR = 700 + 700 * density; // full-detail buildings inside this radius (and along the avenue)

  const out = {
    buildings: [], signs: [], screens: [], lava: [], fires: [], steam: [], lanes: [], props: [],
    glowRects: [], groundLights: [], stats: { dropped: 0, clipped: 0 }, R, density,
  };

  // ---------------- blocks ----------------
  const blocks = [];
  const jMin = Math.floor(-R / GRID.rowPitch), jMax = Math.ceil(R / GRID.rowPitch);
  for (let j = jMin; j <= jMax; j++) {
    const z0 = j * GRID.rowPitch + (GRID.rowPitch - GRID.rowBlock) / 2;
    const z1 = z0 + GRID.rowBlock;
    for (const side of [-1, 1]) {
      for (let k = 0; ; k++) {
        const a = GRID.firstCol + GRID.colPitch * k, b = a + GRID.colBlock;
        if (a > R) break;
        const x0 = side > 0 ? a : -b, x1 = side > 0 ? b : -a;
        blocks.push({ x0, x1, z0, z1, k, side, j });
      }
    }
    const avenueHere = z1 > AVE.zFrom && z0 < AVE.zTo;
    if (!avenueHere) blocks.push({ x0: -GRID.centralHalf, x1: GRID.centralHalf, z0, z1, k: -1, side: 0, j });
  }

  const riverAt = (z0, z1, x0, x1) => RIVERS.some((rv) => {
    const xs0 = rv.side > 0 ? rv.x0 : -rv.x1, xs1 = rv.side > 0 ? rv.x1 : -rv.x0;
    return z0 < rv.z + RIVER_HALF + 1 && z1 > rv.z - RIVER_HALF - 1 && x1 > xs0 && x0 < xs1;
  });

  for (const bl of blocks) {
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2;
    const r = Math.hypot(cx, cz);
    const edge = R * (0.93 + 0.07 * noise(cx / 300, cz / 300));
    if (r > edge) continue;
    // a few empty lots far out (burning ruins / lava fields) — fires fill them
    if (r > 1300 && rng() < 0.05) { out.fires.push({ x: cx, y: 0, z: cz, s: 28 + rng() * 26, seed: rng(), ground: 1 }); continue; }
    const front = bl.k === 0 && bl.z1 > AVE.zFrom && bl.z0 < AVE.zTo; // lines the grand avenue
    const lots = splitBlock(bl, rng, front, r, density);
    for (const lot of lots) {
      if (rectMinR(lot.x0, lot.x1, lot.z0, lot.z1) < CITY.plazaRadius + 3) continue;
      if (riverAt(lot.z0, lot.z1, lot.x0, lot.x1)) continue;
      if (lot.x1 > NS_RIVER.x - NS_RIVER.half - 1 && lot.x0 < NS_RIVER.x + NS_RIVER.half + 1 && lot.z1 > NS_RIVER.z0 && lot.z0 < NS_RIVER.z1) continue;
      if (HEROES.some((h) => Math.hypot(h.x - (lot.x0 + lot.x1) / 2, h.z - (lot.z0 + lot.z1) / 2) < 70)) continue;
      makeBuilding(lot, front, r < detailR || (Math.abs(cx) < 420 && cz < 0 && cz > AVE.zFrom - 100));
    }
  }

  function splitBlock(bl, rng, front, r, density) {
    const lots = [];
    const W = bl.x1 - bl.x0, D = bl.z1 - bl.z0;
    if (front) {
      // avenue frontage: a deep front lot (the canyon wall) + a back lot; split along z sometimes
      const depth = 46 + rng() * 14;
      const nz = rng() < 0.6 ? 2 : 1;
      for (let iz = 0; iz < nz; iz++) {
        const z0 = bl.z0 + (D / nz) * iz + (iz > 0 ? 1.5 : 0), z1 = bl.z0 + (D / nz) * (iz + 1) - (iz < nz - 1 ? 1.5 : 0);
        if (bl.side > 0) {
          lots.push({ x0: bl.x0, x1: bl.x0 + depth, z0, z1, front: true, side: 1 });
          lots.push({ x0: bl.x0 + depth + 4, x1: bl.x1, z0, z1, side: 1 });
        } else {
          lots.push({ x0: bl.x1 - depth, x1: bl.x1, z0, z1, front: true, side: -1 });
          lots.push({ x0: bl.x0, x1: bl.x1 - depth - 4, z0, z1, side: -1 });
        }
      }
      return lots;
    }
    const pSplit = (r > 1600 ? 0.25 : 0.55) * (0.6 + 0.5 * density);
    const nx = rng() < pSplit ? 2 : 1, nz = rng() < pSplit ? 2 : 1;
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
      lots.push({
        x0: bl.x0 + (W / nx) * ix + (ix > 0 ? 2 : 0), x1: bl.x0 + (W / nx) * (ix + 1) - (ix < nx - 1 ? 2 : 0),
        z0: bl.z0 + (D / nz) * iz + (iz > 0 ? 2 : 0), z1: bl.z0 + (D / nz) * (iz + 1) - (iz < nz - 1 ? 2 : 0),
        side: bl.side,
      });
    }
    return lots;
  }

  // ---------------- buildings ----------------
  function colorFor(style) {
    const v = rng();
    switch (style) {
      case STYLE.DECO: return v < 0.6 ? [0.1, 0.082, 0.072] : v < 0.85 ? [0.12, 0.068, 0.055] : [0.085, 0.085, 0.09];
      case STYLE.GLASS: return v < 0.5 ? [0.05, 0.056, 0.066] : [0.07, 0.06, 0.058];
      case STYLE.BRUTAL: return v < 0.5 ? [0.085, 0.078, 0.072] : [0.1, 0.06, 0.042];
      case STYLE.RESI: return v < 0.4 ? [0.09, 0.08, 0.085] : v < 0.7 ? [0.1, 0.07, 0.078] : [0.065, 0.078, 0.088];
      default: return [0.07, 0.065, 0.065];
    }
  }

  function makeBuilding(lot, front, detail) {
    let { x0, x1, z0, z1 } = lot;
    // insets (alleys / sidewalks); the avenue frontage sits on the building line or 3.5 m back (room for blades)
    const ins = () => 1 + rng() * 2.5;
    if (front) {
      const back = rng() < 0.62 ? 3.5 + rng() * 1.5 : 0;
      if (lot.side > 0) { x0 += back; x1 -= ins(); } else { x1 -= back; x0 += ins(); }
      z0 += ins(); z1 -= ins();
    } else { x0 += ins(); x1 -= ins(); z0 += ins(); z1 -= ins(); }
    if (x1 - x0 < 12 || z1 - z0 < 12) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const r = Math.hypot(cx, cz);
    const nearCap = rectMinR(x0, x1, z0, z1) < CITY.nearRadius + 2;

    // ---- height
    const hf = heightField(cx, cz);
    let H;
    if (r < 420) H = 110 + 150 * Math.pow(rng(), 0.8);
    else if (r < 900) H = 60 + 210 * Math.pow(rng(), 1.3) * (0.6 + 0.6 * hf);
    else if (r < 1600) H = 45 + 200 * Math.pow(rng(), 1.7) * (0.5 + 0.8 * hf);
    else H = 25 + 130 * Math.pow(rng(), 2.0) * (0.5 + 0.8 * hf);
    if (r > 650 && rng() < 0.07 * (0.6 + hf)) H = 260 + rng() * 150; // occasional tall tower
    if (front) H = Math.max(H, 150 + 130 * rng()); // canyon walls
    if (lot.front === undefined && Math.abs(cx) < 200 && cz < -100 && cz > AVE.zFrom) H = Math.max(H, 90 + 120 * rng());
    // "Pudong" glass cluster on the +x+z diagonal (seen from the rooftop)
    const pud = Math.hypot(cx - 900, cz - 860);
    let forceGlass = false;
    if (pud < 330) { H = Math.max(H, 200 + 260 * Math.pow(rng(), 0.7) * (1 - pud / 400)); forceGlass = true; }
    if (nearCap) H = Math.min(H, NEAR_CAP - 14); // leave room for crowns / props under the cap
    H = Math.max(18, H);

    // ---- family
    const d = district(cx, cz);
    let fam;
    if (forceGlass) fam = rng() < 0.85 ? STYLE.GLASS : STYLE.DECO;
    else if (front) fam = [STYLE.RESI, STYLE.DECO, STYLE.GLASS][pickW(rng, [0.42, 0.33, 0.25])];
    else if (d > 0.66 && r > 700) fam = rng() < 0.6 ? STYLE.BRUTAL : STYLE.RESI; // hell-industrial districts
    else if (r < 700) fam = [STYLE.DECO, STYLE.GLASS, STYLE.RESI][pickW(rng, [0.45, 0.33, 0.22])];
    else if (r < 1600) fam = [STYLE.DECO, STYLE.GLASS, STYLE.RESI, STYLE.BRUTAL][pickW(rng, [0.3, 0.27, 0.3, 0.13])];
    else fam = [STYLE.DECO, STYLE.GLASS, STYLE.RESI, STYLE.BRUTAL][pickW(rng, [0.2, 0.15, 0.4, 0.25])];
    if (fam === STYLE.BRUTAL) H = Math.min(H, 70 + rng() * 80);

    const b = { cx, cz, chunk: chunkOf(cx, cz), parts: [], fam, front: !!front, side: lot.side, H, x0, x1, z0, z1, r, detail };
    const seed = rng();
    // every tower reads as its own value: some nearly dark, most mid, a few blazing (refs/wide)
    const lr = rng();
    let lit = fam === STYLE.BRUTAL ? 0.12 + rng() * 0.2 : fam === STYLE.RESI ? 0.4 + rng() * 0.35 : fam === STYLE.GLASS ? 0.15 + rng() * 0.3 : 0.25 + rng() * 0.4;
    if (lr < 0.22) lit *= 0.25; else if (lr > 0.88) lit = 0.75 + rng() * 0.2;
    const col = colorFor(fam);
    const P = (part) => { part.seed = part.seed ?? seed; part.lit = part.lit ?? lit; part.col = part.col ?? col; part.s = part.s ?? fam; part.k = part.k ?? KIND.WALL; b.parts.push(part); return part; };
    const box = (bx0, bx1, by0, by1, bz0, bz1, extra = {}) => P({ t: 'box', x0: bx0, x1: bx1, y0: by0, y1: by1, z0: bz0, z1: bz1, ...extra });

    if (!detail) {
      // far LOD: one or two masses, no props
      if (fam === STYLE.DECO && H > 80) {
        const t1 = H * (0.62 + rng() * 0.15), i1 = 3 + rng() * 6;
        box(x0, x1, 0, t1, z0, z1);
        box(x0 + i1, x1 - i1, t1, H, z0 + i1, z1 - i1);
      } else if (fam === STYLE.GLASS && rng() < 0.4) {
        P({ t: 'slant', x0, x1, y0: 0, y1: H, z0, z1, drop: Math.min(30, (x1 - x0) * 0.6), axis: rng() < 0.5 ? 'x' : 'z' });
      } else box(x0, x1, 0, H, z0, z1);
      if (H > 160 && rng() < 0.5) beacon(cx, H, cz);
      if (fam === STYLE.BRUTAL && rng() < 0.5) stack(cx + (rng() - 0.5) * (x1 - x0) * 0.5, cz + (rng() - 0.5) * (z1 - z0) * 0.5, H, 3 + rng() * 2.5, 30 + rng() * 60, rng() < 0.35);
      out.buildings.push(b);
      return;
    }

    function beacon(x, y, z) {
      P({ t: 'box', x0: x - 0.6, x1: x + 0.6, y0: y, y1: y + 1.2, z0: z - 0.6, z1: z + 0.6, k: KIND.BEACON, s: STYLE.PLAIN, col: [1, 0.05, 0.02] });
    }
    function trimBox(bx0, bx1, by0, by1, bz0, bz1, c, inten = 4, anim = 0) {
      P({ t: 'box', x0: bx0, x1: bx1, y0: by0, y1: by1, z0: bz0, z1: bz1, k: KIND.TRIM, s: STYLE.PLAIN, col: [c[0] * inten, c[1] * inten, c[2] * inten], lit: anim });
    }
    // neon outline around the top edge of a box (4 thin bars)
    function crownTrim(bx0, bx1, y, bz0, bz1, c, inten, anim = 0) {
      const t = 0.5, h = 0.7;
      trimBox(bx0 - t, bx1 + t, y - h, y, bz0 - t, bz0 + t, c, inten, anim);
      trimBox(bx0 - t, bx1 + t, y - h, y, bz1 - t, bz1 + t, c, inten, anim);
      trimBox(bx0 - t, bx0 + t, y - h, y, bz0 + t, bz1 - t, c, inten, anim);
      trimBox(bx1 - t, bx1 + t, y - h, y, bz0 + t, bz1 - t, c, inten, anim);
    }
    function cornerStrips(bx0, bx1, y0, y1, bz0, bz1, c, inten, anim) {
      const t = 0.45;
      for (const [x, z] of [[bx0, bz0], [bx1, bz0], [bx0, bz1], [bx1, bz1]]) trimBox(x - t, x + t, y0, y1, z - t, z + t, c, inten, anim);
    }
    function stack(x, z, y, rad, h, fire) {
      P({ t: 'prism', cx: x, cz: z, r0: rad * 1.15, r1: rad, y0: y, y1: y + h, sides: 8, rot: 0, s: STYLE.CONCRETE, col: [0.07, 0.055, 0.05], cap: false });
      P({ t: 'prism', cx: x, cz: z, r0: rad * 1.06, r1: rad * 1.06, y0: y + h - 1.6, y1: y + h, sides: 8, rot: 0, k: KIND.TRIM, s: STYLE.PLAIN, col: [3.2, 0.7, 0.12], cap: false, lit: 3 });
      if (fire) out.fires.push({ x, y: y + h, z, s: rad * (3.2 + rng() * 2.2), seed: rng(), ground: 0 });
    }
    function roofClutter(bx0, bx1, by, bz0, bz1, n) {
      for (let i = 0; i < n; i++) {
        const w = 2 + rng() * 4, dd = 2 + rng() * 4, hh = 1.2 + rng() * 2.5;
        const x = lerp(bx0 + w, bx1 - w, rng()), z = lerp(bz0 + dd, bz1 - dd, rng());
        if (bx1 - bx0 < 2 * w + 2 || bz1 - bz0 < 2 * dd + 2) continue;
        box(x - w / 2, x + w / 2, by, by + hh, z - dd / 2, z + dd / 2, { s: STYLE.PLAIN, col: [0.06, 0.06, 0.065] });
      }
      if (rng() < 0.45 && bx1 - bx0 > 14) {
        // water tank on legs (NYC rooftop)
        const x = lerp(bx0 + 5, bx1 - 5, rng()), z = lerp(bz0 + 5, bz1 - 5, rng());
        P({ t: 'prism', cx: x, cz: z, r0: 2.6, r1: 2.6, y0: by + 2.5, y1: by + 7, sides: 8, rot: 0.2, s: STYLE.PLAIN, col: [0.09, 0.06, 0.045], cap: false });
        P({ t: 'prism', cx: x, cz: z, r0: 2.8, r1: 0.2, y0: by + 7, y1: by + 8.6, sides: 8, rot: 0.2, s: STYLE.PLAIN, col: [0.06, 0.05, 0.045], cap: false });
        box(x - 1.8, x + 1.8, by, by + 2.5, z - 1.8, z + 1.8, { s: STYLE.PLAIN, col: [0.04, 0.04, 0.045] });
      }
    }

    // ---------- families ----------
    const W = x1 - x0, D = z1 - z0;
    let topY = H, topRect = [x0, x1, z0, z1];
    if (fam === STYLE.DECO) {
      // NY art-deco setback tower: podium, 2–3 tiers, stepped crown (floodlit), optional mast
      const podH = Math.min(H * 0.22, 10 + rng() * 22);
      box(x0, x1, 0, podH, z0, z1);
      const tiers = H > 140 ? 3 : 2;
      let ax0 = x0, ax1 = x1, az0 = z0, az1 = z1, y = podH;
      const tops = tiers === 3 ? [0.58 + rng() * 0.08, 0.82 + rng() * 0.06, 1] : [0.72 + rng() * 0.1, 1];
      for (let i = 0; i < tiers; i++) {
        const insX = (i === 0 ? 1.5 + rng() * 3 : 3 + rng() * 5), insZ = (i === 0 ? 1.5 + rng() * 3 : 3 + rng() * 5);
        if (ax1 - ax0 - 2 * insX > 12) { ax0 += insX; ax1 -= insX; }
        if (az1 - az0 - 2 * insZ > 12) { az0 += insZ; az1 -= insZ; }
        const yt = podH + (H - podH) * tops[i];
        box(ax0, ax1, y, yt, az0, az1);
        y = yt;
      }
      topY = H; topRect = [ax0, ax1, az0, az1];
      // stepped floodlit crown (ESB-style colour lighting)
      const fc = rng() < 0.55 ? [1.0, 0.62, 0.28] : NEON[[0, 5, 1, 2, 3][Math.floor(rng() * 5)]];
      const fi = 0.6 + rng() * 0.9;
      let cx0 = ax0, cx1 = ax1, cz0 = az0, cz1 = az1, cy = H;
      const steps = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < steps; i++) {
        const sx = Math.min(4 + rng() * 3, (cx1 - cx0) * 0.18), sz = Math.min(4 + rng() * 3, (cz1 - cz0) * 0.18);
        cx0 += sx; cx1 -= sx; cz0 += sz; cz1 -= sz;
        const sh = 5 + rng() * 7;
        if (cx1 - cx0 < 4 || cz1 - cz0 < 4) break;
        box(cx0, cx1, cy, cy + sh, cz0, cz1, { k: KIND.FLOOD, col: [fc[0] * fi, fc[1] * fi, fc[2] * fi], lit: 0 });
        cy += sh;
      }
      topY = cy;
      if (rng() < 0.6) {
        const mh = Math.min(10 + rng() * 32, (nearCap ? NEAR_CAP : 1e9) - cy - 2);
        if (mh > 4) {
          const mx = (cx0 + cx1) / 2, mz = (cz0 + cz1) / 2;
          P({ t: 'prism', cx: mx, cz: mz, r0: 1.4, r1: 0.35, y0: cy, y1: cy + mh, sides: 6, rot: 0, s: STYLE.PLAIN, col: [0.12, 0.1, 0.09], cap: false });
          beacon(mx, cy + mh, mz);
          topY = cy + mh + 1.2;
        }
      }
      if (rng() < 0.3) roofClutter(...[x0, x1], podH, z0, z1, 0);
    } else if (fam === STYLE.GLASS) {
      // Shanghai-style curtain wall: one clean mass, chamfered or slanted top, LED crown + corner strips
      const lob = 6 + rng() * 4;
      box(x0 - 0.2, x1 + 0.2, 0, lob, z0 - 0.2, z1 + 0.2, { s: STYLE.DECO, lit: 0.8 }); // lit lobby podium
      const shape = rng();
      if (shape < 0.35 && H > 90) {
        const drop = Math.min(H * 0.18, Math.max(W, D) * 0.7);
        P({ t: 'slant', x0, x1, y0: lob, y1: H, z0, z1, drop, axis: rng() < 0.5 ? 'x' : 'z', flip: rng() < 0.5 });
        topY = H;
      } else if (shape < 0.6) {
        // octagonal (chamfered) prism
        const rr = Math.min(W, D) * 0.5 * 1.08;
        P({ t: 'prism', cx, cz, r0: rr, r1: rr * (0.92 + rng() * 0.08), y0: lob, y1: H, sides: 8, rot: Math.PI / 8, cap: true });
        topRect = [cx - rr * 0.7, cx + rr * 0.7, cz - rr * 0.7, cz + rr * 0.7];
      } else {
        box(x0, x1, lob, H, z0, z1);
        if (H > 120 && rng() < 0.5) {
          const s = 4 + rng() * 4;
          box(x0 + s, x1 - s, H, H + 10 + rng() * 10, z0 + s, z1 - s, { k: KIND.FLOOD, col: [0.04, 0.26, 0.55] });
        }
      }
      const c = NEON[[1, 4, 0, 7, 2][Math.floor(rng() * 5)]];
      if (shape >= 0.6) {
        crownTrim(x0, x1, H, z0, z1, c, 3 + rng() * 3, rng() < 0.4 ? 1 : 0);
        if (rng() < 0.4) cornerStrips(x0, x1, H * (0.15 + rng() * 0.3), H, z0, z1, c, 2.5, rng() < 0.5 ? 2 : 0);
      }
      if (H > 150 && shape >= 0.35) beacon(cx, H + 0.5, cz);
    } else if (fam === STYLE.BRUTAL) {
      // hell-industrial brutalist block: stacked offset masses, smokestacks venting fire, pipe runs
      const h1 = H * (0.5 + rng() * 0.3);
      box(x0, x1, 0, h1, z0, z1);
      const ox = (rng() - 0.5) * W * 0.25, oz = (rng() - 0.5) * D * 0.25;
      const bx0 = clamp(x0 + W * 0.15 + ox, x0, x1 - 12), bx1 = clamp(x1 - W * 0.15 + ox, bx0 + 12, x1 + 6);
      const bz0 = clamp(z0 + D * 0.15 + oz, z0, z1 - 12), bz1 = clamp(z1 - D * 0.15 + oz, bz0 + 12, z1 + 6);
      box(bx0, bx1, h1, H, bz0, bz1);
      const ns = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < ns; i++) {
        const sx = lerp(x0 + 6, x1 - 6, (i + 0.5) / ns), sz = rng() < 0.5 ? z0 + 6 : z1 - 6;
        stack(sx, sz, h1, 2.6 + rng() * 2.2, 35 + rng() * 75, rng() < 0.45);
      }
      if (rng() < 0.6) box(x0 + 2, x1 - 2, h1 + 3, h1 + 5, (z0 + z1) / 2 - 1, (z0 + z1) / 2 + 1, { s: STYLE.PLAIN, col: [0.09, 0.05, 0.035] });
      topY = H; topRect = [bx0, bx1, bz0, bz1];
    } else {
      // cyberpunk residential slabs: 2–4 stacked, offset masses with pods, balconies (shader) and signs
      const n = H > 120 ? 3 + Math.floor(rng() * 2) : 2;
      let y = 0;
      for (let i = 0; i < n; i++) {
        const yt = i === n - 1 ? H : y + (H - y) * (0.35 + rng() * 0.3);
        const sx = rng() * W * 0.18, sz = rng() * D * 0.18;
        const ex = rng() < 0.5 ? 1 : -1;
        let ax0 = x0 + sx, ax1 = x1 - sx * 0.3, az0 = z0 + sz * 0.4, az1 = z1 - sz;
        if (ex < 0) { const t0 = ax0; ax0 = x0 + sx * 0.3; ax1 = x1 - (t0 - x0); }
        if (i === 0) { ax0 = x0; ax1 = x1; az0 = z0; az1 = z1; }
        box(ax0, ax1, y, yt, az0, az1);
        topRect = [ax0, ax1, az0, az1];
        // pods / AC units on the facades (near detail)
        if (r < detailR * 0.8) {
          const pods = 3 + Math.floor(rng() * 6);
          for (let p = 0; p < pods; p++) {
            const py = lerp(y + 6, yt - 4, rng()), ph = 2.5 + rng() * 5, pw = 3 + rng() * 6, pd = 1.5 + rng() * 2;
            const face = Math.floor(rng() * 4);
            const u = rng();
            if (face < 2) {
              const z = face === 0 ? az0 : az1, s = face === 0 ? -1 : 1;
              const x = lerp(ax0 + pw, ax1 - pw, u);
              box(x - pw / 2, x + pw / 2, py, py + ph, Math.min(z, z + s * pd), Math.max(z, z + s * pd), { lit: 0.7 });
            } else {
              const x = face === 2 ? ax0 : ax1, s = face === 2 ? -1 : 1;
              if (front && ((lot.side > 0 && face === 2) || (lot.side < 0 && face === 3))) continue; // keep avenue line clean
              const z = lerp(az0 + pw, az1 - pw, u);
              box(Math.min(x, x + s * pd), Math.max(x, x + s * pd), py, py + ph, z - pw / 2, z + pw / 2, { lit: 0.7 });
            }
          }
        }
        y = yt;
      }
      topY = H;
      roofClutter(topRect[0], topRect[1], H, topRect[2], topRect[3], 2 + Math.floor(rng() * 4));
      if (rng() < 0.5) {
        const c = NEON[pickW(rng, NEON_W)];
        crownTrim(topRect[0], topRect[1], H, topRect[2], topRect[3], c, 2.5, 0);
      }
    }
    if (fam !== STYLE.DECO && fam !== STYLE.BRUTAL && topY > 120 && rng() < 0.35) beacon(cx, topY + 0.2, cz);
    b.topY = topY; b.topRect = topRect;
    out.buildings.push(b);
  }

  // ---------------- hero supertalls (original designs) ----------------
  for (const h of HEROES) makeHero(h);

  function makeHero(h) {
    const b = { cx: h.x, cz: h.z, chunk: chunkOf(h.x, h.z), parts: [], fam: STYLE.GLASS, hero: h.type, H: h.h, r: Math.hypot(h.x, h.z), detail: true };
    const P = (part) => { part.seed = part.seed ?? rng(); part.lit = part.lit ?? 0.5; part.col = part.col ?? [0.06, 0.06, 0.07]; part.s = part.s ?? STYLE.GLASS; part.k = part.k ?? KIND.WALL; b.parts.push(part); return part; };
    const box = (x0, x1, y0, y1, z0, z1, e = {}) => P({ t: 'box', x0, x1, y0, y1, z0, z1, ...e });
    const beacon = (x, y, z) => P({ t: 'box', x0: x - 0.9, x1: x + 0.9, y0: y, y1: y + 1.8, z0: z - 0.9, z1: z + 0.9, k: KIND.BEACON, s: STYLE.PLAIN, col: [1, 0.05, 0.02] });
    const { x, z } = h;
    if (h.type === 'twist') {
      // twisting square tower (180° over its height) with magenta neon spiralling up the four corners
      box(x - 44, x + 44, 0, 14, z - 44, z + 44, { s: STYLE.DECO, lit: 0.8, col: [0.07, 0.06, 0.06] });
      P({ t: 'twist', cx: x, cz: z, s: 50, y0: 14, y1: h.h - 30, rot0: 0, rot1: Math.PI, segs: 44, s2: 0.7, edge: [NEON[0][0] * 5, NEON[0][1] * 5, NEON[0][2] * 5], lit: 0.55, col: [0.045, 0.05, 0.06] });
      // crown: tapering twisted cap + halo ring + mast
      P({ t: 'twist', cx: x, cz: z, s: 35, y0: h.h - 30, y1: h.h, rot0: Math.PI, rot1: Math.PI + 0.25, segs: 4, s2: 0.25, edge: [5, 0.8, 2.2], lit: 0.9, col: [0.05, 0.05, 0.06] });
      P({ t: 'prism', cx: x, cz: z, r0: 1.6, r1: 0.3, y0: h.h, y1: h.h + 60, sides: 6, rot: 0, s: STYLE.PLAIN, col: [0.1, 0.1, 0.1], cap: false });
      beacon(x, h.h + 60, z);
      P({ t: 'prism', cx: x, cz: z, r0: 2.2, r1: 2.2, y0: h.h + 22, y1: h.h + 24, sides: 12, rot: 0, k: KIND.TRIM, s: STYLE.PLAIN, col: [6, 1.2, 3], cap: true, lit: 1 });
    } else if (h.type === 'needle') {
      // TV tower: hexagonal concrete shaft, three support columns, two big glowing spheres + a pod, needle mast
      P({ t: 'prism', cx: x, cz: z, r0: 11, r1: 7.5, y0: 0, y1: 520, sides: 6, rot: 0, s: STYLE.CONCRETE, col: [0.09, 0.075, 0.07] });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.3;
        P({ t: 'prism', cx: x + Math.cos(a) * 34, cz: z + Math.sin(a) * 34, r0: 4.5, r1: 3.2, y0: 0, y1: 150, sides: 6, rot: a, s: STYLE.CONCRETE, col: [0.08, 0.07, 0.065] });
      }
      P({ t: 'sphere', cx: x, cy: 165, cz: z, r: 36, ws: 28, hs: 18, s: STYLE.SPHERE, col: [0.08, 0.03, 0.05], lit: 0 });
      P({ t: 'prism', cx: x, cz: z, r0: 40, r1: 40, y0: 164, y1: 166.5, sides: 32, rot: 0, k: KIND.TRIM, s: STYLE.PLAIN, col: [5.5, 0.9, 2.4], cap: true, lit: 1 });
      P({ t: 'sphere', cx: x, cy: 390, cz: z, r: 25, ws: 24, hs: 16, s: STYLE.SPHERE, col: [0.08, 0.03, 0.05], lit: 0.3 });
      P({ t: 'prism', cx: x, cz: z, r0: 29, r1: 29, y0: 389, y1: 391, sides: 32, rot: 0, k: KIND.TRIM, s: STYLE.PLAIN, col: [0.3, 3.8, 4.6], cap: true, lit: 1 });
      P({ t: 'sphere', cx: x, cy: 528, cz: z, r: 11, ws: 16, hs: 10, s: STYLE.SPHERE, col: [0.08, 0.03, 0.05], lit: 0.6 });
      P({ t: 'prism', cx: x, cz: z, r0: 2.6, r1: 0.4, y0: 538, y1: h.h + 80, sides: 6, rot: 0, s: STYLE.PLAIN, col: [0.12, 0.1, 0.1], cap: false });
      beacon(x, h.h + 80, z); beacon(x, 600, z);
    } else if (h.type === 'gate') {
      // "The Gate": slab tower with a stepped void punched through its crown (aligned to look down the avenue)
      const hw = 38, hd = 26, v0 = h.h - 140, v1 = h.h - 52, vw = 17;
      box(x - hw - 6, x + hw + 6, 0, 24, z - hd - 6, z + hd + 6, { s: STYLE.DECO, lit: 0.7, col: [0.08, 0.065, 0.06] });
      box(x - hw, x + hw, 24, v0, z - hd, z + hd, { s: STYLE.GLASS, lit: 0.3, col: [0.05, 0.05, 0.06] });
      box(x - hw, x - vw, v0, v1, z - hd, z + hd, { s: STYLE.GLASS, lit: 0.3, col: [0.05, 0.05, 0.06] });
      box(x + vw, x + hw, v0, v1, z - hd, z + hd, { s: STYLE.GLASS, lit: 0.3, col: [0.05, 0.05, 0.06] });
      box(x - hw, x + hw, v1, h.h, z - hd, z + hd, { s: STYLE.GLASS, lit: 0.3, col: [0.05, 0.05, 0.06] });
      // stepped arch inside the void + lava-red neon lining its edge
      box(x - vw, x - vw + 6, v1 - 12, v1, z - hd, z + hd, { s: STYLE.PLAIN, col: [0.05, 0.04, 0.04] });
      box(x + vw - 6, x + vw, v1 - 12, v1, z - hd, z + hd, { s: STYLE.PLAIN, col: [0.05, 0.04, 0.04] });
      const red = [6, 0.7, 0.1];
      for (const zz of [z - hd - 0.3, z + hd + 0.3]) {
        box(x - vw - 0.6, x - vw + 0.6, v0, v1 - 12, zz - 0.4, zz + 0.4, { k: KIND.TRIM, s: STYLE.PLAIN, col: red, lit: 3 });
        box(x + vw - 0.6, x + vw + 0.6, v0, v1 - 12, zz - 0.4, zz + 0.4, { k: KIND.TRIM, s: STYLE.PLAIN, col: red, lit: 3 });
        box(x - vw, x + vw, v0 - 0.6, v0 + 0.6, zz - 0.4, zz + 0.4, { k: KIND.TRIM, s: STYLE.PLAIN, col: red, lit: 3 });
        box(x - vw + 6, x + vw - 6, v1 - 0.6, v1 + 0.6, zz - 0.4, zz + 0.4, { k: KIND.TRIM, s: STYLE.PLAIN, col: red, lit: 3 });
      }
      // crown spikes
      for (let i = -2; i <= 2; i++) {
        const sh = 26 + (2 - Math.abs(i)) * 18;
        P({ t: 'prism', cx: x + i * 15, cz: z, r0: 2.4, r1: 0.3, y0: h.h, y1: h.h + sh, sides: 4, rot: Math.PI / 4, s: STYLE.PLAIN, col: [0.08, 0.06, 0.06], cap: false });
        beacon(x + i * 15, h.h + sh, z);
      }
      for (const zz of [z - hd - 0.3, z + hd + 0.3]) box(x - hw, x + hw, h.h - 1.2, h.h, zz - 0.4, zz + 0.4, { k: KIND.TRIM, s: STYLE.PLAIN, col: red, lit: 0 });
    } else if (h.type === 'spire') {
      // gothic hell-spire: tapering octagonal tiers with pinnacles, buttress fins, red ribs and a burning crown
      const tiers = [[0, 150, 40, 36], [150, 300, 33, 28], [300, 420, 26, 20], [420, 520, 18, 13]];
      for (const [y0, y1, r0, r1] of tiers) {
        P({ t: 'prism', cx: x, cz: z, r0, r1, y0, y1, sides: 8, rot: Math.PI / 8, s: STYLE.GOTHIC, col: [0.075, 0.05, 0.05], lit: 0.5, cap: true });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const px = x + Math.sin(a) * r1 * 1.0, pz = z + Math.cos(a) * r1 * 1.0;
          P({ t: 'prism', cx: px, cz: pz, r0: 2.2, r1: 0.2, y0: y1, y1: y1 + 22, sides: 4, rot: a, s: STYLE.PLAIN, col: [0.07, 0.05, 0.05], cap: false });
        }
        // glowing rib ring at each tier top
        P({ t: 'prism', cx: x, cz: z, r0: r1 + 0.8, r1: r1 + 0.8, y0: y1 - 1.5, y1: y1, sides: 8, rot: Math.PI / 8, k: KIND.TRIM, s: STYLE.PLAIN, col: [5, 0.6, 0.1], cap: false, lit: 3 });
      }
      // buttress fins at the base
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        const fx = Math.sin(a), fz = Math.cos(a);
        for (let s = 0; s < 3; s++) {
          const rr = 44 + s * 9, hh = 110 - s * 35;
          box(x + fx * rr - 2.5, x + fx * rr + 2.5, 0, hh, z + fz * rr - 2.5, z + fz * rr + 2.5, { s: STYLE.PLAIN, col: [0.07, 0.05, 0.05] });
        }
      }
      P({ t: 'prism', cx: x, cz: z, r0: 13, r1: 0.6, y0: 520, y1: h.h + 110, sides: 8, rot: Math.PI / 8, s: STYLE.GOTHIC, col: [0.06, 0.04, 0.04], lit: 0.4, cap: false });
      beacon(x, h.h + 110, z);
      out.fires.push({ x, y: 532, z, s: 60, seed: 0.37, ground: 0, crown: 1 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        out.fires.push({ x: x + Math.sin(a) * 16, y: 522, z: z + Math.cos(a) * 16, s: 26, seed: 0.1 + i * 0.21, ground: 0 });
      }
    }
    out.buildings.push(b);
  }

  // ---------------- avenue street furniture, canal banks, bridges ----------------
  const street = { cx: 0, cz: (AVE.zFrom + AVE.zTo) / 2, chunk: -1, parts: [], fam: STYLE.PLAIN, street: true };
  const SP = (part) => { part.seed = part.seed ?? rngS(); part.lit = part.lit ?? 0; part.s = part.s ?? STYLE.PLAIN; part.k = part.k ?? KIND.WALL; part.col = part.col ?? [0.05, 0.045, 0.045]; street.parts.push(part); return part; };
  const bridgeZ = [];
  for (let z = -2300; z < -200; z += 260 + Math.floor(rngS() * 3) * 40) bridgeZ.push(z);
  // canal banks with gaps at river mouths and bridges, hot inner lip
  const canalZ0 = AVE.zFrom + 4, canalZ1 = AVE.canalEnd;
  const gaps = [...RIVERS.map((r) => [r.z - RIVER_HALF - 0.5, r.z + RIVER_HALF + 0.5, r.side])];
  for (const side of [-1, 1]) {
    let zs = canalZ0;
    const cuts = gaps.filter((g) => g[2] === side).sort((a, b) => a[0] - b[0]);
    cuts.push([canalZ1, canalZ1, side]);
    for (const [g0, g1] of cuts) {
      if (g0 - zs > 2) {
        const xa = side * AVE.canal, xb = side * AVE.bank;
        SP({ t: 'box', x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: 0, y1: 1.1, z0: zs, z1: g0, col: [0.045, 0.035, 0.035] });
        const xl = side * (AVE.canal + 0.2);
        SP({ t: 'box', x0: Math.min(xl, xl + side * 0.25) - 0.01, x1: Math.max(xl, xl + side * 0.25) + 0.01, y0: 0.9, y1: 1.12, z0: zs, z1: g0, k: KIND.TRIM, col: [2.4, 0.45, 0.06], lit: 3 });
      }
      zs = g1;
    }
  }
  // canal-end basin wall
  SP({ t: 'box', x0: -AVE.bank, x1: AVE.bank, y0: 0, y1: 1.1, z0: AVE.canalEnd, z1: AVE.canalEnd + 2 });
  for (const zb of bridgeZ) {
    if (RIVERS.some((r) => Math.abs(r.z - zb) < 20)) continue;
    // low arched deck (two steps fake the arch), piers, railings, under-lights
    const hw = 6;
    SP({ t: 'box', x0: -AVE.bank - 4, x1: AVE.bank + 4, y0: 2.2, y1: 3.0, z0: zb - hw, z1: zb + hw, col: [0.06, 0.05, 0.05] });
    SP({ t: 'box', x0: -AVE.canal + 1, x1: AVE.canal - 1, y0: 3.0, y1: 3.4, z0: zb - hw, z1: zb + hw, col: [0.06, 0.05, 0.05] });
    SP({ t: 'box', x0: -AVE.bank - 10, x1: -AVE.bank - 4, y0: 0, y1: 2.6, z0: zb - hw, z1: zb + hw, col: [0.05, 0.045, 0.045] });
    SP({ t: 'box', x0: AVE.bank + 4, x1: AVE.bank + 10, y0: 0, y1: 2.6, z0: zb - hw, z1: zb + hw, col: [0.05, 0.045, 0.045] });
    for (const zz of [zb - hw, zb + hw - 0.3]) {
      SP({ t: 'box', x0: -AVE.bank - 4, x1: AVE.bank + 4, y0: 3.0, y1: 4.1, z0: zz, z1: zz + 0.3, col: [0.04, 0.04, 0.045] });
      const c = NEON[rngS() < 0.5 ? 1 : 0];
      SP({ t: 'box', x0: -AVE.bank - 4, x1: AVE.bank + 4, y0: 2.05, y1: 2.25, z0: zz - 0.12, z1: zz + 0.42, k: KIND.TRIM, col: [c[0] * 4, c[1] * 4, c[2] * 4], lit: 0, bottom: true });
    }
    out.groundLights.push({ x: 0, z: zb, r: 18, c: [0.6, 0.3, 0.5] });
  }
  // lamp posts along both avenue sidewalks (alternating warm sodium / magenta / cyan heads)
  const lampStep = 34 / Math.max(0.6, density);
  for (const side of [-1, 1]) {
    for (let z = AVE.zFrom + 30; z < AVE.zTo - 20; z += lampStep) {
      if (RIVERS.some((r) => r.side === side && Math.abs(r.z - z) < 12)) continue;
      if (Math.abs(((z % 100) + 100) % 100) < 12 || Math.abs(((z % 100) + 100) % 100) > 88) continue; // not in crossings
      const x = side * AVE.lampX;
      SP({ t: 'box', x0: x - 0.16, x1: x + 0.16, y0: 0, y1: 9.5, z0: z - 0.16, z1: z + 0.16, col: [0.05, 0.05, 0.055] });
      SP({ t: 'box', x0: Math.min(x, x - side * 2.6), x1: Math.max(x, x - side * 2.6), y0: 9.3, y1: 9.55, z0: z - 0.12, z1: z + 0.12, col: [0.05, 0.05, 0.055] });
      const pick = rngS();
      const c = pick < 0.55 ? [1.0, 0.62, 0.3] : pick < 0.78 ? NEON[0] : NEON[1];
      const hx = x - side * 2.6;
      SP({ t: 'box', x0: hx - 0.45, x1: hx + 0.45, y0: 9.0, y1: 9.3, z0: z - 0.3, z1: z + 0.3, k: KIND.TRIM, col: [c[0] * 9, c[1] * 9, c[2] * 9], lit: 0, bottom: true });
      out.groundLights.push({ x: hx, z, r: 9, c: [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9] });
    }
  }
  // kiosks / food stalls on the sidewalks (low, lit) + manhole steam
  for (const side of [-1, 1]) {
    for (let z = AVE.zFrom + 60; z < AVE.zTo - 40; z += 70 + rngS() * 90) {
      const zz = ((z % 100) + 100) % 100;
      if (zz < 14 || zz > 86) continue;
      const x = side * (AVE.curb + 5);
      const w = 2.4, d = 3 + rngS() * 3;
      SP({ t: 'box', x0: x - w / 2, x1: x + w / 2, y0: 0, y1: 2.8, z0: z - d / 2, z1: z + d / 2, s: STYLE.RESI, col: [0.09, 0.07, 0.07], lit: 0.9 });
      const c = NEON[pickW(rngS, NEON_W)];
      SP({ t: 'box', x0: x - w / 2 - 0.4, x1: x + w / 2 + 0.4, y0: 2.8, y1: 3.1, z0: z - d / 2 - 0.4, z1: z + d / 2 + 0.4, k: KIND.TRIM, col: [c[0] * 3, c[1] * 3, c[2] * 3], lit: 0, bottom: true });
      out.groundLights.push({ x, z, r: 8, c: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5] });
    }
  }
  for (let z = AVE.zFrom + 40; z < AVE.zTo - 30; z += 46 + rngS() * 50) {
    const side = rngS() < 0.5 ? -1 : 1;
    out.steam.push({ x: side * (14 + rngS() * 18), y: 0, z, s: 9 + rngS() * 7, seed: rngS() });
  }
  // lava-steam plumes boiling off the canal (lit hot from below)
  for (let z = AVE.zFrom + 80; z < AVE.canalEnd - 20; z += 90 + rngS() * 80) {
    out.steam.push({ x: (rngS() - 0.5) * 10, y: 0.4, z, s: 9 + rngS() * 7, seed: rngS(), hot: 1 });
  }
  out.buildings.push(street);

  // ---------------- lava strips ----------------
  // canal: u across (-canal..canal), v along +z (flow toward the tower: hell drains into its foundations)
  out.lava.push({ axis: 'z', c: 0, a0: AVE.zFrom, a1: AVE.canalEnd, half: AVE.canal, y: 0.32, speed: 1.6, end: 1 });
  for (const rv of RIVERS) {
    // flows toward the avenue
    const a0 = rv.side > 0 ? rv.x1 : -rv.x1, a1 = rv.side > 0 ? AVE.canal - 0.5 : -(AVE.canal - 0.5);
    out.lava.push({ axis: 'x', c: rv.z, a0, a1, half: RIVER_HALF, y: 0.3, speed: 1.2 });
    out.groundLights.push({ line: 1, axis: 'x', c: rv.z, a0: Math.min(a0, a1), a1: Math.max(a0, a1), r: 30, c3: [1.0, 0.22, 0.03] });
    // low bridges where N–S streets cross the river
    for (let k = 0; k < 20; k++) {
      const sx = rv.side * (GRID.firstCol + GRID.colBlock + (GRID.colPitch - GRID.colBlock) / 2 + GRID.colPitch * k);
      if (Math.abs(sx) > rv.x1) break;
      street.parts.push({ t: 'box', x0: sx - 9, x1: sx + 9, y0: 1.4, y1: 2.1, z0: rv.z - RIVER_HALF - 1.5, z1: rv.z + RIVER_HALF + 1.5, s: STYLE.PLAIN, k: KIND.WALL, col: [0.06, 0.05, 0.05], seed: 0.5, lit: 0 });
      street.parts.push({ t: 'box', x0: sx - 9, x1: sx + 9, y0: 1.2, y1: 1.4, z0: rv.z - RIVER_HALF - 1.6, z1: rv.z + RIVER_HALF + 1.6, s: STYLE.PLAIN, k: KIND.TRIM, col: [3, 0.5, 0.08], seed: 0.5, lit: 3 });
    }
  }
  out.lava.push({ axis: 'z', c: NS_RIVER.x, a0: NS_RIVER.z1, a1: NS_RIVER.z0 + RIVER_HALF, half: NS_RIVER.half, y: 0.3, speed: 1.0 });
  out.groundLights.push({ line: 1, axis: 'z', c: NS_RIVER.x, a0: NS_RIVER.z0, a1: NS_RIVER.z1, r: 30, c3: [1.0, 0.22, 0.03] });
  out.groundLights.push({ line: 1, axis: 'z', c: 0, a0: AVE.zFrom, a1: AVE.canalEnd, r: 36, c3: [1.0, 0.25, 0.04] });

  // ---------------- signs & screens ----------------
  placeSigns(out, rngS, density);

  // ---------------- flying-car lanes ----------------
  makeLanes(out, makeRng(seed * 31 + 5), density);

  // ---------------- enforce rules (drop/clip offenders) ----------------
  enforce(out);
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Signs: avenue canyon walls get the density of Times Square; resi buildings elsewhere get a few.
function placeSigns(out, rng, density) {
  const pickNeon = () => NEON[pickW(rng, NEON_W)];
  const anim = () => { const r = rng(); return r < 0.72 ? 0 : r < 0.84 ? 1 : r < 0.94 ? 2 : 3; }; // static / blink / chase / broken flicker
  const add = (s) => { s.col = s.col || pickNeon(); s.anim = s.anim ?? anim(); s.inten = s.inten ?? 2.6 + rng() * 2.4; s.seed = rng(); out.signs.push(s); return s; };

  for (const b of out.buildings) {
    if (b.street || b.hero) continue;
    const H = b.topY || b.H;
    if (b.front) {
      // ---- avenue-facing facade (normal points to the avenue centre)
      const side = b.side, nx = -side, xf = side > 0 ? b.x0 : b.x1;
      const zA = b.z0 + 2, zB = b.z1 - 2;
      const setback = Math.abs(xf) - AVE.half; // room for perpendicular blades above 25 m
      // ground-level blades (perpendicular, double-sided, may overhang below 25 m)
      for (let z = zA + 1.5 + rng() * 3; z < zB - 2; z += 4.5 + rng() * 6) {
        const h = 6 + rng() * 8, y = 4.5 + rng() * (24.5 - h - 4.5), depth = 1.8 + rng() * 1.6;
        if (y + h > 24.8) continue;
        const xc = xf + nx * (depth / 2 + 0.4);
        const slot = Math.floor(rng() * SIGN_SLOTS.v), col = pickNeon(), an = anim();
        add({ t: 'v', slot, x: xc, y: y + h / 2, z: z - 0.06, w: depth, h, nx: 0, nz: -1, col, anim: an });
        add({ t: 'v', slot, x: xc, y: y + h / 2, z: z + 0.06, w: depth, h, nx: 0, nz: 1, col, anim: an });
      }
      // storefront boards just above the shops
      for (let z = zA + 1; z < zB - 5; z += 6 + rng() * 6) {
        const w = 5 + rng() * 9; if (z + w > zB) break;
        add({ t: 'h', slot: Math.floor(rng() * SIGN_SLOTS.h), x: xf + nx * 0.35, y: 6.6 + rng() * 2.5, z: z + w / 2, w, h: w / 4, nx, nz: 0 });
        z += w;
      }
      // mid-facade: flush vertical strips + boards + big screens, densest in the lower 110 m (Times Square)
      const topSign = Math.min(H - 8, 150);
      for (let y = 12; y < topSign; ) {
        // Times Square: the lower ~70 m are mostly LED walls, sparser above
        const big = rng() < (y < 70 ? 0.42 : 0.26) && y < 130;
        if (big) {
          const w = Math.min(zB - zA - 4, 26 + rng() * 22), h = w * (0.42 + rng() * 0.25);
          if (y + h > H - 6) { y += 6; continue; }
          const z = lerp(zA + w / 2 + 1, zB - w / 2 - 1, rng());
          out.screens.push({ type: pickScreen(rng), x: xf + nx * 0.5, y: y + h / 2, z, w, h, nx, nz: 0, seed: rng(), front: 1 });
          out.glowRects.push({ side, z0: z - w / 2, z1: z + w / 2, y0: y, y1: y + h, c: [1.2, 0.6, 0.9], i: 1.0 });
          y += h + 3 + rng() * 6;
          continue;
        }
        const n = 1 + Math.floor(rng() * 3 * (0.6 + 0.6 * density));
        let rowH = 0;
        for (let i = 0; i < n; i++) {
          const vert = rng() < 0.5;
          const h = vert ? 9 + rng() * 16 : 3.5 + rng() * 4.5, w = vert ? h / 4.4 : h * 4;
          if (y + h > H - 4) continue;
          const z = lerp(zA + w / 2, zB - w / 2, rng());
          const blade = vert && (y > 150 || setback > 2.5) && rng() < 0.6;
          if (blade) {
            const depth = Math.min(setback - 0.2, 2.4 + rng() * 1.5);
            const xc = xf + nx * (depth / 2 + 0.3);
            const slot = Math.floor(rng() * SIGN_SLOTS.v), col = pickNeon(), an = anim();
            add({ t: 'v', slot, x: xc, y: y + h / 2, z: z - 0.06, w: depth, h, nx: 0, nz: -1, col, anim: an });
            add({ t: 'v', slot, x: xc, y: y + h / 2, z: z + 0.06, w: depth, h, nx: 0, nz: 1, col, anim: an });
          } else {
            const s = add({ t: vert ? 'v' : 'h', slot: Math.floor(rng() * (vert ? SIGN_SLOTS.v : SIGN_SLOTS.h)), x: xf + nx * 0.3, y: y + h / 2, z, w, h, nx, nz: 0 });
            out.glowRects.push({ side, z0: z - w / 2, z1: z + w / 2, y0: y, y1: y + h, c: s.col, i: 0.55 });
          }
          rowH = Math.max(rowH, h);
        }
        y += Math.max(rowH, 4) + 1.5 + rng() * (y < 70 ? 4 : 14);
      }
      // ---- corner faces looking down the avenue (cross-street side, normals ±z): face-on to the drone
      for (const fz of [-1, 1]) {
        const zf = fz < 0 ? b.z0 : b.z1;
        const xNear = side > 0 ? b.x0 : b.x1, xFar = side > 0 ? b.x1 : b.x0;
        const width = Math.abs(xFar - xNear);
        let y = 9 + rng() * 6;
        // giant screen high on the corner (only on the drone-facing side for the tallest) + boards below
        if (rng() < (fz < 0 ? 0.8 : 0.45) && H > 90) {
          const w = Math.min(width - 6, 28 + rng() * 18), h = w * (0.5 + rng() * 0.35);
          const y0 = 35 + rng() * Math.max(10, Math.min(H - h - 20, 120) - 35);
          if (y0 + h < H - 4) {
            const x = xNear + side * (w / 2 + 2 + rng() * Math.max(0, width - w - 4));
            out.screens.push({ type: pickScreen(rng), x, y: y0 + h / 2, z: zf + fz * 0.5, w, h, nx: 0, nz: fz, seed: rng(), front: 1 });
          }
        }
        const rows = 3 + Math.floor(rng() * 5 * density);
        for (let i = 0; i < rows; i++) {
          const vert = rng() < 0.55;
          const h = vert ? 10 + rng() * 14 : 3 + rng() * 5, w = vert ? h / 4.4 : h * 4;
          if (w > width - 3 || y + h > Math.min(H - 6, 110)) break;
          const x = xNear + side * (w / 2 + 1.5 + rng() * (width - w - 3));
          add({ t: vert ? 'v' : 'h', slot: Math.floor(rng() * (vert ? SIGN_SLOTS.v : SIGN_SLOTS.h)), x, y: y + h / 2, z: zf + fz * 0.3, w, h, nx: 0, nz: fz });
          y += h + 2 + rng() * 8;
        }
      }
      // rooftop sign on pylons (faces down the avenue toward the drone or across the avenue)
      if (rng() < 0.32 && b.topRect && (b.r > CITY.nearRadius + 30 || H + 26 < NEAR_CAP)) {
        const [rx0, rx1, rz0, rz1] = b.topRect;
        const w = Math.min(rx1 - rx0, rz1 - rz0) * 0.9, h = w / 4;
        const towardDrone = rng() < 0.6;
        const top = b.H + 4 + h;
        if (!(b.r < CITY.nearRadius + 30 && top > NEAR_CAP)) {
          const x = (rx0 + rx1) / 2, z = towardDrone ? rz0 + 2 : (rz0 + rz1) / 2;
          const nx2 = towardDrone ? 0 : -side, nz2 = towardDrone ? -1 : 0;
          const xx = towardDrone ? x : (side > 0 ? rx0 + 2 : rx1 - 2);
          add({ t: 'h', slot: Math.floor(rng() * SIGN_SLOTS.h), x: xx, y: b.H + 4 + h / 2, z, w, h, nx: nx2, nz: nz2, inten: 5 + rng() * 3, anim: 0 });
          for (const o of [-0.35, 0.35]) {
            const px = towardDrone ? x + o * w : xx, pz = towardDrone ? z + 0.5 : z + o * w;
            b.parts.push({ t: 'box', x0: px - 0.3, x1: px + 0.3, y0: b.H - 0.5, y1: b.H + 4, z0: pz - 0.3, z1: pz + 0.3, s: STYLE.PLAIN, k: KIND.WALL, col: [0.05, 0.05, 0.05], seed: 0.5, lit: 0 });
          }
        }
      }
      continue;
    }
    // ---- other buildings: sparse signs (more on residential slabs and near the avenue)
    const nearAve = Math.abs(b.cx) < 420 && b.cz < 0 && b.cz > AVE.zFrom;
    if (!b.detail) continue;
    const want = (b.fam === STYLE.RESI ? 6 : b.fam === STYLE.BRUTAL ? 1 : 2) * (nearAve ? 1.6 : 0.7) * density;
    const n = Math.floor(want + rng());
    for (let i = 0; i < n; i++) {
      const face = Math.floor(rng() * 4);
      const vert = rng() < 0.55;
      const h = vert ? 8 + rng() * 14 : 3 + rng() * 5, w = vert ? h / 4.4 : h * 4;
      const y = 6 + rng() * Math.max(4, Math.min(H * 0.7, 120) - h);
      if (y + h > H - 3) continue;
      let x, z, nx = 0, nz = 0;
      if (face < 2) { nz = face === 0 ? -1 : 1; z = (nz < 0 ? b.z0 : b.z1) + nz * 0.3; if (b.x1 - b.x0 < w + 4) continue; x = lerp(b.x0 + w / 2 + 2, b.x1 - w / 2 - 2, rng()); }
      else { nx = face === 2 ? -1 : 1; x = (nx < 0 ? b.x0 : b.x1) + nx * 0.3; if (b.z1 - b.z0 < w + 4) continue; z = lerp(b.z0 + w / 2 + 2, b.z1 - w / 2 - 2, rng()); }
      add({ t: vert ? 'v' : 'h', slot: Math.floor(rng() * (vert ? SIGN_SLOTS.v : SIGN_SLOTS.h)), x, y: y + h / 2, z, w, h, nx, nz });
    }
    // screens on big buildings visible from the drone path / rooftop
    if (b.H > 140 && rng() < (nearAve ? 0.3 : 0.08) && b.x1 - b.x0 > 34) {
      const w = Math.min(b.x1 - b.x0 - 8, 30 + rng() * 20), h = w * 0.56;
      const y = 40 + rng() * Math.max(5, b.H - h - 60);
      if (y + h < b.H - 6) out.screens.push({ type: pickScreen(rng), x: b.cx, y: y + h / 2, z: b.z0 - 0.5, w, h, nx: 0, nz: -1, seed: rng() });
    }
  }

  // giant floating holograms over the avenue (above 150 m, outside the drone corridor)
  out.screens.push({ type: SCREEN_TYPES.NOODLE, holo: 1, x: 0, y: 205, z: -1240, w: 76, h: 76, nx: 0, nz: -1, seed: 0.21 });
  out.screens.push({ type: SCREEN_TYPES.PROMO, holo: 1, x: 0, y: 196, z: -820, w: 84, h: 42, nx: 0, nz: -1, seed: 0.63 });
  out.screens.push({ type: SCREEN_TYPES.KANJI, holo: 1, x: -170, y: 240, z: -520, w: 60, h: 30, nx: 0.5, nz: -0.866, seed: 0.77 });
  // the hero billboard: a fight promo on the gate tower and on the spire, facing the drone
  out.screens.push({ type: SCREEN_TYPES.PROMO, x: -600, y: 300, z: -1180 - 26.6, w: 70, h: 38, nx: 0, nz: -1, seed: 0.11 });
  out.screens.push({ type: SCREEN_TYPES.EYE, x: -600, y: 300, z: -1180 + 26.6, w: 70, h: 38, nx: 0, nz: 1, seed: 0.41 });
}

function pickScreen(rng) {
  return [SCREEN_TYPES.PROMO, SCREEN_TYPES.NOODLE, SCREEN_TYPES.DOC, SCREEN_TYPES.KANJI, SCREEN_TYPES.TICKER, SCREEN_TYPES.EYE][pickW(rng, [0.3, 0.2, 0.12, 0.14, 0.12, 0.12])];
}

// ---------------------------------------------------------------------------------------------------
// Flying-car lanes. Segments (cars loop from a to b and fade at the ends) and rings around the tower.
// Every lane is sampled every 8 m against the corridor; offending lanes are dropped in enforce().
function makeLanes(out, rng, density) {
  const L = (l) => { l.n = Math.max(2, Math.round(l.n * density)); out.lanes.push(l); };
  // along the avenue, low (below the corridor's floor) on both sides — the "traffic river" under the drone
  // (the corridor dips to y=45 at its start: |x| 26 / 31 at y 6.5 / 9.5 keeps every sample > radius + 8 m)
  for (const x of [-31, -26, 26, 31]) L({ type: 0, ax: x, az: AVE.zFrom, bx: x, bz: -140, y: Math.abs(x) > 28 ? 9.5 : 6.5, n: 110, speed: Math.abs(x) > 28 ? 22 : 30, dir: x < 0 ? 1 : -1 });
  // high skyways above the avenue walls (z-parallel, offset streets)
  for (const x of [-272, -152, 152, 272, 392, -392]) {
    for (const y of [95, 170, 240]) {
      if (rng() < 0.35) continue;
      L({ type: 0, ax: x, az: -2300, bx: x, bz: 2000, y: y + rng() * 10, n: 60, speed: 26 + rng() * 14, dir: rng() < 0.5 ? 1 : -1 });
    }
  }
  // cross-town lanes (x-parallel) at altitudes that clear the corridor above the avenue
  for (let z = -2200; z <= 2200; z += 300) {
    const cy = corridorYAt(z);
    for (const y of [70, 130, 190, 250]) {
      if (cy !== null && Math.abs(y - cy) < DRONE_CORRIDOR.radius + 18) continue;
      if (rng() < 0.55) continue;
      L({ type: 0, ax: -2300, az: z + 50, bx: 2300, bz: z + 50, y: y + rng() * 8, n: 70, speed: 28 + rng() * 16, dir: rng() < 0.5 ? 1 : -1 });
    }
  }
  // rings around the tower
  for (const rr of [420, 700, 1050, 1500, 2000]) {
    for (const y of [120, 200, 330]) {
      if (rng() < (y > 300 ? 0.7 : 0.35)) continue;
      L({ type: 1, ax: 0, az: 0, r: rr, y: y + rng() * 12, n: 90 * rr / 1000, speed: 30 + rng() * 15, dir: rng() < 0.5 ? 1 : -1 });
    }
  }
}
// corridor centre height at a given z (null outside its z-range)
function corridorYAt(z) {
  const p = DRONE_CORRIDOR.points;
  for (let i = 0; i < p.length - 1; i++) {
    const [, ay, az] = p[i], [, by, bz] = p[i + 1];
    if ((z - az) * (z - bz) <= 0 && az !== bz) return ay + (by - ay) * ((z - az) / (bz - az));
  }
  return null;
}

export function laneSamples(l, step = 8) {
  const pts = [];
  if (l.type === 0) {
    const len = Math.hypot(l.bx - l.ax, l.bz - l.az), n = Math.ceil(len / step);
    for (let i = 0; i <= n; i++) pts.push([lerp(l.ax, l.bx, i / n), l.y, lerp(l.az, l.bz, i / n)]);
  } else {
    const n = Math.ceil((TAU * l.r) / step);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push([l.ax + Math.sin(a) * l.r, l.y, l.az + Math.cos(a) * l.r]); }
  }
  return pts;
}

// Clip/drop anything that breaks the corridor / avenue / near-radius rules.
function enforce(out) {
  const R = DRONE_CORRIDOR.radius + CORRIDOR_MARGIN;
  for (const b of out.buildings) {
    b.parts = b.parts.filter((p) => {
      const bb = partBounds(p);
      if (aabbCorridorDist(bb) < R) { out.stats.dropped++; return false; }
      // avenue: only street furniture may enter |x| < halfWidth inside the avenue's z-range
      if (!b.street && bb[2] < AVE.zTo && bb[5] > AVE.zFrom && minAbs(bb[0], bb[3]) < AVE.half - 0.01) { out.stats.dropped++; return false; }
      if (!b.street && rectMinR(bb[0], bb[3], bb[2], bb[5]) < CITY.nearRadius && bb[4] > NEAR_CAP) { out.stats.clipped++; return false; }
      return true;
    });
  }
  out.buildings = out.buildings.filter((b) => b.parts.length);
  out.signs = out.signs.filter((s) => signClear(s, R));
  out.screens = out.screens.filter((s) => signClear(s, R));
  out.lanes = out.lanes.filter((l) => laneSamples(l).every(([x, y, z]) => distToDroneCorridor(x, y, z) > R + 4));
  // flames / steam: a billboard of size s rises from (x,y,z) up to ~s; keep the whole column clear
  // a puff column rises ~2.1 s above its source (fire.js): check its whole height with a generous radius
  const puffClear = (f) => [0, 0.5, 1, 1.5, 2.1].every((k) => distToDroneCorridor(f.x, f.y + f.s * k, f.z) - f.s * 0.8 > R);
  out.fires = out.fires.filter(puffClear);
  out.steam = out.steam.filter(puffClear);
}

export function signCorners(s) {
  // plane centred at (x,y,z) with normal (nx,0,nz); width w along the tangent, height h along y
  const tx = -s.nz, tz = s.nx, hw = s.w / 2, hh = s.h / 2;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, c]) => [s.x + tx * hw * a, s.y + hh * c, s.z + tz * hw * a]);
}
function signClear(s, R) {
  const cs = signCorners(s);
  // sample the quad on a 5x5 grid
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const a = cs[0], b = cs[1], d = cs[3];
    const x = a[0] + (b[0] - a[0]) * (i / 4) + (d[0] - a[0]) * (j / 4);
    const y = a[1] + (b[1] - a[1]) * (i / 4) + (d[1] - a[1]) * (j / 4);
    const z = a[2] + (b[2] - a[2]) * (i / 4) + (d[2] - a[2]) * (j / 4);
    if (distToDroneCorridor(x, y, z) < R) return false;
    // overhang rule: inside the avenue's x-range only below 25 m or above 150 m
    if (Math.abs(x) < AVE.half - 0.05 && z > AVE.zFrom && z < AVE.zTo && y > 25 && y < 150) return false;
    if (Math.hypot(x, z) < CITY.nearRadius && y > NEAR_CAP) return false;
  }
  return true;
}

// Full validation report (used by tools and by ?citycheck=1): returns { ok, problems[] }.
export function validateLayout(out) {
  const problems = [];
  const R = DRONE_CORRIDOR.radius;
  let minD = Infinity;
  for (const b of out.buildings) for (const p of b.parts) {
    const bb = partBounds(p);
    const d = aabbCorridorDist(bb);
    minD = Math.min(minD, d);
    if (d <= R) problems.push(`part in corridor d=${d.toFixed(1)} ${JSON.stringify(bb.map((v) => +v.toFixed(1)))}`);
    if (!b.street && rectMinR(bb[0], bb[3], bb[2], bb[5]) < CITY.nearRadius && bb[4] >= ROOF_Y - 25) problems.push(`near part too tall y=${bb[4].toFixed(1)}`);
    if (!b.street && bb[2] < AVE.zTo && bb[5] > AVE.zFrom && minAbs(bb[0], bb[3]) < AVE.half - 0.01) problems.push(`part on avenue ${JSON.stringify(bb.map((v) => +v.toFixed(1)))}`);
    if (b.street && bb[2] < AVE.zTo && bb[5] > AVE.zFrom && Math.abs(bb[0] + bb[3]) / 2 < AVE.half && bb[4] > 25) problems.push(`street part above 25 m on avenue`);
    if (!b.hero && !b.street && Math.hypot(b.cx, b.cz) < CITY.megaMinRadius && bb[4] > 460) problems.push(`mega height inside megaMinRadius`);
  }
  for (const s of [...out.signs, ...out.screens]) for (const c of signCorners(s)) {
    const d = distToDroneCorridor(...c);
    minD = Math.min(minD, d);
    if (d <= R) problems.push(`sign in corridor d=${d.toFixed(1)}`);
  }
  for (const l of out.lanes) for (const p of laneSamples(l, 4)) {
    const d = distToDroneCorridor(...p);
    minD = Math.min(minD, d);
    if (d <= R) problems.push(`lane in corridor d=${d.toFixed(1)}`);
  }
  for (const f of [...out.fires, ...out.steam]) {
    const d = distToDroneCorridor(f.x, f.y + f.s * 0.5, f.z) - f.s * 0.6;
    if (d <= R) problems.push(`fire/steam in corridor`);
  }
  return { ok: problems.length === 0, problems, minCorridorDist: minD };
}
