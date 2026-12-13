// Chad "Blindside" Maverick — varsity quarterback (owned by the Character builder).
// Follows the user's design sheet (refs/user/qb-sheet.jpg; local reference only): navy wool varsity jacket worn open,
// cream leather sleeves, navy/cream striped rib collar + cuffs + hem, chenille "H" on the left chest, arched
// HELLHOUNDS + hellhound head on the back (our school, not the sheet's); navy jersey with a big cream "12";
// dirty cream football pants ending below the knee with thigh/knee pad bulges and a dark belt; white crew socks with
// two navy bands; chunky white trainers; swept-back wavy dirty-blond hair; square jaw, freckles, a scuffed cheekbone,
// chin up, half-lidded smug stare. Proportions: heroic (~8 heads), broad jacket shoulders, long legs.
import { smooth, gauss, agauss, lerp, clamp, TAU, grid, rigid, shell, curve, capR, sweep, splinePath } from './kit.js';
import { addHead, tuckUnderHead } from './assemble.js';
import { arcTable } from './body.js';
import { blobCap, refToRig, dir, sdEllipsoid, sminH } from './hair.js';
import { rayHit, HEAD_HERO } from './head.js';
import { paintEye, paintFaceBase, hex, shade, speckle, fadeDown } from './textures.js';
import { varsityJacket, chunkySneaker, stripes, chenille, dirt, hellhound, folds, BLOCK_FONT } from './garments.js';

export const LAYOUT_QB = {
  torso: [0, 0, 1, 0.5], // jacket body (wool)
  base: [0, 0.5, 0.5, 0.75], // jersey + pants top
  armL: [0.5, 0.5, 0.75, 0.75], // leather sleeves
  armR: [0.75, 0.5, 1, 0.75],
  face: [0, 0.75, 0.25, 1],
  legs: [0.25, 0.75, 0.5, 1], // pants legs
  eye: [0.5, 0.75, 0.625, 0.875],
  misc: [0.625, 0.75, 0.75, 0.875], // socks
  badge: [0.5, 0.875, 0.625, 1],
  extra: [0.625, 0.875, 0.75, 1],
  spare: [0.75, 0.75, 0.875, 1],
  white: [0.875, 0.75, 1, 1],
};

