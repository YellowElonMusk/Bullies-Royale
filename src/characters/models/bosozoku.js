// Ryuji "Yoroshiku" Kuroda — bōsōzoku leader (owned by the Character builder).
// Follows the user's design sheet (refs/user/bosozoku-sheet.jpg; local reference only): black satin sukajan worn
// open (cream sleeves with a red outer panel, black/cream striped rib collar, cuffs and hem, gold dragons on both
// chest panels; on the back gold 暴走族 over a plain red sun disc and gold waves — no rays, no flag), light grey tank
// top, thin chain necklace, black belt + silver buckle, a wallet chain looping off the right hip, very wide black
// pleated trousers breaking over chunky white trainers. Shaggy bleached-blond wolf cut with dark roots, black
// sunglasses pushed up on the head, hoop earrings, a plaster on the left cheek, a cigarette in the right corner of
// the mouth (ember = tiny emissive mesh, flickered in bullies.js update). Chin up, heavy-lidded bored stare.
import { smooth, gauss, lerp, clamp, TAU, grid, rigid, shell, curve, capR, sweep, splinePath, MeshBuilder } from './kit.js';
import { addHead, tuckUnderHead } from './assemble.js';
import { arcTable } from './body.js';
import { blobCap, refToRig, dir, spike, sdEllipsoid, sminH } from './hair.js';
import { rayHit, HEAD_HERO } from './head.js';
import { paintEye, paintFaceBase, hex, shade, speckle, CJK_SERIF } from './textures.js';
import { varsityJacket, chunkySneaker, stripes, dragon, sunOverWaves, folds, dirt } from './garments.js';

export const LAYOUT_BZ = {
  torso: [0, 0, 1, 0.5], // jacket body (black satin, dragons, back emblem)
  base: [0, 0.5, 0.5, 0.75], // tank top + trousers top
  armL: [0.5, 0.5, 0.75, 0.75], // cream sleeves
  armR: [0.75, 0.5, 1, 0.75],
  face: [0, 0.75, 0.25, 1],
  legs: [0.25, 0.75, 0.5, 1], // trouser legs
  eye: [0.5, 0.75, 0.625, 0.875],
  misc: [0.625, 0.75, 0.75, 0.875],
  badge: [0.5, 0.875, 0.625, 1],
  extra: [0.625, 0.875, 0.75, 1],
  spare: [0.75, 0.75, 0.875, 1],
  white: [0.875, 0.75, 1, 1],
};

