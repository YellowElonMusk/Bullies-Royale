// Bullies Royale — atmosphere: sky dome, hell haze (fog), global lights, PMREM environment, lightning.
// Contract: createAtmosphere(ctx) -> { update(dt, t) }   (see src/main.js header and docs/ART_BIBLE.md §3)
//
//  * installHellFog() patches three's fog chunks so every material gets height fog + sun in-scatter that
//    matches the sky exactly (see world/atmo/fogpatch.js). scene.fog stays a regular FogExp2.
//  * Sky dome (world/atmo/sky.js) + volcanic mountain ring (world/atmo/mountains.js): 2 draw calls.
//  * Lights: warm directional key from the hell-sun (no shadows) + hemisphere (dark-red sky, lava ground).
//    The arena owns the ring's shadow-casting lights.
//  * scene.environment: PMREM of the sky (env mode: burning city below the horizon) + neon strips.
import * as THREE from 'three';
import { installHellFog } from './atmo/fogpatch.js';
import { FOG, FOG_COLOR, SUN_DIR } from './atmo/glsl.js';
import { createSky } from './atmo/sky.js';
import { createMountains, VOLCANOES } from './atmo/mountains.js';
import { lightningAt } from './atmo/lightning.js';
import { atmoState } from './atmo/state.js';

// ART_BIBLE §9 "Infernal neon night": the eclipse key is a backlight/rim (≈1.2), the fill a low hemisphere.
// The hemisphere's sky colour leans violet instead of #3a0d12: tops of things pick up the cool smoke-sky,
// undersides the lava bounce — the warm/cool split the references show (refs/away, refs/tower).
const KEY_INTENSITY = 1.2;
const HEMI_SKY = 0x3a2440;
const HEMI_GROUND = 0xff4a1a;
const HEMI_INTENSITY = 0.4;
const ENV_INTENSITY = 0.75; // the env sky is cool violet above, burning city below: tops read cool, undersides warm