export function buildQB(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const NAVY = col.primary, CREAM = col.secondary, SKIN = col.skin, WHITE = 0xf1eee6;
  const PANTS = 0xc6bca6; // dirty cream (sheet: off-white football pants, a shade darker than the leather)
  const LEATHER = 0xd2b98e; // tan-cream leather, a touch warmer/darker than the knit cream so it reads as hide
  const cY = L.clavY;

  // ------------------------------------------------------------------ base torso: jersey (navy) tucked into the pants
  const y0 = L.crotchY - 0.03 * k, y1 = cY + 0.07 * k;
  const base = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.12], [L.crotchY + 0.03 * k, 0.168], [L.hipY, 0.19], [L.hipY + 0.09 * k, 0.188], [L.waistY, 0.184],
      [L.pecY - 0.11 * k, 0.198], [L.pecY, 0.22], [L.armpitY, 0.232], [cY - 0.05 * k, 0.244], [cY, 0.232], [cY + 0.03 * k, 0.168], [cY + 0.055 * k, 0.1], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.078], [L.crotchY + 0.03 * k, 0.108], [L.hipY, 0.122], [L.hipY + 0.09 * k, 0.12], [L.waistY, 0.118],
      [L.pecY - 0.11 * k, 0.13], [L.pecY, 0.148], [L.armpitY, 0.142], [cY - 0.05 * k, 0.128], [cY, 0.112], [cY + 0.03 * k, 0.094], [cY + 0.055 * k, 0.08], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.014], [L.waistY, 0.006], [L.pecY, 0.022], [cY, -0.004], [y1, -0.02]],
    n: [[y0, 2.2], [L.waistY, 2.3], [L.pecY, 2.4], [cY, 2.6], [y1, 2.4]],
  }, { pec: 0.012, glute: 0.018, blade: 0.006, lat: 0.004, abs: 0.004 });
  const torso = body.torsoSurface(base, { y0, y1, rows: Math.round(44 * C.lod), cols: Math.round(48 * C.lod), capBottom: true, capTop: true, arcU: true });
  const tW = body.torsoWeights({ armBlend: 0.3, shoulderBlend: 0.7 });
  const ytB = (y) => (y - y0) / (y1 - y0);
  B.cloth.add(torso, { uv: (u, y) => A.uv('base', u, ytB(y)), weights: tW, detail: 3 });

  // ------------------------------------------------------------------ varsity jacket (navy wool, cream leather sleeves)
  const armR = body.armRadius({ delt: 0.082, bicep: 0.062, elbow: 0.046, fore: 0.056, wrist: 0.034, bicepPeak: 0.014, tricepPeak: 0.012, foreBulge: 0.01 });
  const rib = stripes(NAVY, [[0.56, 0.66, CREAM], [0.76, 0.86, CREAM]]);
  const ribCuff = stripes(NAVY, [[0.5, 0.6, CREAM], [0.7, 0.8, CREAM]]);
  const J = varsityJacket(C, {
    keys: {
      // shoulders slope from the collar into the sleeve caps (a flat top with square corners read as football pads)
      a: [[L.hipY, 0.21], [L.hipY + 0.1 * k, 0.222], [L.waistY, 0.234], [L.pecY - 0.1 * k, 0.248], [L.pecY, 0.262], [L.armpitY, 0.274], [cY - 0.04 * k, 0.282],
        [cY, 0.268], [cY + 0.03 * k, 0.205], [cY + 0.055 * k, 0.14], [cY + 0.075 * k, 0.094]],
      b: [[L.hipY, 0.144], [L.hipY + 0.1 * k, 0.152], [L.waistY, 0.158], [L.pecY - 0.1 * k, 0.16], [L.pecY, 0.166], [L.armpitY, 0.16], [cY - 0.04 * k, 0.148],
        [cY, 0.136], [cY + 0.03 * k, 0.118], [cY + 0.055 * k, 0.098], [cY + 0.075 * k, 0.086]],
      zc: [[L.hipY, 0.004], [L.waistY, 0.02], [L.pecY, 0.024], [cY, -0.01], [cY + 0.075 * k, -0.022]],
      n: [[L.hipY, 2.3], [L.pecY, 2.5], [cY, 3.0], [cY + 0.075 * k, 2.2]],
    },
    feat: { blade: 0.006, groove: 0 },
    yHem0: L.hipY + 0.004 * k, yHem1: L.hipY + 0.07 * k, yTop: cY + 0.075 * k, yLapel: L.pecY + 0.035 * k,
    edgeX: [[L.hipY, 0.11 * k], [L.waistY, 0.114 * k], [L.pecY, 0.114 * k], [cY, 0.078 * k]], // worn open: the whole '12' shows
    lapel: [[L.pecY + 0.03 * k, 0], [L.pecY + 0.1 * k, 0.16], [cY, 0.4], [cY + 0.075 * k, 0.62]],
    bodyFamily: 'cloth', region: 'torso', bodyDetail: 4,
    lining: (p, u, v) => (Math.sin(u * 220) * Math.sin(v * 90) > 0.55 ? 0x0c1224 : 0x18223c),
    rib: { hem: rib, collar: stripes(NAVY, [[0.18, 0.3, CREAM], [0.42, 0.54, CREAM]]), cuff: ribCuff },
    collarH: 0.042 * k, collarEdgeH: 0.03,
    snaps: { n: 5, color: 0xc9a25a, inset: 0.065 },
    sleeve: { family: 'leather', regionL: 'armL', regionR: 'armR', armR, fit: 0.92, ease: 0.024, bunch: 0.014, top: 0.012, cap: 0.085, cuffLen: 0.07, detail: 4, dx: -0.006 },
    skin: SKIN,
    hand: { scale: 1.18, curl: 0.8 },
  });

  // ------------------------------------------------------------------ belt (dark leather) + hanging cream tab
  const yBelt0 = L.hipY + 0.098 * k, yBelt1 = L.hipY + 0.136 * k;
  const belt = body.torsoSurface(base, { y0: yBelt0, y1: yBelt1, rows: 3, cols: Math.round(48 * C.lod), inflate: 0.006 * k, arcU: true, density: () => 1 });
  const bS = shell(belt, 0.004 * k, { rimV0: true, rimV1: true, rimU: false });
  B.leather.add(bS.outer, { color: 0x1c1a1c, weights: tW, detail: 6 });
  {
    const fz = base(0, (yBelt0 + yBelt1) / 2, 0.011 * k);
    const buckle = grid(2, 4, (u, v) => [fz[0] + (u - 0.5) * 0.05 * k, lerp(yBelt0 - 0.003 * k, yBelt1 + 0.003 * k, v), fz[2] + 0.002 * k], { orient: [0, 0, 1] });
    const bk = shell(buckle, 0.004 * k);
    B.metal.add(bk.outer, { color: 0x8a8578, weights: tW }); B.metal.add(bk.inner, { color: 0x5a564e, weights: tW });
    // cream webbing tail hanging over the fly
    const tab = grid(8, 2, (u, v) => {
      const y = lerp(yBelt0 + 0.004 * k, L.crotchY + 0.05 * k, v);
      const p = base(0, y, 0.012 * k + 0.004 * k * v);
      return [(u - 0.5) * 0.032 * k, y, p[2]];
    }, { orient: [0, 0, 1] });
    const tb = shell(tab, 0.003 * k);
    B.cloth.add(tb.outer, { color: 0xe2d6bc, weights: tW, detail: 8 }); B.cloth.add(tb.inner, { color: 0xb8ab90, weights: tW });
  }

  // ------------------------------------------------------------------ football pants (thigh + knee pads), bare calves, crew socks, trainers
  const legR = body.legRadius({ hip: 0.104, thigh: 0.1, knee: 0.066, calf: 0.074, ankle: 0.04, quad: 0.012, calfPeak: 0.014 });
  const lTop = L.hipY + 0.1 * k, lBot = L.kneeY - 0.078 * k;
  const sockTop = L.ankleY + 0.25 * k, sockBot = L.ankleY - 0.025 * k;
  const plate = (x, a, b, e) => smooth(a - e, a + e, x) * smooth(b + e, b - e, x);
  for (const sd of [1, -1]) {
    const lW = body.legWeights(sd, { hipBlend: 0.4 });
    const leg = body.limb(sd, {
      cx: L.hipX + 0.004 * k, topY: lTop, botY: lBot, rows: Math.round(40 * C.lod), cols: 26, capTop: 0.1 * k,
      radius: (y, th) => {
        let r = legR(y, th) + 0.014 * k;
        // subtle pads (the sheet's pads swell the cloth, they don't read as plates)
        r += 0.011 * k * plate(y, L.kneeY + 0.12 * k, L.hipY - 0.1 * k, 0.03 * k) * plate(th, -0.45, 1.05, 0.3); // thigh pad
        r += 0.014 * k * Math.exp(-(((y - L.kneeY - 0.004 * k) / (0.055 * k)) ** 4)) * plate(th, -1.0, 1.0, 0.4); // knee pad
        // drape: loose cloth hangs in soft vertical folds off the thigh, diagonal pulls from the crotch on the inside
        const thighZ = smooth(L.kneeY + 0.06 * k, L.kneeY + 0.2 * k, y) * smooth(lTop, lTop - 0.06 * k, y);
        r += 0.0035 * k * Math.sin(th * 5 + 0.8 + (y - L.kneeY) * 9 / k) * thighZ;
        r += 0.003 * k * Math.sin((y - L.crotchY) * 70 / k + th * 4) * gauss(th, -1.4, 0.45) * smooth(L.kneeY + 0.08 * k, L.crotchY - 0.02 * k, y);
        // behind the knee: compression creases
        r += 0.0028 * k * Math.sin((y - L.kneeY) * 160 / k) * gauss(y, L.kneeY + 0.01 * k, 0.04 * k) * smooth(1.8, 2.6, Math.abs(th));
        // gathered elastic hem just below the knee, the cloth bunching above it
        const fh = smooth(lBot + 0.03 * k, lBot, y);
        r -= 0.009 * k * fh;
        r += 0.0035 * k * fh * Math.sin(th * 12);
        r += 0.004 * k * gauss(y, lBot + 0.045 * k, 0.018 * k) * (0.55 + 0.45 * Math.sin(th * 7 + 1.1));
        return r;
      },
    });
    const ps = shell(leg, 0.005 * k, { rimV0: true, rimV1: false, rimU: false, innerRows: [0, 4] }); // lining only at the hem
    B.cloth.add(ps.outer, { uv: (u, y) => A.uv('legs', u, (y - lBot) / (lTop - lBot)), weights: lW, detail: 3.5 });
    B.cloth.add(ps.inner, { color: 0x8c8270, weights: lW });
    // bare calf between the pants hem and the sock
    const calf = body.limb(sd, { cx: L.hipX, topY: lBot + 0.06 * k, botY: sockTop - 0.03 * k, rows: 16, cols: 22, radius: legR });
    B.skin.add(calf, { color: SKIN, weights: lW, detail: 6 });
    // crew sock (rolled top)
    const sock = body.limb(sd, {
      cx: L.hipX, topY: sockTop, botY: sockBot, rows: 10, cols: 18,
      radius: (y, th) => legR(y, th) + 0.005 * k + 0.003 * k * gauss(y, sockTop - 0.008 * k, 0.008 * k),
    });
    const ss = shell(sock, 0.004 * k, { rimV0: false, rimV1: true, rimU: false, innerRows: [7, 9] });
    B.knit.add(ss.outer, { uv: (u, y) => A.uv('misc', u, (y - sockBot) / (sockTop - sockBot)), weights: lW, detail: 22 });
    B.knit.add(ss.inner, { color: 0xd8d2c6, weights: lW });
    chunkySneaker(C, sd, {
      len: 0.315, width: 0.06, height: 0.07, collar: 0.118, heel: 0.072, sole: 0.036,
      upper: (p, u, v) => {
        const front = Math.cos((u - 0.5) * TAU);
        if (v > 0.8 && p[1] < 0.07 * k) return 0xd9d6cf; // toe cap overlay
        if (v < 0.2 && p[1] < 0.1 * k) return 0xd0cdc6; // heel counter
        if (front > 0.85 && v > 0.36 && v < 0.7) return 0xf6f4ef; // tongue
        if (p[1] > 0.13 * k) return NAVY; // collar lining edge
        return 0xf2f0ea;
      },
      colors: { sole: 0xeeeae2, outsole: 0x8e8a84, lace: 0xf6f4f0 },
    });
  }

  // ------------------------------------------------------------------ neck
  const neckS = body.neckSurface({ r0: 0.078, r1: 0.071, rTop: 0.064, rows: 16, cols: 28 }); // athlete's neck (sheet: nearly jaw-wide)
  B.skin.add(neckS, { color: SKIN, weights: body.neckWeights(), detail: 6 });

  // ------------------------------------------------------------------ head: square jaw, heavy brow, straight nose, hooded eyes
  const info = addHead(C, {
    head: {
      ...HEAD_HERO,
      scale: 1.07, chinUp: 0.12,
      // square jaw (sheet): a wider lower-face mass, mandible and chin, so the face doesn't taper into a long V
      jaw: [0, -0.006, 0.03, 0.05, 0.042, 0.055],
      mandible: [0.017, -0.034, 0.062, 0.05, -0.022, -0.012, 0.012, 0.013],
      gonion: [0.047, -0.01, -0.004, 0.016, 0.032, 0.03],
      chin: [0, -0.031, 0.064, 0.026, 0.017, 0.019],
      ear: { c: [0.077, 0.05, -0.014], scale: 0.95 },
      colors: { skin: SKIN, lip: 0xb06a5c, brow: 0x8a6436, lid: 0xd8a283 },
    },
    expr: {
      neutral: { smileL: 0.25, smileR: 0.0, lidU: 0.6, lidL: 0.42, browInL: -0.2, browInR: -0.2 },
      smug: { smileL: 0.95, smileR: 0.1, lidU: 0.62, lidL: 0.42, browOutR: 0.55, browInL: -0.35, cheekL: 0.6 },
    },
  });
  tuckUnderHead(info, neckS);
  buildQBHair(C, info);

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x6f8aa3, irisFrac: 0.55, pupil: 0.38 });
  paintFaceBase(A, { extra: (g, w, h, uvAt) => paintQBFace(g, w, h, uvAt) });
  paintBase(A, { base, y0, y1, L, k, NAVY, CREAM, WHITE, PANTS, yBelt0, yBelt1 });
  J.paintBody((g, w, h, M) => paintJacket(g, w, h, M, { NAVY, CREAM, L, k }));
  paintSleeves(A, { CREAM: LEATHER, NAVY, sBot: J.sBot, sTop: J.sTop, k });
  paintPantsLegs(A, { PANTS, lBot, lTop, L, k });
  paintSocks(A, { WHITE, NAVY, sockBot, sockTop, k });

  return { info, defaultExpr: 'smug', props: { football: makeFootball }, materialOpts: { hairGloss: 0.05, hairDetail: 'strand', hairSheen: 0xd8b27a } };
}
buildQB.layout = LAYOUT_QB;