export function buildBosozoku(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const BLACK = col.primary, CREAM = col.secondary, GOLD = col.accent;
  const SKIN = 0xd6a07a; // sun-tanned (sheet), a touch darker than the roster swatch
  const RED = 0x8e1820; // sleeve panel / sun disc
  const TANK = 0xbab8b2; // washed cool light-grey tank top
  const TROUSER = 0x0f0e11;
  const cY = L.clavY;

  // ------------------------------------------------------------------ base torso: trousers top (cloth) + tank top; skin above the neckline
  const y0 = L.crotchY - 0.03 * k, yN = cY + 0.025 * k, y1 = cY + 0.07 * k;
  const base = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.15], [L.crotchY + 0.03 * k, 0.19], [L.hipY, 0.205], [L.hipY + 0.09 * k, 0.19], [L.waistY, 0.158],
      [L.pecY - 0.1 * k, 0.164], [L.pecY, 0.178], [L.armpitY, 0.184], [cY - 0.05 * k, 0.194], [cY, 0.184], [cY + 0.03 * k, 0.14], [cY + 0.055 * k, 0.085], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.1], [L.crotchY + 0.03 * k, 0.125], [L.hipY, 0.135], [L.hipY + 0.09 * k, 0.118], [L.waistY, 0.098],
      [L.pecY - 0.1 * k, 0.104], [L.pecY, 0.116], [L.armpitY, 0.11], [cY - 0.05 * k, 0.1], [cY, 0.092], [cY + 0.03 * k, 0.082], [cY + 0.055 * k, 0.07], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.012], [L.waistY, 0.002], [L.pecY, 0.014], [cY, -0.008], [y1, -0.018]],
    n: [[y0, 2.2], [L.waistY, 2.2], [L.pecY, 2.3], [cY, 2.5], [y1, 2.3]],
  }, { pec: 0.008, glute: 0.012, blade: 0.005, lat: 0.004 });
  const tW = body.torsoWeights({ armBlend: 0.3, shoulderBlend: 0.7 });
  const lower = body.torsoSurface(base, { y0, y1: yN, rows: Math.round(36 * C.lod), cols: Math.round(44 * C.lod), capBottom: true, arcU: true });
  const ytB = (y) => (y - y0) / (yN - y0);
  B.cloth.add(lower, { uv: (u, y) => A.uv('base', u, ytB(y)), weights: tW, detail: 3 });
  const chest = body.torsoSurface(base, { y0: yN - 0.03 * k, y1, rows: 10, cols: Math.round(44 * C.lod), capTop: true, inflate: -0.002 * k });
  B.skin.add(chest, { color: SKIN, weights: tW, detail: 6 });

  // ------------------------------------------------------------------ sukajan: black satin body, cream sleeves, striped ribs, gold dragons
  const armR = body.armRadius({ delt: 0.07, bicep: 0.054, elbow: 0.041, fore: 0.049, wrist: 0.031, bicepPeak: 0.01, tricepPeak: 0.01, foreBulge: 0.008 });
  const J = varsityJacket(C, {
    keys: {
      a: [[L.hipY, 0.206], [L.hipY + 0.1 * k, 0.212], [L.waistY, 0.216], [L.pecY - 0.1 * k, 0.224], [L.pecY, 0.234], [L.armpitY, 0.248], [cY - 0.04 * k, 0.264],
        [cY, 0.258], [cY + 0.03 * k, 0.214], [cY + 0.055 * k, 0.138], [cY + 0.075 * k, 0.086]],
      b: [[L.hipY, 0.15], [L.hipY + 0.1 * k, 0.146], [L.waistY, 0.142], [L.pecY - 0.1 * k, 0.142], [L.pecY, 0.146], [L.armpitY, 0.142], [cY - 0.04 * k, 0.132],
        [cY, 0.122], [cY + 0.03 * k, 0.106], [cY + 0.055 * k, 0.09], [cY + 0.075 * k, 0.08]],
      zc: [[L.hipY, -0.006], [L.waistY, 0.006], [L.pecY, 0.014], [cY, -0.008], [cY + 0.075 * k, -0.02]],
      n: [[L.hipY, 2.4], [L.pecY, 2.5], [cY, 2.9], [cY + 0.075 * k, 2.2]],
    },
    feat: { blade: 0.005, groove: 0 },
    yHem0: L.hipY + 0.04 * k, yHem1: L.hipY + 0.1 * k, yTop: cY + 0.075 * k, yLapel: L.pecY + 0.045 * k,
    edgeX: [[L.hipY, 0.084], [L.waistY, 0.08], [L.pecY, 0.074], [cY, 0.062]],
    lapel: [[L.pecY + 0.04 * k, 0], [L.pecY + 0.1 * k, 0.14], [cY, 0.36], [cY + 0.075 * k, 0.6]],
    bodyFamily: 'satin', region: 'torso', bodyDetail: 3,
    lining: (p, u, v) => (Math.sin(u * 240) * Math.sin(v * 100) > 0.6 ? 0x3c0a10 : 0x5a1018), // quilted red lining
    rib: {
      hem: stripes(BLACK, [[0.4, 0.52, CREAM], [0.64, 0.76, CREAM]]),
      collar: stripes(BLACK, [[0.16, 0.3, CREAM], [0.44, 0.58, CREAM], [0.72, 0.86, CREAM]]),
      cuff: stripes(BLACK, [[0.36, 0.48, CREAM], [0.6, 0.72, CREAM]]),
    },
    collarH: 0.04 * k, collarEdgeH: 0.028,
    snaps: { n: 5, color: 0xc9a85e, inset: 0.06 },
    sleeve: { family: 'leather', regionL: 'armL', regionR: 'armR', armR, fit: 0.95, ease: 0.03, bunch: 0.016, top: 0.028, cap: 0.07, cuffLen: 0.07, detail: 4, dx: -0.004 },
    skin: SKIN,
    hand: { scale: 1.1, curl: 0.82 },
  });

  // ------------------------------------------------------------------ belt (black leather) + silver buckle
  const yB0 = L.hipY + 0.07 * k, yB1 = L.hipY + 0.105 * k;
  const belt = body.torsoSurface(base, { y0: yB0, y1: yB1, rows: 3, cols: Math.round(44 * C.lod), inflate: 0.006 * k, arcU: true, density: () => 1 });
  const bS = shell(belt, 0.004 * k, { rimV0: true, rimV1: true, rimU: false });
  B.leather.add(bS.outer, { color: 0x121114, weights: tW, detail: 6 });
  {
    const fz = base(0, (yB0 + yB1) / 2, 0.011 * k);
    const fw = 0.05 * k, fh = yB1 - yB0 + 0.008 * k, bar = 0.008 * k;
    // open rectangular frame: 4 bars
    const barS = (x0, y0b, x1, y1b) => shell(grid(1, 1, (u, v) => [fz[0] + lerp(x0, x1, u), lerp(y0b, y1b, v), fz[2] + 0.002 * k], { orient: [0, 0, 1] }), 0.004 * k);
    const yc = (yB0 + yB1) / 2;
    for (const s of [barS(-fw / 2, yc - fh / 2, fw / 2, yc - fh / 2 + bar), barS(-fw / 2, yc + fh / 2 - bar, fw / 2, yc + fh / 2),
      barS(-fw / 2, yc - fh / 2, -fw / 2 + bar, yc + fh / 2), barS(fw / 2 - bar, yc - fh / 2, fw / 2, yc + fh / 2)]) {
      B.metal.add(s.outer, { color: 0xb8bac0, weights: tW }); B.metal.add(s.inner, { color: 0x6a6c72, weights: tW });
    }
  }

  // ------------------------------------------------------------------ very wide pleated trousers breaking over chunky trainers
  const bTop = L.hipY + 0.08 * k, bBot = L.ankleY - 0.05 * k;
  const yBlend = L.ankleY + 0.2 * k;
  const legCX = L.hipX + 0.03 * k;
  const bR = curve([[bBot, 0.118], [L.ankleY + 0.1 * k, 0.122], [L.kneeY - 0.15 * k, 0.128], [L.kneeY, 0.13], [L.kneeY + 0.2 * k, 0.134], [L.hipY - 0.06 * k, 0.138], [L.hipY + 0.06 * k, 0.13]]);
  const legRad = (y, th) => {
    let r = bR(y);
    r *= 1 - 0.12 * Math.max(0, -Math.sin(th)) * smooth(L.kneeY - 0.2 * k, L.hipY, y); // inner leg drapes in
    r += 0.006 * Math.exp(-((th / 0.1) ** 2)) * smooth(bBot + 0.1 * k, L.kneeY, y); // pressed front crease
    r += 0.005 * Math.sin(th * 9 + 0.6) * smooth(L.hipY - 0.2 * k, L.hipY, y) * Math.max(0, Math.cos(th)); // front pleats
    // heavy drape: long tube folds hanging from the seat and the knee, their phase drifting slowly down the leg,
    // growing toward the hem where the cloth piles up (the sheet's trousers hang in deep vertical folds)
    const lower = smooth(L.kneeY + 0.1 * k, bBot + 0.1 * k, y);
    r += (0.004 + 0.011 * lower) * Math.sin(th * 5 + 0.6 + 0.9 * Math.sin(y * 7 / k + th));
    r += 0.005 * lower * Math.sin(th * 9 + 2.0 + y * 11 / k);
    // the break: horizontal stacking folds over the trainer, and the leg widening as it pools
    const brk = smooth(L.ankleY + 0.26 * k, L.ankleY + 0.04 * k, y);
    r += brk * (0.012 + 0.008 * Math.sin((y - bBot) * 70 / k + th * 2.5));
    return r;
  };
  // the hem rests on the trainer: front edge lifted over the instep, back edge nearly on the ground
  const shoeTop = (dz) => (dz > -0.03 * k ? lerp(0.118 * k, 0.088 * k, smooth(0.0, 0.12 * k, dz)) : lerp(0.035 * k, 0.118 * k, smooth(-0.11 * k, -0.03 * k, dz)));
  const lBot = bBot, lTop = bTop;
  for (const sd of [1, -1]) {
    const lW = body.legWeights(sd, { hipBlend: 0.5 });
    const leg = body.limb(sd, {
      cx: legCX, topY: bTop, botY: bBot, rows: Math.round(40 * C.lod), cols: Math.round(30 * C.lod), capTop: 0.09 * k,
      radius: legRad, density: (y) => 1 + 1.4 * gauss(y, L.ankleY, 0.12 * k),
    });
    for (let i = 0; i < leg.n; i++) {
      const y = leg.pos[i * 3 + 1];
      if (y >= yBlend) continue;
      const dz = leg.pos[i * 3 + 2];
      const f = (y - bBot) / (yBlend - bBot);
      const hb = Math.max(bBot, shoeTop(dz));
      leg.pos[i * 3 + 1] = lerp(hb, yBlend, f) + 0.01 * k * Math.sin(f * 16 + dz * 60) * (1 - f);
    }
    const ps = shell(leg, 0.005 * k, { rimV0: true, rimV1: false, rimU: false, innerRows: [0, 5] }); // lining only at the hem
    B.cloth.add(ps.outer, { uv: (u, y) => A.uv('legs', u, clamp((y - lBot) / (lTop - lBot), 0, 1)), weights: lW, detail: 3 });
    B.cloth.add(ps.inner, { color: 0x0e0d10, weights: lW });
    chunkySneaker(C, sd, {
      len: 0.31, width: 0.061, height: 0.072, collar: 0.12, heel: 0.072, sole: 0.04,
      upper: (p, u, v) => {
        if (v > 0.8 && p[1] < 0.075 * k) return 0xe2ded6; // toe cap
        if (v < 0.22 && p[1] < 0.1 * k) return 0xd8d4cc; // heel counter
        if (Math.abs(Math.cos((u - 0.5) * TAU)) < 0.3 && v > 0.3 && v < 0.75) return 0xd2cec6; // side overlay
        return 0xf1eee8;
      },
      colors: { sole: 0xefebe3, outsole: 0x96918a, lace: 0xf4f2ee },
    });
  }

  // ------------------------------------------------------------------ wallet chain: right front belt loop -> loop at mid-thigh -> back pocket
  {
    const sd = -1;
    const onLeg = (th, y, off) => { const r = legRad(y, th) + off; return [sd * (legCX + Math.sin(th) * r), y, Math.cos(th) * r]; };
    const p0 = base(-0.95, yB0 - 0.006 * k, 0.012 * k);
    const pts = [p0, onLeg(0.85, L.hipY - 0.1 * k, 0.012 * k), onLeg(1.25, L.hipY - 0.24 * k, 0.014 * k), onLeg(1.7, L.hipY - 0.27 * k, 0.014 * k),
      onLeg(2.3, L.hipY - 0.17 * k, 0.012 * k), onLeg(2.72, L.hipY - 0.045 * k, 0.012 * k)];
    const path = splinePath(pts);
    const N = 24, lnk = 0.024 * k, wid = 0.014 * k, wire = 0.0032 * k;
    const lW = body.legWeights(sd, { hipBlend: 0.75 });
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const P = path(t), pa = path(t - 0.01), pb = path(t + 0.01);
      let T = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]; const tl = Math.hypot(T[0], T[1], T[2]) || 1; T = [T[0] / tl, T[1] / tl, T[2] / tl];
      // link frame: T along the chain, S across (alternating flat / edge-on links)
      const out = [P[0] - sd * legCX, 0, P[2]];
      const ol = Math.hypot(out[0], out[2]) || 1;
      let S = i % 2 ? [out[0] / ol, 0, out[2] / ol] : null;
      const n0 = [out[0] / ol, 0, out[2] / ol];
      if (!S) S = [T[1] * n0[2] - T[2] * n0[1], T[2] * n0[0] - T[0] * n0[2], T[0] * n0[1] - T[1] * n0[0]];
      const sl = Math.hypot(S[0], S[1], S[2]) || 1; S = [S[0] / sl, S[1] / sl, S[2] / sl];
      const W = [T[1] * S[2] - T[2] * S[1], T[2] * S[0] - T[0] * S[2], T[0] * S[1] - T[1] * S[0]];
      const ring = grid(4, 8, (u, v) => {
        const a = u * TAU, b = v * TAU;
        const rx = lnk * 0.5, ry = wid * 0.5;
        const cx = Math.cos(a) * (rx + Math.cos(b) * wire), cy = Math.sin(a) * (ry + Math.cos(b) * wire), cz = Math.sin(b) * wire;
        return [P[0] + T[0] * cx + S[0] * cy + W[0] * cz, P[1] + T[1] * cx + S[1] * cy + W[1] * cz, P[2] + T[2] * cx + S[2] * cy + W[2] * cz];
      }, { wrapU: true });
      B.metal.add(ring, { color: 0xc4c6cc, weights: lW });
    }
    // the wallet the chain runs to: top edge showing out of the right back pocket
    const wc = onLeg(2.78, L.hipY - 0.07 * k, 0.004 * k);
    const nrmX = sd * Math.sin(2.78), nrmZ = Math.cos(2.78);
    const wal = grid(2, 4, (u, v) => [wc[0] + nrmZ * (u - 0.5) * 0.085 * k, wc[1] + (v - 0.5) * 0.05 * k, wc[2] - nrmX * (u - 0.5) * 0.085 * k], { orient: [nrmX, 0, nrmZ] });
    const ws = shell(wal, 0.012 * k);
    B.leather.add(ws.outer, { color: 0x1b1512, weights: lW }); B.leather.add(ws.inner, { color: 0x120e0c, weights: lW });
  }

  // ------------------------------------------------------------------ neck + thin chain necklace
  const neckS = body.neckSurface({ r0: 0.066, r1: 0.058, rTop: 0.054, rows: 16, cols: 28 });
  B.skin.add(neckS, { color: SKIN, weights: body.neckWeights(), detail: 6 });
  {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = -Math.PI + (TAU * i) / 40; // 0 = front
      const f = (1 + Math.cos(a)) / 2;
      const y = lerp(cY + 0.05 * k, cY - 0.05 * k, f * f);
      pts.push(base(a, y, 0.004 * k));
    }
    const necklace = sweep(40, 5, splinePath(pts), () => [0.0016 * k, 0.0016 * k], { up0: [0, 1, 0] });
    B.metal.add(necklace, { color: 0xd6bc84, weights: tW });
  }

  // ------------------------------------------------------------------ head: lean, sharp cheekbones, heavy-lidded, chin up
  const info = addHead(C, {
    head: {
      ...HEAD_HERO,
      scale: 1.04, chinUp: 0.13,
      // slimmer neck stub, raked back against the chin-up tilt: the default one poked out of his thin neck under the
      // chin as a small dark tab
      neck: [0, -0.01, -0.022, 0, -0.1, -0.036, 0.036],

      eye: { ...HEAD_HERO.eye, tilt: 0.09 },
      browShape: { inner: [0.011, 0.0735], mid: [0.034, 0.078], outer: [0.057, 0.0765], thick: 0.0042, depth: 0.0028, taper: 0.55 },
      mouth: { ...HEAD_HERO.mouth, w: 0.046 },
      colors: { skin: SKIN, lip: 0xa0625a, brow: 0x4a3420, lid: 0xc99572 },
    },
    expr: {
      // bored-dangerous: heavy upper lids, brows low, right side of the mouth pulled by the cigarette
      neutral: { lidU: 0.66, lidL: 0.42, browInL: -0.45, browInR: -0.45, sneerR: 0.35, smileR: 0.1, smileL: -0.1 },
      smug: { smileR: 0.85, smileL: 0.05, sneerR: 0.5, lidU: 0.68, lidL: 0.44, browOutL: 0.5, browInR: -0.5, cheekR: 0.5 },
    },
  });
  tuckUnderHead(info, neckS);
  const W = rigid('head');
  const hairSDF = buildBzHair(C, info);
  const onHair = (d, off) => { const c0 = info.C; const t = rayHit(hairSDF, c0[0], c0[1], c0[2], d[0], d[1], d[2], -off, 0.42); return [c0[0] + d[0] * t, c0[1] + d[1] * t, c0[2] + d[2] * t]; };

  // ------------------------------------------------------------------ sunglasses pushed up on the hair
  {
    const FRAME = 0x111114;
    const lens = (sd) => {
      const phi = sd * 0.37, lat = 0.9;
      const d = dir(phi, lat);
      const P = onHair(d, 0.0);
      // lens plane: X across the face (horizontal); pushed up onto the front of the hair, the lenses face
      // forward-up (~55 deg) like the sheet, so from ringside they read as two dark lenses, not a thin black line
      let n = [d[0] * 0.5, 0.78, 0.62]; const nl = Math.hypot(...n); n = n.map((c) => c / nl);
      let X = [Math.cos(phi), 0, -Math.sin(phi)]; // +X across; pt() mirrors x by sd (outer edge = th 0 on both)
      const xd = X[0] * n[0] + X[2] * n[2]; X = [X[0] - n[0] * xd, X[1] - n[1] * xd, X[2] - n[2] * xd]; const xl = Math.hypot(...X); X = X.map((c) => c / xl);
      const Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]];
      const a = 0.03, b = 0.021;
      const C2 = [P[0] + n[0] * 0.009, P[1] + n[1] * 0.009, P[2] + n[2] * 0.009]; // resting on the fringe roots
      const pt = (th, s, lift = 0) => {
        const c = Math.cos(th), sn = Math.sin(th);
        const r = 1 / Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(sn), 4), 0.25); // superellipse
        const x = c * r * a * s * sd, y = sn * r * b * s * (sn < 0 ? 0.88 : 1);
        const curv = -0.1 * (x * x) / a; // slight wrap
        return [C2[0] + X[0] * x + Y[0] * y + n[0] * (lift + curv), C2[1] + X[1] * x + Y[1] * y + n[1] * (lift + curv), C2[2] + X[2] * x + Y[2] * y + n[2] * (lift + curv)];
      };
      const disk = grid(3, 24, (u, v) => pt(u * TAU, Math.max(0.001, v), 0.0), { wrapU: true });
      const dk = shell(disk, 0.0015);
      B.glass.add(refToRig(info, dk.outer), { color: 0x16171c, weights: W }); B.glass.add(refToRig(info, dk.inner), { color: 0x0c0c10, weights: W });
      const rimPts = []; for (let i = 0; i <= 32; i++) rimPts.push(pt((i / 32) * TAU, 1, 0.0));
      B.metal.add(refToRig(info, sweep(32, 5, splinePath(rimPts), () => [0.0028, 0.0034], { up0: n })), { color: FRAME, weights: W });
      return { inner: pt(Math.PI, 1, 0.0), outer: pt(0, 1, 0.0), d: n };
    };
    const lL = lens(1), lR = lens(-1);
    const mid = [(lL.inner[0] + lR.inner[0]) / 2, (lL.inner[1] + lR.inner[1]) / 2 + 0.004, (lL.inner[2] + lR.inner[2]) / 2 + 0.002];
    B.metal.add(refToRig(info, sweep(8, 5, splinePath([lL.inner, mid, lR.inner]), () => [0.0024, 0.003], { up0: lL.d })), { color: FRAME, weights: W });
    for (const [sd, l] of [[1, lL], [-1, lR]]) {
      const tp = [l.outer];
      // arms run back along the sides and tuck into the hair above the ears
      for (let i = 1; i <= 5; i++) { const f = i / 5; tp.push(onHair(dir(sd * lerp(0.82, 1.8, f), lerp(0.84, 0.56, f)), lerp(0.004, -0.008, Math.sqrt(f)))); }
      B.metal.add(refToRig(info, sweep(14, 5, splinePath(tp), () => [0.002, 0.0035], { up0: [0, 1, 0] })), { color: FRAME, weights: W });
    }
  }

  // ------------------------------------------------------------------ hoop earrings
  for (const sd of [1, -1]) {
    const c = [sd * 0.083, 0.012, -0.006], R = sd > 0 ? 0.0095 : 0.0075, wr = 0.0012;
    const ax = [Math.sin(0.9) * sd, 0, Math.cos(0.9)]; // hoop plane: up + this horizontal axis
    const hoop = grid(6, 18, (u, v) => {
      const a = u * TAU, b = v * TAU;
      const rr = R + Math.cos(b) * wr;
      const n = [ax[2] * sd, 0, -ax[0] * sd];
      return [c[0] + ax[0] * Math.cos(a) * rr + n[0] * Math.sin(b) * wr, c[1] - R + Math.sin(a) * rr, c[2] + ax[2] * Math.cos(a) * rr + n[2] * Math.sin(b) * wr];
    }, { wrapU: true });
    B.metal.add(refToRig(info, hoop), { color: 0xd8d8de, weights: W });
  }

  // ------------------------------------------------------------------ cigarette in the right corner of the mouth (+ ember, emissive)
  const glow = new MeshBuilder(`${meta.id}-glow`, []);
  {
    const m = info.h.mouth;
    const corner = [-(m.w / 2) * 0.82, m.y + 0.001, 0];
    const cc = info.C;
    const dd = [corner[0] - cc[0], corner[1] - cc[1], 0.1 - cc[2]]; const dl = Math.hypot(...dd);
    const t0 = info.rayHit(cc, [dd[0] / dl, dd[1] / dl, dd[2] / dl], 0, 0.3);
    const P0 = [cc[0] + (dd[0] / dl) * t0, cc[1] + (dd[1] / dl) * t0, cc[2] + (dd[2] / dl) * t0];
    let D = [-0.26, -0.34, 0.9]; const Dl = Math.hypot(...D); D = D.map((c) => c / Dl);
    const len = 0.068, r = 0.0042;
    const a = [P0[0] - D[0] * 0.006, P0[1] - D[1] * 0.006, P0[2] - D[2] * 0.006];
    const at = (s) => [a[0] + D[0] * s, a[1] + D[1] * s, a[2] + D[2] * s];
    const cig = sweep(10, 8, splinePath([at(0), at(len * 0.5), at(len)]), (u, v) => [r * capR(v, 1, 0.0, 0.03), r * capR(v, 1, 0.0, 0.03)], { up0: [0, 1, 0] });
    B.cloth.add(refToRig(info, cig), {
      color: (p, u, v) => (v < 0.3 ? 0xc98a4e : v > 0.94 ? 0x5e5a56 : 0xf2efe8),
      weights: W, detail: 20,
    });
    const tip = at(len + 0.0008);
    const ember = grid(5, 10, (u, v) => {
      const th = u * TAU, ph = v * Math.PI;
      const rr = r * 0.92;
      // a small dome sitting on the end of the cigarette
      const ex = Math.cos(th) * Math.sin(ph) * rr, ey = Math.sin(th) * Math.sin(ph) * rr, ez = Math.cos(ph) * rr * 0.45;
      const side = [0, 1, 0], X = [D[1] * side[2] - D[2] * side[1], D[2] * side[0] - D[0] * side[2], D[0] * side[1] - D[1] * side[0]];
      const xl = Math.hypot(...X); const Xn = X.map((c) => c / xl);
      const Yn = [D[1] * Xn[2] - D[2] * Xn[1], D[2] * Xn[0] - D[0] * Xn[2], D[0] * Xn[1] - D[1] * Xn[0]];
      return [tip[0] + Xn[0] * ex + Yn[0] * ey + D[0] * ez, tip[1] + Xn[1] * ex + Yn[1] * ey + D[1] * ez, tip[2] + Xn[2] * ex + Yn[2] * ey + D[2] * ez];
    }, { wrapU: true });
    glow.add(refToRig(info, ember), { color: (p, u, v) => (v < 0.5 ? 0xffb050 : 0xff4a10), weights: W });
  }

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x3b2a1c, irisFrac: 0.56, pupil: 0.42, seed: 9 });
  paintFaceBase(A, { extra: (g, w, h, uvAt) => paintBzFace(g, w, h, uvAt) });
  paintBase(A, { base, y0, yN, L, k, TANK, TROUSER, SKIN, yB0, yB1 });
  J.paintBody((g, w, h, M) => paintSukajan(g, w, h, M, { BLACK, GOLD, RED, CREAM, L, k }));
  paintSleeves(A, { CREAM, RED, BLACK, k, sTop: J.sTop, sBot: J.sBot });
  paintTrousers(A, { TROUSER, lBot, lTop, L, k });

  return { info, defaultExpr: 'neutral', glow, materialOpts: { hairGloss: 0.03, hairDetail: 'strand', hairSheen: 0xe6c88a, clothSheen: 0.35 } };
}
buildBosozoku.layout = LAYOUT_BZ;

