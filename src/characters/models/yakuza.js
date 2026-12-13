// Kenji "Probation" Sakamoto — yakuza intern (owned by the Character builder; our own design, no user sheet).
// Wants to be a big shot, is still on probation: loud red rayon aloha shirt (original gold koi + cream chrysanthemum
// print) worn open over a half-finished irezumi chest piece (koi climbing waves, outlines only on one side),
// tattooed forearms ending in a clean line at the wrist, chunky gold curb chain, an INTERN / 研修生 lanyard badge he
// refuses to take off, thin black belt with a gold buckle, white pleated slacks, white pointed loafers with gold bits,
// punch-perm with shaved temple corners, amber-tinted gold aviators (eyes just visible), cocky grin, split eyebrow.
import { smooth, gauss, lerp, clamp, TAU, grid, rigid, shell, curve, capR, sweep, splinePath } from './kit.js';
import { addHead, tuckUnderHead } from './assemble.js';
import { arcTable } from './body.js';
import { blobCap, refToRig, sdEllipsoid, sminH } from './hair.js';
import { HEAD_HERO } from './head.js';
import { paintEye, paintFaceBase, hex, shade, speckle, CJK_SANS } from './textures.js';
import { varsityJacket, stripes, folds, BLOCK_FONT } from './garments.js';

export const LAYOUT_YK = {
  torso: [0, 0, 1, 0.5], // shirt body print
  base: [0, 0.5, 0.5, 0.75], // chest skin + irezumi
  armL: [0.5, 0.5, 0.75, 0.75], // shirt sleeves print
  armR: [0.75, 0.5, 1, 0.75],
  face: [0, 0.75, 0.25, 1],
  legs: [0.25, 0.75, 0.5, 1], // white slacks
  eye: [0.5, 0.75, 0.625, 0.875],
  misc: [0.625, 0.75, 0.75, 0.875], // left forearm tattoo
  extra: [0.625, 0.875, 0.75, 1], // right forearm tattoo
  badge: [0.5, 0.875, 0.625, 1], // INTERN badge
  spare: [0.75, 0.75, 0.875, 1],
  white: [0.875, 0.75, 1, 1],
};

