// Ryuji "Yoroshiku" Kuroda — bōsōzoku leader (owned by the Character builder).
// Silhouette: giant glossy black regent pompadour + hachimaki, ankle-length white tokkōfuku worn open (purple
// lining, gold kanji: 天上天下唯我独尊 on the back, 喧嘩上等 / 夜露死苦 on the sleeves, 番長 / 暴走族 on the chest
// panels), sarashi belly wrap over a lean bare chest, baggy bontan trousers, white boots, mask under the chin.
// The coat skirt is skinned to hips + thighs (+ a little shin) with soft weights so it follows the legs.
import { smooth, gauss, agauss, lerp, clamp, TAU, grid, rigid, shell, curve, capR, sweep, splinePath } from './kit.js';
import { addHead } from './assemble.js';
import { hairCap, refToRig, surf, dir, band, clump } from './hair.js';
import { paintEye, paintFaceBase, hex, shade, speckle, CJK_SERIF, verticalText } from './textures.js';

export function buildBosozoku(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const COAT = col.primary, PURPLE = col.secondary, GOLD = col.accent, SKIN = col.skin, HAIR = col.hair;
  const BONTAN = 0x2b1640, SARASHI = 0xefebe2, RED = 0xc8102e;
  const cY = L.clavY;

  // ------------------------------------------------------------------ lean torso: bontan waist + sarashi (cloth), bare chest (skin)
  const y0 = L.crotchY - 0.03 * k, y1 = cY + 0.075 * k;
  const torsoShape = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.13], [L.crotchY + 0.03 * k, 0.17], [L.hipY, 0.178], [L.waistY, 0.152], [L.pecY - 0.08 * k, 0.158], [L.pecY, 0.172],
      [L.armpitY, 0.178], [cY - 0.03 * k, 0.19], [cY + 0.02 * k, 0.165], [cY + 0.045 * k, 0.11], [cY + 0.062 * k, 0.07], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.085], [L.crotchY + 0.03 * k, 0.1], [L.hipY, 0.11], [L.waistY, 0.09], [L.pecY - 0.08 * k, 0.096], [L.pecY, 0.112],
      [L.armpitY, 0.106], [cY - 0.03 * k, 0.096], [cY + 0.02 * k, 0.088], [cY + 0.045 * k, 0.076], [cY + 0.062 * k, 0.064], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.01], [L.waistY, 0.0], [L.pecY, 0.014], [cY, -0.01], [y1, -0.018]],
    n: [[y0, 2.2], [L.pecY, 2.3], [y1, 2.3]],
  }, { pec: 0.012, abs: 0.006, lat: 0.008, glute: 0.012, blade: 0.006 });
  const tW = body.torsoWeights({ armBlend: 0.3 });
  const yS1 = L.pecY - 0.065 * k; // sarashi top
  const lower = body.torsoSurface(torsoShape, { y0, y1: yS1, rows: 18, cols: 40, capBottom: true, inflate: 0.004 * k, inflateFn: (y) => 0.004 * k * smooth(L.hipY + 0.1 * k, L.waistY, y) });
  B.cloth.add(lower, { uv: (u, y) => A.uv('extra', u, (y - y0) / (yS1 - y0)), weights: tW, detail: 4 });
  const chest = body.torsoSurface(torsoShape, { y0: yS1 - 0.02 * k, y1, rows: 22, cols: 40, capTop: true });
  B.skin.add(chest, { color: SKIN, weights: tW, detail: 6 });

  // ------------------------------------------------------------------ tokkōfuku: ankle-length open coat (shell, purple lining)
  const yc0 = L.ankleY + 0.07 * k, yc1 = cY + 0.065 * k;
  const coat = body.torsoShape({
    a: [[yc0, 0.34], [L.kneeY - 0.15 * k, 0.315], [L.kneeY, 0.29], [L.hipY - 0.12 * k, 0.25], [L.hipY, 0.222], [L.waistY, 0.205], [L.pecY - 0.08 * k, 0.21], [L.pecY, 0.225],
      [L.armpitY, 0.235], [cY - 0.03 * k, 0.258], [cY + 0.02 * k, 0.228], [cY + 0.045 * k, 0.15], [yc1, 0.098]],
    b: [[yc0, 0.29], [L.kneeY - 0.15 * k, 0.265], [L.kneeY, 0.24], [L.hipY - 0.12 * k, 0.185], [L.hipY, 0.158], [L.waistY, 0.142], [L.pecY - 0.08 * k, 0.14], [L.pecY, 0.15],
      [L.armpitY, 0.14], [cY - 0.03 * k, 0.128], [cY + 0.02 * k, 0.112], [cY + 0.045 * k, 0.094], [yc1, 0.084]],
    zc: [[yc0, -0.03], [L.kneeY, -0.02], [L.hipY, -0.012], [L.waistY, 0.0], [L.pecY, 0.012], [cY, -0.012], [yc1, -0.024]],
    n: [[yc0, 2.1], [L.hipY, 2.2], [L.pecY, 2.4], [yc1, 2.3]],
  }, { blade: 0.004, groove: 0 });
  const cOpen = curve([[yc0, 0.78], [L.kneeY, 0.6], [L.hipY, 0.46], [L.waistY, 0.42], [L.pecY, 0.46], [cY, 0.62], [yc1, 0.95]]);
  // gentle drape: vertical folds in the skirt
  const drape = (y) => 0;
  const coatSurf = body.torsoSurface(coat, { y0: yc0, y1: yc1, rows: Math.round(44 * C.lod), cols: Math.round(48 * C.lod), open: cOpen, density: (y) => 1 + 1.5 * gauss(y, cY, 0.08) });
  // fold ripples on the skirt (displace along the ring normal, more towards the hem)
  {
    const pos = coatSurf.pos, n = coatSurf.n;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const f = smooth(L.hipY, yc0, y);
      if (f <= 0) continue;
      const th = Math.atan2(x, z - coat.Z(y));
      const amp = 0.012 * k * f * (0.6 + 0.4 * Math.sin(th * 3.0 + 1.3));
      const d = amp * Math.sin(th * 9 + y * 2.0);
      const r = Math.hypot(x, z - coat.Z(y)) || 1;
      pos[i * 3] += (x / r) * d; pos[i * 3 + 2] += ((z - coat.Z(y)) / r) * d;
    }
    // normals refreshed after displacement
    import('./kit.js').then(() => {});
  }
  recomputeNormals(coatSurf);
  const cW = body.skirtWeights({ front: 0.92, back: 0.4 });
  const cShell = shell(coatSurf, 0.009 * k, { rimV0: true, rimV1: true, rimU: true });
  const ct = (y) => (y - yc0) / (yc1 - yc0);
  B.satin.add(cShell.outer, { uv: (u, y) => A.uv('torso', u, ct(y)), weights: cW, detail: 3 });
  B.satin.add(cShell.inner, { color: PURPLE, weights: cW, detail: 3 });
  // tall stand collar, white with gold edge
  const collar = grid(4, 40, (u, v) => {
    const th = lerp(0.98, TAU - 0.98, u);
    const y = yc1 - 0.006 * k + v * 0.07 * k * (0.7 + 0.3 * Math.abs(Math.cos(th)));
    const r = lerp(1.0, 0.93, v);
    const p = coat(th, yc1, 0.003 * k), zc = coat.Z(yc1);
    return [p[0] * r, y, zc + (p[2] - zc) * r];
  });
  const colS = shell(collar, 0.007 * k, { rimV0: false, rimV1: true, rimU: true });
  B.satin.add(colS.outer, { color: (p, u, v) => (v > 0.86 ? GOLD : COAT), weights: tW, detail: 4 });
  B.satin.add(colS.inner, { color: PURPLE, weights: tW, detail: 4 });

  // ------------------------------------------------------------------ sleeves (long, loose), hands
  const armR = body.armRadius({ delt: 0.066, bicep: 0.05, elbow: 0.038, fore: 0.045, wrist: 0.028, bicepPeak: 0.01 });
  const sTop = cY + 0.012 * k, sBot = L.wristY + 0.03 * k;
  for (const sd of [1, -1]) {
    const aW = body.armWeights(sd, { clavBlend: 0.4 });
    const sl = body.limb(sd, {
      cx: L.shX, topY: sTop, botY: sBot, rows: 24, cols: 22, capTop: 0.06 * k,
      radius: (y, th) => armR(y, th) * 0.9 + 0.026 * k + 0.012 * k * smooth(L.elbowY, sBot, y),
    });
    const ss = shell(sl, 0.007 * k, { rimV0: true, rimV1: false, rimU: false });
    B.satin.add(ss.outer, { uv: (u, y) => A.uv(sd > 0 ? 'armL' : 'armR', u, (y - sBot) / (sTop - sBot)), weights: aW, detail: 3 });
    B.satin.add(ss.inner, { color: PURPLE, weights: aW });
    const wr = body.limb(sd, { cx: L.shX, topY: sBot + 0.06 * k, botY: L.wristY - 0.012 * k, rows: 4, cols: 16, radius: armR });
    B.skin.add(wr, { color: SKIN, weights: aW, detail: 6 });
    for (const hs of body.hand(sd, { scale: 1.12, curl: 0.88 })) B.skin.add(hs, { color: SKIN, weights: aW, detail: 6 });
  }

  // ------------------------------------------------------------------ bontan (very baggy, tapered) + white boots
  const bTop = L.hipY + 0.1 * k, bBot = L.ankleY + 0.02 * k;
  const bR = curve([[bBot, 0.058], [bBot + 0.06 * k, 0.07], [L.kneeY - 0.2 * k, 0.12], [L.kneeY, 0.165], [L.kneeY + 0.2 * k, 0.172], [L.hipY - 0.06 * k, 0.16], [L.hipY + 0.05 * k, 0.135]]);
  for (const sd of [1, -1]) {
    const lW = body.legWeights(sd, { hipBlend: 0.45 });
    const leg = body.limb(sd, {
      cx: L.hipX + 0.012 * k, topY: bTop, botY: bBot, rows: 26, cols: 24, capTop: 0.09 * k,
      radius: (y, th) => bR(y) * k * (1 - 0.22 * Math.max(0, -Math.sin(th)) * smooth(L.kneeY - 0.1 * k, L.hipY, y)) * (1 + 0.035 * Math.sin(th * 5 + y * 9)),
    });
    B.cloth.add(leg, { color: (p, u, v) => (p[1] < bBot + 0.035 * k ? shade(BONTAN, -0.25) : BONTAN), weights: lW, detail: 3 });
    const boot = body.shoe(sd, { len: 0.3, width: 0.052, height: 0.06, collar: 0.14, heel: 0.065, pointy: 0.55 });
    B.leather.add(boot, { color: (p) => (p[1] < 0.018 * k ? 0x2a2a2e : 0xf4f2ec), weights: body.footWeights(sd), detail: 5 });
  }

  // ------------------------------------------------------------------ neck
  B.skin.add(body.neckSurface({ r0: 0.064, r1: 0.054, rTop: 0.052 }), { color: SKIN, weights: body.neckWeights(), detail: 6 });

  // ------------------------------------------------------------------ head: lean, sharp, sneering, thin shaved brows
  const info = addHead(C, {
    head: {
      scale: 1.1,
      cranium: [0, 0.095, -0.014, 0.076, 0.097, 0.1],
      jaw: [0, -0.008, 0.034, 0.06, 0.054, 0.07],
      gonion: [0.052, -0.012, -0.004, 0.024, 0.028, 0.03],
      chin: [0, -0.05, 0.084, 0.026, 0.024, 0.024],
      cheek: [0.047, 0.052, 0.062, 0.022, 0.016, 0.025],
      hollow: [0.058, 0.012, 0.056, 0.022, 0.024, 0.03, 0.012],
      nose: { top: [0, 0.08, 0.095], tip: [0, 0.035, 0.126], rTop: 0.009, rTip: 0.0135, wing: [0.0135, 0.031, 0.108], rWing: 0.0098, k: 0.006 },
      eye: { c: [0.033, 0.062, 0.08], r: 0.0128, socket: [0.02, 0.0125, 0.013], tilt: 0.16 },
      browShape: { inner: [0.012, 0.074], mid: [0.034, 0.081], outer: [0.056, 0.084], thick: 0.0032, depth: 0.0026, taper: 0.6 },
      colors: { skin: SKIN, lip: 0xa8625a, brow: 0x16100c, lid: 0xd8ac88 },
      mouth: { w: 0.05 },
    },
    expr: {
      neutral: { sneerL: 0.7, smileL: 0.2, smileR: -0.15, browInL: -0.6, browInR: -0.6, lidU: 0.36, liftU: 0.0015 },
      smug: { sneerL: 1.0, smileL: 0.9, smileR: 0.0, browOutL: 0.6, lidU: 0.42 },
    },
  });
  const W = rigid('head');

  // ------------------------------------------------------------------ hair: slicked sides + giant regent pompadour
  const capHL = [[0, 0.78], [0.4, 0.82], [0.8, 0.7], [1.1, 0.5], [1.3, 0.22], [1.45, -0.1], [1.58, -0.1], [1.7, 0.3], [2.05, 0.3], [2.4, -0.1], [2.8, -0.6], [Math.PI, -0.75]];
  const capS = hairCap(info, { thick: (phi, lat) => 0.013 + 0.004 * smooth(0.4, 1.2, lat), feather: 0.05, hairline: capHL });
  const hairCol = (p, u, v) => HAIR;
  B.hair.add(refToRig(info, capS), { color: hairCol, weights: W, detail: 14 });
  // pompadour: big swept roll from the crown, over the forehead, curling down at the front
  const pomp = buildPompadour(info);
  B.hair.add(refToRig(info, pomp), { color: (p, u, v) => (Math.abs(Math.sin(u * Math.PI * 7)) < 0.08 ? 0x2a2a34 : HAIR), weights: W, detail: 12 });
  // ducktail at the nape
  for (const sd of [1, -1]) {
    const R0 = surf(info, sd * 2.3, 0.3, -0.002), P1 = surf(info, sd * 2.75, 0.0, 0.012), P2 = surf(info, sd * 3.05, -0.35, 0.016);
    B.hair.add(refToRig(info, clump([R0, P1, P2, [P2[0] * 0.3, P2[1] - 0.02, P2[2] - 0.004]], { w: 0.03, t: 0.01, up: dir(sd * 2.7, 0) })), { color: HAIR, weights: W, detail: 14 });
  }
  // hachimaki: white band with red kanji, knot + tails at the back
  const hb = band(info, {
    latLo: (phi) => lerp(0.6, 0.36, smooth(0.2, 2.6, Math.abs(phi))), latHi: (phi) => lerp(0.76, 0.5, smooth(0.2, 2.6, Math.abs(phi))),
    offset: 0.018, rows: 4, cols: 64,
  });
  B.cloth.add(refToRig(info, hb), { uv: (u, v) => A.uv('badge', u, v, 0.01), weights: W, detail: 8 });
  const knot = surf(info, Math.PI, 0.43, 0.026);
  const knotS = grid(6, 10, (u, v) => { const a = u * TAU, l = (v - 0.5) * Math.PI; return [knot[0] + Math.cos(l) * Math.sin(a) * 0.016, knot[1] + Math.sin(l) * 0.013, knot[2] + Math.cos(l) * Math.cos(a) * 0.012 - 0.004]; }, { wrapU: true });
  B.cloth.add(refToRig(info, knotS), { color: 0xf2f0ea, weights: W });
  for (const sd of [1, -1]) {
    const tail = sweep(10, 6, splinePath([knot, [knot[0] + sd * 0.025, knot[1] - 0.04, knot[2] - 0.03], [knot[0] + sd * 0.05, knot[1] - 0.1, knot[2] - 0.045], [knot[0] + sd * 0.07, knot[1] - 0.17, knot[2] - 0.04]]),
      (u, v) => [0.016 * (1 - 0.2 * v) * capR(v, 1, 0.02, 0.03), 0.0025], { up0: [0, 0, -1] });
    B.cloth.add(refToRig(info, tail), { color: (p, u, v) => (v > 0.8 ? RED : 0xf2f0ea), weights: W });
  }
  // surgical mask pulled down under the chin + ear loops
  const mask = grid(6, 16, (u, v) => {
    const x = (u * 2 - 1) * 0.06;
    const y = -0.052 - v * 0.048 + 0.012 * (u * 2 - 1) ** 2;
    const z = 0.072 - 0.5 * x * x - 0.012 * v + 0.004 * Math.sin(v * Math.PI * 3);
    return [x, y, z];
  }, { orient: [0, -0.3, 1] });
  const ms = shell(mask, 0.002, { rimV0: true, rimV1: true, rimU: true });
  B.cloth.add(refToRig(info, ms.outer), { color: (p, u, v) => (Math.abs(Math.sin(v * Math.PI * 3)) < 0.15 ? 0xd6d9dd : 0xf6f8fa), weights: W, detail: 8 });
  B.cloth.add(refToRig(info, ms.inner), { color: 0xe4e8ec, weights: W });
  for (const sd of [1, -1]) {
    const loop = sweep(8, 5, splinePath([[sd * 0.06, -0.058, 0.04], [sd * 0.075, -0.02, 0.012], [sd * 0.083, 0.03, -0.01], [sd * 0.08, 0.06, -0.02]]), () => 0.0016, { up0: [sd, 0, 0] });
    B.cloth.add(refToRig(info, loop), { color: 0xf0f2f4, weights: W });
  }

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x3b2618, irisFrac: 0.5 });
  paintFaceBase(A, {
    extra: (g, w, h, uvAt) => {
      // slight sunken-cheek shading + scar over the left brow
      for (const s of [-1, 1]) {
        const [x, y] = uvAt(s * 0.055, 0.015);
        const gr = g.createRadialGradient(x, y, 0, x, y, w * 0.08);
        gr.addColorStop(0, 'rgba(90,50,50,0.18)'); gr.addColorStop(1, 'rgba(90,50,50,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
      const [sx, sy] = uvAt(0.03, 0.09);
      g.strokeStyle = 'rgba(160,80,80,0.55)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(sx - 6, sy - 10); g.lineTo(sx + 4, sy + 12); g.stroke();
    },
  });
  paintCoat(A, { COAT, GOLD, PURPLE, yc0, yc1, L, k, cOpen });
  paintCoatSleeves(A, { COAT, GOLD, sBot, sTop, k });
  paintSarashi(A, { BONTAN, SARASHI, y0, yS1, L, k });
  paintHachimaki(A, { RED });

  return { info, defaultExpr: 'neutral' };
}

function recomputeNormals(s) {
  // local import-free re-run of kit.computeNormals (grid topology kept in s)
  const { pos, idx, n, rows, cols, wrapU } = s;
  const W = cols + 1, acc = new Float32Array(n * 3);
  const canon = (q) => (wrapU && q % W === cols ? q - cols : q);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const vi of [idx[t], idx[t + 1], idx[t + 2]]) { const q = canon(vi) * 3; acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
  }
  for (let q = 0; q < n; q++) {
    const c = canon(q) * 3, l = Math.hypot(acc[c], acc[c + 1], acc[c + 2]) || 1;
    s.nor[q * 3] = acc[c] / l; s.nor[q * 3 + 1] = acc[c + 1] / l; s.nor[q * 3 + 2] = acc[c + 2] / l;
  }
}

