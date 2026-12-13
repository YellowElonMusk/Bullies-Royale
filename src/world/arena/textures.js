// Bullies Royale — arena canvas textures (mat, apron, deck, neon sign, LED screen atlas).
// All procedural (2D canvas), deterministic from a seeded rng, power-of-two sizes, anisotropy <= 4.
import * as THREE from 'three';

export const FONT_BLOCK = '"Black Ops One", "Russo One", Impact, sans-serif';
export const FONT_METAL = '"Metal Mania", "Black Ops One", Impact, serif';
export const FONT_TECH = '"Chakra Petch", "Russo One", system-ui, sans-serif';
export const FONT_COND = '"Bebas Neue", "Teko", Impact, sans-serif';

// Wait (bounded) for the vendored web fonts so canvas text uses them. Never throws. One shared promise per page:
// the faces are requested once, then document.fonts.ready settles every pending load (the city's 700-weight
// requests included), so the canvas textures are drawn exactly once with the final fonts — no race, no rebuild.
let fontsOnce = null;
export function loadFonts() {
  if (fontsOnce) return fontsOnce;
  if (!document.fonts || !document.fonts.load) return (fontsOnce = Promise.resolve());
  const fams = ['"Black Ops One"', '"Metal Mania"', '"Chakra Petch"', '"Bebas Neue"', '"Russo One"'];
  const all = Promise.all(fams.map((f) => document.fonts.load(`64px ${f}`).catch(() => null)))
    .then(() => document.fonts.ready).catch(() => null);
  fontsOnce = Promise.race([all, new Promise((r) => setTimeout(r, 2500))]).then(() => undefined);
  return fontsOnce;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function tex(c, { srgb = true, repeat = false, aniso = 4, renderer = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const maxA = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
  t.anisotropy = Math.min(aniso, maxA);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// Per-pixel noise grain (deterministic). amount in 0..255.
function grain(g, w, h, rng, amount, mono = true) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng() - 0.5) * amount;
    d[i] += n; d[i + 1] += mono ? n : (rng() - 0.5) * amount; d[i + 2] += mono ? n : (rng() - 0.5) * amount;
  }
  g.putImageData(img, 0, 0);
}

// Spiky flame ring (the mat's flame motif). Draws flame tongues pointing outward from radius r0.
function flameRing(g, cx, cy, r0, r1, count, rng, colors) {
  for (let layer = 0; layer < colors.length; layer++) {
    const k = 1 - layer * 0.22;
    g.fillStyle = colors[layer];
    g.beginPath();
    for (let i = 0; i <= count; i++) {
      const a0 = (i / count) * Math.PI * 2;
      const a1 = ((i + 0.5) / count) * Math.PI * 2;
      const len = (r1 - r0) * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.3 + 0.7))) * k;
      const curl = 0.10 + 0.06 * Math.sin(i * 1.7);
      const x0 = cx + Math.cos(a0) * r0, y0 = cy + Math.sin(a0) * r0;
      const xt = cx + Math.cos(a1 + curl) * (r0 + len), yt = cy + Math.sin(a1 + curl) * (r0 + len);
      if (i === 0) g.moveTo(x0, y0); else g.lineTo(x0, y0);
      const cxp = cx + Math.cos(a1 - 0.05) * (r0 + len * 0.55), cyp = cy + Math.sin(a1 - 0.05) * (r0 + len * 0.55);
      g.quadraticCurveTo(cxp, cyp, xt, yt);
      const a2 = ((i + 1) / count) * Math.PI * 2;
      g.quadraticCurveTo(cx + Math.cos(a1 + 0.12) * (r0 + len * 0.35), cy + Math.sin(a1 + 0.12) * (r0 + len * 0.35), cx + Math.cos(a2) * r0, cy + Math.sin(a2) * r0);
    }
    g.closePath();
    g.fill();
  }
}