export function buildYakuza(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const RED = col.primary, GOLD = col.accent, SKIN = col.skin;
  const SLACKS = 0xeeebe3, INK = 0x1c2433;
  const cY = L.clavY;

  // ------------------------------------------------------------------ torso: bare chest/abs (skin, irezumi) above the belt, slacks top below
  const y0 = L.crotchY - 0.03 * k, y1 = cY + 0.07 * k;
  const base = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.13], [L.crotchY + 0.03 * k, 0.168], [L.hipY, 0.186], [L.hipY + 0.09 * k, 0.176], [L.waistY, 0.17],
      [L.pecY - 0.11 * k, 0.186], [L.pecY, 0.206], [L.armpitY, 0.214], [cY - 0.05 * k, 0.226], [cY, 0.214], [cY + 0.03 * k, 0.158], [cY + 0.055 * k, 0.094], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.084], [L.crotchY + 0.03 * k, 0.108], [L.hipY, 0.12], [L.hipY + 0.09 * k, 0.114], [L.waistY, 0.11],
      [L.pecY - 0.11 * k, 0.122], [L.pecY, 0.14], [L.armpitY, 0.134], [cY - 0.05 * k, 0.12], [cY, 0.106], [cY + 0.03 * k, 0.09], [cY + 0.055 * k, 0.076], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.012], [L.waistY, 0.006], [L.pecY, 0.02], [cY, -0.004], [y1, -0.018]],
    n: [[y0, 2.2], [L.waistY, 2.3], [L.pecY, 2.4], [cY, 2.6], [y1, 2.4]],
  }, { pec: 0.02, abs: 0.009, glute: 0.016, blade: 0.006, lat: 0.008 });
  const tW = body.torsoWeights({ armBlend: 0.3, shoulderBlend: 0.7 });
  const yB0 = L.hipY + 0.085 * k, yB1 = L.hipY + 0.112 * k;
  const lowerT = body.torsoSurface(base, { y0, y1: yB1 + 0.01 * k, rows: Math.round(16 * C.lod), cols: Math.round(44 * C.lod), capBottom: true, arcU: true });
  B.cloth.add(lowerT, { color: (p) => (Math.abs(p[0]) < 0.004 * k && p[2] > 0 && p[1] < yB0 ? shade(SLACKS, -0.12) : SLACKS), weights: tW, detail: 3 });
  const yS0 = yB1 - 0.01 * k;
  const upperT = body.torsoSurface(base, { y0: yS0, y1, rows: Math.round(30 * C.lod), cols: Math.round(44 * C.lod), capTop: true, arcU: true, inflate: -0.001 * k });
  B.skin.add(upperT, { uv: (u, y) => A.uv('base', u, (y - yS0) / (y1 - yS0)), weights: tW, detail: 6 });

  // ------------------------------------------------------------------ aloha shirt: boxy, untucked, open, short sleeves, camp collar
  const armR = body.armRadius({ delt: 0.072, bicep: 0.058, elbow: 0.044, fore: 0.054, wrist: 0.033, bicepPeak: 0.014, tricepPeak: 0.012, foreBulge: 0.01 });
  const plain = stripes(RED, []);
  const J = varsityJacket(C, {
    keys: {
      // drapes from the shoulder line (a wide armpit/shoulder key read as a padded box)
      a: [[L.hipY - 0.04 * k, 0.212], [L.hipY + 0.1 * k, 0.216], [L.waistY, 0.222], [L.pecY - 0.1 * k, 0.23], [L.pecY, 0.238], [L.armpitY, 0.238], [cY - 0.04 * k, 0.24],
        [cY, 0.228], [cY + 0.03 * k, 0.19], [cY + 0.055 * k, 0.13], [cY + 0.075 * k, 0.094]],
      b: [[L.hipY - 0.04 * k, 0.142], [L.hipY + 0.1 * k, 0.144], [L.waistY, 0.146], [L.pecY - 0.1 * k, 0.15], [L.pecY, 0.158], [L.armpitY, 0.152], [cY - 0.04 * k, 0.14],
        [cY, 0.128], [cY + 0.03 * k, 0.11], [cY + 0.055 * k, 0.094], [cY + 0.075 * k, 0.084]],
      zc: [[L.hipY - 0.04 * k, -0.004], [L.waistY, 0.012], [L.pecY, 0.02], [cY, -0.006], [cY + 0.075 * k, -0.02]],
      n: [[L.hipY - 0.04 * k, 2.4], [L.pecY, 2.5], [cY, 2.9], [cY + 0.075 * k, 2.2]],
    },
    feat: { blade: 0.004, groove: 0 },
    yHem0: L.hipY - 0.04 * k, yHem1: L.hipY - 0.016 * k, yTop: cY + 0.075 * k, yLapel: L.pecY - 0.02 * k,
    edgeX: [[L.hipY - 0.04 * k, 0.1], [L.waistY, 0.11], [L.pecY, 0.112], [cY, 0.08]],
    lapel: [[L.pecY - 0.03 * k, 0], [L.pecY + 0.06 * k, 0.12], [cY, 0.34], [cY + 0.075 * k, 0.58]],
    bodyFamily: 'satin', region: 'torso', bodyDetail: 3, blouse: false, ribFamily: 'satin', hemThick: 0.004 * k,
    lining: (p, u, v) => 0x8e0e18,
    rib: { hem: plain, collar: stripes(RED, [[0.0, 0.08, shade(RED, -0.25)]]), cuff: plain },
    collarH: 0.05 * k, collarEdgeH: 0.055, camp: true, // camp collar: lies flat over the yoke and the chest
    snaps: { n: 4, color: 0xf2ead8, inset: 0.05, r: 0.0055 },
    sleeve: { family: 'satin', regionL: 'armL', regionR: 'armR', armR, fit: 0.93, ease: 0.012, bunch: 0, top: -0.018, cap: 0.06, endY: L.elbowY + 0.075 * k, cuffLen: 0.024, detail: 3, dx: -0.004 },
    skin: SKIN, skinRegion: ['misc', 'extra'],
    hand: { scale: 1.14, curl: 0.86 },
  });

  // ------------------------------------------------------------------ belt (thin black) + gold buckle
  const belt = body.torsoSurface(base, { y0: yB0, y1: yB1, rows: 2, cols: Math.round(44 * C.lod), inflate: 0.005 * k, arcU: true, density: () => 1 });
  const bS = shell(belt, 0.003 * k, { rimV0: true, rimV1: true, rimU: false });
  B.leather.add(bS.outer, { color: 0x111012, weights: tW, detail: 6 });
  {
    const fz = base(0, (yB0 + yB1) / 2, 0.009 * k);
    const plate = grid(2, 4, (u, v) => [fz[0] + (u - 0.5) * 0.046 * k, lerp(yB0 - 0.004 * k, yB1 + 0.004 * k, v), fz[2] + 0.002 * k], { orient: [0, 0, 1] });
    const ps = shell(plate, 0.004 * k);
    B.metal.add(ps.outer, { color: 0xe0b24a, weights: tW }); B.metal.add(ps.inner, { color: 0x9a7420, weights: tW });
  }

  // ------------------------------------------------------------------ white pleated slacks + white pointed loafers (gold bit)
  const legR = body.legRadius({ hip: 0.106, thigh: 0.098, knee: 0.064, calf: 0.07, ankle: 0.04, quad: 0.012, calfPeak: 0.012 });
  const lTop = L.hipY + 0.09 * k, lBot = L.ankleY - 0.02 * k;
  for (const sd of [1, -1]) {
    const lW = body.legWeights(sd, { hipBlend: 0.45 });
    const leg = body.limb(sd, {
      cx: L.hipX + 0.006 * k, topY: lTop, botY: lBot, rows: Math.round(36 * C.lod), cols: Math.round(24 * C.lod), capTop: 0.09 * k,
      radius: (y, th) => {
        const ease = lerp(0.02, 0.036, smooth(L.kneeY, L.ankleY, y)) * k; // straight leg: loose at the ankle
        let r = Math.max(legR(y, th), lerp(0.062, 0.094, smooth(L.ankleY, L.hipY, y)) * k) + ease;
        r += 0.004 * k * Math.exp(-((th / 0.12) ** 2)); // pressed crease
        r += 0.004 * k * Math.sin(th * 8 + 0.4) * smooth(L.hipY - 0.16 * k, L.hipY, y) * Math.max(0, Math.cos(th)); // pleats
        return r;
      },
    });
    // hem breaks once over the loafer: front lifted onto the vamp
    for (let i = 0; i < leg.n; i++) {
      const y = leg.pos[i * 3 + 1];
      if (y > L.ankleY + 0.08 * k) continue;
      const f = smooth(L.ankleY + 0.08 * k, lBot, y), dz = leg.pos[i * 3 + 2];
      leg.pos[i * 3 + 1] += f * 0.035 * k * smooth(-0.02 * k, 0.07 * k, dz);
    }
    const ls = shell(leg, 0.004 * k, { rimV0: true, rimV1: false, rimU: false });
    B.cloth.add(ls.outer, { uv: (u, y) => A.uv('legs', u, clamp((y - lBot) / (lTop - lBot), 0, 1)), weights: lW, detail: 3 });
    B.cloth.add(ls.inner, { color: 0xc9c5bc, weights: lW });
    const fW = body.footWeights(sd);
    const shoe = body.shoe(sd, { len: 0.305, width: 0.05, height: 0.056, collar: 0.082, heel: 0.066, pointy: 0.75 });
    B.leather.add(shoe, { color: (p) => (p[1] < 0.011 * k ? 0x2a2622 : 0xf3f0ea), weights: fW, detail: 5 });
    // gold horsebit across the vamp
    const zz = 0.105 * k, yy = 0.064 * k, cx = sd * L.hipX;
    const bit = sweep(6, 5, splinePath([[cx - 0.022 * k, yy - 0.008 * k, zz - 0.004 * k], [cx, yy + 0.002 * k, zz + 0.004 * k], [cx + 0.022 * k, yy - 0.008 * k, zz - 0.004 * k]]), () => [0.0026 * k, 0.0026 * k], { up0: [0, 1, 0] });
    B.metal.add(bit, { color: 0xe0b24a, weights: fW });
  }

  // ------------------------------------------------------------------ neck + chunky gold curb chain
  const neckS = body.neckSurface({ r0: 0.074, r1: 0.064, rTop: 0.058, rows: 16, cols: 28 });
  B.skin.add(neckS, { color: SKIN, weights: body.neckWeights(), detail: 6 });
  {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = -Math.PI + (TAU * i) / 48;
      const f = (1 + Math.cos(a)) / 2;
      const y = lerp(cY + 0.05 * k, L.pecY + 0.075 * k, f * f);
      pts.push(base(a, y, 0.006 * k));
    }
    const path = splinePath(pts);
    const N = 34, lnk = 0.016 * k, wid = 0.011 * k, wire = 0.0034 * k;
    for (let i = 0; i < N; i++) {
      const t = i / N;
      const P = path(t), pa = path(Math.max(0, t - 0.01)), pb = path(Math.min(1, t + 0.01));
      let T = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]; const tl = Math.hypot(...T) || 1; T = T.map((c) => c / tl);
      const n0 = [P[0], 0, P[2] - base.Z(P[1])]; const nl = Math.hypot(n0[0], n0[2]) || 1;
      let S = i % 2 ? [n0[0] / nl, 0, n0[2] / nl] : [T[1] * n0[2] / nl - T[2] * 0, T[2] * n0[0] / nl - T[0] * n0[2] / nl, T[0] * 0 - T[1] * n0[0] / nl];
      const sl = Math.hypot(...S) || 1; S = S.map((c) => c / sl);
      const W = [T[1] * S[2] - T[2] * S[1], T[2] * S[0] - T[0] * S[2], T[0] * S[1] - T[1] * S[0]];
      const ring = grid(4, 8, (u, v) => {
        const a = u * TAU, b = v * TAU;
        const cx = Math.cos(a) * (lnk * 0.5 + Math.cos(b) * wire), cy = Math.sin(a) * (wid * 0.5 + Math.cos(b) * wire), cz = Math.sin(b) * wire;
        return [P[0] + T[0] * cx + S[0] * cy + W[0] * cz, P[1] + T[1] * cx + S[1] * cy + W[1] * cz, P[2] + T[2] * cx + S[2] * cy + W[2] * cz];
      }, { wrapU: true });
      B.metal.add(ring, { color: 0xe6b84e, weights: tW });
    }
  }

  // ------------------------------------------------------------------ INTERN lanyard: cord from the back of the neck to a badge on the chest
  {
    const yBadge = L.pecY - 0.075 * k;
    const front = base(0.05, yBadge, 0.03 * k);
    const cord = [];
    for (const sd of [1, -1]) {
      const pts = [base(sd * 2.6, cY + 0.035 * k, 0.008 * k), base(sd * 1.5, cY + 0.02 * k, 0.012 * k), base(sd * 0.75, L.pecY + 0.06 * k, 0.012 * k), [front[0] + sd * 0.012 * k, front[1] + 0.05 * k, front[2] - 0.004 * k]];
      cord.push(pts);
    }
    const loop = [...cord[0].slice().reverse(), base(Math.PI, cY + 0.04 * k, 0.008 * k), ...cord[1]];
    B.cloth.add(sweep(40, 4, splinePath(loop), () => [0.0055 * k, 0.0012 * k], { up0: [0, 0, 1] }), { color: (p, u, v) => (Math.sin(u * 0 + v * 120) > 0.6 ? 0xf0e6d0 : 0x1a1d2e), weights: tW, detail: 10 });
    // clip + card
    const cw = 0.06 * k, ch = 0.085 * k;
    const card = grid(2, 2, (u, v) => [front[0] + (u - 0.5) * cw, front[1] + 0.045 * k - v * ch * 0 - (1 - v) * ch + 0.0 * k, front[2] + 0.002 * k], { orient: [0, 0, 1] });
    const cs = shell(card, 0.0025 * k, { rimV0: true, rimV1: true, rimU: true });
    B.cloth.add(cs.outer, { uv: (u, v, p) => A.uv('badge', clamp((p[0] - front[0]) / cw + 0.5, 0, 1), clamp((p[1] - (front[1] + 0.045 * k - ch)) / ch, 0, 1), 0.01), weights: tW });
    B.cloth.add(cs.inner, { color: 0xe8e4da, weights: tW });
    const clip = grid(2, 2, (u, v) => [front[0] + (u - 0.5) * 0.014 * k, front[1] + 0.045 * k + v * 0.012 * k, front[2] + 0.004 * k], { orient: [0, 0, 1] });
    B.metal.add(shell(clip, 0.002 * k).outer, { color: 0xb8bac0, weights: tW });
  }

  // ------------------------------------------------------------------ head: broad jaw, cocky grin, split eyebrow
  const info = addHead(C, {
    head: {
      ...HEAD_HERO,
      scale: 1.05, chinUp: 0.06,
      // broad jaw on the shared bone structure (no separate cheek lump)
      jaw: [0, -0.005, 0.031, 0.047, 0.041, 0.055],
      gonion: [0.047, -0.01, -0.004, 0.016, 0.033, 0.031],
      mandible: [0.015, -0.034, 0.065, 0.048, -0.026, -0.013, 0.012, 0.013],
      chin: [0, -0.031, 0.067, 0.023, 0.017, 0.018],
      browShape: { inner: [0.011, 0.074], mid: [0.034, 0.0785], outer: [0.057, 0.0775], thick: 0.0046, depth: 0.0032, taper: 0.5 },
      ear: { c: [0.078, 0.05, -0.012], scale: 1.04 },
      colors: { skin: SKIN, lip: 0xa86458, brow: 0x16110d, lid: 0xcf9c7c },
    },
    expr: {
      neutral: { smileL: 0.55, smileR: 0.2, lidU: 0.52, lidL: 0.36, browOutL: 0.35, browInR: -0.3 },
      smug: { smileL: 1.0, smileR: 0.45, lidU: 0.56, lidL: 0.4, browOutL: 0.7, browInR: -0.4, cheekL: 0.8, cheekR: 0.3 },
    },
  });
  tuckUnderHead(info, neckS);
  buildPunchPerm(C, info, col.hair);
  buildAviators(C, info);

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x2e2015, irisFrac: 0.56, pupil: 0.42, seed: 5 });
  paintFaceBase(A, { extra: (g, w, h, uvAt) => paintYkFace(g, w, h, uvAt) });
  paintChest(A, { base, yS0, y1, L, k, SKIN, INK });
  J.paintBody((g, w, h, M) => paintAloha(g, w, h, M, { RED, GOLD, L, k }));
  for (const side of ['armL', 'armR']) A.paint(side, (g, w, h) => alohaTile(g, w, h, { RED, GOLD, seed: side === 'armL' ? 3 : 4, scale: w / 0.55 }));
  paintForearms(A, { SKIN, INK });
  paintSlacks(A, { SLACKS, lBot, lTop, L, k });
  paintBadge(A);

  return { info, defaultExpr: 'smug', materialOpts: { hairGloss: 0.2, hairDetail: 'curl', glassOpacity: 0.6 } };
}
buildYakuza.layout = LAYOUT_YK;

