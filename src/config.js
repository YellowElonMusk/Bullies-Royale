// Bullies Royale — shared world contract.
// Every module reads layout, palette and quality from here. Units are metres, +Y is up.
// Change values here, never hard-code duplicates inside modules.

export const ROOF_Y = 300; // top surface of the rooftop deck the ring stands on

export const RING = {
  // Inside-the-ropes width. A standard 20 ft ring is 6.1 m; 3x the area => 6.1 * sqrt(3) = 10.6 m.
  inner: 10.6,
  platformHeight: 1.25, // mat surface height above the deck
  apron: 0.8, // mat/apron extends this far beyond the rope line on every side
  ropeHeights: [0.55, 1.0, 1.45], // three ropes, height above the mat
  postHeight: 1.75, // corner posts, above the mat
  center: [0, ROOF_Y, 0], // centre of the ring footprint on the deck
};
export const MAT_Y = ROOF_Y + RING.platformHeight; // fighters stand on y = MAT_Y
export const FIGHT_HALF = RING.inner / 2 - 0.55; // fighters' feet stay within |x|,|z| <= this

export const TOWER = {
  // Art-deco skyscraper (Empire-State-like massing) centred on x=0,z=0, roof deck at ROOF_Y.
  deckSize: 46, // square roof deck the ring sits on (edge-to-edge)
  baseFootprint: 90, // width of the tower at street level (setbacks narrow it towards the top)
  spireHeight: 120, // optional mast/spire, placed off-centre behind the ring (z > +deckSize/2 - 6)
  spireOffset: [0, 0, 19], // spire base position relative to deck centre (behind the ring, +Z side)
};

// The opening drone shot flies down a grand avenue towards the tower, then climbs the facade.
// The city MUST keep this corridor free of geometry (buildings, signs, bridges, cables) within
// DRONE_CORRIDOR.radius of the polyline. Signs may overhang the avenue only above y=150 or below y=25.
export const DRONE_CORRIDOR = {
  radius: 38,
  points: [
    [0, 45, -1650],
    [0, 60, -1100],
    [0, 85, -700],
    [0, 130, -380],
    [0, 210, -170],
    [0, ROOF_Y + 25, -70],
    [0, ROOF_Y + 6, -14],
  ],
};
export const AVENUE = { halfWidth: 44, zFrom: -2400, zTo: -60 }; // no buildings with |x| < halfWidth for z in [zFrom,zTo]

export const CITY = {
  radius: 2600, // skyline extends to here; beyond it only silhouettes / mountains / sky
  plazaRadius: 75, // clear plaza around the tower base
  nearRadius: 260, // buildings inside this radius must stay below ROOF_Y - 25 (so the arena towers over them)
  megaMinRadius: 600, // "hero" mega-towers (up to 720 m) only beyond this radius
  groundY: 0,
};

export const CAMERA = { fov: 50, near: 0.1, far: 9000 };

// Art direction palette (linear-ish sRGB hex; convert with new THREE.Color(hex)).
export const PALETTE = {
  skyTop: 0x16020a,
  skyMid: 0x4a0712,
  skyHorizon: 0xff4a12,
  smoke: 0x1b0d0d,
  fog: 0x4d3b44, // dusky mauve (measured: the old #3a0a0c read as 'everything the same red')
  lava: 0xff3c00,
  lavaHot: 0xffae00,
  ember: 0xff6a1a,
  neonMagenta: 0xff2a6d,
  neonCyan: 0x05d9e8,
  neonPurple: 0xb026ff,
  neonAmber: 0xffb000,
  neonAcid: 0x39ff14, // use sparingly
  steel: 0x1a1a1f,
  concrete: 0x2b2726,
  gold: 0xd4a24c,
  ringRed: 0xb3001b,
  ringBlack: 0x0b0b0d,
  teamUSA: 0x1f6bff,
  teamUSA2: 0xff2a3d,
  teamJPN: 0xf2f2f2,
  teamJPN2: 0xd0102a,
};

// Quality tiers. DPR is never below 1 and never above 2 (world-taste rule: full resolution, cut cost elsewhere).
// main.js picks one (URL ?q=low|med|high overrides) and adapts DPR at runtime.
export const QUALITY = {
  low: { name: 'low', maxDpr: 1.0, minDpr: 1.0, shadows: false, shadowMapSize: 512, bloom: true, bloomRes: 0.33, msaa: 0, cityDensity: 0.45, particles: 0.35, reflections: false, maxDrawCalls: 180 },
  med: { name: 'med', maxDpr: 1.5, minDpr: 1.0, shadows: true, shadowMapSize: 1024, bloom: true, bloomRes: 0.5, msaa: 0, cityDensity: 0.75, particles: 0.7, reflections: false, maxDrawCalls: 260 },
  high: { name: 'high', maxDpr: 2.0, minDpr: 1.0, shadows: true, shadowMapSize: 2048, bloom: true, bloomRes: 0.5, msaa: 4, cityDensity: 1.0, particles: 1.0, reflections: true, maxDrawCalls: 360 },
};

// Fighters shown on the main menu (2 vs 2). ids map to builders in characters/bullies.js.
export const MENU_FIGHTERS = [
  { id: 'qb', team: 'USA', slot: 0 },
  { id: 'jock', team: 'USA', slot: 1 },
  { id: 'bosozoku', team: 'JPN', slot: 0 },
  { id: 'yakuza', team: 'JPN', slot: 1 },
];

// Camera timeline for the menu cinematic (seconds since the scene became visible).
export const TIMELINE = {
  droneEnd: 17, // drone flythrough of the city along DRONE_CORRIDOR (and beyond, camera's choice)
  approachEnd: 23, // swoop from the facade onto the rooftop and into the ring
  // after approachEnd: ringside follow camera, indefinitely (with smooth angle changes)
};

// Deterministic PRNG (mulberry32). Use for all procedural content so screenshots are reproducible.
export function makeRng(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Distance from point (x,y,z) to the drone corridor polyline. City code: keep geometry where this > radius.
export function distToDroneCorridor(x, y, z) {
  const p = DRONE_CORRIDOR.points;
  let best = Infinity;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, ay, az] = p[i], [bx, by, bz] = p[i + 1];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const apx = x - ax, apy = y - ay, apz = z - az;
    const L = abx * abx + aby * aby + abz * abz;
    const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / L));
    const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
    best = Math.min(best, Math.hypot(dx, dy, dz));
  }
  return best;
}