// Horned crown emblem (the "royale" of Bullies Royale): a crown with two devil horns.
function hornCrown(g, cx, cy, s, fill, stroke) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineJoin = 'round';
  g.beginPath();
  // horns
  g.moveTo(-60, 0); g.quadraticCurveTo(-110, -40, -96, -120); g.quadraticCurveTo(-80, -60, -40, -30);
  g.moveTo(60, 0); g.quadraticCurveTo(110, -40, 96, -120); g.quadraticCurveTo(80, -60, 40, -30);
  g.fillStyle = fill; g.fill();
  g.lineWidth = 6; g.strokeStyle = stroke; g.stroke();
  // crown body with three points
  g.beginPath();
  g.moveTo(-58, 30); g.lineTo(-66, -30); g.lineTo(-30, 0); g.lineTo(0, -56); g.lineTo(30, 0); g.lineTo(66, -30); g.lineTo(58, 30); g.closePath();
  g.fillStyle = fill; g.fill(); g.stroke();
  g.fillStyle = stroke;
  for (const x of [-30, 0, 30]) { g.beginPath(); g.arc(x, 14, 7, 0, Math.PI * 2); g.fill(); }
  g.restore();
}

// ---------------------------------------------------------------- ring mat (platform top, 12.2 m)
export function makeMatTexture(renderer, size, rng, ring) {
  const S = size;
  const c = canvas(S, S), g = c.getContext('2d');
  const W = ring.inner + ring.apron * 2;
  const px = S / W; // pixels per metre
  const inner0 = ring.apron * px, inner1 = S - ring.apron * px;
  // canvas: worn, grimy off-white (a used mat under hot truss light, not a fresh sheet: refs/ground, refs/motion
  // measure ring frames at 0.30–0.43 brightness) with large soft mottling, sweat / spill stains and rust-brown marks
  g.fillStyle = '#716b65';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 140; i++) {
    const x = rng() * S, y = rng() * S, r = (0.3 + rng() * 2.4) * px;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const k = rng();
    gr.addColorStop(0, k < 0.55 ? `rgba(52,44,40,${0.1 + rng() * 0.12})` : k < 0.75 ? `rgba(92,52,38,${0.06 + rng() * 0.1})` : 'rgba(235,228,214,0.06)');
    gr.addColorStop(0.6 + rng() * 0.3, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // grime collects toward the ropes and corners (fighters work the centre; the edges never get cleaned)
  {
    const gr = g.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.62);
    gr.addColorStop(0, 'rgba(40,32,30,0)');
    gr.addColorStop(1, 'rgba(40,32,30,0.5)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  // canvas seams (the mat cover is sewn from strips)
  g.strokeStyle = 'rgba(70,62,58,0.35)'; g.lineWidth = Math.max(1, S / 1400);
  for (let i = 1; i < 6; i++) { const x = inner0 + (inner1 - inner0) * i / 6; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }

  const cx = S / 2, cy = S / 2;
  // flame motif ring + emblem
  const rLogo = 2.75 * px;
  flameRing(g, cx, cy, rLogo * 0.92, rLogo * 1.42, 22, rng, ['#5a0a08', '#b3121a', '#e8401a', '#ff9a2a']);
  g.beginPath(); g.arc(cx, cy, rLogo, 0, Math.PI * 2); g.fillStyle = '#141014'; g.fill();
  g.lineWidth = 0.09 * px; g.strokeStyle = '#d4a24c'; g.stroke();
  g.beginPath(); g.arc(cx, cy, rLogo * 0.9, 0, Math.PI * 2); g.lineWidth = 0.03 * px; g.strokeStyle = '#b3001b'; g.stroke();
  // diagonal "versus" slash behind the words
  g.save();
  g.beginPath(); g.arc(cx, cy, rLogo * 0.88, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#b3001b';
  g.translate(cx, cy); g.rotate(-0.32);
  g.fillRect(-rLogo, -0.36 * px, rLogo * 2, 0.72 * px);
  g.restore();
  hornCrown(g, cx, cy - 1.45 * px, px / 95, '#d4a24c', '#2a0a0a');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${Math.round(1.05 * px)}px ${FONT_BLOCK}`;
  g.lineWidth = 0.12 * px; g.strokeStyle = '#0b0b0d'; g.lineJoin = 'round';
  g.strokeText('BULLIES', cx, cy - 0.05 * px);
  g.fillStyle = '#f4efe6'; g.fillText('BULLIES', cx, cy - 0.05 * px);
  g.font = `${Math.round(0.95 * px)}px ${FONT_METAL}`;
  g.lineWidth = 0.1 * px; g.strokeText('ROYALE', cx, cy + 1.05 * px);
  const gr = g.createLinearGradient(0, cy + 0.6 * px, 0, cy + 1.5 * px);
  gr.addColorStop(0, '#ffb000'); gr.addColorStop(1, '#ff3a10');
  g.fillStyle = gr; g.fillText('ROYALE', cx, cy + 1.05 * px);

  // corner team marks inside the ropes (USA corner -X-Z blue, JPN corner +X+Z red/white)
  const mark = (mx, my, col, txt) => {
    g.save(); g.translate(mx, my); g.rotate(Math.PI / 4 * (mx < cx ? (my < cy ? 1 : -1) : (my < cy ? -1 : 1)));
    g.font = `${Math.round(0.42 * px)}px ${FONT_BLOCK}`; g.fillStyle = col; g.globalAlpha = 0.75; g.fillText(txt, 0, 0);
    g.restore();
  };
  // canvas orientation: canvas left = world -X, canvas top = world +Z (see ring.js mat UVs)
  mark(inner0 + 1.2 * px, inner1 - 1.2 * px, '#1f4fd6', 'USA');
  mark(inner1 - 1.2 * px, inner0 + 1.2 * px, '#c4141f', 'JPN');

  // scuffs, boot marks and dust (denser near the centre and the corners where fighters work)
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2, rr = Math.pow(rng(), 0.7) * (inner1 - inner0) * 0.55;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    const len = (0.05 + rng() * 0.35) * px;
    g.strokeStyle = `rgba(${30 + rng() * 30},${22 + rng() * 20},${20 + rng() * 20},${0.05 + rng() * 0.14})`;
    g.lineWidth = (0.01 + rng() * 0.05) * px; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + (rng() - 0.5) * len, y + (rng() - 0.5) * len, x + (rng() - 0.5) * len * 2, y + (rng() - 0.5) * len * 2);
    g.stroke();
  }
  // apron border (outside the rope line): black with red pinstripe and repeated wordmark
  g.fillStyle = '#121014';
  g.fillRect(0, 0, S, inner0); g.fillRect(0, inner1, S, S - inner1);
  g.fillRect(0, 0, inner0, S); g.fillRect(inner1, 0, S - inner1, S);
  g.strokeStyle = '#b3001b'; g.lineWidth = 0.05 * px;
  g.strokeRect(inner0 - 0.12 * px, inner0 - 0.12 * px, inner1 - inner0 + 0.24 * px, inner1 - inner0 + 0.24 * px);
  g.font = `${Math.round(0.34 * px)}px ${FONT_BLOCK}`;
  for (let side = 0; side < 4; side++) {
    g.save(); g.translate(cx, cy); g.rotate(side * Math.PI / 2); g.translate(0, (S / 2) - ring.apron * px * 0.45);
    g.fillStyle = '#d8d2c8'; g.globalAlpha = 0.85;
    for (let k = -1; k <= 1; k++) g.fillText(k === 0 ? 'BULLIES ROYALE' : '★', k * 3.6 * px, 0);
    g.restore();
  }
  grain(g, S, S, rng, 14);
  return tex(c, { renderer });
}

// Tiling canvas-weave bump (fine fabric texture under the mat print), 256², repeated many times.
export function makeWeaveTexture(rng) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d');
  const img = g.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const wx = Math.sin((x / S) * Math.PI * 2 * 32), wy = Math.sin((y / S) * Math.PI * 2 * 32);
    const v = 128 + 50 * (((x >> 3) + (y >> 3)) % 2 ? wx : wy) + (rng() - 0.5) * 40;
    const i = (y * S + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, { srgb: false, repeat: true });
}

// ---------------------------------------------------------------- apron skirt (one side, tiled x4)
// Returns { map, emissive }. Top band = LED strip (animated in the material), wordmark printed + backlit.
export function makeApronTextures(renderer, rng) {
  const W = 2048, H = 256;
  const c = canvas(W, H), g = c.getContext('2d');
  const e = canvas(W, H), ge = e.getContext('2d');
  // glossy black vinyl with soft vertical folds
  g.fillStyle = '#0d0b0e'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    const x = rng() * W, w = 10 + rng() * 40;
    const gr = g.createLinearGradient(x - w, 0, x + w, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.02 + rng() * 0.04})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - w, 0, w * 2, H);
  }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  // LED strip along the top edge (emissive only; the shader animates a chase along u)
  ge.fillStyle = '#ffffff'; ge.fillRect(0, 6, W, 16);
  g.fillStyle = '#2a2228'; g.fillRect(0, 4, W, 20);
  // wordmark, centred, with flames under it
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = [['BULLIES', FONT_BLOCK, 112], ['ROYALE', FONT_METAL, 104]];
  const y = 142;
  g.font = `${words[0][2]}px ${words[0][1]}`;
  const w0 = g.measureText('BULLIES ').width;
  g.font = `${words[1][2]}px ${words[1][1]}`;
  const w1 = g.measureText('ROYALE').width;
  const x0 = W / 2 - (w0 + w1) / 2;
  for (const [gg, glow] of [[g, false], [ge, true]]) {
    gg.textAlign = 'left'; gg.textBaseline = 'middle';
    gg.font = `${words[0][2]}px ${words[0][1]}`;
    gg.lineWidth = 6; gg.strokeStyle = glow ? '#000' : '#000';
    gg.fillStyle = glow ? '#d8d0c8' : '#f2ece2';
    gg.fillText('BULLIES', x0, y);
    gg.font = `${words[1][2]}px ${words[1][1]}`;
    gg.fillStyle = glow ? '#ff4a14' : '#e8301a';
    gg.fillText('ROYALE', x0 + w0, y + 4);
  }
  // side marks
  g.font = `48px ${FONT_TECH}`; g.fillStyle = '#8a8288'; g.textAlign = 'center';
  g.fillText('USA  ✕  JPN', W * 0.12, 150); g.fillText('2 VS 2', W * 0.88, 150);
  ge.font = `48px ${FONT_TECH}`; ge.fillStyle = '#301010'; ge.textAlign = 'center';
  ge.fillText('USA  ✕  JPN', W * 0.12, 150); ge.fillText('2 VS 2', W * 0.88, 150);
  // bottom kick-plate
  g.fillStyle = '#060506'; g.fillRect(0, H - 18, W, 18);
  return { map: tex(c, { renderer }), emissive: tex(e, { renderer }) };
}

// ---------------------------------------------------------------- rooftop deck (46 m, one texture)
// Returns { map, rough }. `rough` packs R = wetness (clearcoat intensity) and G = roughness (three reads
// clearcoatMap.r, roughnessMap.g and clearcoatRoughnessMap.g): puddles are R=1/G~0.04, dry pavers R~0.2/G~0.7.
export function makeDeckTextures(renderer, size, rng, deckSize, ringHalf) {
  const S = size;
  const c = canvas(S, S), g = c.getContext('2d');
  const r = canvas(S, S), gr = r.getContext('2d');
  const px = S / deckSize;
  // pavers 2 m, each with its own tone and dampness
  const n = Math.round(deckSize / 2);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 34 + rng() * 22;
    g.fillStyle = `rgb(${v + 5},${v + 1},${v - 2})`;
    g.fillRect(i * S / n, j * S / n, S / n, S / n);
    const wet = 30 + rng() * 70, rough = 140 + rng() * 70;
    gr.fillStyle = `rgb(${wet},${rough},0)`;
    gr.fillRect(i * S / n, j * S / n, S / n, S / n);
  }
  // damp streaks across pavers (water running toward the drains at the parapet)
  for (let i = 0; i < 40; i++) {
    const x = rng() * S, y = rng() * S, w = (0.2 + rng() * 0.6) * px, l = (1.5 + rng() * 4) * px;
    const vertical = rng() < 0.5;
    gr.fillStyle = `rgba(150,90,0,${0.25 + rng() * 0.3})`;
    gr.fillRect(x, y, vertical ? w : l, vertical ? l : w);
  }
  // joints: dark, rough, a bit wet (water sits in them)
  g.strokeStyle = 'rgba(8,6,6,0.9)'; gr.strokeStyle = 'rgb(140,200,0)';
  g.lineWidth = gr.lineWidth = Math.max(1, S / 512);
  for (let i = 0; i <= n; i++) {
    const p = i * S / n;
    for (const gg of [g, gr]) { gg.beginPath(); gg.moveTo(p, 0); gg.lineTo(p, S); gg.moveTo(0, p); gg.lineTo(S, p); gg.stroke(); }
  }
  // stains and tar patches
  for (let i = 0; i < 70; i++) {
    const x = rng() * S, y = rng() * S, rr = (0.3 + rng() * 1.6) * px;
    const gg = g.createRadialGradient(x, y, 0, x, y, rr);
    gg.addColorStop(0, `rgba(10,8,8,${0.2 + rng() * 0.35})`); gg.addColorStop(1, 'rgba(10,8,8,0)');
    g.fillStyle = gg; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  // puddles: irregular blobs (overlapping ellipses) — darker albedo, fully wet, near-mirror roughness
  const puddle = (x, y, s) => {
    for (let k = 0; k < 6; k++) {
      const ox = x + (rng() - 0.5) * s * 1.2, oy = y + (rng() - 0.5) * s * 0.8;
      const rx = s * (0.4 + rng() * 0.6), ry = s * (0.25 + rng() * 0.4);
      const rot = rng() * Math.PI;
      g.save(); g.translate(ox, oy); g.rotate(rot); g.scale(1, ry / rx);
      const a = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      a.addColorStop(0, 'rgba(5,4,5,0.85)'); a.addColorStop(0.8, 'rgba(5,4,5,0.7)'); a.addColorStop(1, 'rgba(5,4,5,0)');
      g.fillStyle = a; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
      gr.save(); gr.translate(ox, oy); gr.rotate(rot); gr.scale(1, ry / rx);
      const b = gr.createRadialGradient(0, 0, 0, 0, 0, rx);
      b.addColorStop(0, 'rgb(255,6,0)'); b.addColorStop(0.82, 'rgb(255,14,0)'); b.addColorStop(1, 'rgba(255,60,0,0)');
      gr.fillStyle = b; gr.beginPath(); gr.arc(0, 0, rx, 0, Math.PI * 2); gr.fill(); gr.restore();
    }
  };
  for (let i = 0; i < 38; i++) {
    const x = rng() * S, y = rng() * S;
    const wx = x / px - deckSize / 2, wz = y / px - deckSize / 2;
    if (Math.abs(wx) < ringHalf + 0.3 && Math.abs(wz) < ringHalf + 0.3) continue; // under the ring anyway
    puddle(x, y, (0.6 + rng() * 1.9) * px);
  }
  // painted hazard markings around the truss leg pads (yellow/black chevrons)
  const leg = 9.6;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = (deckSize / 2 + sx * leg) * px, y = (deckSize / 2 + sz * leg) * px, h = 1.1 * px;
    g.save(); g.beginPath(); g.rect(x - h, y - h, h * 2, h * 2); g.clip();
    for (let k = -8; k < 8; k++) { g.fillStyle = k % 2 ? 'rgba(200,150,20,0.75)' : 'rgba(10,10,10,0.75)'; g.beginPath(); g.moveTo(x - h + k * 0.25 * px, y - h); g.lineTo(x - h + (k + 1) * 0.25 * px, y - h); g.lineTo(x - h + (k + 1) * 0.25 * px - h * 2, y + h); g.lineTo(x - h + k * 0.25 * px - h * 2, y + h); g.fill(); }
    g.restore();
  }
  grain(g, S, S, rng, 10);
  grain(gr, S, S, rng, 22, false);
  const map = tex(c, { renderer });
  const rough = tex(r, { srgb: false, renderer });
  return { map, rough };
}

// ---------------------------------------------------------------- neon sign "BULLIES / ROYALE"
// Transparent-black background (drawn additively). Two lines like the boot logo.
export function makeSignTexture(renderer) {
  const W = 2048, H = 1024;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const neon = (text, font, y, core, glow, size) => {
    g.font = `${size}px ${font}`;
    // outer glow passes (blurred strokes) then the hot tube core
    g.save();
    g.shadowColor = glow; g.lineJoin = 'round';
    for (const [blur, lw, a] of [[60, 26, 0.35], [26, 14, 0.6], [8, 8, 0.9]]) {
      g.shadowBlur = blur; g.lineWidth = lw; g.globalAlpha = a; g.strokeStyle = glow; g.strokeText(text, W / 2, y);
    }
    g.restore();
    g.lineWidth = 5; g.strokeStyle = core; g.strokeText(text, W / 2, y);
    g.globalAlpha = 0.45; g.fillStyle = glow; g.fillText(text, W / 2, y); g.globalAlpha = 1;
  };
  neon('BULLIES', FONT_BLOCK, 330, '#fff4e8', '#ff3a1a', 420);
  neon('ROYALE', FONT_METAL, 760, '#fff0c0', '#ffaa10', 380);
  // horn-crown above the R
  g.save(); g.shadowColor = '#ffb000'; g.shadowBlur = 30;
  hornCrown(g, W / 2, 560, 1.1, 'rgba(0,0,0,0)', '#ffcc40');
  g.restore();
  return tex(c, { renderer });
}

// ---------------------------------------------------------------- LED screen atlas (1024²)
// v (canvas y, top=0):   0..512  main "USA vs JPN" board      512..640 ticker strip
//                        640..1024 logo board (left 0..640) + small ad tiles (right)
export const SCREEN_RECT = {
  main: [0, 0.5, 1, 0.5], // x, y, w, h in UV space (y up)
  ticker: [0, 0.375, 1, 0.125],
  logo: [0, 0, 0.625, 0.375],
  ad1: [0.625, 0.1875, 0.375, 0.1875],
  ad2: [0.625, 0, 0.375, 0.1875],
};
export function makeScreenTexture(renderer, rng, roster) {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // ---- main board
  const half = S / 2;
  let gr = g.createLinearGradient(0, 0, half, 0);
  gr.addColorStop(0, '#0a1a6a'); gr.addColorStop(1, '#1f4fd6');
  g.fillStyle = gr; g.fillRect(0, 0, half, 512);
  gr = g.createLinearGradient(half, 0, S, 0);
  gr.addColorStop(0, '#e8e4dc'); gr.addColorStop(1, '#bdb6ac');
  g.fillStyle = gr; g.fillRect(half, 0, half, 512);
  // stripes (USA) and the red disc (JPN) as graphic motifs
  g.save(); g.globalAlpha = 0.35;
  for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff2a3d'; g.fillRect(0, 300 + i * 30, half, 30); }
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 14; i++) { const x = 30 + (i % 7) * 66, y = 40 + Math.floor(i / 7) * 60; star(g, x, y, 14); }
  g.restore();
  g.fillStyle = '#d0102a'; g.beginPath(); g.arc(half + 256, 250, 150, 0, Math.PI * 2); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
  // diagonal split
  g.save(); g.fillStyle = '#0b0b0d'; g.beginPath(); g.moveTo(half - 40, 0); g.lineTo(half + 40, 0); g.lineTo(half - 10, 512); g.lineTo(half - 90, 512); g.fill(); g.restore();
  g.font = `150px ${FONT_BLOCK}`;
  g.lineWidth = 10; g.strokeStyle = '#05060a';
  g.strokeText('USA', 250, 190); g.fillStyle = '#ffffff'; g.fillText('USA', 250, 190);
  g.strokeText('JPN', half + 256, 190); g.fillStyle = '#ffffff'; g.fillText('JPN', half + 256, 190);
  const names = (team) => Object.values(roster).filter((r) => r.team === team).map((r) => r.short).join(' & ');
  g.font = `40px ${FONT_TECH}`; g.lineWidth = 6;
  g.strokeText(names('USA'), 250, 300); g.fillStyle = '#ffd24a'; g.fillText(names('USA'), 250, 300);
  g.strokeText(names('JPN'), half + 256, 330); g.fillStyle = '#0b0b0d'; g.fillText(names('JPN'), half + 256, 330);
  // VS badge
  g.save(); g.translate(half - 25, 300);
  g.fillStyle = '#0b0b0d'; g.beginPath(); g.arc(0, 0, 92, 0, Math.PI * 2); g.fill();
  g.lineWidth = 8; g.strokeStyle = '#ffb000'; g.stroke();
  g.font = `110px ${FONT_BLOCK}`;
  gr = g.createLinearGradient(0, -50, 0, 50); gr.addColorStop(0, '#fff2a0'); gr.addColorStop(1, '#ff4a10');
  g.fillStyle = gr; g.fillText('VS', 0, 6);
  g.restore();
  g.font = `34px ${FONT_TECH}`; g.fillStyle = '#ffffff';
  g.fillText('2 VS 2  TAG  BRAWL', half, 470);

  // ---- ticker strip (seamless along x)
  g.fillStyle = '#02101a'; g.fillRect(0, 512, S, 128);
  g.fillStyle = '#ff2a6d'; g.fillRect(0, 512, S, 8); g.fillRect(0, 632, S, 8);
  g.font = `64px ${FONT_COND}`; g.fillStyle = '#6ff4ff'; g.textAlign = 'left';
  const tick = 'BULLIES ROYALE  ★  LIVE FROM THE ROOF OF HELL  ★  ';
  let tx = 10;
  while (tx < S) { g.fillText(tick, tx, 578); tx += g.measureText(tick).width; }
  g.textAlign = 'center';

  // ---- logo board
  g.fillStyle = '#0b0204'; g.fillRect(0, 640, 640, 384);
  gr = g.createRadialGradient(320, 900, 10, 320, 900, 380);
  gr.addColorStop(0, 'rgba(255,80,10,0.9)'); gr.addColorStop(1, 'rgba(120,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 640, 640, 384);
  hornCrown(g, 320, 730, 0.9, '#d4a24c', '#2a0a0a');
  g.font = `120px ${FONT_BLOCK}`; g.lineWidth = 8; g.strokeStyle = '#000';
  g.strokeText('BULLIES', 320, 850); g.fillStyle = '#fff4e8'; g.fillText('BULLIES', 320, 850);
  g.font = `92px ${FONT_METAL}`; g.strokeText('ROYALE', 320, 955);
  g.fillStyle = '#ffb000'; g.fillText('ROYALE', 320, 955);

  // ---- ad tiles (original, no brands)
  g.fillStyle = '#05202a'; g.fillRect(640, 640, 384, 192);
  g.font = `70px ${FONT_COND}`; g.fillStyle = '#05d9e8'; g.fillText('HELL MART', 832, 712);
  g.font = `34px ${FONT_TECH}`; g.fillStyle = '#ff2a6d'; g.fillText('OPEN 24/7 · 地獄', 832, 784);
  g.fillStyle = '#1a0420'; g.fillRect(640, 832, 384, 192);
  g.font = `80px ${FONT_COND}`; g.fillStyle = '#ff2a6d'; g.fillText('喧嘩上等', 832, 910);
  g.font = `34px ${FONT_TECH}`; g.fillStyle = '#ffd24a'; g.fillText('NOODLES · 拉麺', 832, 980);
  return tex(c, { renderer });
}

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath(); g.fill();
}