/* ------------------------------------------------------------------ punch perm (tight curls, shaved temple corners) */
function buildPunchPerm(C, info, HAIR) {
  const { B } = C;
  const W = rigid('head');
  const HL = [[0, 0.8], [0.22, 0.82], [0.4, 0.97], [0.62, 0.93], [0.85, 0.62], [1.1, 0.4], [1.3, 0.15], [1.45, -0.06], [1.6, -0.08], [1.74, 0.3], [2.1, 0.26], [2.5, -0.18], [2.85, -0.48], [Math.PI, -0.56]];
  const mass = sdEllipsoid(0, 0.128, -0.004, 0.086, 0.07, 0.1, 0.1);
  const cap = blobCap(info, {
    hairline: HL, feather: 0.035, base: 0.009, k: 0.03, blob: mass,
    // lumpy curl clusters
    ridge: (d) => 0.0025 * (Math.sin(d[0] * 40 + 3 * d[2]) * Math.sin(d[1] * 38 + 2 * d[0]) + 0.5 * Math.sin(d[2] * 55 + d[1] * 20)) * smooth(-0.6, 0.2, d[1]),
    rows: Math.round(34 * C.lod), cols: Math.round(56 * C.lod),
  });
  B.hair.add(refToRig(info, cap), { color: (p, u, v) => (Math.sin(u * 300) * Math.sin(v * 220) > 0.5 ? 0x2a2018 : HAIR), weights: W, detail: 60 });
}

