// Bullies Royale — boot, render loop and module orchestration for the main-menu scene.
//
// Module contract (each file exports one async-or-sync factory; every factory receives `ctx`):
//   world/atmosphere.js  createAtmosphere(ctx) -> { update(dt,t) }          sky, fog, global lights, env map
//   world/fx.js          createFx(ctx)         -> { update(dt,t) }          embers, ash, smoke, heat, pyro
//   world/city.js        createCity(ctx)       -> { update(dt,t) }          hell-cyberpunk skyline
//   world/arena.js       createArena(ctx)      -> { update(dt,t) }          art-deco tower top, rooftop, giant ring, ring lights
//   characters/bullies.js createBully(id, ctx) -> { rig, root, meta, update(dt,t) }
//   characters/fight.js  createFightDirector(ctx, fighters) -> { update(dt,t), getFocus() }
//   camera/director.js   createCameraDirector(ctx) -> { update(dt,t), phase, skipToRing() }
//   engine/post.js       createPost(ctx)       -> { render(dt,t), setSize(w,h,dpr) }
//   ui/menu.js           createMenu(ctx)       -> { update(dt,t) }          DOM overlay (title, buttons, rotate prompt)
//
// ctx fields: THREE, renderer, scene, camera, quality, params, rng, events, store (safe localStorage get/set), layout(config module),
//             fighters (array, filled before fight/camera/menu load), focus() (fight focus or ring centre),
//             time (seconds since scene start), dpr.
// ctx.events is an EventTarget. Events: 'phase' {detail:{phase}}, 'impact' {detail:{position,strength,kind}},
//   'ready', 'play' (menu requested a match), 'skip' (user skipped the intro), 'quality' {detail:{tier}},
//   'focusFighter' {detail:{id|null}} (roster UI highlights a bully).
// Modules must add their objects to ctx.scene themselves and must tolerate other modules being absent.
import * as THREE from 'three';
import * as config from './config.js';

const params = Object.fromEntries(new URLSearchParams(location.search));
// Storage can throw in sandboxed frames / private mode: always go through this wrapper (also exposed as ctx.store).
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function pickQuality() {
  if (params.q && config.QUALITY[params.q]) return config.QUALITY[params.q];
  const saved = store.get('br.quality');
  if (saved && config.QUALITY[saved]) return config.QUALITY[saved];
  const cores = navigator.hardwareConcurrency || 4;
  if (isIOS) return config.QUALITY.med; // modern iPhones handle med comfortably; adaptive DPR does the rest
  return cores >= 8 ? config.QUALITY.high : config.QUALITY.med;
}

const quality = pickQuality();
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!params.shot });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // post.js may override
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap; // r187 removed PCFSoftShadowMap
renderer.info.autoReset = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(config.PALETTE.skyTop);
const camera = new THREE.PerspectiveCamera(config.CAMERA.fov, innerWidth / innerHeight, config.CAMERA.near, config.CAMERA.far);
camera.position.set(0, 60, -1700);
camera.lookAt(0, 150, 0);

const events = new EventTarget();
const ringCenter = new THREE.Vector3(0, config.MAT_Y, 0);
const ctx = {
  THREE, renderer, scene, camera, quality, params, events, isIOS, store,
  layout: config,
  rng: config.makeRng(Number(params.seed) || 1337),
  fighters: [],
  fight: null,
  time: 0,
  timeScale: 1, // world-taste slow-motion strip sets this (0.25); every module receives dt already scaled
  hud: params.hud !== '0' && !params.noui, // ?hud=0 (world-taste recordings/checks) or ?noui=1 hides all UI
  dpr: Math.min(devicePixelRatio || 1, quality.maxDpr),
  focus() { return ctx.fight?.getFocus?.() ?? { center: ringCenter, radius: 4, intensity: 0.5 }; },
  emit(type, detail) { events.dispatchEvent(new CustomEvent(type, { detail })); },
};
window.__BR = { ctx, ready: false, errors: [], modules: {} };

const updaters = [];
let post = null, director = null, menu = null;

// importer is a thunk with a literal import() so bundlers can follow it.
async function load(name, importer, factory) {
  const t0 = performance.now();
  try {
    const mod = await importer();
    const obj = await factory(mod);
    window.__BR.modules[name] = { ok: true, ms: Math.round(performance.now() - t0) };
    return obj;
  } catch (err) {
    console.error(`[BR] module ${name} failed:`, err);
    window.__BR.errors.push(`${name}: ${err && err.message}`);
    window.__BR.modules[name] = { ok: false, error: String(err && err.stack || err) };
    return null;
  }
}
const want = (name) => !params.only || params.only.split(',').includes(name);
const setLoad = (p, label) => document.dispatchEvent(new CustomEvent('br-loading', { detail: { p, label } }));