/* ------------------------------------------------------------------ regent pompadour */
function buildPompadour(info) {
  // centre line in the head reference frame: crown -> top -> forward overhang -> curled front
  const path = splinePath([[0, 0.15, -0.085], [0, 0.205, -0.03], [0, 0.236, 0.05], [0, 0.236, 0.122], [0, 0.214, 0.17], [0, 0.18, 0.176]]);
  const halfW = curve([[0, 0.055], [0.2, 0.074], [0.55, 0.078], [0.8, 0.066], [1, 0.03]]);
  const halfH = curve([[0, 0.03], [0.25, 0.048], [0.6, 0.054], [0.85, 0.046], [1, 0.02]]);
  return sweep(26, 28, path, (u, v) => {
    const th = u * TAU;
    const ridge = 1 + 0.045 * Math.sin(th * 7) * smooth(0.1, 0.4, v) * (Math.sin(th) > -0.3 ? 1 : 0.3); // comb ridges on top
    const cap = capR(v, 1, 0.06, 0.16);
    return [halfW(v) * ridge * cap, halfH(v) * ridge * cap];
  }, { up0: [0, 1, 0] });
}

/* ------------------------------------------------------------------ painters */
function goldKanji(g, text, cx, top, size, GOLD, columns = 1) {
  verticalText(g, text, cx, top, size, CJK_SERIF, hex(GOLD), hex(0x5a3a10), size * 0.12, 1.02);
  g.save(); g.globalAlpha = 0.5;
  verticalText(g, text, cx - size * 0.02, top - size * 0.02, size, CJK_SERIF, hex(shade(GOLD, 0.45)));
  g.restore();
}