/* ------------------------------------------------------------------ tinted gold aviators (on the eyes) */
function buildAviators(C, info) {
  const { B } = C;
  const W = rigid('head');
  const e = info.h.eye;
  const GOLDF = 0xd8b458;
  const lensOf = (sd) => {
    const c = [sd * (e.c[0] + 0.002), e.c[1] - 0.006, e.c[2] + 0.027];
    const yaw = sd * 0.16;
    const X = [Math.cos(yaw) * sd, 0, -Math.sin(yaw) * sd], N = [Math.sin(yaw), 0, Math.cos(yaw)], Y = [0, 1, 0];
    // teardrop: wider and deeper towards the outer-bottom corner
    const pt = (th, s, lift = 0) => {
      const cx = Math.cos(th), sy = Math.sin(th);
      const rx = 0.027 * (1 + 0.12 * Math.max(0, cx) * Math.max(0, -sy));
      const ry = sy > 0 ? 0.017 : 0.025 * (0.75 + 0.25 * Math.max(0, cx));
      const x = cx * rx * s + 0.002, y = sy * ry * s;
      const curv = -0.25 * (x * x + y * y);
      return [c[0] + X[0] * x + N[0] * (curv + lift), c[1] + y, c[2] + X[2] * x + N[2] * (curv + lift)];
    };
    const disk = grid(3, 24, (u, v) => pt(u * TAU, Math.max(0.001, v)), { wrapU: true });
    const ds = shell(disk, 0.0012);
    B.glass.add(refToRig(info, ds.outer), { color: 0x8a4a1c, weights: W }); B.glass.add(refToRig(info, ds.inner), { color: 0x6a3410, weights: W });
    const rim = []; for (let i = 0; i <= 32; i++) rim.push(pt((i / 32) * TAU, 1));
    B.metal.add(refToRig(info, sweep(32, 4, splinePath(rim), () => [0.0014, 0.0016], { up0: N })), { color: GOLDF, weights: W });
    return { inTop: pt(Math.PI * 0.82, 1), inMid: pt(Math.PI, 1), out: pt(0.15, 1) };
  };
  const l = lensOf(1), r = lensOf(-1);
  const bar = (a, b, lift) => B.metal.add(refToRig(info, sweep(8, 4, splinePath([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift, (a[2] + b[2]) / 2 + 0.003], b]), () => [0.0013, 0.0013], { up0: [0, 0, 1] })), { color: GOLDF, weights: W });
  bar(l.inTop, r.inTop, 0.003); bar(l.inMid, r.inMid, -0.002);
  for (const [sd, ln] of [[1, l], [-1, r]]) {
    const ear = [sd * 0.083, 0.058, -0.004];
    const pts = [ln.out, [sd * 0.074, ln.out[1] + 0.002, 0.05], [sd * 0.082, 0.06, 0.012], ear, [sd * 0.078, 0.04, -0.03]];
    B.metal.add(refToRig(info, sweep(12, 4, splinePath(pts), () => [0.0015, 0.0022], { up0: [0, 1, 0] })), { color: GOLDF, weights: W });
  }
}