/* ------------------------------------------------------------------ hair: shaggy bleached wolf cut, dark roots */
function buildBzHair(C, info) {
  const { B } = C;
  const W = rigid('head');
  // sheet: bleached blond, spiky and textured all over (not a smooth helmet), dark roots showing through
  const ROOT = 0x2e2015, BASE = 0x7c5a30, MID = 0xb98c4a, TIP = 0xdcba78; // honey/golden bleach (sheet), not platinum
  const HL = [[0, 0.76], [0.4, 0.8], [0.8, 0.66], [1.1, 0.4], [1.3, 0.08], [1.45, -0.2], [1.62, -0.26], [1.8, -0.12], [2.15, -0.3], [2.5, -0.62], [2.85, -0.82], [Math.PI, -0.88]];
  const mass = (x, y, z) => sminH(sdEllipsoid(0, 0.122, -0.012, 0.094, 0.078, 0.106, 0.12)(x, y, z), sdEllipsoid(0, 0.06, -0.05, 0.09, 0.07, 0.08)(x, y, z), 0.03);
  const baseOff = 0.011, kBlend = 0.035;
  const hairSDF = (x, y, z) => sminH(info.sdf(x, y, z) - baseOff, mass(x, y, z), kBlend);
  const rng = C.ctx.layout.makeRng(307);
  const angOf = (d) => [Math.atan2(d[0], d[2]), Math.asin(clamp(d[1], -1, 1))];
  // chunky tufts in the cap itself (low frequency: the old fine ridge aliased into a herringbone)
  const tuft = (phi, lat) => 0.0045 * Math.sin(phi * 8 + lat * 6 + 0.7) + 0.0028 * Math.sin(phi * 13 - lat * 9 + 2.1);
  const cap = blobCap(info, {
    hairline: HL, feather: 0.05, base: baseOff, k: kBlend, blob: mass,
    ridge: (d) => { const [phi, lat] = angOf(d); return tuft(phi, lat) * smooth(-0.7, 0.2, lat); },
    rows: Math.round(34 * C.lod), cols: Math.round(64 * C.lod),
  });
  const C0 = info.C;
  const angP = (p) => { const q = info.toRef(p); return [Math.atan2(q[0] - C0[0], q[2] - C0[2]), Math.atan2(q[1] - C0[1], Math.hypot(q[0] - C0[0], q[2] - C0[2]))]; };
  // cap: dark roots along the parting / crown and in the tuft valleys, bleached ends elsewhere
  const capCol = (p) => {
    const [lo, la] = angP(p);
    const val = 0.5 + 0.5 * Math.sin(lo * 8 + la * 6 + 0.7);
    const part = Math.exp(-Math.pow((lo - 0.12) / 0.08, 2)) * smooth(0.8, 1.2, la) + smooth(1.25, 1.5, la);
    const streak = 0.5 + 0.5 * Math.sin(lo * 21 + la * 7);
    let c = mixHex(BASE, MID, 0.25 + 0.6 * val);
    c = mixHex(c, TIP, 0.35 * streak * val);
    return mixHex(c, ROOT, Math.min(0.85, 0.75 * part + 0.55 * Math.pow(1 - val, 1.5)));
  };
  B.hair.add(refToRig(info, cap), { color: capCol, weights: W, detail: 14 });
  const sCol = (p, u, v) => (v < 0.22 ? mixHex(ROOT, BASE, v / 0.22) : mixHex(MID, TIP, smooth(0.25, 0.95, v) * 0.75));
  const add = (phi, lat, o) => B.hair.add(refToRig(info, spike(info, phi, lat, { rootOff: 0.002, rows: 7, cols: 5, ...o })), { color: sCol, weights: W, detail: 14 });
  // fringe: messy strands falling to the brows, parted slightly off-centre
  for (let i = 0; i < 10; i++) {
    const phi = lerp(-0.66, 0.66, i / 9) + (rng() - 0.5) * 0.08;
    add(phi, 0.9 + rng() * 0.12, { len: 0.08 + rng() * 0.025, w: 0.024 + rng() * 0.006, t: 0.0045, heading: [0.12, -0.8, 0.5, Math.sign(phi) * 0.1], bend: [Math.sign(phi) * 0.2, -1, 0.05], bendAmt: 0.3 });
  }
  // sides: layered locks falling over the ears, ends flicking out a little
  for (const sd of [1, -1]) {
    for (let i = 0; i < 9; i++) {
      const phi = sd * lerp(0.95, 2.25, i / 8 + (rng() - 0.5) * 0.05), lat = lerp(0.75, 0.3, (i % 3) / 2) + (rng() - 0.5) * 0.08;
      add(phi, lat, { len: 0.075 + rng() * 0.03, w: 0.028 + rng() * 0.008, t: 0.005, heading: [0.35, -1, -0.05, sd * 0.06], bend: [sd * 0.45, -0.3, -0.05], bendAmt: 0.3 });
    }
  }
  // back: long layered nape (wolf-cut tail), flicking out at the ends
  // (two staggered rows, uneven lengths and widths: one even row of equal points read as a fringe of teeth)
  for (let i = 0; i < 15; i++) {
    const row = i % 3, phi = Math.PI + lerp(-0.95, 0.95, i / 14) + (rng() - 0.5) * 0.1, lat = [0.5, 0.28, 0.08][row] + (rng() - 0.5) * 0.12;
    add(phi, lat, { len: [0.07, 0.09, 0.105][row] + rng() * 0.04, w: 0.024 + rng() * 0.012, t: 0.005, rows: 6, heading: [0.3, -1, -0.12, 0], bend: [Math.sin(phi) * 0.35, -0.15, -0.65], bendAmt: 0.3 + rng() * 0.15 });
  }
  // spikes all over the top, crown and back: stiff tufts standing out of the mass and swept back, so the outline
  // is broken everywhere (kept clear of the sunglasses resting on the front of the hair)
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0, n = 0; i < 90 && n < 44; i++) {
    const z = 1 - (i + 0.5) / 90; // hemisphere: up the cap
    const lat = Math.asin(z) * 1.05 + (rng() - 0.5) * 0.08;
    const phi = ((i * golden) % TAU) - Math.PI;
    if (lat < 0.25) continue;
    if (Math.abs(phi) < 0.8 && lat > 0.75 && lat < 1.2) continue; // sunglasses
    if (Math.abs(phi) < 0.75 && lat < 0.95) continue; // fringe zone
    n++;
    // layered shingles: rooted on the hair mass (not the scalp under it), lying along it — down toward the nape and
    // the ears, straight back over the top — with only the tips flicking out. Tufts standing off the scalp normal
    // read as a crown of spikes on a bald dome from behind.
    const d0 = dir(phi, lat);
    const tDown = [Math.sin(lat) * Math.sin(phi), -Math.cos(lat), Math.sin(lat) * Math.cos(phi)];
    const top = smooth(1.1, 1.45, lat);
    let fl = [lerp(tDown[0], 0, top), lerp(tDown[1], -0.25, top), lerp(tDown[2], -1, top)];
    const fll = Math.hypot(fl[0], fl[1], fl[2]) || 1; fl = fl.map((c) => c / fll);
    const tH = rayHit(hairSDF, C0[0], C0[1], C0[2], d0[0], d0[1], d0[2], 0, 0.42), tS = info.rayHit(C0, d0, 0);
    const rootOff = Math.max(0.002, tH - tS - 0.006);
    add(phi, lat, { len: 0.05 + rng() * 0.03, w: 0.026 + rng() * 0.008, t: 0.0042, rootOff, heading: [0.32, fl[1] * 0.95, fl[2] * 0.95, fl[0] * 0.95], bend: [d0[0], d0[1] * 0.6, d0[2]], bendAmt: 0.28 + rng() * 0.2, rows: 5, cols: 4 });
  }
  return hairSDF;
}