function paintCoat(A, { COAT, GOLD, PURPLE, yc0, yc1, L, k, cOpen }) {
  A.paint('torso', (g, w, h) => {
    const Y = (y) => h * (1 - (y - yc0) / (yc1 - yc0));
    const U = (th, y) => ((th - cOpen(y)) / (2 * Math.PI - 2 * cOpen(y))) * w;
    g.fillStyle = hex(COAT); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 91, 9000, 0.05, true, 1.4);
    // subtle vertical fold shading
    for (let i = 0; i < 26; i++) {
      const x = (i / 26) * w;
      const gr = g.createLinearGradient(x, 0, x + w / 26, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(60,40,80,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x, Y(L.hipY), w / 26, h - Y(L.hipY));
    }
    // gold piping along the front edges and hem
    g.fillStyle = hex(GOLD); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(0, h - 7, w, 7);
    // back: 天上天下 / 唯我独尊 in two columns (right column first)
    const circ = Math.PI * 2 * 0.24;
    const sx = w / circ, sy = h / (yc1 - yc0);
    g.save(); g.translate(w * 0.5, Y(L.clavY - 0.07 * k)); g.scale(sx, sy);
    const size = 0.15 * k;
    goldKanji(g, '天上天下', 0.085, 0, size, GOLD);
    goldKanji(g, '唯我独尊', -0.085, 0, size, GOLD);
    g.restore();
    // chest panels: 番長 (his left chest) / 暴走族 (right)
    for (const [th, text] of [[0.72, '番長'], [-0.72, '暴走族']]) {
      const yy = L.pecY + 0.07 * k;
      const uu = th > 0 ? U(th, yy) : U(2 * Math.PI + th, yy);
      g.save(); g.translate(uu, Y(yy)); g.scale(sx, sy);
      goldKanji(g, text, 0, 0, 0.07 * k, GOLD);
      g.restore();
    }
    // skirt hem: 喧嘩上等 small along the front right panel bottom
    g.save(); g.translate(U(2 * Math.PI - 0.95, L.kneeY), Y(L.kneeY)); g.scale(sx, sy);
    goldKanji(g, '喧嘩上等', 0, 0, 0.075 * k, GOLD);
    g.restore();
  });
}