/* ------------------------------------------------------------------ painters */
function paintYkFace(g, w, h, uvAt) {
  const fs = w / 256;
  // stubble shadow on jaw + upper lip
  const [jx, jy] = uvAt(0, -0.03);
  const gr = g.createRadialGradient(jx, jy, w * 0.02, jx, jy, w * 0.3);
  gr.addColorStop(0, 'rgba(60,45,40,0.2)'); gr.addColorStop(1, 'rgba(60,45,40,0)');
  g.fillStyle = gr; g.fillRect(0, uvAt(0, 0.004)[1], w, h);
  speckle(g, w, h, 53, 1800, 0.18, false, 1.1);
  // split left eyebrow: a pale scar line through the brow
  const [sx, sy] = uvAt(0.04, 0.078, 0.085);
  g.strokeStyle = 'rgba(240,200,180,0.95)'; g.lineWidth = 1.6 * fs;
  g.beginPath(); g.moveTo(sx - 1 * fs, sy - 5 * fs); g.lineTo(sx + 2 * fs, sy + 6 * fs); g.stroke();
  g.strokeStyle = 'rgba(150,80,70,0.4)'; g.lineWidth = 0.8 * fs;
  g.beginPath(); g.moveTo(sx, sy - 5 * fs); g.lineTo(sx + 3 * fs, sy + 6 * fs); g.stroke();
}