/* ------------------------------------------------------------------ painters */
function mixHex(a, b, t) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const A = Array.isArray(a) ? a : [lin(((a >> 16) & 255) / 255), lin(((a >> 8) & 255) / 255), lin((a & 255) / 255)];
  const B = Array.isArray(b) ? b : [lin(((b >> 16) & 255) / 255), lin(((b >> 8) & 255) / 255), lin((b & 255) / 255)];
  return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
}

function paintBzFace(g, w, h, uvAt) {
  const fs = w / 256;
  // plaster on the left cheek (his left = +x)
  const [px, py] = uvAt(0.05, 0.04, 0.08);
  g.save(); g.translate(px, py); g.rotate(-0.35);
  const pw = 15 * fs, ph = 7 * fs;
  g.fillStyle = 'rgba(60,30,20,0.25)'; g.beginPath(); g.roundRect ? g.roundRect(-pw / 2 + 1, -ph / 2 + 1, pw, ph, ph * 0.35) : g.rect(-pw / 2, -ph / 2, pw, ph); g.fill();
  g.fillStyle = '#e8c9a4'; g.beginPath(); g.roundRect ? g.roundRect(-pw / 2, -ph / 2, pw, ph, ph * 0.35) : g.rect(-pw / 2, -ph / 2, pw, ph); g.fill();
  g.fillStyle = '#f2dcc0'; g.fillRect(-pw * 0.2, -ph * 0.32, pw * 0.4, ph * 0.64);
  g.fillStyle = 'rgba(150,110,80,0.5)';
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { g.beginPath(); g.arc(-pw * 0.42 + i * pw * 0.05 + (i > 2 ? pw * 0.58 : 0), -ph * 0.15 + j * ph * 0.3, 0.5 * fs, 0, TAU); g.fill(); }
  g.restore();
  // faint graze on the chin + under-eye tiredness
  let s = 29; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const sd of [1, -1]) {
    const [ex, ey] = uvAt(sd * 0.033, 0.046);
    const gr = g.createRadialGradient(ex, ey, 0, ex, ey, 9 * fs);
    gr.addColorStop(0, 'rgba(110,70,70,0.22)'); gr.addColorStop(1, 'rgba(110,70,70,0)');
    g.fillStyle = gr; g.fillRect(ex - 10 * fs, ey - 10 * fs, 20 * fs, 20 * fs);
  }
  for (let i = 0; i < 40; i++) {
    const [x, y] = uvAt((rnd() - 0.5) * 0.1, -0.005 + (rnd() - 0.5) * 0.05, 0.09); // stays above the chin line (the tile smears below it)
    g.fillStyle = `rgba(120,70,50,${(0.08 + rnd() * 0.12).toFixed(2)})`;
    g.beginPath(); g.arc(x, y, (0.4 + rnd() * 0.7) * fs, 0, TAU); g.fill();
  }
  // chin graze sits on the front of the chin (at the chin line it stretched into a dark tab under the jaw)
  const [cx, cy] = uvAt(-0.012, -0.03, 0.08);
  const cg = g.createRadialGradient(cx, cy, 0, cx, cy, 3 * fs);
  cg.addColorStop(0, 'rgba(150,60,50,0.3)'); cg.addColorStop(1, 'rgba(150,60,50,0)');
  g.fillStyle = cg; g.fillRect(cx - 3 * fs, cy - 3 * fs, 6 * fs, 6 * fs);
}

