// Brick "Tank" Kowalski — linebacker meathead (owned by the Character builder).
// Silhouette: barrel torso + massive traps and neck, small buzz-cut head under a backwards cap, crimson
// letterman jacket (cream leather sleeves, striped knit trim, chenille "H") worn open over a white tank top,
// grey gym shorts, bare tree-trunk legs, striped tube socks, white high-tops.
import { smooth, gauss, agauss, lerp, clamp, TAU, grid, rigid, shell, curve, capR } from './kit.js';
import { addHead, tuckUnderHead } from './assemble.js';
import { HEAD_HERO } from './head.js';
import { hairCap, refToRig, surf, dir } from './hair.js';
import { paintEye, paintFaceBase, hex, shade, outlinedText, speckle, fadeDown } from './textures.js';

export function buildJock(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const CRIM = col.primary, CREAM = col.secondary, BLUE = col.accent, SKIN = col.skin, WHITE = 0xf2f0ea, GREY = 0x7d8089;
  const cY = L.clavY;

  // ------------------------------------------------------------------ base torso: tank top + shorts
  const y0 = L.crotchY - 0.03 * k, y1 = cY + 0.08 * k;
  const base = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.165], [L.crotchY + 0.03 * k, 0.205], [L.hipY, 0.222], [L.hipY + 0.1 * k, 0.225], [L.waistY, 0.232],
      [L.pecY - 0.1 * k, 0.245], [L.pecY, 0.262], [L.armpitY, 0.268], [cY - 0.03 * k, 0.272], [cY + 0.02 * k, 0.24], [cY + 0.05 * k, 0.17], [cY + 0.07 * k, 0.1], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.09], [L.crotchY + 0.03 * k, 0.12], [L.hipY, 0.14], [L.hipY + 0.1 * k, 0.15], [L.waistY, 0.158],
      [L.pecY - 0.1 * k, 0.152], [L.pecY, 0.163], [L.armpitY, 0.15], [cY - 0.03 * k, 0.13], [cY + 0.02 * k, 0.115], [cY + 0.05 * k, 0.095], [cY + 0.07 * k, 0.08], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.012], [L.waistY, 0.022], [L.pecY, 0.026], [cY, -0.01], [y1, -0.022]],
    n: [[y0, 2.2], [L.waistY, 2.2], [L.pecY, 2.4], [cY, 2.6], [y1, 2.4]],
  }, { pec: 0.024, belly: 0.02, lat: 0.012, glute: 0.018, blade: 0.01 });
  const tW = body.torsoWeights({ armBlend: 0.3, shoulderBlend: 0.7 });
  const torso = body.torsoSurface(base, { y0, y1, rows: Math.round(40 * C.lod), cols: Math.round(44 * C.lod), capBottom: true, capTop: true });
  const ytB = (y) => (y - y0) / (y1 - y0);
  B.cloth.add(torso, { uv: (u, y) => A.uv('extra', u, ytB(y)), weights: tW, detail: 4 });

  // ------------------------------------------------------------------ letterman jacket (open front, shell with lining)
  const yj0 = L.hipY + 0.035 * k, yj1 = cY + 0.075 * k;
  const jk = body.torsoShape({
    a: [[yj0, 0.238], [yj0 + 0.06 * k, 0.26], [L.waistY, 0.27], [L.pecY - 0.1 * k, 0.282], [L.pecY, 0.3], [L.armpitY, 0.31], [cY - 0.03 * k, 0.338], [cY + 0.02 * k, 0.318], [cY + 0.05 * k, 0.225], [cY + 0.068 * k, 0.15], [yj1, 0.122]],
    b: [[yj0, 0.17], [yj0 + 0.06 * k, 0.19], [L.waistY, 0.196], [L.pecY - 0.1 * k, 0.192], [L.pecY, 0.2], [L.armpitY, 0.185], [cY - 0.03 * k, 0.168], [cY + 0.02 * k, 0.152], [cY + 0.05 * k, 0.128], [cY + 0.068 * k, 0.112], [yj1, 0.105]],
    zc: [[yj0, 0.004], [L.waistY, 0.018], [L.pecY, 0.02], [cY, -0.012], [yj1, -0.026]],
    n: [[yj0, 2.3], [L.pecY, 2.4], [cY, 2.7], [yj1, 2.3]],
  }, { pec: 0.012, blade: 0.006, groove: 0.0 });
  const jOpen = curve([[yj0, 0.36], [L.waistY, 0.36], [L.pecY, 0.42], [cY, 0.6], [yj1, 0.86]]);
  const jacket = body.torsoSurface(jk, { y0: yj0, y1: yj1, rows: Math.round(30 * C.lod), cols: Math.round(44 * C.lod), open: jOpen });
  const jShell = shell(jacket, 0.01 * k, { rimV0: true, rimV1: true, rimU: true });
  const jt = (y) => (y - yj0) / (yj1 - yj0);
  B.cloth.add(jShell.outer, { uv: (u, y) => A.uv('torso', u, jt(y)), weights: tW, detail: 3.5 });
  B.cloth.add(jShell.inner, { color: (p, u, v) => (Math.sin(u * 140) * Math.sin(v * 60) > 0.6 ? 0x2a0508 : 0x5a0a12), weights: tW, detail: 3.5 });
  // knit stand collar (open at the front)
  const collar = grid(4, 40, (u, v) => {
    const th = lerp(0.95, TAU - 0.95, u);
    const y = yj1 - 0.006 * k + v * 0.032 * k * (0.75 + 0.25 * Math.abs(Math.cos(th)));
    const r = lerp(1.0, 0.9, v);
    const p = jk(th, yj1, 0.004 * k);
    const zc = jk.Z(yj1);
    return [p[0] * r, y, zc + (p[2] - zc) * r];
  });
  const cShell = shell(collar, 0.008 * k, { rimV0: false, rimV1: true, rimU: true });
  const knit = (p, u, v) => (v > 0.45 && v < 0.62 ? CREAM : CRIM);
  B.cloth.add(cShell.outer, { color: knit, weights: tW, detail: 5 });
  B.cloth.add(cShell.inner, { color: CRIM, weights: tW, detail: 5 });
  // snap buttons along both front edges
  for (const sd of [1, -1]) {
    for (let i = 0; i < 5; i++) {
      const y = lerp(yj0 + 0.06 * k, cY - 0.05 * k, i / 4);
      const th = sd * (jOpen(y) + 0.045);
      const c = jk(th, y, 0.006 * k);
      const snap = grid(5, 10, (u, v) => {
        const a = u * TAU, l = (v - 0.5) * Math.PI;
        const r = 0.0085 * k;
        const nx = Math.sin(th), nz = Math.cos(th);
        const tx = Math.cos(th), tz = -Math.sin(th);
        const lx = Math.cos(l) * Math.cos(a) * r, ly = Math.cos(l) * Math.sin(a) * r, ln = Math.sin(l) * r * 0.45;
        return [c[0] + tx * lx + nx * ln, c[1] + ly, c[2] + tz * lx + nz * ln];
      }, { wrapU: true });
      B.metal.add(snap, { color: 0xd8c08a, weights: tW });
    }
  }

  // ------------------------------------------------------------------ sleeves (cream leather) + knit cuffs + hands
  const armR = body.armRadius({ delt: 0.105, bicep: 0.084, elbow: 0.062, fore: 0.074, wrist: 0.043, bicepPeak: 0.016, tricepPeak: 0.014, foreBulge: 0.01 });
  const sTop = cY + 0.012 * k, sBot = L.wristY + 0.045 * k;
  for (const sd of [1, -1]) {
    const aW = body.armWeights(sd, { clavBlend: 0.4 });
    const sl = body.limb(sd, {
      cx: L.shX, topY: sTop, botY: sBot, rows: 26, cols: 22, capTop: 0.075 * k,
      radius: (y, th) => armR(y, th) * 0.94 + 0.022 * k + 0.008 * k * Math.sin(y * 70) * gauss(y, L.elbowY, 0.06 * k),
    });
    B.leather.add(sl, { uv: (u, y) => A.uv(sd > 0 ? 'armL' : 'armR', u, (y - sBot) / (sTop - sBot)), weights: aW, detail: 4 });
    const cuff = body.limb(sd, { cx: L.shX, topY: sBot + 0.012 * k, botY: L.wristY + 0.004 * k, rows: 4, cols: 22, radius: (y, th) => armR(y, th) * 0.92 + 0.008 * k });
    const cs = shell(cuff, 0.006 * k, { rimV0: true, rimV1: false, rimU: false });
    B.cloth.add(cs.outer, { color: (p, u, v) => (v > 0.35 && v < 0.6 ? CREAM : CRIM), weights: aW, detail: 6 });
    B.cloth.add(cs.inner, { color: 0x3a0508, weights: aW });
    // wrist (visible between cuff and hand when the wrist bends)
    const wr = body.limb(sd, { cx: L.shX, topY: L.wristY + 0.03 * k, botY: L.wristY - 0.012 * k, rows: 3, cols: 16, radius: armR });
    B.skin.add(wr, { color: SKIN, weights: aW, detail: 6 });
    for (const hs of body.hand(sd, { scale: 1.32, curl: 0.86, palmW: 0.045, palmT: 0.021, fingerR: 0.0105 })) B.skin.add(hs, { color: SKIN, weights: aW, detail: 6 });
  }

  // ------------------------------------------------------------------ shorts legs, bare legs, tube socks, high-tops
  const legR = body.legRadius({ hip: 0.135, thigh: 0.125, knee: 0.078, calf: 0.088, ankle: 0.048, quad: 0.016, calfPeak: 0.016, inner: 0.18 });
  const shortTop = L.hipY + 0.05 * k, shortBot = L.kneeY + 0.2 * k;
  const sockTop = L.kneeY - 0.17 * k;
  for (const sd of [1, -1]) {
    const lW = body.legWeights(sd, { hipBlend: 0.4 });
    // shorts leg: loose flared tube with a hem
    const sh = body.limb(sd, {
      cx: L.hipX + 0.008 * k, topY: shortTop, botY: shortBot, rows: 10, cols: 24,
      radius: (y, th) => legR(y, th) + lerp(0.045, 0.02, smooth(shortBot, shortTop, y)) * k * (1 + 0.25 * Math.sin(th))
        + 0.05 * k * smooth(shortTop - 0.16 * k, shortTop - 0.03 * k, y) * Math.max(0, -Math.sin(th)), // crotch gusset
    });
    const ss = shell(sh, 0.006 * k, { rimV0: true, rimV1: false, rimU: false });
    const shortsCol = (p, u, v) => (Math.abs(u - 0.75) < 0.018 ? CRIM : GREY);
    B.cloth.add(ss.outer, { color: shortsCol, weights: lW, detail: 4 });
    // lining: only the hem shows it dark; near the top it is seen through the crotch gap and read as a black wedge
    B.cloth.add(ss.inner, { color: (p) => (p[1] > shortBot + 0.08 * k ? shade(GREY, -0.18) : 0x3a3b40), weights: lW, detail: 4 });
    // bare leg from inside the shorts to inside the sock
    const leg = body.limb(sd, { cx: L.hipX, topY: shortBot + 0.12 * k, botY: sockTop - 0.04 * k, rows: 26, cols: 22, capTop: 0.02 * k, capBot: 0.02 * k, radius: legR });
    B.skin.add(leg, { color: SKIN, weights: lW, detail: 6 });
    // tube sock (textured stripes)
    const sock = body.limb(sd, { cx: L.hipX, topY: sockTop, botY: L.ankleY - 0.02 * k, rows: 12, cols: 22, radius: (y, th) => legR(y, th) + 0.005 * k });
    const sks = shell(sock, 0.004 * k, { rimV0: false, rimV1: true, rimU: false });
    B.cloth.add(sks.outer, { uv: (u, y) => A.uv('misc', u, (y - (L.ankleY - 0.02 * k)) / (sockTop - L.ankleY + 0.02 * k)), weights: lW, detail: 6 });
    B.cloth.add(sks.inner, { color: 0xd8d6d0, weights: lW });
    // high-top sneaker
    const shoe = body.shoe(sd, { len: 0.34, width: 0.066, height: 0.078, collar: 0.17, heel: 0.08 });
    B.leather.add(shoe, {
      color: (p, u, v) => {
        if (p[1] < 0.026 * k) return v > 0.88 || v < 0.06 ? 0xd9d4c8 : 0xe8e4da;
        const front = Math.cos((u - 0.5) * TAU);
        if (front > 0.8 && v < 0.62 && v > 0.28 && p[1] > 0.06 * k) return 0x202024; // laces / tongue strip
        if (v > 0.83 || (v < 0.22 && p[1] < 0.12 * k)) return CRIM; // toe cap + heel counter
        if (p[1] > 0.15 * k) return CRIM; // collar
        return 0xf4f2ee;
      },
      weights: body.footWeights(sd), detail: 5,
    });
  }

  // ------------------------------------------------------------------ neck (thick)
  const neckS = body.neckSurface({ r0: 0.112, r1: 0.094, rTop: 0.08 });
  B.skin.add(neckS, { color: SKIN, weights: body.neckWeights(), detail: 6 });

  // ------------------------------------------------------------------ head: brute, small eyes, boxer nose
  const info = addHead(C, {
    head: {
      // same stylised-realism preset as the other bullies (HEAD_HERO); Tank's brute read comes from a wider jaw
      // and jaw angle, a heavier brow ridge, a broad flattened boxer's nose and lower-set brows
      ...HEAD_HERO,
      scale: 1.08,
      jaw: [0, -0.006, 0.03, 0.05, 0.042, 0.056],
      gonion: [0.05, -0.01, -0.004, 0.018, 0.034, 0.032],
      mandible: [0.016, -0.034, 0.064, 0.05, -0.026, -0.012, 0.013, 0.014],
      chin: [0, -0.031, 0.067, 0.025, 0.018, 0.019],
      brow: { ...HEAD_HERO.brow, r: 0.0135, z: 0.087, drop: 0.002 },
      nose: { ...HEAD_HERO.nose, tip: [0, 0.034, 0.102], rTop: 0.0072, rTip: 0.0098, wing: [0.0128, 0.03, 0.091], rWing: 0.0078 },
      eye: { ...HEAD_HERO.eye, tilt: -0.04 },
      browShape: { inner: [0.010, 0.0735], mid: [0.034, 0.0765], outer: [0.058, 0.0735], thick: 0.0062, depth: 0.0034, taper: 0.3 },
      ear: { c: [0.077, 0.048, -0.014], scale: 1.12, t: 0.011 },
      colors: { skin: SKIN, lip: 0xa86454, brow: 0x3a2516, lid: 0xc98a6c },
      mouth: { ...HEAD_HERO.mouth, w: 0.05 },
    },
    expr: { neutral: { browInL: -0.55, browInR: -0.55, smileL: -0.25, smileR: -0.15, lidU: 0.58, lidL: 0.4 } },
  });
  tuckUnderHead(info, neckS);
  const W = rigid('head');
  // buzz cut (very thin cap, dark) + backwards cap
  const buzz = hairCap(info, { thick: () => 0.0028, feather: 0.04, hairline: [[0, 0.82], [0.4, 0.86], [0.75, 0.74], [1.1, 0.5], [1.32, 0.22], [1.45, -0.05], [1.6, -0.05], [1.7, 0.32], [2.05, 0.34], [2.35, -0.05], [2.75, -0.55], [Math.PI, -0.66]] });
  B.hair.add(refToRig(info, buzz), { color: col.hair, weights: W, detail: 30 });
  buildBackwardsCap(C, info, { color: BLUE, under: 0x15161c, W });

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x6b5a45, irisFrac: 0.56 });
  paintFaceBase(A, {
    extra: (g, w, h, uvAt) => {
      // stubble on jaw / chin / upper lip
      const [cx, cy] = uvAt(0, -0.02);
      fadeDown(g, w, h, uvAt(0, 0.008)[1], uvAt(0, -0.014)[1], (og) => {
        const gr = og.createRadialGradient(cx, cy, w * 0.02, cx, cy, w * 0.33);
        gr.addColorStop(0, 'rgba(70,55,60,0.22)'); gr.addColorStop(0.7, 'rgba(70,55,60,0.16)'); gr.addColorStop(1, 'rgba(70,55,60,0)');
        og.fillStyle = gr; og.fillRect(0, 0, w, h);
        speckle(og, w, h, 41, 2600, 0.25, false, 1.2);
      });
      // broken-nose bridge redness
      const [nx, ny] = uvAt(0, 0.06, 0.1);
      const ng = g.createRadialGradient(nx, ny, 0, nx, ny, w * 0.04);
      ng.addColorStop(0, 'rgba(200,80,80,0.3)'); ng.addColorStop(1, 'rgba(200,80,80,0)');
      g.fillStyle = ng; g.fillRect(0, 0, w, h);
    },
  });
  paintJacket(A, { CRIM, CREAM, BLUE, yj0, yj1, L, k, jk, jOpen });
  paintTankShorts(A, { WHITE, GREY, CRIM, SKIN, y0, y1, L, k, base });
  paintLeatherSleeves(A, { CREAM, CRIM, sBot, sTop, k });
  paintSocks(A, { WHITE, CRIM, BLUE });

  return { info, defaultExpr: 'neutral' };
}