/* ------------------------------------------------------------------ hair: messy, wavy, swept-back dirty blond */
// Sheet: dirty blond (sampled #987362), darker at the roots, pushed up and back off the forehead in loose waves,
// short over the ears, a few locks falling onto his right brow; the outline is broken by chunky locks, not a helmet.
function buildQBHair(C, info) {
  const { B } = C;
  const W = rigid('head');
  const ROOT = 0x4a3220, BASE = 0x8c6538, MID = 0xae8650, TIP = 0xd6b475;
  const HL = [[0, 0.8], [0.3, 0.84], [0.55, 0.76], [0.85, 0.62], [1.1, 0.42], [1.3, 0.2], [1.45, -0.05], [1.6, -0.05], [1.72, 0.3], [2.05, 0.3], [2.4, -0.1], [2.8, -0.48], [Math.PI, -0.58]];
  const mass = sdEllipsoid(0, 0.15, 0.026, 0.07, 0.04, 0.088, 0.16);
  const baseOff = 0.008, kBlend = 0.035;
  const hairSDF = (x, y, z) => sminH(info.sdf(x, y, z) - baseOff, mass(x, y, z), kBlend);
  const angOf = (d) => [Math.atan2(d[0], d[2]), Math.asin(clamp(d[1], -1, 1))];
  // chunky low-frequency waves (the old fine comb ridge aliased into a zigzag on the cap grid)
  const wave = (phi, lat) => 0.0024 * Math.sin(phi * 7 + lat * 4 + 1.3) + 0.0014 * Math.sin(phi * 11 - lat * 7 + 0.4);
  const cap = blobCap(info, {
    hairline: HL, feather: 0.05, base: baseOff, k: kBlend, blob: mass,
    ridge: (d) => { const [phi, lat] = angOf(d); return wave(phi, lat) * lerp(0.6, 1, smooth(0.25, 0.75, lat)); },
    rows: Math.round(36 * C.lod), cols: Math.round(70 * C.lod),
  });
  const C0 = info.C;
  const angP = (p) => { const q = info.toRef(p); return [Math.atan2(q[0] - C0[0], q[2] - C0[2]), Math.atan2(q[1] - C0[1], Math.hypot(q[0] - C0[0], q[2] - C0[2]))]; };
  const hairCol = (p, tip = 0) => {
    const [lo, la] = angP(p);
    const streak = 0.5 + 0.5 * Math.sin(lo * 13 + la * 5) * Math.sin(lo * 5 - la * 3 + 1);
    const c = mixHex(ROOT, BASE, smooth(-0.3, 0.4, la));
    return mixHex(mixHex(c, MID, smooth(0.2, 1.0, la) * 0.9), TIP, Math.min(1, 0.45 * streak * smooth(0.3, 1.2, la) + tip));
  };
  B.hair.add(refToRig(info, cap), { color: (p) => hairCol(p), weights: W, detail: 16 });
  const onHair = (d, off) => { const t = rayHit(hairSDF, C0[0], C0[1], C0[2], d[0], d[1], d[2], -off, 0.42); return [C0[0] + d[0] * t, C0[1] + d[1] * t, C0[2] + d[2] * t]; };
  const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const rng = C.ctx.layout.makeRng(211);
  // a lock: path follows the hair surface through control directions; off grows toward the tip (tipLift) so the
  // ends stand off the mass and break the silhouette
  const lock = (dirs, { w, t, off = 0.0005, wave: wv = 0.012, waves = 1.5, phase = 0, rows = 10, cols = 5, lift = 0, tipLift = 0 }) => {
    const n = dirs.length - 1;
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const f = (i / 10) * n, a = Math.min(n - 1, Math.floor(f)), fr = f - a;
      const d0 = dirs[a], d1 = dirs[a + 1];
      let d = nrm([lerp(d0[0], d1[0], fr), lerp(d0[1], d1[1], fr), lerp(d0[2], d1[2], fr)]);
      const sw = wv * Math.sin((i / 10) * Math.PI * 2 * waves + phase) * Math.sin(Math.PI * Math.min(1, i / 10 + 0.15));
      d = nrm([d[0] + sw, d[1], d[2]]);
      pts.push(onHair(d, off + lift * Math.sin(Math.PI * i / 10) * (1 - i / 10) + tipLift * Math.pow(i / 10, 1.6)));
    }
    return sweep(rows, cols, splinePath(pts), (u, v) => {
      const f = Math.pow(1 - v, 0.7) * capR(v, 1, 0.08, 0.001) + 0.0005;
      return [w * f, t * (0.55 + 0.45 * f)];
    }, { up0: dirs[0] });
  };
  // locks take the cap's colour where they lie (a uniform lock colour read as separate petals on a darker cap),
  // a little darker at the root, a little lighter toward the tip
  const lockCol = (p, u, v) => { const c = hairCol(p, 0.25 * smooth(0.4, 1, v)); const k = lerp(0.7, 1, smooth(0, 0.25, v)); return [c[0] * k, c[1] * k, c[2] * k]; };
  const add = (s) => B.hair.add(refToRig(info, s), { color: lockCol, weights: W, detail: 16 });
  // pushed-back top locks: roots along the front hairline, up over the top in loose waves, tips lifting at the crown
  for (let i = 0; i < 13; i++) {
    const f = i / 12;
    const phi = lerp(-0.9, 0.9, f) + (rng() - 0.5) * 0.1;
    const lat0 = 0.76 + 0.06 * Math.cos(phi * 1.6);
    const side = Math.sign(phi) * Math.pow(Math.abs(phi), 1.2);
    const dirs = [dir(phi, lat0), dir(phi * 1.05, lat0 + 0.3), dir(side * 1.1 + 0.1 * (rng() - 0.5), 1.12), dir(Math.PI - side * 0.7, 1.32)];
    add(lock(dirs, { w: 0.03 + rng() * 0.012, t: 0.009, off: -0.001 + rng() * 0.002, wave: 0.04, waves: 1.1 + rng() * 0.6, phase: rng() * 6, lift: 0.004 + rng() * 0.008, tipLift: 0.006 + rng() * 0.012 }));
  }
  // crown and back: locks fanning back and down to a short nape, ends flicking out (the back read as a smooth dome)
  for (let i = 0; i < 9; i++) {
    const phi = Math.PI + lerp(-0.85, 0.85, i / 8) + (rng() - 0.5) * 0.12;
    const dirs = [dir(phi, 1.3), dir(phi, 0.95), dir(phi, 0.55 + rng() * 0.1)];
    add(lock(dirs, { w: 0.026 + rng() * 0.008, t: 0.006, off: -0.0015, wave: 0.03, waves: 1, phase: rng() * 6, tipLift: 0.002 + rng() * 0.004, rows: 8 }));
  }
  for (let i = 0; i < 8; i++) {
    const phi = Math.PI + lerp(-0.95, 0.95, i / 7) + (rng() - 0.5) * 0.15;
    const dirs = [dir(phi, 0.7), dir(phi, 0.3), dir(phi, -0.1 - rng() * 0.12)];
    add(lock(dirs, { w: 0.024 + rng() * 0.008, t: 0.005, off: -0.0018, wave: 0.025, waves: 1, phase: rng() * 6, tipLift: 0.0015 + rng() * 0.0025, rows: 7 }));
  }
  // loose wavy locks falling onto the forehead (his right side, as on the sheet)
  for (let i = 0; i < 4; i++) {
    const phi = lerp(-0.55, -0.05, i / 3), lat0 = 0.95;
    const dirs = [dir(phi, lat0 + 0.2), dir(phi - 0.08, lat0 + 0.02), dir(phi - 0.2, 0.74), dir(phi - 0.3, 0.58 + 0.05 * (i % 2))];
    add(lock(dirs, { w: 0.012 + 0.003 * (i % 2), t: 0.0035, off: 0.004 + 0.002 * i, wave: 0.03, waves: 1.0, phase: i * 1.7, rows: 12, lift: 0.007, tipLift: 0.004 }));
  }
}

