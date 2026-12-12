// Bullies Royale — ambient & impact FX. Contract: createFx(ctx) -> { update(dt, t) }
//   * embers: 3 camera-wrapped layers (near / mid / far over the city) in ONE additive Points draw
//   * ash: falling tumbling flakes, ONE Points draw
//   * smoke: 8 slow fire-lit columns in the city + ash plumes over the volcanoes, ONE instanced draw
//   * impacts: 'impact' events -> pooled sparks (Points) + dust puffs (instanced), 2 draws
// Total: 5 draw calls. All animation is evaluated on the GPU from t; update() only writes uniforms.
// Never moves the camera.
import * as THREE from 'three';
import { createEmbers, createAsh } from './atmo/embers.js';
import { createSmoke, makePuffAtlas } from './atmo/smoke.js';
import { createBursts } from './atmo/bursts.js';
import { atmoState } from './atmo/state.js';
import { FOG } from './atmo/glsl.js';
import { VOLCANOES } from './atmo/mountains.js';
import { sanitizeFogMaterials } from './atmo/fogpatch.js';

export function createFx(ctx) {
  const { scene, renderer, camera, events, layout } = ctx;
  // Other world modules are loaded by now: make sure their custom fog shaders will link (see fogpatch.js).
  sanitizeFogMaterials(scene);

  const atlas = makePuffAtlas(layout.makeRng(4040));
  const embers = createEmbers(ctx);
  const ash = createAsh(ctx);
  // volcano tops exist only if atmosphere built the mountain ring
  const volcanoes = VOLCANOES.filter((v) => v.top);
  const smoke = createSmoke(ctx, { atlas, volcanoes });
  const bursts = createBursts(ctx, { atlas });
  scene.add(embers.object, ash.object, smoke.object, ...bursts.objects);

  const onImpact = (e) => { bursts.setNow(ctx.time); bursts.spawn(e.detail); };
  events.addEventListener('impact', onImpact);

  // debug: ?fxtest=1 fires a deterministic impact every 0.7 s at the ring centre (look-dev for bursts)
  const testPos = new THREE.Vector3();
  let testSlot = -1;
  const testDetail = { position: testPos, strength: 1, kind: 'hit' };

  const buf = new THREE.Vector2();
  const DEG = Math.PI / 180;

  return {
    embers, ash, smoke, bursts,
    spawnImpact: (detail) => bursts.spawn(detail),
    update(dt, t) {
      // pixels per metre at 1 m distance, for size-attenuated points
      renderer.getDrawingBufferSize(buf);
      const scale = buf.y / (2 * Math.tan(camera.fov * DEG * 0.5));
      const fog = scene.fog;
      const dens = fog && fog.density !== undefined ? fog.density : FOG.density;
      const wind = atmoState.wind;
      const fl = atmoState.flash;

      const eu = embers.uniforms;
      eu.uTime.value = t; eu.uScale.value = scale; eu.uFogDensity.value = dens; eu.uWind.value.copy(wind);
      eu.uIntensity.value = 1 + fl * 0.25;

      const au = ash.uniforms;
      au.uTime.value = t; au.uScale.value = scale; au.uFogDensity.value = dens; au.uWind.value.copy(wind);
      if (fog) au.uFogColor.value.copy(fog.color);

      const su = smoke.uniforms;
      su.uTime.value = t; su.uFogDensity.value = dens; su.uWind.value.copy(wind); su.uFlash.value = fl;
      if (fog) su.uFogColor.value.copy(fog.color);

      bursts.update(t, scale);

      if (ctx.params.fxtest) {
        const slot = Math.floor(t / 0.7);
        if (slot !== testSlot) {
          testSlot = slot;
          testPos.set(Math.sin(slot * 2.1) * 2, layout.MAT_Y + 1.2, Math.cos(slot * 1.3) * 2);
          testDetail.kind = slot % 3 === 0 ? 'slam' : 'hit';
          testDetail.strength = 0.6 + (slot % 4) * 0.3;
          if (testDetail.kind === 'slam') testPos.y = layout.MAT_Y + 0.1;
          bursts.setNow(t);
          bursts.spawn(testDetail);
        }
      }
    },
  };
}