export function createAtmosphere(ctx) {
  const { scene, renderer, layout } = ctx;
  const { PALETTE, ROOF_Y } = layout;

  // ---- fog (must be installed before any material compiles; atmosphere loads first in main.js)
  installHellFog();
  // FOG_COLOR (lifted dusky mauve) replaces PALETTE.fog, which read as one flat red (see glsl.js).
  const fogBase = FOG_COLOR.clone();
  scene.fog = new THREE.FogExp2(0xffffff, FOG.density);
  scene.fog.color.copy(fogBase);
  scene.background = fogBase.clone(); // fallback clear colour; the dome covers it
  atmoState.fogDensity = FOG.density;

  // ---- sky + mountains
  const sky = createSky(ctx);
  const mountains = createMountains(ctx);
  VOLCANOES.forEach((v, i) => {
    if (i < sky.uniforms.uVolc.value.length) sky.uniforms.uVolc.value[i].set(v.top.x, v.top.y, v.top.z, 0.6 + 0.5 * ((i * 0.37) % 1));
  });

  // ---- global lights
  const key = new THREE.DirectionalLight(0xff6a2a, KEY_INTENSITY);
  key.name = 'BR.hellSunKey';
  key.position.copy(SUN_DIR).multiplyScalar(1200);
  key.target.position.set(0, 0, 0);
  key.castShadow = false;
  scene.add(key, key.target);
  const hemiSky = new THREE.Color(HEMI_SKY), hemiFlash = new THREE.Color(0x9a88ff);
  const hemi = new THREE.HemisphereLight(HEMI_SKY, HEMI_GROUND, HEMI_INTENSITY);
  hemi.name = 'BR.hellHemi';
  scene.add(hemi);

  // ---- environment map (one-off PMREM of a small env scene)
  syncFogUniforms();
  try {
    buildEnvironment();
  } catch (e) {
    console.warn('[BR] atmosphere: env map failed, continuing without', e);
  }

  function buildEnvironment() {
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(sky.mesh.geometry, sky.material);
    envSky.frustumCulled = false;
    envSky.renderOrder = 1000;
    envSky.onBeforeRender = sky.mesh.onBeforeRender;
    envScene.add(envSky);
    // neon strips (HDR vertex colours) around the rooftop: fake sign reflections for metal/wet surfaces
    const rng = layout.makeRng(99);
    // mostly cool neon (magenta / cyan / purple): reflections carry the cool counterweight; lava supplies the warm.
    // Kept moderate: the PMREM's rough mips fold these into the diffuse fill, and mixed hues integrate to white.
    const neon = [PALETTE.neonMagenta, PALETTE.neonCyan, PALETTE.neonPurple, PALETTE.neonMagenta, PALETTE.neonCyan, PALETTE.neonAmber];
    const parts = [];
    const c = new THREE.Color();
    const nStrips = ctx.params.envstrips === '0' ? 0 : 26; // ?envstrips=0: look-dev A/B of the fake neon reflections
    for (let i = 0; i < nStrips; i++) {
      const vertical = rng() < 0.35;
      const w = vertical ? 1.5 + rng() * 2 : 8 + rng() * 22;
      const h = vertical ? 10 + rng() * 25 : 0.8 + rng() * 2.5;
      const g = new THREE.BoxGeometry(w, h, 0.5);
      const az = rng() * Math.PI * 2, r = 45 + rng() * 70;
      const y = ROOF_Y + 5 + (rng() * 2 - 1) * 30 - 12;
      g.lookAt(new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az)));
      g.translate(Math.sin(az) * r, y, Math.cos(az) * r);
      c.set(neon[i % neon.length]).multiplyScalar(3 + rng() * 4);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(g);
    }
    // merge manually (avoid importing BufferGeometryUtils for a one-off): draw as separate meshes, env only
    const stripMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    for (const g of parts) envScene.add(new THREE.Mesh(g, stripMat));
    sky.uniforms.uEnv.value = 1;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0, 0.5, 2000, { size: 256, position: new THREE.Vector3(0, ROOF_Y + 6, 0) });
    sky.uniforms.uEnv.value = 0;
    pmrem.dispose();
    for (const g of parts) g.dispose();
    stripMat.dispose();
    scene.environment = rt.texture;
    // ?envi=<x>: look-dev override of the environment intensity
    if ('environmentIntensity' in scene) scene.environmentIntensity = ctx.params.envi !== undefined ? Number(ctx.params.envi) : ENV_INTENSITY;
  }

  function syncFogUniforms() {
    const fog = scene.fog;
    if (!fog) return;
    sky.uniforms.uFogColor.value.copy(fog.color);
    sky.uniforms.uFogDensity.value = fog.density ?? FOG.density;
    mountains.uniforms.uFogColor.value.copy(fog.color);
    mountains.uniforms.uFogDensity.value = fog.density ?? FOG.density;
  }

  // debug: ?envtest=1 drops material probes on the ring (chrome / brushed metal / wet black / skin-ish)
  if (ctx.params.envtest) {
    const g = new THREE.SphereGeometry(0.6, 48, 24);
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.05 }),
      new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 1, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x0b0b0d, metalness: 0, roughness: 0.15 }),
      new THREE.MeshStandardMaterial({ color: 0xe8b796, metalness: 0, roughness: 0.6 }),
    ];
    mats.forEach((m, i) => { const s = new THREE.Mesh(g, m); s.position.set(-2.4 + i * 1.6, layout.MAT_Y + 1.2, 0); scene.add(s); });
  }

  const bolt = { intensity: 0, dir: atmoState.flashDir, bolt: 0 };

  return {
    sky, mountains, key, hemi,
    update(dt, t) {
      lightningAt(t, bolt);
      const fl = bolt.intensity;
      atmoState.flash = fl;
      atmoState.bolt = bolt.bolt;
      sky.uniforms.uTime.value = t;
      sky.uniforms.uFlash.value = fl;
      sky.uniforms.uFlashDir.value.copy(bolt.dir);
      mountains.uniforms.uTime.value = t;
      mountains.uniforms.uFlash.value = fl;
      // lightning briefly lifts the hemisphere fill and cools it toward violet; haze brightens a touch
      sky.uniforms.uBolt.value = bolt.bolt;
      hemi.intensity = HEMI_INTENSITY * (1 + fl * 0.9);
      hemi.color.copy(hemiSky).lerp(hemiFlash, Math.min(0.5, fl * 0.35));
      if (scene.fog) {
        scene.fog.color.copy(fogBase).lerp(hemiFlash, Math.min(0.03, fl * 0.012));
        atmoState.fogDensity = scene.fog.density;
      }
      syncFogUniforms();
    },
  };
}