/* ------------------------------------------------------------------ backwards baseball cap */
function buildBackwardsCap(C, info, { color, under, W }) {
  const { B } = C;
  // crown: hair-cap style dome whose edge sits high on the forehead (it's the back of the cap) and low at the back
  const edge = [[0, 0.84], [0.5, 0.8], [1.0, 0.6], [1.5, 0.42], [2.2, 0.34], [2.7, 0.36], [Math.PI, 0.38]];
  // the semicircular snapback opening over the forehead shows the buzz cut
  const opening = (phi, lat) => { const a = Math.abs(phi) / 0.36; return a < 1 && lat > 0.87 && lat < 0.87 + 0.26 * Math.sqrt(1 - a * a); };
  const crown = hairCap(info, { thick: (phi, lat) => (opening(phi, lat) ? -0.004 : 0.016 + 0.004 * smooth(0.9, 1.5, lat)), feather: 0.015, hairline: edge, latMin: 0.2, rows: 24, cols: 56 });
  // snapback opening over the forehead: pull that patch back inside the head
  const capCol = (p, u, v) => {
    const phi = u * TAU - Math.PI;
    const seam = Math.min(...[0, 1, 2, 3, 4, 5].map((i) => Math.abs(((phi - i * Math.PI / 3 + Math.PI * 3) % (Math.PI / 3)) - Math.PI / 6)));
    return seam > Math.PI / 6 - 0.03 ? shade(color, -0.35) : color;
  };
  B.cloth.add(refToRig(info, crown), { color: capCol, weights: W, detail: 8 });
  // brim at the back, angled down a little
  const brim = grid(6, 18, (u, v) => {
    const phi = Math.PI + (u * 2 - 1) * 0.95;
    const latB = 0.36;
    const b0 = surf(info, phi, latB, 0.014);
    const d = [Math.sin(phi), -0.28, Math.cos(phi)];
    const l = Math.hypot(d[0], d[1], d[2]);
    const w = (u * 2 - 1);
    const len = 0.078 * Math.sqrt(Math.max(0.02, 1 - w * w * 0.85));
    const curl = -0.012 * w * w * v; // edges curve down
    return [b0[0] + (d[0] / l) * len * v, b0[1] + (d[1] / l) * len * v + curl, b0[2] + (d[2] / l) * len * v];
  }, { orient: [0, 1, 0] });
  const bs = shell(brim, 0.0045, { rimV0: false, rimV1: true, rimU: true });
  B.cloth.add(refToRig(info, bs.outer), { color, weights: W, detail: 8 });
  B.cloth.add(refToRig(info, bs.inner), { color: under, weights: W, detail: 8 });
  // snapback strap across the opening + button on top
  const strap = grid(3, 14, (u, v) => surf(info, (u * 2 - 1) * 0.4, 0.85 + v * 0.045, 0.019));
  B.cloth.add(refToRig(info, strap), { color: 0x111114, weights: W, detail: 8 });
  const top = surf(info, 0, Math.PI / 2 - 0.001, 0.02);
  const btn = grid(5, 10, (u, v) => { const a = u * TAU, l = v * Math.PI / 2; return [top[0] + Math.cos(l) * Math.sin(a) * 0.009, top[1] + Math.sin(l) * 0.006 - 0.001, top[2] + Math.cos(l) * Math.cos(a) * 0.009]; }, { wrapU: true });
  B.cloth.add(refToRig(info, btn), { color, weights: W });
}