function koi(g, c) {
  // original koi motif, ~2 units long (head at -x), centred
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = c.fill; g.strokeStyle = c.line; g.lineWidth = 0.08;
  g.beginPath(); g.moveTo(-1, 0); g.bezierCurveTo(-0.8, -0.42, 0.2, -0.38, 0.6, -0.08); g.lineTo(0.95, -0.38); g.quadraticCurveTo(0.85, 0, 0.95, 0.38); g.lineTo(0.6, 0.08); g.bezierCurveTo(0.2, 0.38, -0.8, 0.42, -1, 0); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-0.2, -0.3); g.quadraticCurveTo(0.0, -0.62, 0.25, -0.3); g.fill(); g.stroke(); // dorsal fin
  g.fillStyle = c.spot;
  g.beginPath(); g.ellipse(-0.2, -0.05, 0.22, 0.14, 0.2, 0, TAU); g.fill();
  g.strokeStyle = c.line; g.lineWidth = 0.04;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-0.35 + i * 0.22, 0.02, 0.12, -1.1, 1.1); g.stroke(); }
  g.fillStyle = c.line; g.beginPath(); g.arc(-0.78, -0.08, 0.05, 0, TAU); g.fill();
  g.restore();
}
function mum(g, c, seed) {
  // chrysanthemum: two rings of petals around a gold centre
  g.save(); g.fillStyle = c.petal; g.strokeStyle = c.line; g.lineWidth = 0.05;
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 12 : 16, R = ring ? 0.55 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.2 + seed;
      g.save(); g.rotate(a); g.beginPath(); g.ellipse(R * 0.55, 0, R * 0.45, 0.13, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
    }
  }
  g.fillStyle = c.center; g.beginPath(); g.arc(0, 0, 0.22, 0, TAU); g.fill();
  g.restore();
}
/** Repeating aloha print in pixel space (scale = px per metre). */
function alohaTile(g, w, h, { RED, GOLD, seed, scale }) {
  g.fillStyle = hex(RED); g.fillRect(0, 0, w, h);
  let s = seed * 101 + 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // darker wave lines in the ground
  g.strokeStyle = hex(shade(RED, -0.3)); g.lineWidth = Math.max(1.5, 0.004 * scale);
  for (let y = 0; y < h; y += 0.05 * scale) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + 0.01 * scale * Math.sin(x / (0.03 * scale) + y)); g.stroke(); }
  const step = 0.15 * scale;
  for (let j = -1; j * step < h + step; j++) {
    for (let i = -1; i * step < w + step; i++) {
      const x = i * step + (j % 2) * step * 0.5 + (rnd() - 0.5) * step * 0.2, y = j * step + (rnd() - 0.5) * step * 0.2;
      g.save(); g.translate(x, y);
      if ((i + j * 3 + seed) % 3 === 0) { g.rotate(rnd() * TAU); g.scale(0.05 * scale, 0.05 * scale); koi(g, { fill: hex(GOLD), spot: '#f4ead2', line: '#4a0a0e' }); }
      else { g.scale(0.034 * scale, 0.034 * scale); mum(g, { petal: '#f2e8d2', line: '#7a1016', center: hex(GOLD) }, rnd()); }
      g.restore();
    }
  }
}

