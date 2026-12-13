// Bullies Royale — neon signage: one 2048² canvas atlas, three instanced draws.
//   signs    InstancedMesh of quads (vertical blades / boards), atlas channels R = tube core,
//            G = glow halo, B = frame tube, tinted per instance (two neon colours) and animated
//            (static / blink / chase / failing flicker). Mipmapped so far signs melt into colour.
//   screens  giant LED billboards: procedural animated content (fight promo, demon-noodle mascot,
//            cyber-doc EKG, glitching kanji, LED ticker, demon eye) + full-colour atlas art, LED pixel
//            grid, scanlines, bezel.
//   holos    the same content as floating additive holograms (scanline bands, flicker, edge fade).
// All text is original (no brands); Japanese/Chinese shop words per ART_BIBLE §8.
import { CITY_GLSL } from './glsl.js';
import { SIGN_SLOTS, SCREEN_TYPES } from './layout.js';

const AT = 2048;
const V_CELL = [100, 440], V_PER_ROW = 10;
const H_CELL = [340, 85], H_X0 = 1024, H_PER_ROW = 3;
// full-colour art rects in canvas pixels [x, y, w, h]
export const ART = {
  promo: [0, 1024, 1024, 512],
  noodle: [1024, 1024, 512, 512],
  doc: [1536, 1024, 512, 512],
  kanji: [0, 1536, 1024, 256],
  vs: [1024, 1536, 512, 256],
  watch: [1024, 1792, 512, 256],
  hell: [1536, 1536, 512, 256],
  ticker1: [0, 1792, 1024, 128],
  ticker2: [0, 1920, 1024, 128],
};
const V_TEXT = ['拉麺', '居酒屋', '地獄', '夜市', '酒', '电子', '喧嘩上等', 'カラオケ', '焼肉', '麻雀', '占い', '鬼', '炎', '薬', '夜露死苦', '番長', 'HOTEL', 'BAR', '24H', '寿司'];
const H_TEXT = ['HELL MART', 'NOODLES', 'CYBER-DOC', 'OPEN 24/7', 'KARAOKE', 'BULLIES ROYALE TONIGHT', 'LAVA BAR', '地獄ラーメン', '电子市场', 'PAWN & SOULS', 'HOTEL INFERNO', 'NO REFUNDS',
  'DEMON TAXI', '居酒屋 鬼', 'ARCADE', '喧嘩上等', 'PACHINKO', 'LIVE WRESTLING', 'BRIMSTONE BBQ', 'LUNCH MONEY EXCHANGE', 'WEDGIE OUTLET', 'NOOGIE BAR', '夜市', 'HOT POT 火鍋'];
const CJK = '"Hiragino Sans","Hiragino Kaku Gothic ProN","PingFang SC","Noto Sans CJK JP","Noto Sans JP","Yu Gothic","Meiryo","IPAGothic","WenQuanYi Zen Hei","Microsoft YaHei",sans-serif';
const LATIN = ['"Black Ops One"', '"Russo One"', '"Bebas Neue"', '"Teko"', '"Chakra Petch"', '"Metal Mania"'];
const isCJK = (s) => /[　-鿿＀-￯]/.test(s);

async function loadFonts() {
  if (!document.fonts?.load) return;
  const fams = ['Black Ops One', 'Russo One', 'Bebas Neue', 'Teko', 'Chakra Petch', 'Metal Mania'];
  const all = Promise.all(fams.map((f) => document.fonts.load(`700 64px "${f}"`).catch(() => null)));
  await Promise.race([all, new Promise((r) => setTimeout(r, 2500))]);
}

function fitFont(ctx, text, family, weight, maxW, maxH) {
  let size = maxH;
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > maxW) size = Math.max(8, Math.floor(size * (maxW / w)));
  ctx.font = `${weight} ${size}px ${family}`;
  return size;
}