function paintBase(A, { base, y0, yN, L, k, TANK, TROUSER, SKIN, yB0, yB1 }) {
  const tables = new Map();
  const table = (y) => { const kk = Math.round(y * 2000); let t = tables.get(kk); if (!t) { t = arcTable(base, y, -Math.PI, Math.PI); tables.set(kk, t); } return t; };
  A.paint('base', (g, w, h) => {
    const Y = (y) => h * (1 - (y - y0) / (yN - y0));
    const X = (th, y) => table(y).uAt(th) * w;
    // trousers
    g.fillStyle = hex(TROUSER); g.fillRect(0, Y(yB1), w, h - Y(yB1));
    speckle(g, w, h, 61, 5000, 0.05);
    folds(g, 0, Y(L.hipY + 0.02 * k), w, h - Y(L.hipY + 0.02 * k), { seed: 62, n: 18, alpha: 0.35, dark: '0,0,0' });
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X(0.02, yB0), Y(yB0)); g.lineTo(X(0.02, L.crotchY + 0.02 * k), Y(L.crotchY + 0.02 * k)); g.stroke(); // fly
    for (const sd of [1, -1]) {
      g.beginPath(); g.moveTo(X(sd * 0.75, yB0), Y(yB0)); g.lineTo(X(sd * 1.15, L.hipY - 0.06 * k), Y(L.hipY - 0.06 * k)); g.stroke(); // slant pockets
      const th = sd * (Math.PI - 0.5); // back pocket welts
      g.beginPath(); g.moveTo(X(th - 0.18, L.hipY - 0.02 * k), Y(L.hipY - 0.02 * k)); g.lineTo(X(th + 0.18, L.hipY - 0.02 * k), Y(L.hipY - 0.02 * k)); g.stroke();
    }
    // belt band
    g.fillStyle = '#121114'; g.fillRect(0, Y(yB1), w, Y(yB0) - Y(yB1));
    // tank top: washed light grey, soft folds, a couple of stains
    g.fillStyle = hex(TANK); g.fillRect(0, 0, w, Y(yB1));
    speckle(g, w, Y(yB1), 63, 9000, 0.07, false, 1.2);
    folds(g, 0, Y(L.pecY), w, Y(yB1) - Y(L.pecY), { seed: 64, n: 16, alpha: 0.22, dark: '70,62,52' });
    g.save(); g.translate(X(0.15, L.waistY), Y(L.waistY)); g.scale(w / 0.6, h / (yN - y0)); dirt(g, 0, 0, 0.05, 0.03, { seed: 65, count: 6, alpha: 0.18, color: [120, 100, 80] }); g.restore();
    // scoop neckline (skin above), with a ribbed binding
    const nTop = yN + 0.01 * k, nBot = L.clavY - 0.035 * k, nW = 0.46;
    const nAt = (th) => lerp(nBot, nTop, Math.pow(Math.min(1, Math.abs(th) / nW), 1.6));
    g.fillStyle = hex(shade(SKIN, -0.05));
    g.beginPath(); for (let i = 0; i <= 40; i++) { const th = -nW + (2 * nW * i) / 40; g.lineTo(X(th, nAt(th)), Y(nAt(th))); } g.lineTo(X(nW, nTop), 0); g.lineTo(X(-nW, nTop), 0); g.closePath(); g.fill();
    g.strokeStyle = hex(shade(TANK, -0.12)); g.lineWidth = 0.012 * k * (h / (yN - y0));
    g.beginPath(); for (let i = 0; i <= 40; i++) { const th = -nW + (2 * nW * i) / 40; const yy = nAt(th) - 0.005 * k; g.lineTo(X(th, yy), Y(yy)); } g.stroke();
    // armholes / back stays tank all the way to the top of the cloth part (covered by the jacket)
  });
}