async function boot() {
  setLoad(0.05, 'Summoning the underworld');
  if (want('atmosphere')) { const a = await load('atmosphere', () => import('./world/atmosphere.js'), (m) => m.createAtmosphere(ctx)); if (a) updaters.push(a); }
  setLoad(0.2, 'Raising the skyline');
  if (want('city')) { const c = await load('city', () => import('./world/city.js'), (m) => m.createCity(ctx)); if (c) updaters.push(c); }
  setLoad(0.4, 'Building the ring');
  if (want('arena')) { const a = await load('arena', () => import('./world/arena.js'), (m) => m.createArena(ctx)); if (a) updaters.push(a); }
  setLoad(0.55, 'Waking the bullies');
  if (want('characters')) {
    await load('characters', () => import('./characters/bullies.js'), async (m) => {
      for (const f of config.MENU_FIGHTERS) {
        const b = await m.createBully(f.id, ctx);
        b.team = f.team; b.slot = f.slot; b.id = f.id;
        scene.add(b.root);
        ctx.fighters.push(b);
      }
      return true;
    });
    if (ctx.fighters.length) {
      ctx.fight = await load('fight', () => import('./characters/fight.js'), (m) => m.createFightDirector(ctx, ctx.fighters));
      if (!ctx.fight) placeFallbackFighters();
    }
  }
  setLoad(0.7, 'Igniting hellfire');
  if (want('fx')) { const f = await load('fx', () => import('./world/fx.js'), (m) => m.createFx(ctx)); if (f) updaters.push(f); }
  director = await load('camera', () => import('./camera/director.js'), (m) => m.createCameraDirector(ctx));
  if (!params.nopost) post = await load('post', () => import('./engine/post.js'), (m) => m.createPost(ctx));
  if (ctx.hud) menu = await load('menu', () => import('./ui/menu.js'), (m) => m.createMenu(ctx));
  setLoad(0.85, 'Compiling shaders');
  resize();
  await compileScene();
  fastForward(Number(params.time) || 0);
  setLoad(1, 'Ready');
  start();
}

function placeFallbackFighters() {
  ctx.fighters.forEach((f, i) => {
    const a = (i / ctx.fighters.length) * Math.PI * 2;
    f.root.position.set(Math.cos(a) * 2, config.MAT_Y, Math.sin(a) * 2);
    f.root.lookAt(0, config.MAT_Y, 0);
  });
}

async function compileScene() {
  try {
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch (e) { console.warn('[BR] compile', e); }
}

function step(dt) {
  ctx.time += dt;
  const t = ctx.time;
  for (const u of updaters) u.update?.(dt, t);
  for (const f of ctx.fighters) f.update?.(dt, t);
  ctx.fight?.update?.(dt, t);
  // A pinned debug / world-taste camera owns the lens; the director pauses (the menu falls back to its own timeline).
  if (!debugCam) director?.update?.(dt, t);
  if (debugCam) {
    camera.position.copy(debugCam.pos); camera.lookAt(debugCam.look);
    if (debugCam.fov && camera.fov !== debugCam.fov) { camera.fov = debugCam.fov; camera.updateProjectionMatrix(); }
    if (camera.filmOffset || camera.view?.enabled) { camera.filmOffset = 0; camera.clearViewOffset(); camera.updateProjectionMatrix(); }
  }
  menu?.update?.(dt, t);
}
// ?campos=x,y,z&look=x,y,z pins the camera (debug/screenshots), overriding the director.
// The world-taste hook pins it the same way (setView), so the director never fights a check shot.
let debugCam = params.campos ? {
  pos: new THREE.Vector3().fromArray(params.campos.split(',').map(Number)),
  look: new THREE.Vector3().fromArray((params.look || `0,${config.MAT_Y + 1},0`).split(',').map(Number)),
} : null;

function fastForward(seconds) {
  const h = 1 / 30;
  if (!(seconds > 0)) { step(0); return; }
  for (let s = 0; s < seconds; s += h) step(Math.min(h, seconds - s));
}

// ---- resize / DPR ----
function viewportSize() {
  const vv = window.visualViewport;
  return { w: Math.round(vv ? vv.width : innerWidth), h: Math.round(vv ? vv.height : innerHeight) };
}
function resize() {
  const { w, h } = viewportSize();
  const dpr = Math.min(devicePixelRatio || 1, ctx.dpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post?.setSize?.(w, h, dpr);
}
addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 250));
events.addEventListener('quality', (e) => {
  const tier = config.QUALITY[e.detail.tier];
  if (!tier) return;
  store.set('br.quality', tier.name);
  location.reload(); // simplest correct path: every module re-reads ctx.quality at build time
});

