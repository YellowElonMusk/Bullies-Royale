// Bullies Royale — tiny 2D-canvas ember field for UI elements (FIGHT! button, title logo).
// Every particle's position is a pure function of (t, its seeded constants), so drawing is deterministic,
// allocation-free and correct for dt = 0 / frozen time. The canvas backing store is capped at DPR 2.
import { makeRng } from '../config.js';

// from: fraction of the canvas height (from the top) where embers are born; they rise to the top edge.
export function createEmbers(canvas, { count = 24, seed = 7, rise = 1, spread = 1, size = 1, hue = 'fire', from = 1 } = {}) {
  const g = canvas.getContext('2d', { alpha: true });
  const rng = makeRng(seed);
  // Per particle: x0 (0..1), speed (cycles/s), phase, sway amp (px-ish), sway freq, radius scale, brightness.
  const P = new Float32Array(count * 7);
  for (let i = 0; i < count; i++) {
    const o = i * 7;
    P[o] = rng(); P[o + 1] = (0.28 + rng() * 0.5) * rise; P[o + 2] = rng(); P[o + 3] = (4 + rng() * 10) * spread;
    P[o + 4] = 0.6 + rng() * 1.8; P[o + 5] = (0.6 + rng() * 0.9) * size; P[o + 6] = 0.7 + rng() * 0.3;
  }
  // Pre-rendered glow sprite: white-hot core -> ember orange -> transparent.
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const sg = sprite.getContext('2d');
  const grad = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
  if (hue === 'fire') {
    grad.addColorStop(0, 'rgba(255,248,224,1)'); grad.addColorStop(0.16, 'rgba(255,214,120,1)'); grad.addColorStop(0.3, 'rgba(255,140,40,.75)');
    grad.addColorStop(0.6, 'rgba(255,80,16,.22)'); grad.addColorStop(1, 'rgba(255,40,0,0)');
  } else {
    grad.addColorStop(0, 'rgba(255,235,240,1)'); grad.addColorStop(0.2, 'rgba(255,90,150,.9)');
    grad.addColorStop(0.5, 'rgba(255,42,109,.4)'); grad.addColorStop(1, 'rgba(255,42,109,0)');
  }
  sg.fillStyle = grad; sg.fillRect(0, 0, 32, 32);

  let w = 0, h = 0, scale = 1, active = true, lastT = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    scale = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    draw(lastT); // resizing clears the canvas: repaint the current frame (matters when time is frozen)
  }
  function draw(t) {
    lastT = t;
    if (!active || !w) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const o = i * 7;
      let ph = P[o + 2] + t * P[o + 1] * 0.5; ph -= Math.floor(ph); // 0 at the bottom -> 1 at the top
      const y = h * from * (1 - ph);
      const x = P[o] * w + Math.sin(t * P[o + 4] + i * 1.7) * P[o + 3] * ph;
      const life = Math.min(1, ph * 6) * (1 - ph * ph); // quick ignite at birth, long fade towards the top
      const flick = 0.75 + 0.25 * Math.sin(t * 13 + i * 5.1);
      const a = life * flick * P[o + 6];
      if (a < 0.02) continue;
      const r = (3 + 5 * (1 - ph)) * P[o + 5]; // embers shrink as they cool
      g.globalAlpha = a;
      g.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  }
  function setActive(on) {
    active = on;
    if (on) draw(lastT);
    if (!on && w) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); }
  }
  return { resize, draw, setActive, get active() { return active; } };
}
