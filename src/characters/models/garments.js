// Bullies Royale — shared garments for the character models (owned by the Character builder).
//
//  * varsityJacket(): open-front varsity / sukajan jacket — body shell with lining, blousing over a rib-knit hem
//    band, rib stand collar that runs down the front edges into a V, roomy set-in sleeves (bunched above the cuffs),
//    rib cuffs, snaps. Returns mapping helpers so a character's painter can place patches / lettering / embroidery
//    in metric units on the arc-length-parametrised body (u proportional to arc length around each row).
//  * chunkySneaker(): thick-soled trainer (upper + midsole/outsole + laces).
//  * stripes(): colour function for rib-knit trims.
//  * painters: chenille felt lettering, varsity block numbers, dirt / wear, hellhound emblem, embroidered dragon,
//    sun disc over waves (deliberately NO rising-sun rays — see ART_BIBLE §8).
// Everything is generated once at load time in rig rest pose (see body.js for conventions).
import { grid, shell, curve, smooth, gauss, agauss, lerp, clamp, TAU, capR, sweep, splinePath, spow } from './kit.js';
import { arcTable } from './body.js';
import { hex, shade, speckle } from './textures.js';
import { makeRng } from '../../config.js';

/** Colour function for rib-knit bands: f in [0,1] across the band -> hex. list = [[f0, f1, hex], ...] over `base`. */
export function stripes(base, list) {
  return (f) => {
    for (const [a, b, c] of list) if (f >= a && f <= b) return c;
    return base;
  };
}

/* ================================================================== varsity jacket */
/**
 * o = {
 *   keys, feat            torso-shape keys/features of the jacket body (body.torsoShape)
 *   yHem0, yHem1          rib hem band bottom / top;  yTop: neckline height;  yLapel: where the collar V ends
 *   edgeX                 curve keys [[y, half gap between the front edges (m)]]
 *   lapel                 curve keys [[y, extra opening angle (rad)]] (0 below yLapel, opening the V above it)
 *   bodyFamily, region    material family + atlas region of the body shell ('cloth' wool / 'satin' sukajan)
 *   lining                hex or fn(p,u,v) for the inside
 *   rib: { hem(f), collar(f), cuff(f) } stripe colour fns;  collarH, hemThick
 *   sleeve: { family, regionL, regionR, armR (body.armRadius fn), fit, ease, bunch, top, cuffLen, color? }
 *   snaps: { n, color, inset }
 *   hand: body.hand() options (or null to skip hands)
 * }
 */