// Adaptive resolution: keep frame time near 16.7 ms by nudging DPR between quality.minDpr and maxDpr.
let frameAcc = 0, frameCount = 0, adaptTimer = 0;
function adapt(dtMs) {
  if (params.time || params.fixeddpr) return;
  frameAcc += dtMs; frameCount++; adaptTimer += dtMs;
  if (adaptTimer < 1500) return;
  const avg = frameAcc / frameCount;
  frameAcc = 0; frameCount = 0; adaptTimer = 0;
  const maxD = Math.min(devicePixelRatio || 1, quality.maxDpr);
  let next = ctx.dpr;
  if (avg > 21) next = Math.max(quality.minDpr, ctx.dpr - 0.15);
  else if (avg < 14 && ctx.dpr < maxD) next = Math.min(maxD, ctx.dpr + 0.1);
  if (Math.abs(next - ctx.dpr) > 0.01) { ctx.dpr = next; resize(); }
}

// ---- loop ----
let last = performance.now(), running = true;
const frozen = !!params.freeze;
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dtMs = Math.min(100, now - last); last = now;
  const dt = frozen ? 0 : dtMs / 1000;
  if (!frozen) step(Math.min(dt, 1 / 20) * ctx.timeScale);
  renderer.info.reset();
  if (post) post.render(dt, ctx.time); else renderer.render(scene, camera);
  adapt(dtMs);
  if (!window.__BR.ready) {
    window.__BR.ready = true;
    document.body.dataset.ready = '1';
    ctx.emit('ready', {});
  }
}
function start() { last = performance.now(); requestAnimationFrame(frame); installChecks(); }

// world-taste fixed cameras (see docs/ART_BIBLE.md §9). Names avoid the director's own ?cam= modes (drone|approach|ring).
async function installChecks() {
  const { installWorldTaste } = await import('./world-taste-hook.js');
  const Y = config.MAT_Y, R = config.ROOF_Y;
  installWorldTaste({
    cameras: {
      hero: { position: [-7.2, Y + 1.5, -8.6], target: [0.6, Y + 1.25, 0.4], fov: 42 }, // low 3/4 ringside, skyline + eclipse behind
      wide: { position: [-34, R + 15, -44], target: [0, R + 2, 2] }, // rooftop establishing: ring, truss, crown, city below
      ground: { position: [-6.7, Y + 1.55, -4.6], target: [0, Y + 1.1, 0.5] }, // eye level, corner post + ropes within 2 m
      away: { position: [0, R + 4.5, 9.5], target: [0, R - 60, -420] }, // back to the hell-sun: ring below, avenue beyond
      avenue: { position: [0, 72, -1050], target: [0, 120, -620] }, // the drone canyon: neon, lava canal, haze layers
      motion: { position: [4.6, Y + 1.35, -6.2], target: [0, Y + 1.0, 0], fov: 40 }, // fighters for the 0.25x strip
    },
    setView: (c) => {
      debugCam = { pos: new THREE.Vector3().fromArray(c.position), look: new THREE.Vector3().fromArray(c.target), fov: c.fov || config.CAMERA.fov };
      step(0); // apply immediately
    },
    setTimeScale: (s) => { ctx.timeScale = s; },
    ready: new Promise((r) => (window.__BR.ready ? r() : events.addEventListener('ready', () => r(), { once: true }))),
  });
}
document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  if (running) start();
});

window.__BR.stats = () => ({
  calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  geometries: renderer.info.memory.geometries,
  textures: renderer.info.memory.textures,
  programs: renderer.info.programs?.length,
  dpr: ctx.dpr,
  quality: quality.name,
  time: ctx.time,
  phase: director?.phase,
  camera: camera.position.toArray().map((v) => +v.toFixed(1)),
});

boot().catch((e) => {
  console.error('[BR] boot failed', e);
  window.__BR.errors.push('boot: ' + e.message);
});