// neon glyph pass: G = halo (blurred), R = sharp core. draw(fn) issues the actual fill/stroke calls.
function neonPass(ctx, draw, blur) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.shadowColor = 'rgb(0,255,0)';
  ctx.shadowBlur = blur;
  ctx.fillStyle = 'rgb(0,150,0)'; ctx.strokeStyle = 'rgb(0,150,0)';
  draw(); draw();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgb(255,0,0)'; ctx.strokeStyle = 'rgb(255,0,0)';
  draw();
  ctx.restore();
}
function framePass(ctx, x, y, w, h, r, lw, blur) {
  const path = () => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); ctx.stroke(); };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = lw;
  ctx.shadowColor = 'rgb(0,255,0)'; ctx.shadowBlur = blur; ctx.strokeStyle = 'rgb(0,90,0)';
  path();
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgb(0,0,255)';
  path();
  ctx.restore();
}

function drawSignAtlas(ctx, rng) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, AT, 1024);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // vertical blades: characters stacked top to bottom
  for (let i = 0; i < SIGN_SLOTS.v; i++) {
    const x = (i % V_PER_ROW) * V_CELL[0], y = Math.floor(i / V_PER_ROW) * V_CELL[1];
    const text = V_TEXT[i % V_TEXT.length];
    const chars = [...text];
    const pad = 12, cw = V_CELL[0] - pad * 2, ch = (V_CELL[1] - pad * 2 - 16) / Math.max(chars.length, 2.2);
    const fam = isCJK(text) ? CJK : LATIN[i % 3];
    const size = Math.min(cw * 0.86, ch * 0.92);
    ctx.font = `900 ${size}px ${fam}`;
    const y0 = y + V_CELL[1] / 2 - (chars.length * ch) / 2 + ch / 2;
    neonPass(ctx, () => chars.forEach((c, k) => ctx.fillText(c, x + V_CELL[0] / 2, y0 + k * ch)), 10);
    if (i % 4 !== 3) framePass(ctx, x + 5, y + 5, V_CELL[0] - 10, V_CELL[1] - 10, 10, 3, 8);
  }
  // horizontal boards
  for (let i = 0; i < SIGN_SLOTS.h; i++) {
    const x = H_X0 + (i % H_PER_ROW) * H_CELL[0], y = Math.floor(i / H_PER_ROW) * H_CELL[1];
    const text = H_TEXT[i % H_TEXT.length];
    const cjk = isCJK(text);
    const fam = cjk ? CJK : LATIN[i % LATIN.length];
    const weight = cjk ? 900 : 700;
    fitFont(ctx, text, fam, weight, H_CELL[0] - 34, H_CELL[1] - 26);
    const outline = !cjk && i % 3 === 1;
    const cx = x + H_CELL[0] / 2, cy = y + H_CELL[1] / 2 + 2;
    neonPass(ctx, () => {
      if (outline) { ctx.lineWidth = 3; ctx.strokeText(text, cx, cy); } else ctx.fillText(text, cx, cy);
    }, 9);
    if (i % 5 !== 4) framePass(ctx, x + 5, y + 5, H_CELL[0] - 10, H_CELL[1] - 10, 12, 3, 8);
    else {
      // underline tube instead of a frame
      framePass(ctx, x + 30, y + H_CELL[1] - 12, H_CELL[0] - 60, 1, 1, 3, 6);
    }
  }
  void rng;
}