function paintAloha(g, w, h, M, { RED, GOLD, L, k }) {
  alohaTile(g, w, h, { RED, GOLD, seed: 1, scale: M.ppmY });
  folds(g, 0, 0, w, h, { seed: 12, n: 24, alpha: 0.28, dark: '40,0,6' });
  // rayon sheen streaks
  let s = 13; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 14; i++) {
    const x = rnd() * w, ww = w * (0.01 + rnd() * 0.03);
    const gr = g.createLinearGradient(x - ww, 0, x + ww, 0);
    gr.addColorStop(0, 'rgba(255,220,200,0)'); gr.addColorStop(0.5, `rgba(255,220,200,${(0.05 + rnd() * 0.06).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,220,200,0)');
    g.fillStyle = gr; g.fillRect(x - ww, 0, ww * 2, h);
  }
}

function paintChest(A, { base, yS0, y1, L, k, SKIN, INK }) {
  const tables = new Map();
  const table = (y) => { const kk = Math.round(y * 2000); let t = tables.get(kk); if (!t) { t = arcTable(base, y, -Math.PI, Math.PI); tables.set(kk, t); } return t; };
  A.paint('base', (g, w, h) => {
    const Y = (y) => h * (1 - (y - yS0) / (y1 - yS0));
    const ppmY = h / (y1 - yS0);
    g.fillStyle = hex(SKIN); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 21, 3000, 0.04, false, 1.4);
    const X = (th, y) => table(y).uAt(th) * w;
    const at = (th, y, fn) => { g.save(); g.translate(X(th, y), Y(y)); g.scale(w / table(y).length, ppmY); fn(g); g.restore(); };
    // painted anatomy (the chest read pale and flat): soft form shadows in metres, warm in the creases
    const blob = (th, y, rx, ry, rgb, a) => at(th, y, (g) => {
      g.save(); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(-rx, -rx, 2 * rx, 2 * rx); g.restore();
    });
    const sh = '120,62,40', hi = '255,226,196';
    for (const sd of [-1, 1]) {
      blob(sd * 0.95, L.waistY + 0.05 * k, 0.07 * k, 0.16 * k, sh, 0.22); // flank turning away
      blob(sd * 0.42, L.pecY - 0.055 * k, 0.09 * k, 0.025 * k, sh, 0.3); // under-pec shadow
      blob(sd * 0.36, L.pecY + 0.02 * k, 0.07 * k, 0.045 * k, hi, 0.16); // pec plane catching light
      blob(sd * 0.5, L.clavY - 0.012 * k, 0.07 * k, 0.012 * k, sh, 0.22); // under the collarbone
      blob(sd * 0.75, L.armpitY - 0.01 * k, 0.04 * k, 0.05 * k, sh, 0.22); // armpit / lat edge
      for (let i = 0; i < 3; i++) { // abdominal blocks: light tops, shadowed seams
        const yy = L.pecY - 0.11 * k - i * 0.065 * k;
        blob(sd * 0.14, yy, 0.04 * k, 0.022 * k, hi, 0.12);
        blob(sd * 0.14, yy - 0.033 * k, 0.045 * k, 0.008 * k, sh, 0.2);
      }
      blob(sd * 0.42, L.hipY + 0.1 * k, 0.035 * k, 0.09 * k, sh, 0.2); // obliques -> iliac line
    }
    blob(0, L.pecY - 0.02 * k, 0.012 * k, 0.07 * k, sh, 0.25); // sternum groove
    blob(0, L.waistY - 0.02 * k, 0.008 * k, 0.13 * k, sh, 0.22); // linea alba
    // irezumi chest piece (his right side finished in colour, left side still outlines only — "intern")
    const ink = hex(INK);
    for (const sd of [-1, 1]) {
      const done = sd < 0;
      at(sd * 0.4, L.pecY - 0.015 * k, (g) => {
        g.save(); g.rotate(sd * -1.1); g.scale(0.1 * k * sd, 0.1 * k);
        if (done) koi(g, { fill: '#d2401e', spot: '#f0d2b0', line: ink });
        else { g.globalAlpha = 0.85; koi(g, { fill: 'rgba(0,0,0,0)', spot: 'rgba(0,0,0,0)', line: ink }); }
        g.restore();
      });
      // wind bars / waves around the pec
      g.strokeStyle = ink; g.lineWidth = Math.max(2, 0.004 * k * ppmY);
      for (let i = 0; i < 6; i++) {
        const yy = L.pecY - 0.08 * k - i * 0.02 * k;
        g.beginPath();
        for (let j = 0; j <= 20; j++) { const th = sd * (0.18 + 0.6 * j / 20); const y2 = yy + 0.008 * k * Math.sin(j * 0.9 + i); g.lineTo(X(th, y2), Y(y2)); }
        g.stroke();
        if (done) { g.fillStyle = 'rgba(28,36,51,0.5)'; for (let j = 0; j < 4; j++) { const th = sd * (0.25 + j * 0.15); g.beginPath(); g.arc(X(th, yy), Y(yy), 0.007 * k * ppmY, 0, TAU); g.fill(); } }
      }
    }
  });
}

function paintForearms(A, { SKIN, INK }) {
  for (const [name, seed] of [['misc', 31], ['extra', 32]]) {
    A.paint(name, (g, w, h) => {
      g.fillStyle = hex(SKIN); g.fillRect(0, 0, w, h);
      speckle(g, w, h, seed, 1500, 0.04, false, 1.2);
      // sleeve tattoo: waves + a peony, ending in a clean line ~0.25 above the wrist (v=0 is the wrist)
      const yEnd = h * 0.72;
      g.save(); g.beginPath(); g.rect(0, 0, w, yEnd); g.clip();
      g.strokeStyle = hex(INK); g.lineWidth = Math.max(2, w * 0.012);
      for (let i = 0; i < 9; i++) { const y = i * h * 0.08; g.beginPath(); for (let x = 0; x <= w; x += 6) g.lineTo(x, y + h * 0.025 * Math.sin(x / (w * 0.08) + i)); g.stroke(); }
      g.fillStyle = 'rgba(28,36,51,0.35)'; g.fillRect(0, 0, w, yEnd);
      for (const [px, py] of [[0.3, 0.35], [0.75, 0.5]]) {
        g.save(); g.translate(w * px, h * py); g.scale(w * 0.09, w * 0.09);
        mum(g, { petal: '#c8381e', line: hex(INK), center: '#e8a040' }, seed);
        g.restore();
      }
      g.restore();
      g.fillStyle = hex(INK); g.fillRect(0, yEnd - 2, w, 3);
    });
  }
}

function paintSlacks(A, { SLACKS, lBot, lTop, L, k }) {
  A.paint('legs', (g, w, h) => {
    g.fillStyle = hex(SLACKS); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 41, 4000, 0.04, false, 1.2);
    folds(g, 0, 0, w, h, { seed: 42, n: 20, alpha: 0.16, dark: '90,80,70' });
    const gr = g.createLinearGradient(w * 0.47, 0, w * 0.53, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(90,80,70,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(w * 0.47, 0, w * 0.06, h);
    g.strokeStyle = 'rgba(90,80,70,0.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.75, 0); g.lineTo(w * 0.75, h); g.stroke();
    // grubby knees + a soy-sauce splash (interns fetch lunch)
    const Y = (y) => h * (1 - (y - lBot) / (lTop - lBot));
    g.fillStyle = 'rgba(110,80,50,0.35)';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(w * (0.42 + i * 0.015), Y(L.kneeY + 0.12 * k) + i * 5, 3 + (i % 3), 0, TAU); g.fill(); }
  });
}

function paintBadge(A) {
  A.paint('badge', (g, w, h) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4141f'; g.fillRect(0, 0, w, h * 0.22);
    g.fillStyle = '#ffffff'; g.font = `900 ${Math.round(h * 0.15)}px ${BLOCK_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('INTERN', w / 2, h * 0.115);
    // photo box + name lines
    g.fillStyle = '#9aa4b0'; g.fillRect(w * 0.1, h * 0.3, w * 0.36, h * 0.4);
    g.fillStyle = '#e2c09c'; g.beginPath(); g.arc(w * 0.28, h * 0.45, w * 0.09, 0, TAU); g.fill();
    g.fillStyle = '#1a1a1a'; g.fillRect(w * 0.19, h * 0.36, w * 0.18, h * 0.05);
    g.fillStyle = '#222'; g.font = `700 ${Math.round(h * 0.1)}px ${CJK_SANS}`; g.textAlign = 'left';
    g.fillText('研修生', w * 0.52, h * 0.4);
    g.fillRect(w * 0.52, h * 0.55, w * 0.38, h * 0.03); g.fillRect(w * 0.52, h * 0.63, w * 0.3, h * 0.03);
    g.fillStyle = '#c4141f'; g.font = `900 ${Math.round(h * 0.09)}px ${BLOCK_FONT}`; g.textAlign = 'center';
    g.fillText('PROBATION', w / 2, h * 0.85);
  });
}