export function varsityJacket(C, o) {
  const { body, B, atlas: A, L, k } = C;
  const lod = C.lod;
  const shape = body.torsoShape(o.keys, o.feat || { blade: 0.005, groove: 0 });
  const yj0 = o.yHem0, yh1 = o.yHem1, yj1 = o.yTop, yLap = o.yLapel;
  const edgeX = curve(o.edgeX), lapel = curve(o.lapel);
  const open = (y) => Math.asin(clamp(edgeX(y) / Math.max(0.05, shape.A(y)), 0.02, 0.97)) + lapel(y);
  const tW = body.torsoWeights({ armBlend: 0.38, shoulderBlend: 0.75, thighBlend: 0.25 });
  const thick = 0.008 * k;

  // ---- body shell: tucks into the hem band at the bottom, blouses just above it
  const yb0 = yh1 - 0.016 * k;
  const blouse = o.blouse ?? true;
  const ribF = o.ribFamily || 'knit';
  const bodyInfl = blouse ? (y) => -0.014 * k * smooth(yh1 + 0.004 * k, yb0, y) + 0.007 * k * gauss(y, yh1 + 0.035 * k, 0.03 * k) : (y) => 0;
  const bodyS = body.torsoSurface(shape, {
    y0: yb0, y1: yj1, rows: Math.round(36 * lod), cols: Math.round(56 * lod), open, inflateFn: bodyInfl, arcU: true,
    density: (y) => 1 + 1.2 * gauss(y, yh1, 0.04 * k) + 0.8 * gauss(y, L.clavY, 0.08 * k),
  });
  const bs = shell(bodyS, thick, { rimV0: false, rimV1: true, rimU: true });
  const tY = (y) => (y - yb0) / (yj1 - yb0);
  B[o.bodyFamily].add(bs.outer, { uv: (u, y) => A.uv(o.region, u, tY(y)), weights: tW, detail: o.bodyDetail ?? 3.5 });
  B[o.bodyFamily].add(bs.inner, { color: o.lining, weights: tW, detail: 3.5 });

  // ---- rib hem band (knit), cinched below the blouse
  const hemInfl = blouse ? (y) => lerp(-0.012, -0.006, smooth(yj0, yh1, y)) * k : (y) => 0.001 * k;
  const hemS = body.torsoSurface(shape, { y0: yj0, y1: yh1, rows: 5, cols: Math.round(56 * lod), open, inflateFn: hemInfl, arcU: true, density: () => 1 });
  const hs = shell(hemS, o.hemThick ?? 0.007 * k, { rimV0: true, rimV1: false, rimU: true });
  const hemCol = (p) => o.rib.hem(clamp((p[1] - yj0) / (yh1 - yj0), 0, 1));
  B[ribF].add(hs.outer, { color: hemCol, weights: tW, detail: 15 });
  B[ribF].add(hs.inner, { color: hemCol, weights: tW, detail: 15 });

  // ---- rib collar: path = left front edge (yLapel -> yTop), around the back of the neck, right edge back down
  {
    const pts = [], dirs = [], hts = [];
    const nE = 14, nR = 40;
    const sideN = (th) => [Math.sin(th), 0, Math.cos(th)];
    const tangentAt = (th, y, sgn) => { const a = shape(th, y, 0), b = shape(th + 0.02 * sgn, y, 0); const d = [b[0] - a[0], 0, b[2] - a[2]]; const l = Math.hypot(d[0], d[2]) || 1; return [d[0] / l, 0, d[2] / l]; };
    const hBack = o.collarH ?? 0.052 * k, hEdge = (o.collarEdgeH ?? 0.034) * k;
    const pushE = (y, sd) => {
      const th = sd > 0 ? open(y) : TAU - open(y);
      const p = shape(th, y, thick * 0.6);
      const tg = tangentAt(th, y, sd > 0 ? 1 : -1); // away from the opening, lying on the chest
      const n = sideN(th);
      const f = o.camp ? 0 : smooth(yLap, yj1, y);
      // camp collar: the revers lie on the chest, angled out and a little down, all the way up to the neck
      const d = o.camp ? [tg[0] + n[0] * 0.12, -0.25 * smooth(yj1, yLap, y), tg[2] + n[2] * 0.12] : [tg[0] * (1 - f) + n[0] * 0.1, f * 0.85 + 0.15 * (1 - f) * 0.3, tg[2] * (1 - f) + n[2] * 0.1];
      pts.push(p); dirs.push(d); hts.push(lerp(hEdge, hBack * 0.9, f));
    };
    for (let i = 0; i <= nE; i++) pushE(lerp(yLap, yj1, i / nE), 1);
    const o1 = open(yj1);
    for (let i = 1; i < nR; i++) {
      const th = lerp(o1, TAU - o1, i / nR);
      const p = shape(th, yj1, thick * 0.6), n = sideN(th);
      // camp collar: folded over, lying back and down over the yoke instead of standing round the neck
      pts.push(p); dirs.push(o.camp ? [n[0], -0.45, n[2]] : [n[0] * 0.18, 1, n[2] * 0.18]); hts.push(hBack);
    }
    for (let i = nE; i >= 0; i--) pushE(lerp(yLap, yj1, i / nE), -1);
    // arc-length resample
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    const at = (arr, u) => {
      const t = u * acc[acc.length - 1];
      let i = 1;
      while (i < acc.length - 1 && acc[i] < t) i++;
      const f = clamp((t - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]), 0, 1);
      const a = arr[i - 1], b = arr[i];
      return Array.isArray(a) ? [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)] : lerp(a, b, f);
    };
    const cols = Math.round(110 * lod);
    const collar = grid(4, cols, (u, v) => {
      const p = at(pts, u), d = at(dirs, u);
      const dl = Math.hypot(d[0], d[1], d[2]) || 1;
      const h = at(hts, u) * capR(u, 1, 0.012, 0.012);
      // rolled outer edge: the band bows outwards a little in the middle
      const n = [p[0], 0, p[2] - shape.Z(p[1])], nl = Math.hypot(n[0], n[2]) || 1;
      const bow = 0.004 * k * Math.sin(v * Math.PI);
      return [p[0] + (d[0] / dl) * h * v + (n[0] / nl) * bow, p[1] + (d[1] / dl) * h * v, p[2] + (d[2] / dl) * h * v + (n[2] / nl) * bow];
    });
    const cs = shell(collar, 0.006 * k, { rimV0: false, rimV1: true, rimU: true });
    const colCol = (p, u, v) => o.rib.collar(clamp(v, 0, 1));
    B[ribF].add(cs.outer, { color: colCol, weights: tW, detail: 15 });
    B[ribF].add(cs.inner, { color: colCol, weights: tW, detail: 15 });
  }

  // ---- snaps along both front edges (below the collar V)
  if (o.snaps) {
    const sn = o.snaps;
    for (const sd of [1, -1]) {
      for (let i = 0; i < sn.n; i++) {
        const y = lerp(yh1 + 0.04 * k, yLap - 0.03 * k, i / Math.max(1, sn.n - 1));
        const th = sd * (open(y) + (sn.inset ?? 0.06));
        const c = shape(th, y, thick * 0.9);
        const nx = Math.sin(th), nz = Math.cos(th), tx = Math.cos(th), tz = -Math.sin(th);
        const r = (sn.r ?? 0.0075) * k;
        const snap = grid(3, 8, (u, v) => {
          const a = u * TAU, l = v * Math.PI * 0.5;
          const lx = Math.cos(l) * Math.cos(a) * r, ly = Math.cos(l) * Math.sin(a) * r, ln = Math.sin(l) * r * 0.5;
          return [c[0] + tx * lx + nx * ln, c[1] + ly, c[2] + tz * lx + nz * ln];
        }, { wrapU: true });
        B.metal.add(snap, { color: sn.color, weights: tW });
      }
    }
  }

  // ---- sleeves, rib cuffs, wrists, hands
  const S = o.sleeve;
  const short = S.endY != null; // short sleeve ending at S.endY (shirt), forearm left bare
  const cuffBot = short ? S.endY : L.wristY + 0.004 * k, cuffTop = cuffBot + (S.cuffLen ?? 0.075) * k;
  const sTop = L.clavY + (S.top ?? 0.03) * k, sBot = cuffTop - 0.012 * k;
  const armR = S.armR;
  for (const sd of [1, -1]) {
    const aW = body.armWeights(sd, { clavBlend: 0.42 });
    const region = sd > 0 ? S.regionL : S.regionR;
    const sl = body.limb(sd, {
      cx: L.shX + (S.dx ?? 0.004) * k, topY: sTop, botY: sBot, rows: Math.round(30 * lod), cols: Math.round(26 * lod), capTop: (S.cap ?? 0.07) * k,
      radius: (y, th) => {
        const f = (y - sBot) / (sTop - sBot);
        let r = armR(y, th) * (S.fit ?? 0.92) + (S.ease ?? 0.03) * k;
        // bunching above the cuff + a few soft compression folds at the elbow
        r += (S.bunch ?? 0.012) * k * smooth(0.3, 0.02, f) * (0.6 + 0.4 * Math.sin(y * 210 + th * 1.5));
        r += 0.005 * k * gauss(y, L.elbowY, 0.05 * k) * Math.sin(y * 160 + 2 * th);
        // the very bottom tucks under the cuff
        if (!short) r -= 0.022 * k * smooth(0.05, 0.0, f);
        return r;
      },
    });
    const opts = { weights: aW, detail: S.detail ?? 4 };
    if (region) opts.uv = (u, y) => A.uv(region, u, (y - sBot) / (sTop - sBot));
    else opts.color = S.color;
    B[S.family].add(sl, opts);
    const cuff = body.limb(sd, {
      cx: L.shX, topY: cuffTop, botY: cuffBot, rows: 5, cols: Math.round(26 * lod),
      radius: short ? (y, th) => armR(y, th) * (S.fit ?? 0.92) + (S.ease ?? 0.03) * k + 0.004 * k : (y, th) => armR(y, th) * 0.9 + 0.011 * k + 0.004 * k * smooth(cuffBot, cuffTop, y),
    });
    const cfs = shell(cuff, 0.006 * k, { rimV0: true, rimV1: false, rimU: false });
    const cuffCol = (p) => o.rib.cuff(clamp((p[1] - cuffBot) / (cuffTop - cuffBot), 0, 1));
    B[ribF].add(cfs.outer, { color: cuffCol, weights: aW, detail: 15 });
    B[ribF].add(cfs.inner, { color: cuffCol, weights: aW, detail: 15 });
    const wr = body.limb(sd, { cx: L.shX, topY: cuffTop - 0.01 * k, botY: L.wristY - 0.012 * k, rows: short ? Math.round(16 * lod) : 4, cols: short ? Math.round(18 * lod) : 16, radius: armR });
    const wOpts = { color: o.skin, weights: aW, detail: 6 };
    if (short && o.skinRegion) wOpts.uv = (u, y) => A.uv(sd > 0 ? o.skinRegion[0] : o.skinRegion[1], u, clamp((y - L.wristY + 0.012 * k) / (cuffTop - L.wristY + 0.002 * k), 0, 1));
    B.skin.add(wr, wOpts);
    if (o.hand) for (const h of body.hand(sd, o.hand)) B.skin.add(h, { color: o.skin, weights: aW, detail: 6 });
  }

  // ---- painter helpers (metric placement on the arc-length parametrised body)
  const tables = new Map();
  const table = (y) => {
    const key = Math.round(y * 2000);
    let t = tables.get(key);
    if (!t) { t = arcTable(shape, y, open(y), TAU - open(y), bodyInfl(y)); tables.set(key, t); }
    return t;
  };
  /** Paint the body tile: fn(g, w, h, M) with M.X(th, y) px, M.Y(y) px, M.ppmX(y) px/m around, M.ppmY px/m up. */
  const paintBody = (fn) => A.paint(o.region, (g, w, h) => {
    const M = {
      X: (th, y) => table(y).uAt(th) * w,
      Y: (y) => h * (1 - tY(y)),
      ppmX: (y) => w / table(y).length,
      ppmY: h / (yj1 - yb0),
      open, yb0, yj1, yh1, w, h,
      /** run draw(g) in a local frame centred on (th, y) whose units are metres (x along the surface, y up). */
      at(th, y, draw) { g.save(); g.translate(M.X(th, y), M.Y(y)); g.scale(M.ppmX(y), M.ppmY); draw(g); g.restore(); },
    };
    fn(g, w, h, M);
  });
  return { shape, open, yj0, yh1, yj1, yb0, tW, paintBody, sTop, sBot, cuffTop };
}