// ---------- full-colour art for screens ----------
function glowText(ctx, text, x, y, font, fill, glow, blur) {
  ctx.save(); ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = glow; ctx.shadowBlur = blur; ctx.fillStyle = fill;
  ctx.fillText(text, x, y); ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.fillText(text, x, y);
  ctx.restore();
}
function drawArt(ctx) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 1024, AT, 1024);
  // promo: BULLIES ROYALE / TONIGHT / LIVE ON THE ROOF — USA vs JPN
  {
    const [x, y, w, h] = ART.promo;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const g = ctx.createLinearGradient(0, y + 80, 0, y + 260);
    g.addColorStop(0, '#fff6d8'); g.addColorStop(0.5, '#ffc24a'); g.addColorStop(1, '#ff5a12');
    glowText(ctx, 'BULLIES', x + w / 2, y + 120, '400 150px "Black Ops One", Impact, sans-serif', g, '#ff3a00', 30);
    glowText(ctx, 'ROYALE', x + w / 2, y + 245, '400 112px "Metal Mania", "Black Ops One", serif', '#ff2a3d', '#ff0030', 26);
    glowText(ctx, 'TONIGHT  •  LIVE ON THE ROOF', x + w / 2, y + 345, '600 54px "Teko", "Chakra Petch", sans-serif', '#ffffff', '#05d9e8', 18);
    glowText(ctx, 'USA', x + w * 0.27, y + 430, '400 78px "Russo One", sans-serif', '#4f8bff', '#1f6bff', 22);
    glowText(ctx, 'VS', x + w * 0.5, y + 430, '400 64px "Black Ops One", sans-serif', '#ffb000', '#ff6a00', 22);
    glowText(ctx, 'JPN', x + w * 0.73, y + 430, '400 78px "Russo One", sans-serif', '#ffffff', '#d0102a', 22);
    ctx.restore();
  }
  // VS card (diagonal split)
  {
    const [x, y, w, h] = ART.vs;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#0d2a8a'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.58, y); ctx.lineTo(x + w * 0.42, y + h); ctx.lineTo(x, y + h); ctx.fill();
    ctx.fillStyle = '#8a0a18'; ctx.beginPath(); ctx.moveTo(x + w * 0.58, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w * 0.42, y + h); ctx.fill();
    glowText(ctx, 'USA', x + w * 0.24, y + h * 0.5, '400 92px "Black Ops One", sans-serif', '#ffffff', '#1f6bff', 20);
    glowText(ctx, 'JPN', x + w * 0.77, y + h * 0.5, '400 92px "Black Ops One", sans-serif', '#ffffff', '#ff2a3d', 20);
    glowText(ctx, 'VS', x + w * 0.5, y + h * 0.5, '400 70px "Metal Mania", sans-serif', '#ffd040', '#ff6a00', 24);
    ctx.restore();
  }
  // demon noodle mascot
  {
    const [x, y, w, h] = ART.noodle;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const cx = x + w / 2, cy = y + 232;
    // horns
    ctx.fillStyle = '#f3e3c0';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 70, cy - 70); ctx.quadraticCurveTo(cx + s * 150, cy - 130, cx + s * 120, cy - 190); ctx.quadraticCurveTo(cx + s * 118, cy - 110, cx + s * 30, cy - 92); ctx.fill(); }
    // head
    const hg = ctx.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, 130);
    hg.addColorStop(0, '#ff5a4a'); hg.addColorStop(1, '#b0101a');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(cx, cy, 118, 104, 0, 0, Math.PI * 2); ctx.fill();
    // eyes
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffe14a'; ctx.beginPath(); ctx.ellipse(cx + s * 44, cy - 22, 30, 22, s * 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a0002'; ctx.beginPath(); ctx.ellipse(cx + s * 44, cy - 22, 6, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3a0004'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(cx + s * 12, cy - 52); ctx.lineTo(cx + s * 80, cy - 62); ctx.stroke();
    }
    // grin + fangs
    ctx.fillStyle = '#2a0004'; ctx.beginPath(); ctx.moveTo(cx - 70, cy + 22); ctx.quadraticCurveTo(cx, cy + 105, cx + 70, cy + 22); ctx.quadraticCurveTo(cx, cy + 52, cx - 70, cy + 22); ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 40, cy + 33); ctx.lineTo(cx + s * 28, cy + 36); ctx.lineTo(cx + s * 34, cy + 58); ctx.fill(); }
    // bowl + noodles + chopsticks
    ctx.fillStyle = '#f2f2f2'; ctx.beginPath(); ctx.ellipse(cx, y + 392, 150, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e01020'; ctx.beginPath(); ctx.moveTo(cx - 150, y + 392); ctx.quadraticCurveTo(cx, y + 520, cx + 150, y + 392); ctx.fill();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 6;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(cx - 60 + i * 22, y + 388); ctx.bezierCurveTo(cx - 40 + i * 18, y + 330, cx + 50 - i * 8, y + 340, cx + 40, y + 300); ctx.stroke(); }
    ctx.strokeStyle = '#8a4a20'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(cx + 30, y + 300); ctx.lineTo(cx + 200, y + 180); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 46, y + 306); ctx.lineTo(cx + 214, y + 196); ctx.stroke();
    glowText(ctx, '地獄ラーメン', cx, y + 50, `900 58px ${CJK}`, '#ffffff', '#ff2a6d', 18);
    glowText(ctx, 'HELL NOODLES', cx, y + 478, '400 40px "Black Ops One", sans-serif', '#ffe14a', '#ff6a00', 14);
    ctx.restore();
  }
  // cyber-doc
  {
    const [x, y, w, h] = ART.doc;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const cx = x + w / 2;
    ctx.shadowColor = '#05d9e8'; ctx.shadowBlur = 24; ctx.fillStyle = '#6ff6ff';
    ctx.fillRect(cx - 34, y + 70, 68, 190); ctx.fillRect(cx - 95, y + 131, 190, 68);
    ctx.shadowBlur = 0;
    glowText(ctx, 'CYBER-DOC', cx, y + 345, '400 76px "Russo One", sans-serif', '#ffffff', '#05d9e8', 20);
    glowText(ctx, 'NEW PARTS • NO QUESTIONS', cx, y + 420, '600 34px "Teko", sans-serif', '#ff8ad0', '#ff2a6d', 12);
    ctx.restore();
  }
  // kanji banners
  glowText(ctx, '喧嘩上等', ART.kanji[0] + ART.kanji[2] / 2, ART.kanji[1] + ART.kanji[3] / 2, `900 190px ${CJK}`, '#ffffff', '#ff1a2a', 26);
  glowText(ctx, '地獄', ART.hell[0] + ART.hell[2] / 2, ART.hell[1] + ART.hell[3] / 2, `900 190px ${CJK}`, '#ffe0c0', '#ff4a00', 26);
  glowText(ctx, 'ALWAYS WATCHING', ART.watch[0] + ART.watch[2] / 2, ART.watch[1] + ART.watch[3] / 2, '400 56px "Black Ops One", sans-serif', '#ffffff', '#ff2a3d', 16);
  // tickers (text repeated so the scroll wraps seamlessly)
  const tick = (r, text, col, glow) => {
    const [x, y, w, h] = r;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.font = `700 84px "Teko", ${CJK}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.shadowColor = glow; ctx.shadowBlur = 10; ctx.fillStyle = col;
    const tw = ctx.measureText(text).width;
    const sc = w / tw; // squeeze to exactly one period
    ctx.translate(x, y + h / 2 + 4); ctx.scale(sc, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  tick(ART.ticker1, '★ BULLIES ROYALE ★ TONIGHT ON THE ROOF ★ USA vs JPN ★ 喧嘩上等 ★ NO REFUNDS ', '#ffb000', '#ff6a00');
  tick(ART.ticker2, '★ HELL MART OPEN 24/7 ★ LAVA BAR ★ 地獄ラーメン ★ LUNCH MONEY EXCHANGE ', '#ff4a8a', '#ff2a6d');
}

const uvRect = ([x, y, w, h]) => [x / AT, 1 - (y + h) / AT, w / AT, h / AT];

export async function createSigns(THREE, renderer, shared, L) {
  await loadFonts();
  const canvas = document.createElement('canvas');
  canvas.width = AT; canvas.height = AT;
  const ctx = canvas.getContext('2d');
  drawSignAtlas(ctx);
  drawArt(ctx);
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.name = 'BR.city.signAtlas';
  atlas.colorSpace = THREE.NoColorSpace; // channels are data (signs) / sRGB art decoded in-shader (screens)
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  atlas.needsUpdate = true;
  shared.uniforms.uAtlas = { value: atlas };

  const objects = [];
  // ---------------- signs ----------------
  {
    const n = L.signs.length;
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    const rect = new Float32Array(n * 4), col = new Float32Array(n * 4), col2 = new Float32Array(n * 3), anim = new Float32Array(n * 2);
    const xf = new Float32Array(n * 4), sz = new Float32Array(n * 2);
    L.signs.forEach((s, i) => {
      const r = s.t === 'v'
        ? uvRect([(s.slot % V_PER_ROW) * V_CELL[0] + 2, Math.floor(s.slot / V_PER_ROW) * V_CELL[1] + 2, V_CELL[0] - 4, V_CELL[1] - 4])
        : uvRect([H_X0 + (s.slot % H_PER_ROW) * H_CELL[0] + 2, Math.floor(s.slot / H_PER_ROW) * H_CELL[1] + 2, H_CELL[0] - 4, H_CELL[1] - 4]);
      rect.set(r, i * 4);
      col.set([s.col[0], s.col[1], s.col[2], s.inten], i * 4);
      // frame tube: complementary-ish second neon
      const c2 = s.seed < 0.5 ? [s.col[2] * 0.6 + 0.2, s.col[0] * 0.5 + 0.1, s.col[1] * 0.8 + 0.2] : s.col;
      col2.set(c2, i * 3);
      anim.set([s.anim, s.seed], i * 2);
      xf.set([s.x, s.y, s.z, Math.atan2(s.nx, s.nz)], i * 4);
      sz.set([s.w, s.h], i * 2);
    });
    geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
    geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 4));
    geo.setAttribute('aCol2', new THREE.InstancedBufferAttribute(col2, 3));
    geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(anim, 2));
    geo.setAttribute('aXf', new THREE.InstancedBufferAttribute(xf, 4));
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sz, 2));
    geo.instanceCount = n;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 100, -1000), 2600);
    const mat = new THREE.ShaderMaterial({
      name: 'BR.city.signs',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aRect; attribute vec4 aCol; attribute vec3 aCol2; attribute vec2 aAnim; attribute vec4 aXf; attribute vec2 aSize;
varying vec2 vUv; varying vec2 vLocal; varying vec4 vCol; varying vec3 vCol2; varying vec2 vAnim;
void main() {
  vLocal = uv; vUv = aRect.xy + uv * aRect.zw; vCol = aCol; vCol2 = aCol2; vAnim = aAnim;
  float c = cos( aXf.w ), s = sin( aXf.w );
  vec3 p = vec3( position.x * aSize.x, position.y * aSize.y, 0.0 );
  vec3 transformed = aXf.xyz + vec3( c * p.x + s * p.z, p.y, - s * p.x + c * p.z );
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${CITY_GLSL}
uniform float uTime;
uniform sampler2D uAtlas;
varying vec2 vUv; varying vec2 vLocal; varying vec4 vCol; varying vec3 vCol2; varying vec2 vAnim;
void main() {
  vec3 t = texture( uAtlas, vUv ).rgb;
  float mode = vAnim.x, seed = vAnim.y;
  float on = 1.0, on2 = 1.0;
  if ( mode < 0.5 ) on = 0.94 + 0.06 * sin( uTime * 3.0 + seed * 40.0 );
  else if ( mode < 1.5 ) { on = step( 0.28, fract( uTime * 0.45 + seed ) ); on2 = 1.0 - 0.7 * ( 1.0 - on ); }
  else if ( mode < 2.5 ) { float ph = fract( uTime * 0.3 + seed ); on = step( 1.0 - vLocal.y, ph * 1.4 ); on = mix( on, 1.0, step( 0.75, ph ) ); }
  else { on = mix( 0.15, 1.0, step( 0.3, cNoise( vec2( uTime * 11.0, seed * 97.0 ) ) ) ); on2 = mix( 0.4, 1.0, on ); }
  float I = vCol.w;
  vec3 e = vCol.rgb * I * ( t.g * 0.55 + t.r * 0.8 ) + vec3( t.r ) * 0.5 * I;
  e *= on;
  e += vCol2 * I * t.b * 0.9 * on2;
  // far away the thin tubes average away in the mips: keep the sign's light as a soft coloured patch
  vec2 fwL = fwidth( vLocal );
  float far = smoothstep( 0.04, 0.25, max( fwL.x, fwL.y ) );
  e += vCol.rgb * I * 0.22 * far * on;
  vec3 board = vec3( 0.014, 0.011, 0.013 );
  gl_FragColor = vec4( board + e, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
      fog: true,
      side: THREE.FrontSide,
    });
    mat.uniforms.uTime = shared.uniforms.uTime;
    mat.uniforms.uAtlas = shared.uniforms.uAtlas;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'BR.city.signs';
    mesh.frustumCulled = false;
    objects.push(mesh);
  }

  // ---------------- screens + holos ----------------
  const screenShader = (holo) => ({
    vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aXf; attribute vec2 aSize; attribute vec2 aType;
varying vec2 vUv; varying vec2 vType; varying vec2 vSize;
void main() {
  vUv = uv; vType = aType; vSize = aSize;
  float c = cos( aXf.w ), s = sin( aXf.w );
  vec3 p = vec3( position.x * aSize.x, position.y * aSize.y, 0.0 );
  vec3 transformed = aXf.xyz + vec3( c * p.x + s * p.z, p.y, - s * p.x + c * p.z );
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${CITY_GLSL}
uniform float uTime;
uniform sampler2D uAtlas;
uniform vec4 uArt[9];
varying vec2 vUv; varying vec2 vType; varying vec2 vSize;
vec3 art( int i, vec2 uv ) {
  vec4 r = uArt[i];
  if ( uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 ) return vec3( 0.0 );
  vec3 c = texture( uAtlas, r.xy + uv * r.zw ).rgb;
  return c * c; // sRGB-ish -> linear
}
vec3 content( int type, vec2 uv, float seed, float t ) {
  vec3 col = vec3( 0.0 );
  if ( type == 0 ) {
    // fight promo: rotating sunburst + chevrons + title art; every 7 s a glitchy VS card
    vec2 q = uv - vec2( 0.5, 0.55 ); q.x *= vSize.x / vSize.y;
    float a = atan( q.y, q.x ), r = length( q );
    float rays = step( 0.5, fract( a * 3.8197 + t * 0.12 ) );
    col = mix( vec3( 0.12, 0.0, 0.02 ), vec3( 0.55, 0.06, 0.02 ), rays * ( 1.0 - smoothstep( 0.0, 1.2, r  ) ) );
    col += vec3( 0.9, 0.25, 0.05 ) * exp( - r * 4.0 ) * 0.6;
    float chev = step( 0.5, fract( ( uv.x + abs( uv.y - 0.08 ) * 0.6 ) * 12.0 - t * 1.5 ) ) * step( uv.y, 0.15 );
    col += vec3( 1.0, 0.7, 0.0 ) * chev * 0.5;
    float ph = fract( t / 7.0 + seed );
    vec2 au = uv;
    if ( ph > 0.78 ) {
      float band = floor( uv.y * 14.0 );
      au.x += ( cH12( vec2( band, floor( t * 12.0 ) ) ) - 0.5 ) * 0.12 * step( 0.6, cH12( vec2( band, floor( t * 7.0 ) + 3.0 ) ) );
      col = col * 0.4 + art( 1, au ) * 1.4;
    } else col += art( 0, au ) * 1.5;
  } else if ( type == 1 ) {
    // demon noodle mascot: bouncing, colour-cycling backdrop, steam wisps
    float hue = 0.5 + 0.5 * sin( t * 0.6 + seed * 6.0 );
    col = mix( vec3( 0.5, 0.02, 0.25 ), vec3( 0.02, 0.35, 0.45 ), hue * smoothstep( 0.0, 1.0, uv.y ) );
    col *= 0.55 + 0.45 * step( 0.5, fract( ( uv.x - uv.y ) * 9.0 + t * 0.4 ) );
    vec2 mu = ( uv - 0.5 ) / vec2( min( 1.0, vSize.y / vSize.x ), 1.0 ) * 0.95 + 0.5;
    mu.y += 0.025 * sin( t * 4.0 ) ;
    mu.x += 0.01 * sin( t * 2.0 );
    vec3 m = art( 2, mu );
    float steamY = mu.y - 0.3;
    float steam = ( 1.0 - smoothstep( 0.0, 0.03, abs( mu.x - 0.5 + 0.05 * sin( mu.y * 20.0 - t * 3.0 ) - 0.12 * floor( mu.x * 4.0 - 1.0 ) * 0.0 )  ) ) * smoothstep( 0.18, 0.28, mu.y ) * ( 1.0 - smoothstep( 0.3, 0.42, mu.y  ) );
    col = mix( col, m * 1.5, step( 0.05, dot( m, vec3( 1.0 ) ) ) );
    col += vec3( 1.0 ) * steam * 0.5 * ( 1.0 - step( 0.05, dot( m, vec3( 1.0 ) ) ) ) * step( 0.0, steamY + 1.0 );
  } else if ( type == 2 ) {
    // cyber-doc: icon art + scrolling EKG trace
    col = vec3( 0.0, 0.04, 0.06 );
    vec2 du = ( uv - 0.5 ) / vec2( min( 1.0, vSize.y / vSize.x ), 1.0 ) + 0.5;
    col += art( 3, du ) * 1.4;
    float x = fract( uv.x - t * 0.25 );
    float beat = fract( x * 2.0 );
    float yk = 0.2 + 0.11 * exp( - pow( ( beat - 0.5 ) * 30.0, 2.0 ) ) - 0.05 * exp( - pow( ( beat - 0.56 ) * 40.0, 2.0 ) );
    float lineD = abs( uv.y - yk );
    float head = ( 1.0 - smoothstep( 0.0, 0.25, fract( t * 0.25 + uv.x )  ) );
    col += vec3( 0.2, 1.0, 0.95 ) * ( 1.0 - smoothstep( 0.0, 0.012, lineD  ) ) * ( 0.4 + 1.2 * head );
  } else if ( type == 3 ) {
    // glitching kanji banner (喧嘩上等 / 地獄 alternating)
    float which = step( 0.5, fract( t / 9.0 + seed ) );
    vec2 ku = uv;
    float band = floor( uv.y * 9.0 );
    float g = step( 0.86, cH12( vec2( floor( t * 9.0 ), band + seed * 9.0 ) ) );
    ku.x += ( cH12( vec2( band, floor( t * 13.0 ) ) ) - 0.5 ) * 0.15 * g;
    vec3 a = which < 0.5 ? art( 4, ku ) : art( 6, ( ku - 0.5 ) * vec2( 1.0, 1.0 ) + 0.5 );
    col = vec3( 0.18, 0.0, 0.02 ) + a * mix( vec3( 1.6, 0.4, 0.3 ), vec3( 1.4 ), step( 0.5, fract( t * 0.5 ) ) );
    col.r += g * 0.3;
  } else if ( type == 4 ) {
    // LED ticker
    vec2 tu = vec2( fract( uv.x * ( vSize.x / vSize.y ) * 0.22 + t * 0.05 + seed ), uv.y );
    vec3 a = uv.y > 0.5 ? art( 7, vec2( tu.x, ( uv.y - 0.5 ) * 2.0 ) ) : art( 8, vec2( fract( tu.x * 1.3 + 0.3 ), uv.y * 2.0 ) );
    col = vec3( 0.02, 0.01, 0.0 ) + a * 1.8;
  } else {
    // demon eye: almond eye, red iris tracking around, slit pupil, blinks; caption below
    vec2 q = ( uv - vec2( 0.5, 0.58 ) ) * vec2( vSize.x / vSize.y, 1.0 );
    float blink = smoothstep( 0.0, 0.04, abs( fract( t / 5.3 + seed ) - 0.5 ) - 0.46 );
    float lid = 0.3 * ( 1.0 - 0.95 * ( 1.0 - blink ) );
    float eyeD = abs( q.y ) - lid * ( 1.0 - pow( abs( q.x ) / 0.55, 2.0 ) );
    float inEye = step( eyeD, 0.0 ) * step( abs( q.x ), 0.55 );
    vec2 look = vec2( 0.12 * sin( t * 0.7 + seed ), 0.04 * sin( t * 1.1 ) );
    float ir = length( q - look );
    vec3 iris = mix( vec3( 1.6, 0.25, 0.02 ), vec3( 2.4, 1.2, 0.2 ), ( 1.0 - smoothstep( 0.02, 0.17, ir  ) ) );
    float pupil = step( abs( q.x - look.x ), 0.022 + 0.01 * ( 1.0 - ir * 5.0 ) ) * step( ir, 0.2 );
    vec3 eye = mix( vec3( 0.35, 0.3, 0.25 ), iris, step( ir, 0.2 ) ) * ( 1.0 - pupil );
    col = vec3( 0.05, 0.0, 0.01 ) + eye * inEye;
    col += vec3( 1.0, 0.1, 0.05 ) * ( 1.0 - smoothstep( 0.0, 0.03, abs( eyeD )  ) ) * step( abs( q.x ), 0.56 ) * 0.8;
    col += art( 5, vec2( uv.x, uv.y * 3.2 ) ) * 1.3;
  }
  return col;
}
void main() {
  int type = int( vType.x + 0.5 );
  float seed = vType.y;
  float t = uTime;
  vec3 col = content( type, vUv, seed, t );
  ${holo ? `
  // hologram: scan bands, flicker, cyan bias, soft edges; additive
  float scan = 0.65 + 0.35 * sin( vUv.y * vSize.y * 1.4 - t * 6.0 );
  float band = smoothstep( 0.0, 0.08, abs( fract( vUv.y * 0.7 - t * 0.17 ) - 0.5 ) );
  float flick = 0.85 + 0.15 * step( 0.12, cNoise( vec2( t * 7.0, seed * 50.0 ) ) );
  vec2 e = min( vUv, 1.0 - vUv );
  float edge = smoothstep( 0.0, 0.08, min( e.x, e.y ) );
  // only the bright graphics project; the dark backdrop of the content stays transparent
  float lum = dot( col, vec3( 0.3, 0.55, 0.15 ) );
  col *= smoothstep( 0.18, 0.6, lum );
  col = ( col * 0.8 + vec3( 0.05, 0.2, 0.3 ) * lum ) * scan * ( 0.55 + 0.45 * band ) * flick * edge * 1.8;
  gl_FragColor = vec4( col, 1.0 );
  ` : `
  // LED wall: pixel grid (fades out when small), scanlines, bezel
  vec2 px = vUv * vSize * 1.6;
  vec2 fw = fwidth( px );
  vec2 cell = abs( fract( px ) - 0.5 );
  float led = mix( 1.0 - 0.55 * smoothstep( 0.3, 0.48, max( cell.x, cell.y ) ), 0.78, smoothstep( 0.3, 0.8, max( fw.x, fw.y ) ) );
  float scan = 0.9 + 0.1 * sin( vUv.y * 300.0 - t * 3.0 );
  vec2 e = min( vUv, 1.0 - vUv ) * vSize;
  float bezel = step( 0.5, min( e.x, e.y ) );
  col = col * led * scan * 2.2 * bezel + vec3( 0.02, 0.018, 0.02 ) * ( 1.0 - bezel );
  gl_FragColor = vec4( col, 1.0 );
  `}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
  const artRects = ['promo', 'vs', 'noodle', 'doc', 'kanji', 'watch', 'hell', 'ticker1', 'ticker2'].map((k) => new THREE.Vector4(...uvRect(ART[k])));
  for (const holo of [false, true]) {
    const list = L.screens.filter((s) => !!s.holo === holo);
    if (!list.length) continue;
    const n = list.length;
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    const xf = new Float32Array(n * 4), sz = new Float32Array(n * 2), ty = new Float32Array(n * 2);
    list.forEach((s, i) => {
      xf.set([s.x, s.y, s.z, Math.atan2(s.nx, s.nz)], i * 4);
      sz.set([s.w, s.h], i * 2);
      ty.set([s.type, s.seed], i * 2);
    });
    geo.setAttribute('aXf', new THREE.InstancedBufferAttribute(xf, 4));
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sz, 2));
    geo.setAttribute('aType', new THREE.InstancedBufferAttribute(ty, 2));
    geo.instanceCount = n;
    const sh = screenShader(holo);
    const mat = new THREE.ShaderMaterial({
      name: holo ? 'BR.city.holos' : 'BR.city.screens',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uArt: { value: artRects } }]),
      vertexShader: sh.vertexShader,
      fragmentShader: sh.fragmentShader,
      fog: true,
      transparent: holo,
      depthWrite: !holo,
      blending: holo ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: holo ? THREE.DoubleSide : THREE.FrontSide,
      defines: holo ? { BR_FOG_ADDITIVE: '' } : {},
    });
    mat.uniforms.uTime = shared.uniforms.uTime;
    mat.uniforms.uAtlas = shared.uniforms.uAtlas;
    mat.uniforms.uArt.value = artRects;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = holo ? 'BR.city.holos' : 'BR.city.screens';
    mesh.frustumCulled = false;
    if (holo) mesh.renderOrder = 5;
    objects.push(mesh);
  }
  return { objects, atlas, canvas };
}