function paintSukajan(g, w, h, M, { BLACK, GOLD, RED, CREAM, L, k }) {
  // black satin: base + long soft sheen streaks + drape folds
  g.fillStyle = hex(BLACK); g.fillRect(0, 0, w, h);
  let s = 81; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, ww = w * (0.01 + rnd() * 0.03);
    const gr = g.createLinearGradient(x - ww, 0, x + ww, 0);
    gr.addColorStop(0, 'rgba(120,120,140,0)'); gr.addColorStop(0.5, `rgba(120,120,140,${(0.04 + rnd() * 0.06).toFixed(3)})`); gr.addColorStop(1, 'rgba(120,120,140,0)');
    g.fillStyle = gr; g.fillRect(x - ww, 0, ww * 2, h);
  }
  folds(g, 0, M.Y(L.waistY + 0.12 * k), w, M.Y(M.yb0) - M.Y(L.waistY + 0.12 * k), { seed: 82, n: 22, alpha: 0.45, dark: '0,0,0' });
  // gold embroidered dragons climbing both front panels (facing each other)
  const pal = { gold: GOLD, dark: 0x2a1c0c, light: 0xf2d68c, red: RED };
  for (const sd of [1, -1]) {
    const th = sd > 0 ? 0.74 : TAU - 0.74;
    M.at(th, L.pecY - 0.085 * k, (g) => { g.save(); g.scale(sd * 0.148 * k, 0.148 * k); dragon(g, pal, sd > 0 ? 7 : 8); g.restore(); });
  }
  // back: gold 暴走族 over a plain red sun disc and gold waves (no rays)
  M.at(Math.PI, L.armpitY + 0.06 * k, (g) => {
    const size = 0.13 * k;
    g.font = `900 ${size}px ${CJK_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const chars = ['暴', '走', '族'];
    chars.forEach((ch, i) => {
      const x = (i - 1) * size * 1.08;
      g.strokeStyle = '#1a1208'; g.lineWidth = size * 0.12; g.strokeText(ch, x, 0);
      g.fillStyle = hex(GOLD); g.fillText(ch, x, 0);
      g.strokeStyle = 'rgba(255,236,170,0.35)'; g.lineWidth = size * 0.02; g.strokeText(ch, x, -size * 0.02);
    });
  });
  M.at(Math.PI, L.pecY - 0.15 * k, (g) => { g.save(); g.scale(0.2 * k, 0.2 * k); sunOverWaves(g, { red: RED, gold: GOLD, dark: 0x16120c, light: 0xf0dca0 }); g.restore(); });
  // shoulder seam shadow
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, M.Y(L.clavY + 0.03 * k), w, 2);
}

function paintSleeves(A, { CREAM, RED, BLACK, k, sTop, sBot }) {
  for (const side of ['armL', 'armR']) {
    A.paint(side, (g, w, h) => {
      g.fillStyle = hex(shade(CREAM, -0.04)); g.fillRect(0, 0, w, h);
      speckle(g, w, h, side === 'armL' ? 91 : 92, 6000, 0.05, true, 2.4);
      // satin-leather sheen + creases at the elbow / above the cuff
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0.1, 'rgba(110,80,50,0.2)'); gr.addColorStop(0.3, 'rgba(110,80,50,0)'); gr.addColorStop(0.45, 'rgba(255,250,240,0.12)'); gr.addColorStop(0.55, 'rgba(255,250,240,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(100,70,45,0.26)'; g.lineWidth = 2;
      for (let i = 0; i < 12; i++) { const y = h * (0.64 + i * 0.024); g.beginPath(); g.moveTo(w * 0.15, y); g.bezierCurveTo(w * 0.35, y + 8, w * 0.5, y - 6, w * 0.62, y + 2); g.stroke(); }
      for (let i = 0; i < 6; i++) { const y = h * (0.42 + i * 0.03); g.beginPath(); g.moveTo(w * 0.32, y); g.quadraticCurveTo(w * 0.45, y + 6, w * 0.6, y); g.stroke(); }
      // outer red panel (shoulder to cuff) with black piping and a cream check print
      const x0 = w * 0.64, x1 = w * 0.93; // outer + back of the sleeve (visible from behind and at the front edge)
      g.fillStyle = hex(RED); g.fillRect(x0, 0, x1 - x0, h);
      g.fillStyle = 'rgba(240,225,190,0.5)';
      const cs = (x1 - x0) / 6;
      for (let yy = 0, r = 0; yy < h; yy += cs, r++) for (let c = 0; c < 6; c++) if ((r + c) % 2 === 0) { g.fillRect(x0 + c * cs + cs * 0.3, yy + cs * 0.3, cs * 0.4, cs * 0.4); }
      g.fillStyle = hex(BLACK); g.fillRect(x0 - 4, 0, 4, h); g.fillRect(x1, 0, 4, h);
      g.fillStyle = 'rgba(80,55,35,0.3)'; g.fillRect(w * 0.25 - 1, 0, 2, h); // inner seam
    });
  }
}

function paintTrousers(A, { TROUSER, lBot, lTop, L, k }) {
  A.paint('legs', (g, w, h) => {
    const Y = (y) => h * (1 - (y - lBot) / (lTop - lBot));
    g.fillStyle = hex(TROUSER); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 71, 7000, 0.05, true, 1.3);
    folds(g, 0, 0, w, h, { seed: 72, n: 26, alpha: 0.45, dark: '0,0,0' });
    // pressed front crease highlight + outer side seam
    const gr = g.createLinearGradient(w * 0.47, 0, w * 0.53, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(w * 0.47, Y(L.hipY - 0.1 * k), w * 0.06, h);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.75, 0); g.lineTo(w * 0.75, h); g.stroke();
    // horizontal break wrinkles + street dust at the hem
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3;
    for (let i = 0; i < 7; i++) { const y = Y(L.ankleY + (0.03 + i * 0.025) * k); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += w / 16) g.lineTo(x, y + 4 * Math.sin(x * 0.05 + i)); g.stroke(); }
    const dg = g.createLinearGradient(0, Y(L.ankleY + 0.14 * k), 0, h);
    dg.addColorStop(0, 'rgba(120,110,100,0)'); dg.addColorStop(1, 'rgba(120,110,100,0.3)');
    g.fillStyle = dg; g.fillRect(0, Y(L.ankleY + 0.14 * k), w, h - Y(L.ankleY + 0.14 * k));
  });
}
