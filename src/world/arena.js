// Bullies Royale — Arena: the top of the art-deco supertall, its rooftop and the giant wrestling ring.
// Contract: createArena(ctx) -> { update(dt, t) }   (see src/main.js header and docs/ART_BIBLE.md)
//
// Build order: tower (street -> ROOF_Y), rooftop deck + props, ring, lighting rig. Every sub-builder pushes
// static geometry into a few shared "family" batches (kit.*) that become ONE draw call each, so the whole
// arena stays around 20 draw calls at med (art-bible budget: <= 70) regardless of prop density:
//   facade · stone trim + gargoyles · steel/aluminium · painted props · emissive strips · LED screens ·
//   deck · mat · apron · ropes · ring hardware · neon sign · beams · glow sprites · flames · steam · heads.
// Lights owned here: the warm key spot (the scene's only shadow caster, tight frustum), magenta + cyan rim
// spots, one pyro flash point light. Everything animates from t (deterministic); update() never allocates.
import * as THREE from 'three';
import { Batch } from './arena/geo.js';
import { loadFonts, makeScreenTexture } from './arena/textures.js';
import { buildTower, patchTowerMaterial } from './arena/tower.js';
import { buildRooftop } from './arena/rooftop.js';
import { buildRing } from './arena/ring.js';
import { buildRig, RIG } from './arena/rig.js';
import { arenaKeepOuts } from './arena/keepouts.js';
import { createBeams, createGlows, createFlames, createSteam } from './arena/effects.js';
import { createScreenMaterial } from './arena/screens.js';
import { patchDeckPools } from './arena/pools.js';
import { ROSTER } from '../data/roster.js';

export async function createArena(ctx) {
  const { scene, layout, quality } = ctx;
  await loadFonts();
  const rng = layout.makeRng(0xa7e4a);

  const group = new THREE.Group();
  group.name = 'arena';
  scene.add(group);

  // beam instances are allocated by the builders before the InstancedMesh exists
  const beamSpec = { count: 0, colors: [] };
  let beamObj = null;
  const kit = {
    group,
    trim: new Batch({ aTier: 4 }),
    metal: new Batch(),
    props: new Batch(),
    glow: new Batch(),
    screen: new Batch({ aRect: 4, aParam: 2 }),
    glows: [],
    flames: [],
    vents: [],
    pools: [],
    glowObj: null,
    flameObj: null,
    beams: {
      alloc(n) { const s = beamSpec.count; beamSpec.count += n; return s; },
      color(i, hex, k) { beamSpec.colors[i] = [hex, k]; },
      set(i, p, d, r, L) { beamObj && beamObj.set(i, p, d, r, L); },
    },
  };

  const tower = buildTower(ctx, kit, rng);
  const roof = buildRooftop(ctx, kit, rng);
  const ring = buildRing(ctx, kit, rng);
  const rig = buildRig(ctx, kit, rng);

  // ---- materialise the shared families
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 });
  patchTowerMaterial(trimMat, { windows: false });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.85 });
  const propsMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.1 });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const screenTex = makeScreenTexture(ctx.renderer, rng, ROSTER);
  const screenMat = createScreenMaterial(screenTex);
  const families = [
    ['arena.trim', kit.trim, trimMat],
    ['arena.metal', kit.metal, metalMat],
    ['arena.props', kit.props, propsMat],
    ['arena.glow', kit.glow, glowMat],
    ['arena.screens', kit.screen, screenMat],
  ];
  for (const [name, batch, mat] of families) {
    if (batch.empty) continue;
    const m = new THREE.Mesh(batch.build(), mat);
    m.name = name;
    group.add(m);
  }

  // fake local lights on the wet deck (low quality: braziers + pyro only)
  const poolList = quality.name === 'low' ? kit.pools.filter((p) => p.intensity >= 9) : kit.pools;
  const deckPools = patchDeckPools(roof.deckMat, poolList);

  beamObj = createBeams(beamSpec.count);
  beamSpec.colors.forEach((c, i) => c && beamObj.color(i, c[0], c[1]));
  group.add(beamObj.mesh);
  const glowObj = createGlows(kit.glows);
  kit.glowObj = glowObj;
  group.add(glowObj.mesh);
  const flameObj = createFlames(kit.flames);
  kit.flameObj = flameObj;
  group.add(flameObj.mesh);
  const steamObj = kit.vents.length ? createSteam(kit.vents, quality.name === 'low' ? 4 : 7) : null;
  if (steamObj) group.add(steamObj.mesh);

  // first pose so the very first frame (and ?time= screenshots) is complete
  // camera keep-out volumes (truss, pyro, speakers, jumbotron, barricades, deck props, crown sign, pylons, spire),
  // from the builders' live dimensions: camera/ringside.js and camera/selftest.mjs read these instead of copies
  const keepOuts = arenaKeepOuts(layout, { trussLeg: RIG.leg, trussTopAbove: RIG.topAbove, truss: RIG.truss });
  const api = {
    group, tower, ring, rig, roof, keepOuts,
    update(dt, t) {
      tower.update(dt, t);
      ring.update(dt, t);
      rig.update(dt, t);
      deckPools.update(rig.pyro);
      beamObj.setTime(t);
      beamObj.commit();
      glowObj.setTime(t);
      flameObj.setTime(t);
      if (steamObj) steamObj.setTime(t);
      screenMat.uniforms.uTime.value = t;
      screenMat.uniforms.uFlash.value = ring.flash;
    },
  };
  api.update(0, ctx.time || 0);
  window.__BR && (window.__BR.arena = api);
  ctx.arena = api;
  return api;
}
