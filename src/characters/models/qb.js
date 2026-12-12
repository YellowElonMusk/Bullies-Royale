// Chad "Blindside" Maverick — varsity quarterback (owned by the Character builder).
// Silhouette: huge shoulder pads under a royal-blue #1 jersey (inverted triangle), tight white football pants
// with thigh/knee pads, blue socks, black cleats, frosted-tip swoop, eye black, smug grin.
import { smooth, gauss, agauss, lerp, clamp, TAU, grid, rigid } from './kit.js';
import { addHead } from './assemble.js';
import { hairCap, spike, refToRig } from './hair.js';
import { paintEye, paintFaceBase, hex, shade, outlinedText, speckle } from './textures.js';

export function buildQB(C) {
  const { body, B, atlas: A, L, k, meta } = C;
  const col = meta.colors;
  const BLUE = col.primary, WHITE = 0xf4f4f2, RED = col.accent, NAVY = 0x0d1838, SKIN = col.skin;

  // ------------------------------------------------------------------ torso: jersey over pads + pants top
  const cY = L.clavY;
  const y0 = L.crotchY - 0.03 * k, y1 = cY + 0.07 * k;
  const shape = body.torsoShape({
    a: [[y0, 0], [L.crotchY, 0.115], [L.crotchY + 0.03 * k, 0.17], [L.hipY, 0.192], [L.hipY + 0.09 * k, 0.19], [L.waistY, 0.186],
      [L.pecY - 0.11 * k, 0.2], [L.pecY, 0.226], [L.armpitY, 0.246], [cY - 0.05 * k, 0.315], [cY - 0.005 * k, 0.355], [cY + 0.025 * k, 0.335],
      [cY + 0.045 * k, 0.27], [cY + 0.058 * k, 0.17], [cY + 0.066 * k, 0.09], [y1, 0]],
    b: [[y0, 0], [L.crotchY, 0.075], [L.crotchY + 0.03 * k, 0.106], [L.hipY, 0.124], [L.hipY + 0.09 * k, 0.122], [L.waistY, 0.12],
      [L.pecY - 0.11 * k, 0.132], [L.pecY, 0.152], [L.armpitY, 0.155], [cY - 0.05 * k, 0.163], [cY - 0.005 * k, 0.166], [cY + 0.025 * k, 0.148],
      [cY + 0.045 * k, 0.115], [cY + 0.058 * k, 0.09], [cY + 0.066 * k, 0.07], [y1, 0]],
    zc: [[y0, 0], [L.hipY, -0.014], [L.waistY, 0.004], [L.pecY, 0.02], [cY, -0.004], [y1, -0.02]],
    n: [[y0, 2.2], [L.waistY, 2.3], [L.pecY, 2.5], [cY, 3.2], [y1, 2.6]],
  }, { pec: 0.012, glute: 0.016, blade: 0.006, lat: 0.004 });
  const torso = body.torsoSurface(shape, { y0, y1, rows: Math.round(46 * C.lod), cols: Math.round(52 * C.lod), capBottom: true, capTop: true });
  const tW = body.torsoWeights({ armBlend: 0.35, shoulderBlend: 0.75 });
  const yt = (y) => (y - y0) / (y1 - y0);
  B.cloth.add(torso, { uv: (u, y) => A.uv('torso', u, yt(y)), weights: tW, detail: 3 });

  // neckline of the yoke: y where the jersey's radius equals r, per angle (the yoke top is nearly flat, so
  // collar features are defined by radius, not height)
  const radAt = (th, y) => { const p = shape(th, y); return Math.hypot(p[0], p[2] - shape.Z(y)); };
  const necklineY = (th, r) => { let lo = y1 - 0.09 * k, hi = y1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (radAt(th, m) > r) lo = m; else hi = m; } return (lo + hi) / 2; };
  const rc = 0.08 * k, thV = 0.42;
  const vR = (th) => rc + 0.05 * k * Math.max(0, 1 - Math.abs(th) / thV); // V-neck dips forward
  const collar = grid(3, 72, (u, v) => {
    const th = u * TAU - Math.PI;
    const r = vR(th) + v * 0.02 * k;
    return shape(th, necklineY(th, r), 0.003 + 0.004 * Math.sin(v * Math.PI));
  }, { wrapU: true });
  B.cloth.add(collar, { color: (p, u, v) => (v < 0.3 || v > 0.7 ? WHITE : RED), weights: tW, detail: 6 });

  // ------------------------------------------------------------------ arms: jersey sleeves over the pads, bare arms, tape, hands
  const armR = body.armRadius({ delt: 0.085, bicep: 0.064, elbow: 0.047, fore: 0.058, wrist: 0.034, bicepPeak: 0.016, tricepPeak: 0.012, foreBulge: 0.012 });
  const sTop = cY + 0.01 * k, sBot = L.armpitY - 0.035 * k;
  for (const sd of [1, -1]) {
    const aW = body.armWeights(sd, { clavBlend: 0.45 });
    const sl = body.limb(sd, {
      cx: L.shX + 0.01 * k, topY: sTop, botY: sBot, rows: 10, cols: 24,
      radius: (y, th) => armR(y, th) + (0.012 + 0.03 * Math.sin(Math.PI * Math.min(1, (y - sBot) / (sTop - sBot) * 1.15))) * (1 + 0.15 * Math.sin(th)) * k,
    });
    B.cloth.add(sl, { uv: (u, y) => A.uv(sd > 0 ? 'armL' : 'armR', u, (y - sBot) / (sTop - sBot)), weights: aW, detail: 3 });
    const arm = body.limb(sd, { cx: L.shX, topY: sTop - 0.04 * k, botY: L.wristY - 0.012 * k, rows: 26, cols: 20, capTop: 0.03 * k, radius: armR });
    B.skin.add(arm, { color: SKIN, weights: aW, detail: 6 });
    const wb = body.limb(sd, { cx: L.shX, topY: L.wristY + 0.08 * k, botY: L.wristY + 0.012 * k, rows: 3, cols: 18, radius: (y, th) => armR(y, th) + 0.006 * k });
    B.cloth.add(wb, { color: 0xf3f1ea, weights: aW, detail: 6 });
    for (const hs of body.hand(sd, { scale: 1.22, curl: 0.82 })) B.skin.add(hs, { color: SKIN, weights: aW, detail: 6 });
  }

  // ------------------------------------------------------------------ legs: pants (thigh + knee pads) + socks, cleats
  const legR = body.legRadius({ hip: 0.12, thigh: 0.108, knee: 0.068, calf: 0.074, ankle: 0.041, quad: 0.012, calfPeak: 0.012 });
  const lTop = L.hipY + 0.1 * k, lBot = L.ankleY - 0.025 * k;
  for (const sd of [1, -1]) {
    const leg = body.limb(sd, {
      cx: L.hipX, topY: lTop, botY: lBot, rows: 36, cols: 24, capTop: 0.1 * k,
      radius: (y, th) => legR(y, th) + 0.004 * k
        + 0.02 * k * gauss(y, L.kneeY + 0.01 * k, 0.045 * k) * agauss(th, 0, 0.9) // knee pad
        + 0.012 * k * gauss(y, L.kneeY + 0.22 * k, 0.08 * k) * agauss(th, 0.2, 0.8), // thigh pad
    });
    B.cloth.add(leg, { uv: (u, y) => A.uv('extra', u, (y - lBot) / (lTop - lBot)), weights: body.legWeights(sd), detail: 3 });
    const shoe = body.shoe(sd, { len: 0.33, width: 0.06, height: 0.07, collar: 0.115, heel: 0.075 });
    B.leather.add(shoe, {
      color: (p, u, v) => {
        if (p[1] < 0.02 * k) return 0xefefef; // sole
        const side = Math.abs(Math.sin((u - 0.5) * TAU));
        if (side > 0.85 && v > 0.3 && v < 0.78 && p[1] < 0.065 * k && p[1] > 0.03 * k) return 0xf2f2f2; // side flash
        return v < 0.16 ? RED : 0x141418;
      },
      weights: body.footWeights(sd), detail: 5,
    });
  }

  // ------------------------------------------------------------------ neck
  const neck = body.neckSurface({ r0: 0.08, r1: 0.07, rTop: 0.064 });
  B.skin.add(neck, { color: SKIN, weights: body.neckWeights(), detail: 6 });

  // ------------------------------------------------------------------ head
  const info = addHead(C, {
    head: {
      scale: 1.15,
      jaw: [0, -0.004, 0.035, 0.068, 0.055, 0.072],
      gonion: [0.06, -0.01, -0.002, 0.03, 0.03, 0.033],
      chin: [0, -0.042, 0.086, 0.034, 0.027, 0.027],
      nose: { top: [0, 0.078, 0.096], tip: [0, 0.036, 0.123], rTop: 0.0098, rTip: 0.0155, wing: [0.0155, 0.031, 0.107], rWing: 0.0112 },
      eye: { tilt: 0.05 },
      colors: { skin: SKIN, lip: 0xb5695c, brow: 0x7a5426, lid: 0xd9a383 },
    },
    expr: { neutral: { smileL: 0.25, smileR: 0.05 } },
  });

  // ------------------------------------------------------------------ hair: faded sides, voluminous top, frosted swoop
  const ROOT = 0x5e4120, MID = 0xb8893e, TIP = 0xfaf0c4;
  const W = rigid('head');
  const cap = hairCap(info, {
    thick: (phi, lat) => lerp(0.0035, 0.017, smooth(0.35, 1.0, lat)) * (1 - 0.4 * smooth(1.5, 2.6, Math.abs(phi))),
    hairline: [[0, 0.8], [0.35, 0.86], [0.7, 0.78], [1.05, 0.6], [1.3, 0.3], [1.45, -0.1], [1.58, -0.1], [1.68, 0.34], [2.05, 0.36], [2.35, 0.0], [2.75, -0.5], [Math.PI, -0.62]],
    feather: 0.06,
  });
  const latOf = (p) => { const r = [(p[0] - info.HP.x) / info.s - info.C[0], (p[1] - info.HP.y) / info.s - info.C[1], (p[2] - info.HP.z) / info.s - info.C[2]]; return Math.atan2(r[1], Math.hypot(r[0], r[2])); };
  B.hair.add(refToRig(info, cap), { color: (p) => (latOf(p) > 0.8 ? MID : ROOT), weights: W, detail: 20 });
  const tipCol = (p, u, v) => (v < 0.35 ? MID : v < 0.6 ? shade(TIP, -0.15) : TIP);
  const hairRng = C.ctx.layout.makeRng(101);
  // front swoop: spikes rising off the hairline, swept up and over to his left
  for (let i = 0; i < 7; i++) {
    const f = i / 6;
    const phi = lerp(-0.8, 0.7, f), lat = 0.86 + 0.04 * Math.sin(i * 2.1);
    B.hair.add(refToRig(info, spike(info, phi, lat, {
      len: 0.062 - 0.01 * Math.abs(f - 0.35), w: 0.024, t: 0.012, heading: [0.3, 0.85, 0.45, 0.3 + 0.2 * f], bend: [0.8, -0.2, -0.4], bendAmt: 0.55,
    })), { color: tipCol, weights: W, detail: 14 });
  }
  // spiky top: short gelled spikes, frosted tips
  for (let i = 0; i < 26; i++) {
    const phi = (hairRng() * 2 - 1) * 1.55, lat = 1.0 + hairRng() * 0.48;
    if (Math.abs(phi) > 1.25 && lat < 1.15) continue;
    B.hair.add(refToRig(info, spike(info, phi, lat, {
      len: 0.032 + hairRng() * 0.016, w: 0.019, t: 0.011, heading: [0.8, 0.45, 0.05, 0.25], bend: [0.4, 0.1, -0.6], bendAmt: 0.35, rows: 7, cols: 6,
    })), { color: tipCol, weights: W, detail: 14 });
  }

  // ------------------------------------------------------------------ textures
  paintEye(A, { iris: 0x3d7fd1, irisFrac: 0.5 });
  paintFaceBase(A, {
    extra: (g, w, h, uvAt) => {
      // eye black: a greasy rounded stripe on each cheekbone
      for (const s of [-1, 1]) {
        const [x0, yy] = uvAt(s * 0.036, 0.04);
        g.save(); g.translate(x0, yy); g.rotate(s * 0.06);
        g.fillStyle = 'rgba(14,12,14,0.95)';
        const rw = w * 0.05, rh = h * 0.016;
        g.beginPath(); g.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      const [jx, jy] = uvAt(0, -0.03);
      const gr = g.createRadialGradient(jx, jy, 0, jx, jy, w * 0.3);
      gr.addColorStop(0, 'rgba(120,85,60,0.14)'); gr.addColorStop(1, 'rgba(120,85,60,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    },
  });
  paintJersey(A, { BLUE, WHITE, RED, NAVY, y0, y1, L, k, shape, thV, vY: (th) => necklineY(th, vR(th)), neckY: (th) => necklineY(th, rc - 0.01 * k) });
  paintSleeves(A, { BLUE, WHITE, RED, sBot, sTop, k });
  paintPants(A, { BLUE, WHITE, RED, NAVY, lBot, lTop, L, k });

  return { info, defaultExpr: 'smug', props: { football: makeFootball } };
}

/* ------------------------------------------------------------------ painters */
function ellipsePerimeter(a, b) { return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); }

function paintJersey(A, { BLUE, WHITE, RED, NAVY, y0, y1, L, k, shape, vY, thV, neckY }) {
  A.paint('torso', (g, w, h) => {
    const Y = (y) => h * (1 - (y - y0) / (y1 - y0));
    const U = (th) => (th + Math.PI) / (2 * Math.PI) * w;
    const sy = h / (y1 - y0);
    const sxAt = (y) => w / ellipsePerimeter(Math.max(0.02, shape.A(y)), Math.max(0.02, shape.B(y))); // px per metre at height y
    const yJ = L.hipY + 0.11 * k; // jersey hem (tucked under the belt)
    g.fillStyle = hex(WHITE); g.fillRect(0, Y(yJ), w, h);
    speckle(g, w, h, 6, 2500, 0.04);
    g.fillStyle = hex(BLUE); g.fillRect(0, 0, w, Y(yJ));
    speckle(g, w, Y(yJ), 7, 6000, 0.06);
    // mesh side panels under the arms: red with white piping
    for (const u of [0.25, 0.75]) {
      const top = Y(L.armpitY + 0.02 * k), bot = Y(L.waistY - 0.04 * k);
      g.fillStyle = hex(WHITE); g.fillRect(u * w - 34, top, 68, bot - top);
      g.fillStyle = hex(RED); g.fillRect(u * w - 26, top, 52, bot - top);
    }
    // pants side stripes
    for (const u of [0.25, 0.75]) {
      g.fillStyle = hex(NAVY); g.fillRect(u * w - 16, Y(yJ), 32, h);
      g.fillStyle = hex(RED); g.fillRect(u * w - 6, Y(yJ), 12, h);
    }
    // belt + buckle
    const bTop = Y(L.hipY + 0.145 * k), bBot = Y(L.hipY + 0.105 * k);
    g.fillStyle = hex(NAVY); g.fillRect(0, bTop, w, bBot - bTop);
    g.fillStyle = '#c9cbd2'; g.fillRect(w * 0.5 - 14, bTop + 2, 28, bBot - bTop - 4);
    // numbers in metric units (scale by local px/m so they are not stretched)
    const num = (cx, cyM, hM) => {
      g.save(); g.translate(cx, Y(cyM)); g.scale(sxAt(cyM), sy);
      const font = `${hM}px "Russo One", "Arial Black", Impact, sans-serif`;
      outlinedText(g, '1', 0, 0, font, hex(WHITE), [{ color: hex(WHITE), width: hM * 0.2 }, { color: hex(RED), width: hM * 0.14 }, { color: hex(WHITE), width: hM * 0.05 }]);
      g.restore();
    };
    num(w * 0.5, L.pecY - 0.05 * k, 0.3 * k);
    num(0, L.pecY - 0.03 * k, 0.34 * k); num(w, L.pecY - 0.03 * k, 0.34 * k);
    for (const cx of [0, w]) {
      const yy = L.armpitY + 0.08 * k;
      g.save(); g.translate(cx, Y(yy)); g.scale(sxAt(yy), sy);
      outlinedText(g, 'MAVERICK', 0, 0, `${0.06 * k}px "Russo One", "Arial Black", sans-serif`, hex(WHITE), [{ color: hex(NAVY), width: 0.008 }]);
      g.restore();
    }
    // inside of the V-neck: dark undershirt
    g.fillStyle = '#121a33';
    g.beginPath();
    for (let i = 0; i <= 40; i++) { const th = -thV + (2 * thV * i) / 40; g.lineTo(U(th), Y(vY(th))); }
    for (let i = 40; i >= 0; i--) { const th = -thV + (2 * thV * i) / 40; g.lineTo(U(th), Y(neckY(th))); }
    g.closePath(); g.fill();
    // everything above the neckline (hidden under the neck) stays dark too, so gaps never flash blue
    g.fillRect(0, 0, w, Math.max(0, Y(y1 - 0.004 * k)));
    // pad seam shading on the yoke
    g.strokeStyle = 'rgba(0,0,30,0.3)'; g.lineWidth = 3;
    for (const u of [0.32, 0.68]) { g.beginPath(); g.moveTo(u * w, 0); g.lineTo(u * w, Y(L.armpitY + 0.04)); g.stroke(); }
  });
}

function paintSleeves(A, { BLUE, WHITE, RED, sBot, sTop, k }) {
  for (const side of ['armL', 'armR']) {
    A.paint(side, (g, w, h) => {
      const Y = (y) => h * (1 - (y - sBot) / (sTop - sBot));
      g.fillStyle = hex(BLUE); g.fillRect(0, 0, w, h);
      speckle(g, w, h, side === 'armL' ? 21 : 22, 2500, 0.06);
      const yb = sBot + 0.012 * k;
      g.fillStyle = hex(WHITE); g.fillRect(0, Y(yb + 0.05 * k), w, Y(yb) - Y(yb + 0.05 * k));
      g.fillStyle = hex(RED); g.fillRect(0, Y(yb + 0.037 * k), w, Y(yb + 0.013 * k) - Y(yb + 0.037 * k));
      g.fillStyle = '#0b1640'; g.fillRect(0, Y(sBot + 0.012 * k), w, h);
      g.save(); g.translate(w * 0.75, Y(sBot + 0.135 * k)); g.scale(w / 0.62, h / (sTop - sBot));
      outlinedText(g, '1', 0, 0, `${0.085 * k}px "Russo One", "Arial Black", sans-serif`, hex(WHITE), [{ color: hex(RED), width: 0.014 }]);
      g.restore();
    });
  }
}

function paintPants(A, { BLUE, WHITE, RED, NAVY, lBot, lTop, L, k }) {
  A.paint('extra', (g, w, h) => {
    const Y = (y) => h * (1 - (y - lBot) / (lTop - lBot));
    const yHem = L.kneeY - 0.13 * k;
    g.fillStyle = hex(WHITE); g.fillRect(0, 0, w, Y(yHem));
    speckle(g, w, Y(yHem), 31, 3000, 0.05);
    g.fillStyle = hex(NAVY); g.fillRect(w * 0.75 - 9, 0, 18, Y(yHem));
    g.fillStyle = hex(RED); g.fillRect(w * 0.75 - 3, 0, 6, Y(yHem));
    g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(w * 0.5, Y(L.kneeY + 0.01 * k), w * 0.14, (Y(L.kneeY - 0.05 * k) - Y(L.kneeY + 0.07 * k)) / 2, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#d0d0d0'; g.fillRect(0, Y(yHem), w, Y(yHem - 0.015 * k) - Y(yHem));
    g.fillStyle = hex(BLUE); g.fillRect(0, Y(yHem - 0.015 * k), w, h);
    speckle(g, w, h - Y(yHem), 32, 1500, 0.08);
    for (const yy of [L.kneeY - 0.24 * k, L.kneeY - 0.29 * k]) { g.fillStyle = hex(WHITE); g.fillRect(0, Y(yy + 0.014 * k), w, Y(yy) - Y(yy + 0.014 * k)); }
  });
}

/** Leather football (prop): lathe along +Z with white stripes and laces. */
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