/* ================================================================== chunky trainers */
/**
 * Thick-soled trainer: rounded upper (leather family), midsole + outsole wedge (cloth family, matte), laces.
 * o: len, width, height, collar, heel, sole (midsole height), colors { upper(p,u,v)->hex, sole, outsole, lace }
 */
export function chunkySneaker(C, side, o = {}) {
  const { body, B, L, k } = C;
  const sole = (o.sole ?? 0.034) * k;
  const fW = body.footWeights(side);
  const up = body.shoe(side, { len: o.len ?? 0.31, width: o.width ?? 0.058, height: o.height ?? 0.068, collar: o.collar ?? 0.12, heel: o.heel ?? 0.07 });
  for (let i = 0; i < up.n; i++) up.pos[i * 3 + 1] += sole * 0.82;
  B.leather.add(up, { color: o.upper, weights: fW, detail: 5 });
  // sole: rounded-rectangle section swept heel -> toe, slightly wider than the upper; toe spring at the front
  const len = (o.len ?? 0.31) * k + 0.012 * k, wid = (o.width ?? 0.058) * k + 0.007 * k, z0 = -(o.heel ?? 0.07) * k - 0.008 * k;
  const cx = side * L.hipX;
  const halfW = curve([[0, wid * 0.76], [0.22, wid * 0.86], [0.6, wid * 1.04], [0.84, wid * 0.96], [1, wid * 0.66]]);
  const S = grid(Math.round(26 * C.lod), Math.round(28 * C.lod), (u, v) => {
    const th = u * TAU - Math.PI;
    const end = capR(v, 1, 0.06, 0.1);
    const w = halfW(v) * Math.max(0.0001, Math.sqrt(end));
    const spring = 0.018 * k * smooth(0.78, 1, v) ** 2;
    const s = Math.sin(th), c = Math.cos(th);
    const x = spow(s, 0.35) * w;
    const yy = (0.5 + 0.5 * spow(c, 0.3)) * sole * (0.55 + 0.45 * end) + spring;
    return [cx + side * x, yy, z0 + v * len];
  }, { wrapU: true });
  const soleCol = (p, u, v) => {
    const y = p[1] - 0.018 * k * smooth(0.78, 1, (p[2] - z0) / len) ** 2;
    if (y < 0.007 * k) return o.colors?.outsole ?? 0x3a3a40;
    if (Math.abs(y - sole * 0.55) < 0.0025 * k) return shade(o.colors?.sole ?? 0xf0ede6, -0.12); // moulded groove
    return o.colors?.sole ?? 0xf0ede6;
  };
  B.cloth.add(S, { color: soleCol, weights: fW, detail: 8 });
  // laces: short flat tubes across the instep
  const lace = o.colors?.lace ?? 0xf4f2ee;
  for (let i = 0; i < 5; i++) {
    const zz = z0 + len * lerp(0.42, 0.66, i / 4);
    const yTop = sole * 0.82 + lerp(0.084, 0.064, i / 4) * k;
    const hw = lerp(0.024, 0.029, i / 4) * k;
    const path = splinePath([[cx - hw, yTop - 0.008 * k, zz], [cx, yTop + 0.003 * k, zz + 0.004 * k], [cx + hw, yTop - 0.008 * k, zz]]);
    B.cloth.add(sweep(5, 4, path, (u, v) => [0.0032 * k * capR(v, 1, 0.08, 0.08), 0.0014 * k], { up0: [0, 1, 0] }), { color: lace, weights: fW });
  }
}