/* ------------------------------------------------------------------ painters */
function chenille(g, text, x, y, size, fill, border, font = '"Russo One", "Arial Black", sans-serif') {
  // felt letter with stitched border and a fuzzy edge
  g.save();
  g.font = `${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = hex(shade(border, -0.4)); g.lineWidth = size * 0.26; g.strokeText(text, x, y);
  g.strokeStyle = hex(border); g.lineWidth = size * 0.2; g.strokeText(text, x, y);
  g.strokeStyle = hex(fill); g.lineWidth = size * 0.07; g.strokeText(text, x, y);
  g.fillStyle = hex(fill); g.fillText(text, x, y);
  g.restore();
}

function paintJacket(A, { CRIM, CREAM, BLUE, yj0, yj1, L, k, jk, jOpen }) {
  A.paint('torso', (g, w, h) => {
    const Y = (y) => h * (1 - (y - yj0) / (yj1 - yj0));
    // u spans theta from open(y) to 2PI-open(y); back centre = u 0.5
    const U = (th, y) => ((th - jOpen(y)) / (2 * Math.PI - 2 * jOpen(y))) * w;
    g.fillStyle = hex(CRIM); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 51, 14000, 0.07, true, 1.3); // wool
    // ribbed waistband: crimson with two cream stripes
    const yb = yj0 + 0.065 * k;
    g.fillStyle = hex(shade(CRIM, -0.12)); g.fillRect(0, Y(yb), w, h - Y(yb));
    for (const s of [0.018, 0.04]) { g.fillStyle = hex(CREAM); g.fillRect(0, Y(yj0 + (s + 0.008) * k), w, Y(yj0 + s * k) - Y(yj0 + (s + 0.008) * k)); }
    g.globalAlpha = 0.25; g.fillStyle = '#000';
    for (let x = 0; x < w; x += 4) g.fillRect(x, Y(yb), 1.5, h - Y(yb));
    g.globalAlpha = 1;
    // chenille "H" on the left chest (theta ~ +0.82)
    const hy = L.pecY + 0.025 * k;
    const circ = Math.PI * 2 * 0.29;
    g.save(); g.translate(U(0.85, hy), Y(hy)); g.scale(w / circ, h / (yj1 - yj0));
    chenille(g, 'H', 0, 0, 0.13 * k, CREAM, CRIM);
    g.restore();
    // back: arched HELLHOUNDS + big H + HELL HIGH
    g.save(); g.translate(w * 0.5, Y(L.pecY + 0.04 * k)); g.scale(w / circ, h / (yj1 - yj0));
    const word = 'HELLHOUNDS', R = 0.34, size = 0.062 * k;
    [...word].forEach((ch, i) => {
      const a = (i - (word.length - 1) / 2) * 0.1;
      g.save(); g.translate(Math.sin(a) * R, -Math.cos(a) * R + R + 0.02); g.rotate(a);
      chenille(g, ch, 0, 0, size, CREAM, CRIM);
      g.restore();
    });
    chenille(g, 'H', 0, 0.14, 0.17 * k, CREAM, CRIM);
    g.font = `${0.045 * k}px "Russo One", sans-serif`; g.textAlign = 'center'; g.fillStyle = hex(CREAM);
    g.fillText('HELL HIGH', 0, 0.28);
    g.restore();
    // shoulder seam shading
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, Y(L.clavY + 0.02 * k)); g.lineTo(w, Y(L.clavY + 0.02 * k)); g.stroke();
  });
}

function paintTankShorts(A, { WHITE, GREY, CRIM, SKIN, y0, y1, L, k, base }) {
  A.paint('extra', (g, w, h) => {
    const Y = (y) => h * (1 - (y - y0) / (y1 - y0));
    const yWb = L.hipY + 0.11 * k;
    g.fillStyle = hex(WHITE); g.fillRect(0, 0, w, Y(yWb));
    g.globalAlpha = 0.12; g.fillStyle = '#000';
    for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, Y(yWb)); // rib knit
    g.globalAlpha = 1;
    // scoop neck + arm holes: skin above the tank top's neckline
    g.fillStyle = hex(SKIN);
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(w, 0);
    const top = (u) => {
      const th = u * Math.PI * 2 - Math.PI;
      const front = Math.max(0, Math.cos(th)), back = Math.max(0, -Math.cos(th));
      const side = Math.abs(Math.sin(th));
      return L.clavY + 0.05 * k - 0.11 * k * Math.pow(front, 3) - 0.04 * k * Math.pow(back, 3) - 0.0 * side;
    };
    for (let i = 40; i >= 0; i--) g.lineTo((i / 40) * w, Y(top(i / 40)));
    g.closePath(); g.fill();
    // shorts
    g.fillStyle = hex(GREY); g.fillRect(0, Y(yWb), w, h);
    speckle(g, w, h - Y(yWb), 61, 3000, 0.12, true, 1.2);
    g.fillStyle = hex(shade(GREY, -0.25)); g.fillRect(0, Y(yWb), w, Y(yWb - 0.035 * k) - Y(yWb)); // elastic waistband
    for (const u of [0.25, 0.75]) { g.fillStyle = hex(CRIM); g.fillRect(u * w - 3, Y(yWb), 6, h); }
  });
}

function paintLeatherSleeves(A, { CREAM, CRIM, sBot, sTop, k }) {
  for (const side of ['armL', 'armR']) {
    A.paint(side, (g, w, h) => {
      g.fillStyle = hex(CREAM); g.fillRect(0, 0, w, h);
      // leather mottling + creases at the elbow
      speckle(g, w, h, side === 'armL' ? 71 : 72, 5000, 0.05, true, 2.5);
      g.strokeStyle = 'rgba(90,60,40,0.18)'; g.lineWidth = 2;
      for (let i = 0; i < 9; i++) { const y = h * (0.42 + i * 0.012); g.beginPath(); g.moveTo(w * 0.35, y); g.quadraticCurveTo(w * 0.5, y + 6, w * 0.65, y); g.stroke(); }
      // shoulder seam
      g.fillStyle = 'rgba(80,50,30,0.25)'; g.fillRect(0, h * 0.06, w, 3);
    });
  }
}

function paintSocks(A, { WHITE, CRIM, BLUE }) {
  A.paint('misc', (g, w, h) => {
    g.fillStyle = hex(WHITE); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 81, 2000, 0.08, false, 1.2);
    g.fillStyle = hex(CRIM); g.fillRect(0, h * 0.1, w, h * 0.07);
    g.fillStyle = hex(BLUE); g.fillRect(0, h * 0.22, w, h * 0.07);
    g.globalAlpha = 0.12; g.fillStyle = '#000';
    for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h * 0.35);
    g.globalAlpha = 1;
  });
}