function paintCoatSleeves(A, { COAT, GOLD, sBot, sTop, k }) {
  for (const [side, text] of [['armL', '喧嘩上等'], ['armR', '夜露死苦']]) {
    A.paint(side, (g, w, h) => {
      g.fillStyle = hex(COAT); g.fillRect(0, 0, w, h);
      speckle(g, w, h, side === 'armL' ? 92 : 93, 4000, 0.05, true, 1.4);
      // gold cuff band
      g.fillStyle = hex(GOLD); g.fillRect(0, h - 10, w, 5);
      const sx = w / 0.42, sy = h / (sTop - sBot);
      g.save(); g.translate(w * 0.75, h * 0.1); g.scale(sx, sy);
      goldKanji(g, text, 0, 0, 0.105 * k, GOLD);
      g.restore();
    });
  }
}

function paintSarashi(A, { BONTAN, SARASHI, y0, yS1, L, k }) {
  A.paint('extra', (g, w, h) => {
    const Y = (y) => h * (1 - (y - y0) / (yS1 - y0));
    const yB = L.waistY - 0.035 * k; // bontan waistline
    g.fillStyle = hex(BONTAN); g.fillRect(0, Y(yB), w, h);
    speckle(g, w, h - Y(yB), 95, 2500, 0.06);
    g.fillStyle = hex(SARASHI); g.fillRect(0, 0, w, Y(yB));
    // diagonal wraps
    g.strokeStyle = 'rgba(120,110,100,0.35)'; g.lineWidth = 2;
    for (let i = -10; i < 30; i++) { g.beginPath(); g.moveTo(0, i * 14); g.lineTo(w, i * 14 + 26); g.stroke(); }
    // bontan waistband
    g.fillStyle = hex(shade(BONTAN, -0.3)); g.fillRect(0, Y(yB), w, 10);
  });
}

function paintHachimaki(A, { RED }) {
  A.paint('badge', (g, w, h) => {
    g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 97, 600, 0.06);
    // text across the front (u ~ 0.5), horizontal band: draw characters left-to-right, squashed to the band
    g.save(); g.translate(w * 0.5, h * 0.52); g.scale(0.3, 1);
    g.font = `${h * 0.78}px ${CJK_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = hex(RED); g.fillText('夜露死苦', 0, 0);
    g.restore();
  });
}