/* ================================================================== painters */
/** Varsity block font stack (slab serif; Rockwell ships on iOS, DejaVu Serif Bold on the Linux test machine). */
export const BLOCK_FONT = 'Rockwell, "Roboto Slab", "DejaVu Serif", Georgia, serif';

/** Chenille felt letter(s) at (x,y) (font units = current transform units): bevel border, felt fill, fuzz. */
export function chenille(g, text, x, y, size, { fill, border, outline, font = BLOCK_FONT, weight = 900, fuzz = 0.06, seed = 5 }) {
  g.save();
  g.font = `${weight} ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (outline) { g.strokeStyle = hex(outline); g.lineWidth = size * 0.17; g.strokeText(text, x, y); }
  g.strokeStyle = hex(shade(border, -0.35)); g.lineWidth = size * 0.11; g.strokeText(text, x, y);
  g.strokeStyle = hex(border); g.lineWidth = size * 0.075; g.strokeText(text, x, y);
  g.fillStyle = hex(fill); g.fillText(text, x, y);
  // felt shading: darker towards the bottom, lighter top — drawn as the glyphs themselves (a source-atop rect on the
  // opaque atlas shaded the whole box behind the letter: light boxes/fans on the jacket)
  const gr = g.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
  gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(60,40,20,0.22)');
  g.fillStyle = gr; g.fillText(text, x, y);
  g.restore();
  // fuzz: tiny random flecks around the felt
  const rng = makeRng(seed);
  g.save();
  for (let i = 0; i < 160; i++) {
    g.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,' + (fuzz * rng()).toFixed(3) + ')' : 'rgba(0,0,0,' + (fuzz * rng()).toFixed(3) + ')';
    const s = size * 0.02 * (0.5 + rng());
    g.fillRect(x + (rng() - 0.5) * size * text.length * 0.8, y + (rng() - 0.5) * size, s, s);
  }
  g.restore();
}

/** Dirt / grass stains: soft blotches + grain, deterministic. Draws in the current transform. */
export function dirt(g, cx, cy, rx, ry, { seed = 1, count = 14, color = [92, 72, 48], alpha = 0.35 } = {}) {
  const rng = makeRng(seed);
  g.save();
  for (let i = 0; i < count; i++) {
    const x = cx + (rng() - 0.5) * 2 * rx, y = cy + (rng() - 0.5) * 2 * ry, r = Math.max(rx, ry) * (0.15 + rng() * 0.45);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const a = alpha * (0.4 + rng() * 0.6);
    gr.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${a.toFixed(3)})`);
    gr.addColorStop(0.6, `rgba(${color[0]},${color[1]},${color[2]},${(a * 0.45).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(x, y, r * (0.7 + rng() * 0.8), r * (0.5 + rng() * 0.6), rng() * Math.PI, 0, Math.PI * 2); g.fill();
  }
  // scuffs: short dry-brush streaks
  for (let i = 0; i < count * 3; i++) {
    const x = cx + (rng() - 0.5) * 2 * rx, y = cy + (rng() - 0.5) * 2 * ry;
    g.strokeStyle = `rgba(${color[0] - 20},${color[1] - 20},${color[2] - 15},${(alpha * 0.5 * rng()).toFixed(3)})`;
    g.lineWidth = Math.max(rx, ry) * 0.03 * (0.5 + rng());
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * rx * 0.5, y + (rng() - 0.3) * ry * 0.3); g.stroke();
  }
  g.restore();
}

/**
 * Snarling hellhound head emblem (original design: horned hound, flame ruff), centred at 0,0, ~2 units wide,
 * drawn in the current transform. c = { fill, shade, line, eye, tongue }.
 */
export function hellhound(g, c) {
  const L = hex(c.line), F = hex(c.fill), S = hex(c.shade);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = (pts, close = true) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.length === 6) g.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]); else if (p.length === 4) g.quadraticCurveTo(p[0], p[1], p[2], p[3]); else g.lineTo(p[0], p[1]); } if (close) g.closePath(); };
  const both = (fn) => { fn(1); g.save(); g.scale(-1, 1); fn(-1); g.restore(); };
  // flame ruff behind the head
  g.fillStyle = S; g.strokeStyle = L; g.lineWidth = 0.05;
  path([[0, -1.02], [0.2, -0.78, 0.36, -0.98], [0.42, -0.74, 0.66, -0.86], [0.66, -0.6, 0.92, -0.62], [0.82, -0.36, 1.04, -0.24], [0.84, -0.04, 0.98, 0.2], [0.78, 0.3, 0.86, 0.56], [0.6, 0.56, 0.6, 0.8],
    [0.36, 0.72, 0.2, 0.94], [0, 0.7], [-0.2, 0.94, -0.36, 0.72], [-0.6, 0.8, -0.6, 0.56], [-0.86, 0.56, -0.78, 0.3], [-0.98, 0.2, -0.84, -0.04], [-1.04, -0.24, -0.82, -0.36], [-0.92, -0.62, -0.66, -0.6], [-0.66, -0.86, -0.42, -0.74], [-0.36, -0.98, -0.2, -0.78], [0, -1.02]]);
  g.fill(); g.stroke();
  // horns + ears
  both(() => {
    g.fillStyle = F; g.strokeStyle = L; g.lineWidth = 0.05;
    path([[0.2, -0.5], [0.3, -0.78, 0.42, -0.92], [0.55, -1.0], [0.46, -0.84, 0.44, -0.66], [0.36, -0.5]]); g.fill(); g.stroke();
    g.fillStyle = S;
    path([[0.42, -0.42], [0.62, -0.72, 0.8, -0.8], [0.76, -0.5, 0.7, -0.3], [0.56, -0.26]]); g.fill(); g.stroke();
  });
  // skull + jowls
  g.fillStyle = F; g.strokeStyle = L; g.lineWidth = 0.06;
  path([[0, -0.62], [0.36, -0.62, 0.56, -0.44], [0.7, -0.2, 0.7, 0.04], [0.74, 0.2, 0.66, 0.42], [0.5, 0.62, 0.3, 0.6], [0.16, 0.76, 0, 0.74],
    [-0.16, 0.76, -0.3, 0.6], [-0.5, 0.62, -0.66, 0.42], [-0.74, 0.2, -0.7, 0.04], [-0.7, -0.2, -0.56, -0.44], [-0.36, -0.62, 0, -0.62]]);
  g.fill(); g.stroke();
  // brow ridges (angry V) + shading
  g.fillStyle = S;
  both(() => { path([[0.04, -0.2], [0.24, -0.3, 0.52, -0.28], [0.56, -0.18], [0.36, -0.16, 0.06, -0.08]]); g.fill(); });
  g.lineWidth = 0.05;
  both(() => { path([[0.04, -0.17], [0.26, -0.28, 0.54, -0.24]], false); g.stroke(); });
  // eyes
  both(() => {
    g.fillStyle = hex(c.eye); path([[0.14, -0.08], [0.3, -0.16, 0.44, -0.1], [0.36, 0.0, 0.18, -0.02]]); g.fill();
    g.strokeStyle = L; g.lineWidth = 0.035; g.stroke();
    g.fillStyle = L; g.beginPath(); g.arc(0.29, -0.07, 0.035, 0, Math.PI * 2); g.fill();
  });
  // muzzle: broad snout with wrinkles
  g.fillStyle = F; g.strokeStyle = L; g.lineWidth = 0.05;
  path([[0, -0.02], [0.2, -0.02, 0.34, 0.12], [0.44, 0.3, 0.38, 0.4], [0.22, 0.44, 0, 0.42], [-0.22, 0.44, -0.38, 0.4], [-0.44, 0.3, -0.34, 0.12], [-0.2, -0.02, 0, -0.02]]);
  g.fill(); g.stroke();
  g.lineWidth = 0.03;
  both(() => { path([[0.08, 0.04], [0.16, 0.08, 0.2, 0.16]], false); g.stroke(); path([[0.1, 0.0], [0.2, 0.02, 0.26, 0.08]], false); g.stroke(); });
  // nose
  g.fillStyle = L;
  path([[0, 0.1], [0.12, 0.08, 0.14, 0.15], [0.12, 0.22, 0, 0.24], [-0.12, 0.22, -0.14, 0.15], [-0.12, 0.08, 0, 0.1]]); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-0.04, 0.13, 0.04, 0.02, -0.3, 0, Math.PI * 2); g.fill();
  // snarling mouth: dark cavity, fangs top and bottom, tongue
  g.fillStyle = L;
  path([[-0.34, 0.36], [-0.18, 0.3, 0, 0.34], [0.18, 0.3, 0.34, 0.36], [0.3, 0.56, 0, 0.62], [-0.3, 0.56, -0.34, 0.36]]); g.fill();
  g.fillStyle = hex(c.tongue); g.beginPath(); g.ellipse(0, 0.54, 0.14, 0.06, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = F; g.strokeStyle = L; g.lineWidth = 0.02;
  both(() => {
    path([[0.12, 0.33], [0.16, 0.46], [0.2, 0.33]]); g.fill(); g.stroke();
    path([[0.24, 0.34], [0.27, 0.42], [0.3, 0.35]]); g.fill(); g.stroke();
    path([[0.1, 0.6], [0.14, 0.48], [0.18, 0.59]]); g.fill(); g.stroke();
  });
  g.restore();
}

/**
 * Embroidered gold dragon climbing upwards (original design), centred at 0,0, ~1 unit wide x 2 units tall,
 * in the current transform. c = { gold, dark, light, red }. Satin-stitch look: filled body + scale hatching.
 */
export function dragon(g, c, seed = 7) {
  const G = hex(c.gold), D = hex(c.dark), Lt = hex(c.light);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  // serpentine spine (S-curve from tail at the bottom to head at the top)
  const spine = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const y = 0.95 - t * 1.75;
    const x = 0.32 * Math.sin(t * Math.PI * 2.1 + 0.3) * (0.5 + 0.5 * t);
    spine.push([x, y, 0.06 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7]);
  }
  // body ribbon (offset both sides)
  const side = (sgn) => spine.map((p, i) => {
    const a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [p[0] - (ty / l) * p[2] * sgn, p[1] + (tx / l) * p[2] * sgn];
  });
  const L1 = side(1), R1 = side(-1);
  // legs/claws (4)
  g.strokeStyle = G; g.lineWidth = 0.05;
  for (const [i, sg] of [[14, 1], [20, -1], [38, 1], [44, -1]]) {
    const p = spine[i];
    g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[0] + sg * 0.2, p[1] - 0.02, p[0] + sg * 0.26, p[1] + 0.1); g.stroke();
    for (let f = -1; f <= 1; f++) { g.beginPath(); g.moveTo(p[0] + sg * 0.26, p[1] + 0.1); g.lineTo(p[0] + sg * (0.3 + 0.03 * f), p[1] + 0.16 + 0.02 * f); g.stroke(); }
  }
  // body fill + outline
  g.beginPath(); g.moveTo(L1[0][0], L1[0][1]);
  for (const p of L1) g.lineTo(p[0], p[1]);
  for (let i = R1.length - 1; i >= 0; i--) g.lineTo(R1[i][0], R1[i][1]);
  g.closePath();
  g.fillStyle = G; g.fill();
  g.strokeStyle = D; g.lineWidth = 0.022; g.stroke();
  // scales: chevrons along the spine
  g.strokeStyle = D; g.lineWidth = 0.012;
  for (let i = 4; i < spine.length - 6; i += 2) {
    const p = spine[i], a = spine[i - 1], b = spine[i + 1];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l, w = p[2] * 0.85;
    g.beginPath(); g.moveTo(p[0] + nx * w, p[1] + ny * w); g.quadraticCurveTo(p[0] + (tx / l) * 0.03, p[1] + (ty / l) * 0.03, p[0] - nx * w, p[1] - ny * w); g.stroke();
  }
  // embroidery texture: rows of small light stitches across the body between the chevrons
  g.fillStyle = Lt;
  for (let i = 5; i < spine.length - 6; i += 2) {
    const p = spine[i], a = spine[i - 1], b = spine[i + 1];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
    for (const f of [-0.5, 0, 0.5]) { g.beginPath(); g.arc(p[0] + nx * p[2] * f, p[1] + ny * p[2] * f, 0.008, 0, Math.PI * 2); g.fill(); }
  }
  // belly highlight + dorsal spikes
  g.strokeStyle = Lt; g.lineWidth = 0.018;
  g.beginPath(); spine.forEach((p, i) => (i ? g.lineTo(p[0] * 0.98, p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
  g.fillStyle = G; g.strokeStyle = D; g.lineWidth = 0.01;
  for (let i = 6; i < spine.length - 4; i += 3) {
    const p = L1[i], q = spine[i], dx = p[0] - q[0], dy = p[1] - q[1];
    g.beginPath(); g.moveTo(p[0] - dy * 0.3, p[1] + dx * 0.3); g.lineTo(p[0] + dx * 0.9, p[1] + dy * 0.9); g.lineTo(p[0] + dy * 0.3, p[1] - dx * 0.3); g.closePath(); g.fill(); g.stroke();
  }
  // tail flame
  const t0 = spine[spine.length - 1];
  g.fillStyle = G; g.beginPath(); g.moveTo(t0[0], t0[1]);
  g.quadraticCurveTo(t0[0] + 0.14, t0[1] - 0.12, t0[0] + 0.05, t0[1] - 0.24); g.quadraticCurveTo(t0[0] - 0.02, t0[1] - 0.12, t0[0] - 0.1, t0[1] - 0.16);
  g.closePath(); g.fill(); g.strokeStyle = D; g.stroke();
  // head (at spine[0], facing up-left), open jaws, horns, whiskers
  const h = spine[0];
  g.save(); g.translate(h[0], h[1] - 0.02);
  g.fillStyle = G; g.strokeStyle = D; g.lineWidth = 0.016;
  g.beginPath(); g.moveTo(0.12, 0.06); g.quadraticCurveTo(0.14, -0.1, 0.0, -0.14); g.lineTo(-0.2, -0.12); g.lineTo(-0.3, -0.05); g.lineTo(-0.16, -0.04); g.lineTo(-0.27, 0.03); g.lineTo(-0.12, 0.05); g.quadraticCurveTo(-0.02, 0.12, 0.12, 0.06); g.fill(); g.stroke();
  if (c.red) { g.fillStyle = hex(c.red); g.beginPath(); g.moveTo(-0.16, -0.035); g.lineTo(-0.26, -0.01); g.lineTo(-0.14, 0.02); g.closePath(); g.fill(); }
  g.fillStyle = D; g.beginPath(); g.arc(-0.04, -0.08, 0.018, 0, Math.PI * 2); g.fill();
  g.strokeStyle = G; g.lineWidth = 0.025;
  g.beginPath(); g.moveTo(0.04, -0.12); g.quadraticCurveTo(0.12, -0.26, 0.24, -0.28); g.stroke();
  g.beginPath(); g.moveTo(0.08, -0.08); g.quadraticCurveTo(0.2, -0.16, 0.3, -0.12); g.stroke();
  g.lineWidth = 0.01;
  g.beginPath(); g.moveTo(-0.26, -0.06); g.bezierCurveTo(-0.4, -0.12, -0.42, -0.24, -0.34, -0.3); g.stroke();
  g.beginPath(); g.moveTo(-0.26, 0.02); g.bezierCurveTo(-0.42, 0.06, -0.46, 0.18, -0.38, 0.24); g.stroke();
  g.restore();
  // pearl
  g.fillStyle = Lt; g.strokeStyle = D; g.lineWidth = 0.012;
  g.beginPath(); g.arc(h[0] - 0.34, h[1] - 0.12, 0.06, 0, Math.PI * 2); g.fill(); g.stroke();
  // satin-stitch sheen: fine diagonal threads over the gold
  const rng = makeRng(seed);
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = 'rgba(255,240,200,0.18)'; g.lineWidth = 0.004;
  for (let i = 0; i < 260; i++) { const x = (rng() - 0.5) * 1.2, y = (rng() - 0.5) * 2.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.03, y - 0.02); g.stroke(); }
  g.restore();
}

/**
 * Red sun disc rising over stylised gold waves (+ a far mountain), centred at 0,0, ~2 units wide.
 * Deliberately a plain disc: no rays. c = { red, gold, dark, light }.
 */
export function sunOverWaves(g, c) {
  const G = hex(c.gold), D = hex(c.dark);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  // sun disc (embroidered red satin with a gold ring)
  g.fillStyle = hex(c.red);
  g.beginPath(); g.arc(0, -0.18, 0.46, 0, Math.PI * 2); g.fill();
  g.strokeStyle = G; g.lineWidth = 0.035; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.arc(-0.1, -0.3, 0.26, 0, Math.PI * 2); g.fill();
  // mountain silhouette in front of the sun
  g.fillStyle = D; g.strokeStyle = G; g.lineWidth = 0.025;
  g.beginPath(); g.moveTo(-0.62, 0.22); g.lineTo(-0.18, -0.06); g.lineTo(-0.08, -0.04); g.lineTo(0.0, -0.08); g.lineTo(0.1, -0.03); g.lineTo(0.2, -0.05); g.lineTo(0.66, 0.22); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = hex(c.light);
  g.beginPath(); g.moveTo(-0.18, -0.06); g.lineTo(-0.08, -0.04); g.lineTo(0.0, -0.08); g.lineTo(0.1, -0.03); g.lineTo(0.2, -0.05); g.lineTo(0.1, 0.02); g.lineTo(0.02, -0.01); g.lineTo(-0.06, 0.03); g.lineTo(-0.12, -0.0); g.closePath(); g.fill();
  // waves: three rows of curling crests, gold outlines on dark, foam claws
  const crest = (x, y, s, dir = 1) => {
    g.save(); g.translate(x, y); g.scale(s * dir, s);
    g.fillStyle = D; g.strokeStyle = G; g.lineWidth = 0.05 / s;
    g.beginPath(); g.moveTo(-1, 0.5); g.bezierCurveTo(-0.9, -0.2, -0.3, -0.75, 0.3, -0.6); g.bezierCurveTo(0.75, -0.5, 0.8, -0.05, 0.45, 0.0);
    g.bezierCurveTo(0.2, 0.02, 0.2, -0.3, 0.42, -0.28); g.bezierCurveTo(0.2, -0.45, -0.2, -0.3, -0.3, 0.1); g.lineTo(-0.2, 0.5); g.closePath(); g.fill(); g.stroke();
    g.lineWidth = 0.03 / s;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-0.75 + i * 0.2, 0.45); g.quadraticCurveTo(-0.6 + i * 0.25, -0.2 + i * 0.05, 0.2 + i * 0.05, -0.45 + i * 0.12); g.stroke(); }
    g.fillStyle = G;
    for (let i = 0; i < 4; i++) { const a = -0.4 + i * 0.25; g.beginPath(); g.arc(0.3 + Math.cos(a) * 0.32, -0.6 + Math.sin(a) * 0.1 - 0.06, 0.05, 0, Math.PI * 2); g.fill(); }
    g.restore();
  };
  crest(-0.62, 0.36, 0.34, 1); crest(0.62, 0.36, 0.34, -1);
  crest(-0.2, 0.52, 0.3, 1); crest(0.24, 0.52, 0.3, -1);
  crest(-0.8, 0.66, 0.24, 1); crest(0.0, 0.7, 0.26, 1); crest(0.8, 0.66, 0.24, -1);
  g.restore();
}

/** Soft vertical fold shading over a rect (garment drape), deterministic. */
export function folds(g, x, y, w, h, { seed = 3, n = 12, alpha = 0.12, dark = '20,16,24' } = {}) {
  const rng = makeRng(seed);
  g.save();
  for (let i = 0; i < n; i++) {
    const fx = x + rng() * w, fw = w * (0.02 + rng() * 0.05);
    const gr = g.createLinearGradient(fx - fw, 0, fx + fw, 0);
    gr.addColorStop(0, `rgba(${dark},0)`); gr.addColorStop(0.5, `rgba(${dark},${(alpha * (0.4 + rng() * 0.6)).toFixed(3)})`); gr.addColorStop(1, `rgba(${dark},0)`);
    g.fillStyle = gr; g.fillRect(fx - fw, y, fw * 2, h);
  }
  g.restore();
}

export { speckle };