/* ------------------------------------------------------------------ painters */
function mixHex(a, b, t) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const A = Array.isArray(a) ? a : [lin(((a >> 16) & 255) / 255), lin(((a >> 8) & 255) / 255), lin((a & 255) / 255)];
  const B = Array.isArray(b) ? b : [lin(((b >> 16) & 255) / 255), lin(((b >> 8) & 255) / 255), lin((b & 255) / 255)];
  return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
}

function paintQBFace(g, w, h, uvAt) {
  // freckles across the nose and cheeks
  let s = 17;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const fs = w / 256; // tile scale (256 px at med)
  for (let i = 0; i < 120; i++) {
    const x = (rnd() - 0.5) * 0.1, y = 0.028 + (rnd() - 0.5) * 0.04;
    if (Math.abs(x) < 0.01 && y < 0.03) continue;
    const [px, py] = uvAt(x, y, 0.1);
    g.fillStyle = `rgba(160,95,60,${(0.12 + rnd() * 0.2).toFixed(2)})`;
    g.beginPath(); g.arc(px, py, (0.4 + rnd() * 0.6) * fs, 0, Math.PI * 2); g.fill();
  }
  // scuffed left cheekbone: raw graze + redness
  const [sx, sy] = uvAt(0.054, 0.032, 0.07);
  let gr = g.createRadialGradient(sx, sy, 0, sx, sy, w * 0.06);
  gr.addColorStop(0, 'rgba(190,90,70,0.28)'); gr.addColorStop(1, 'rgba(190,90,70,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(140,50,40,0.45)'; g.lineWidth = 1;
  for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(sx - 8 + i * 2, sy - 4 + i); g.lineTo(sx - 2 + i * 2, sy + 3 + i * 0.6); g.stroke(); }
  // (no nick on the nose bridge: the cylindrical face tile stretches beside the nose and smeared it into a streak)
  // light stubble shadow on the jaw, under-lip shadow
  const [jx, jy] = uvAt(0, -0.035);
  gr = g.createRadialGradient(jx, jy, w * 0.02, jx, jy, w * 0.3);
  gr.addColorStop(0, 'rgba(130,95,70,0.14)'); gr.addColorStop(1, 'rgba(130,95,70,0)');
  // feathered top edge (a hard rect edge at the lip line read as a painted band)
  fadeDown(g, w, h, uvAt(0, 0.006)[1], uvAt(0, -0.016)[1], (og) => { og.fillStyle = gr; og.fillRect(0, 0, w, h); });
  // grime on the forehead / temple
  const [fx, fy] = uvAt(-0.04, 0.11, 0.08);
  gr = g.createRadialGradient(fx, fy, 0, fx, fy, w * 0.07);
  gr.addColorStop(0, 'rgba(100,80,60,0.2)'); gr.addColorStop(1, 'rgba(100,80,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}

function paintBase(A, { base, y0, y1, L, k, NAVY, CREAM, WHITE, PANTS, yBelt0, yBelt1 }) {
  const tables = new Map();
  const table = (y) => { const kk = Math.round(y * 2000); let t = tables.get(kk); if (!t) { t = arcTable(base, y, -Math.PI, Math.PI); tables.set(kk, t); } return t; };
  A.paint('base', (g, w, h) => {
    const Y = (y) => h * (1 - (y - y0) / (y1 - y0));
    const X = (th, y) => table(y).uAt(th) * w;
    const ppmY = h / (y1 - y0);
    const at = (th, y, fn) => { g.save(); g.translate(X(th, y), Y(y)); g.scale(w / table(y).length, ppmY); fn(g); g.restore(); };
    const yJ = yBelt1;
    // pants
    g.fillStyle = hex(PANTS); g.fillRect(0, Y(yJ), w, h - Y(yJ));
    speckle(g, w, h, 31, 4000, 0.06);
    at(0, L.crotchY + 0.06 * k, (g) => { dirt(g, 0, 0, 0.12, 0.06, { seed: 3, alpha: 0.3 }); });
    // seat (back, th = +-PI = the tile's two edges): centre seam, gluteal folds, side shading and grime — from behind
    // it read as one smooth cream mass
    {
      const yS = Y(yBelt0), yC = Y(L.crotchY + 0.01 * k);
      for (const [x0, x1] of [[0, w * 0.05], [w, w * 0.95]]) {
        const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, 'rgba(70,55,38,0.32)'); gr.addColorStop(1, 'rgba(70,55,38,0)');
        g.fillStyle = gr; g.fillRect(Math.min(x0, x1), yS, Math.abs(x1 - x0), h - yS);
      }
      g.strokeStyle = 'rgba(70,55,38,0.6)'; g.lineWidth = 2;
      for (const x of [1, w - 1]) { g.beginPath(); g.moveTo(x, yS); g.lineTo(x, h); g.stroke(); }
      for (const sd of [-1, 1]) {
        at(sd * (Math.PI - 0.36), L.crotchY + 0.035 * k, (g) => {
          g.save(); g.scale(1, 0.28);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.085 * k); gr.addColorStop(0, 'rgba(70,55,38,0.38)'); gr.addColorStop(1, 'rgba(70,55,38,0)');
          g.fillStyle = gr; g.fillRect(-0.09 * k, -0.09 * k, 0.18 * k, 0.18 * k); g.restore();
        });
        at(sd * (Math.PI - 0.4), L.crotchY + 0.1 * k, (g) => dirt(g, 0, 0, 0.07, 0.05, { seed: 5 + sd, count: 10, alpha: 0.32 }));
        // hips turning away
        at(sd * 1.55, (yBelt0 + L.crotchY) / 2, (g) => {
          g.save(); g.scale(1, 2.4);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, 0.05 * k); gr.addColorStop(0, 'rgba(70,55,38,0.18)'); gr.addColorStop(1, 'rgba(70,55,38,0)');
          g.fillStyle = gr; g.fillRect(-0.06 * k, -0.06 * k, 0.12 * k, 0.12 * k); g.restore();
        });
      }
      void yC;
    }
    // fly seam + belt loops
    g.strokeStyle = 'rgba(80,65,45,0.5)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X(0.03, yJ), Y(yJ)); g.lineTo(X(0.03, L.crotchY + 0.02 * k), Y(L.crotchY + 0.02 * k)); g.stroke();
    // jersey
    g.fillStyle = hex(NAVY); g.fillRect(0, 0, w, Y(yJ));
    speckle(g, w, Y(yJ), 7, 7000, 0.06);
    folds(g, 0, Y(L.waistY + 0.04 * k), w, Y(yJ) - Y(L.waistY + 0.04 * k), { seed: 8, n: 16, alpha: 0.25, dark: '0,0,10' });
    // belt
    g.fillStyle = '#1c1a1c'; g.fillRect(0, Y(yBelt1), w, Y(yBelt0) - Y(yBelt1));
    // big cream "12" across the chest (block numerals, thin grey border, cracked print)
    at(0, L.pecY - 0.045 * k, (g) => {
      g.font = `900 ${0.17 * k}px ${BLOCK_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = '#8a8478'; g.lineWidth = 0.014 * k; g.strokeText('12', 0, 0);
      g.fillStyle = hex(CREAM); g.fillText('12', 0, 0);
      const rng = (() => { let s = 9; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
      g.globalCompositeOperation = 'source-atop';
      g.strokeStyle = 'rgba(40,40,60,0.35)'; g.lineWidth = 0.0015;
      for (let i = 0; i < 70; i++) { const x = (rng() - 0.5) * 0.24, y = (rng() - 0.5) * 0.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 0.03, y + (rng() - 0.5) * 0.03); g.stroke(); }
      g.globalCompositeOperation = 'source-over';
    });
    // V-neck: cream trim + white undershirt inside the V; small hellhound crest under it
    const vTop = L.clavY + 0.06 * k, vBot = L.pecY + 0.1 * k, vW = 0.3;
    const vAt = (th) => lerp(vBot, vTop, Math.min(1, Math.abs(th) / vW));
    g.fillStyle = hex(WHITE);
    g.beginPath(); for (let i = 0; i <= 30; i++) { const th = -vW + (2 * vW * i) / 30; g.lineTo(X(th, vAt(th)), Y(vAt(th))); } g.lineTo(X(vW, vTop), 0); g.lineTo(X(-vW, vTop), 0); g.closePath(); g.fill();
    g.strokeStyle = hex(CREAM); g.lineWidth = 0.016 * k * ppmY;
    g.beginPath(); for (let i = 0; i <= 30; i++) { const th = -vW - 0.05 + ((2 * vW + 0.1) * i) / 30; g.lineTo(X(th, vAt(th) - 0.007 * k), Y(vAt(th) - 0.007 * k)); } g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
    g.beginPath(); for (let i = 0; i <= 30; i++) { const th = -0.26 + (0.52 * i) / 30; const yy = vTop + 0.005 * k - 0.025 * k * Math.cos((th / 0.26) * Math.PI / 2); g.lineTo(X(th, yy), Y(yy)); } g.stroke();
    at(0, vBot - 0.035 * k, (g) => { g.save(); g.scale(0.022 * k, 0.022 * k); hellhound(g, { fill: CREAM, shade: 0xb8a47e, line: 0x0d1530, eye: 0xff8a3a, tongue: 0xa83a3a }); g.restore(); });
    // everything above the neckline stays skin-dark so gaps never flash
    g.fillStyle = '#3a2a24'; g.fillRect(0, 0, w, Math.max(0, Y(y1 - 0.004 * k)));
  });
}

function paintJacket(g, w, h, M, { NAVY, CREAM, L, k }) {
  // boiled-wool navy body
  g.fillStyle = hex(NAVY); g.fillRect(0, 0, w, h);
  speckle(g, w, h, 51, 16000, 0.08, true, 1.3);
  speckle(g, w, h, 52, 5000, 0.1, false, 2.2);
  folds(g, 0, M.Y(L.waistY + 0.1 * k), w, M.Y(M.yb0) - M.Y(L.waistY + 0.1 * k), { seed: 5, n: 20, alpha: 0.3, dark: '0,0,12' });
  // front placket stitching (both edges)
  g.strokeStyle = 'rgba(200,190,160,0.25)'; g.lineWidth = 1.5; g.setLineDash([4, 3]);
  for (const sd of [1, -1]) {
    g.beginPath();
    for (let i = 0; i <= 30; i++) { const y = lerp(M.yh1, L.pecY + 0.03 * k, i / 30); const th = sd > 0 ? M.open(y) + 0.11 : TAU - M.open(y) - 0.11; g.lineTo(M.X(th, y), M.Y(y)); }
    g.stroke();
  }
  g.setLineDash([]);
  // slanted welt pockets with cream leather trim
  for (const sd of [1, -1]) {
    const th = sd > 0 ? 0.95 : TAU - 0.95;
    M.at(th, L.waistY - 0.04 * k, (g) => {
      g.rotate(sd * -0.35);
      g.fillStyle = '#0a0f1e'; g.fillRect(-0.008, -0.075, 0.016, 0.15);
      g.fillStyle = hex(CREAM); g.fillRect(-0.004 - 0.012, -0.075, 0.012, 0.15); g.fillRect(0.004, -0.075, 0.012, 0.15);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-0.016, -0.075, 0.032, 0.006); g.fillRect(-0.016, 0.069, 0.032, 0.006);
    });
  }
  // chenille "H" on the left chest, high and out toward the shoulder (as the sheet's letter sits): level with the top of
  // the jersey number it read as one word, "12H", from ringside
  M.at(0.8, L.pecY + 0.07 * k, (g) => chenille(g, 'H', 0, 0, 0.1 * k, { fill: CREAM, border: 0xcfc2a0, outline: 0x0d1530, seed: 11 }));
  // back: arched HELLHOUNDS over a snarling hellhound head
  const yArc = L.armpitY + 0.065 * k;
  M.at(Math.PI, yArc, (g) => {
    const word = 'HELLHOUNDS', R = 0.5 * k, size = 0.07 * k, step = 0.088;
    [...word].forEach((ch, i) => {
      const a = (i - (word.length - 1) / 2) * step;
      g.save(); g.translate(Math.sin(a) * R, R - Math.cos(a) * R); g.rotate(a);
      chenille(g, ch, 0, 0, size, { fill: CREAM, border: 0xd4c7a4, outline: 0x0a1028, seed: 20 + i, weight: 900 });
      g.restore();
    });
  });
  M.at(Math.PI, L.pecY - 0.09 * k, (g) => { g.save(); g.scale(0.105 * k, 0.105 * k); hellhound(g, { fill: CREAM, shade: 0xb9a57d, line: 0x0b1229, eye: 0xff8a3a, tongue: 0xa83a3a }); g.restore(); });
  // shoulder seam shadow + wear at the hem
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, M.Y(L.clavY + 0.03 * k), w, 2);
}

function paintSleeves(A, { CREAM, NAVY, sBot, sTop, k }) {
  for (const side of ['armL', 'armR']) {
    A.paint(side, (g, w, h) => {
      const Y = (y) => h * (1 - (y - sBot) / (sTop - sBot));
      g.fillStyle = hex(CREAM); g.fillRect(0, 0, w, h);
      // leather: mottled tone, creases at the elbow and above the cuff, darker seam at the inner arm
      speckle(g, w, h, side === 'armL' ? 71 : 72, 6000, 0.06, true, 2.5);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0.15, 'rgba(120,90,60,0.22)'); gr.addColorStop(0.3, 'rgba(120,90,60,0)'); gr.addColorStop(0.7, 'rgba(255,250,240,0.0)'); gr.addColorStop(0.8, 'rgba(255,250,240,0.12)'); gr.addColorStop(0.95, 'rgba(255,250,240,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(110,80,55,0.28)'; g.lineWidth = 2;
      for (let i = 0; i < 14; i++) { const y = h * (0.62 + i * 0.022); g.beginPath(); g.moveTo(w * 0.2, y); g.bezierCurveTo(w * 0.4, y + 8, w * 0.6, y - 6, w * 0.85, y + 2); g.stroke(); }
      for (let i = 0; i < 6; i++) { const y = h * (0.4 + i * 0.03); g.beginPath(); g.moveTo(w * 0.35, y); g.quadraticCurveTo(w * 0.5, y + 6, w * 0.65, y); g.stroke(); }
      g.fillStyle = 'rgba(80,55,35,0.3)'; g.fillRect(w * 0.25 - 1, 0, 2, h);
      // left sleeve: small chenille "12" patch on the outer upper arm
      if (side === 'armL') {
        g.save(); g.translate(w * 0.75, h * 0.2); g.scale(w / (0.62 * k), h / (sTop - sBot));
        chenille(g, '12', 0, 0, 0.055 * k, { fill: NAVY, border: CREAM, outline: 0x8a7c5c, seed: 31 });
        g.restore();
      }
    });
  }
}

function paintPantsLegs(A, { PANTS, lBot, lTop, L, k }) {
  A.paint('legs', (g, w, h) => {
    const Y = (y) => h * (1 - (y - lBot) / (lTop - lBot));
    const ppm = h / (lTop - lBot);
    g.fillStyle = hex(PANTS); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 33, 5000, 0.07);
    // grime: knees (front), thigh pads, shins, a grass smear on the outer thigh
    g.save(); g.translate(w * 0.5, Y(L.kneeY)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.1, 0.07, { seed: 41, count: 18, alpha: 0.5 }); g.restore();
    g.save(); g.translate(w * 0.56, Y(L.kneeY + 0.2 * k)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.12, 0.12, { seed: 42, count: 16, alpha: 0.38 }); g.restore();
    g.save(); g.translate(w * 0.8, Y(L.kneeY + 0.3 * k)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.06, 0.1, { seed: 43, count: 8, alpha: 0.3, color: [90, 92, 50] }); g.restore();
    g.save(); g.translate(w * 0.05, Y(L.kneeY + 0.25 * k)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.06, 0.12, { seed: 44, count: 8, alpha: 0.28 }); g.restore();
    // drape: soft fold shadows (diagonal pulls from the crotch on the inner thigh, vertical hangs off the thigh pad,
    // compression creases behind the knee) — the legs read as clean stiff tubes without them
    const fold = (pts, wd, a) => {
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [f, al] of [[2.2, 0.25], [1.3, 0.5], [0.6, 1]]) {
        g.strokeStyle = `rgba(80,64,44,${(a * al).toFixed(3)})`; g.lineWidth = wd * f;
        g.beginPath(); pts.forEach(([u, y], i) => (i ? g.lineTo(u * w, Y(y)) : g.moveTo(u * w, Y(y)))); g.stroke();
      }
      g.strokeStyle = `rgba(255,250,235,${(a * 0.35).toFixed(3)})`; g.lineWidth = wd * 0.5; // lit ridge beside the fold
      g.beginPath(); pts.forEach(([u, y], i) => (i ? g.lineTo(u * w + wd * 0.9, Y(y)) : g.moveTo(u * w + wd * 0.9, Y(y)))); g.stroke();
      g.restore();
    };
    const tu = (th) => 0.5 + th / TAU; // th=0 front, >0 outer side, <0 inner side, +-PI back
    for (let i = 0; i < 4; i++) fold([[tu(-1.5 + i * 0.12), lTop - 0.03 * k - i * 0.02 * k], [tu(-0.9 + i * 0.1), L.kneeY + 0.26 * k - i * 0.03 * k], [tu(-0.55 + i * 0.08), L.kneeY + 0.17 * k - i * 0.02 * k]], 3.2, 0.32);
    for (let i = 0; i < 3; i++) fold([[tu(0.25 + i * 0.32), L.kneeY + 0.14 * k], [tu(0.28 + i * 0.3), L.kneeY + 0.07 * k], [tu(0.22 + i * 0.32), L.kneeY + 0.03 * k]], 3, 0.28);
    for (let i = 0; i < 4; i++) { // behind the knee (the back centre is the tile's seam: one stroke each side of it)
      const y = L.kneeY + (0.005 - i * 0.022) * k;
      fold([[tu(2.3), y + 0.01 * k], [tu(Math.PI) + 0.01, y - 0.006 * k]], 2.6, 0.3);
      fold([[tu(-Math.PI) - 0.01, y - 0.006 * k], [tu(-2.3), y + 0.01 * k]], 2.6, 0.3);
    }
    // extra grime (sheet: the pants are filthy — knees, shins, seat of the thigh)
    g.save(); g.translate(w * 0.47, Y(L.kneeY - 0.04 * k)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.09, 0.05, { seed: 45, count: 12, alpha: 0.42 }); g.restore();
    g.save(); g.translate(w * 0.38, Y(L.kneeY + 0.33 * k)); g.scale(w / 0.5, ppm);
    dirt(g, 0, 0, 0.08, 0.06, { seed: 46, count: 10, alpha: 0.3 }); g.restore();
    // pad outlines (stitched pockets) — thigh pad rectangle + knee pad oval
    g.strokeStyle = 'rgba(95,80,55,0.55)'; g.lineWidth = 2.2;
    const x0 = w * (0.5 - 0.45 / TAU), x1 = w * (0.5 + 1.05 / TAU);
    const ty0 = Y(L.hipY - 0.1 * k), ty1 = Y(L.kneeY + 0.12 * k);
    g.beginPath(); g.roundRect ? g.roundRect(x0, ty0, x1 - x0, ty1 - ty0, 10) : g.rect(x0, ty0, x1 - x0, ty1 - ty0); g.stroke();
    g.beginPath(); g.moveTo(x0, (ty0 + ty1) / 2); g.lineTo(x1, (ty0 + ty1) / 2); g.stroke();
    g.beginPath(); g.ellipse(w * 0.5, Y(L.kneeY), w * 0.15, ppm * 0.05 * k, 0, 0, Math.PI * 2); g.stroke();
    // side seam + hem gathers
    g.fillStyle = 'rgba(90,75,55,0.35)'; g.fillRect(w * 0.75 - 1, 0, 2, h);
    g.strokeStyle = 'rgba(90,75,55,0.35)'; g.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) { const x = (i / 24) * w; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 3, Y(lBot + 0.035 * k)); g.stroke(); }
  });
}

function paintSocks(A, { WHITE, NAVY, sockBot, sockTop, k }) {
  A.paint('misc', (g, w, h) => {
    const Y = (y) => h * (1 - (y - sockBot) / (sockTop - sockBot));
    g.fillStyle = hex(WHITE); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 81, 1500, 0.08, false, 1.2);
    for (const yy of [sockTop - 0.022 * k, sockTop - 0.044 * k]) { g.fillStyle = hex(NAVY); g.fillRect(0, Y(yy), w, Y(yy - 0.013 * k) - Y(yy)); }
    // scuffed at the ankle
    const gr = g.createLinearGradient(0, Y(sockBot + 0.06 * k), 0, h);
    gr.addColorStop(0, 'rgba(120,100,80,0)'); gr.addColorStop(1, 'rgba(120,100,80,0.3)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

/** Leather football (prop): lathe along +Z with stripes near the tips and laces. */
function makeFootball(T, k) {
  const pts = [];
  const len = 0.28 * k, r = 0.085 * k;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, y = (t - 0.5) * len;
    pts.push(new T.Vector2(Math.max(0.0005, r * Math.pow(Math.sin(Math.PI * t), 0.85)), y));
  }
  const g = new T.LatheGeometry(pts, 20);
  const c = new Float32Array(g.attributes.position.count * 3);
  const p = g.attributes.position;
  const brown = new T.Color(0x6b3416), white = new T.Color(0xf2efe6);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / len, ang = Math.atan2(p.getX(i), p.getZ(i));
    const stripe = Math.abs(Math.abs(y) - 0.3) < 0.025;
    const lace = Math.abs(ang) < 0.12 && Math.abs(y) < 0.12;
    const cc = stripe || lace ? white : brown;
    c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b;
  }
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  g.rotateX(Math.PI / 2);
  const m = new T.Mesh(g, new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.4, sheen: 0.4, sheenColor: new T.Color(0x553322) }));
  m.castShadow = true;
  m.name = 'football';
  return m;
}
