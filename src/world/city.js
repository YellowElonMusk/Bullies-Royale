// Bullies Royale — the hell-cyberpunk megacity. Contract: createCity(ctx) -> { update(dt, t) }
//
// Everything is procedural and deterministic (seeded layout, shader animation driven by t only):
//   city/layout.js   block grid, building families, hero supertalls, signs, screens, lava, lanes (pure JS,
//                    validated against DRONE_CORRIDOR / AVENUE / nearRadius rules)
//   city/geo.js      parts -> merged vertex buffers;  city/facade.js  the ONE building material
//   city/ground.js   wet streets + reflections;        city/lava.js    lava canal & rivers
//   city/maps.js     baked light maps (avenue walls, ground light, avenue floor)
//   city/signs.js    neon sign atlas + instanced signs, LED screens and holograms
//   city/traffic.js  flying-car light streams;         city/fire.js    flames + steam billboards
// Draw calls (med): ~16 building chunks (culled by sector) + ground + lava + signs + screens + holos
// + traffic + fire + steam. update() only writes one shared uTime uniform.
import * as THREE from 'three';
import { buildLayout, CHUNKS, chunkOf, partBounds } from './city/layout.js';
import { GeoBuilder } from './city/geo.js';
import { createFacadeMaterial } from './city/facade.js';
import { createGround } from './city/ground.js';
import { createLava } from './city/lava.js';
import { bakeMaps, GLOW } from './city/maps.js';
import { AVE } from './city/layout.js';
import { createSigns } from './city/signs.js';
import { createTraffic } from './city/traffic.js';
import { createFire } from './city/fire.js';

export async function createCity(ctx) {
  const { scene, quality, params, renderer, layout } = ctx;
  const density = quality.cityDensity ?? 0.75;
  const seed = 7 + (Number(params.cityseed) || 0);
  const L = buildLayout({ seed, density });

  const group = new THREE.Group();
  group.name = 'BR.city';
  scene.add(group);

  // ---- shared uniforms (one uTime for every city shader)
  const EXTENT = 2600;
  const maps = bakeMaps(THREE, L, EXTENT);
  const shared = {
    uniforms: {
      uTime: { value: 0 },
      uWinGain: { value: 1.05 },
      uCityR: { value: L.R },
      // IBL scale (spec, diffuse) + debug view; ?citydbg=spec,diff,mode for look-dev
      uIbl: { value: new THREE.Vector3(...(params.citydbg ? params.citydbg.split(',').map(Number) : [1, 1, 0])) },
      uGlow: { value: maps.glow },
      uGlowRect: { value: new THREE.Vector4(AVE.zFrom, AVE.zTo, GLOW.yMax, AVE.half) },
      uGroundLight: { value: maps.ground },
      uGroundExtent: { value: EXTENT },
      uAveLight: { value: maps.ave },
    },
  };

  // ---- buildings: merge parts into sector chunks
  const facade = createFacadeMaterial(THREE, shared);
  const builders = Array.from({ length: CHUNKS }, () => new GeoBuilder());
  for (const b of L.buildings) {
    for (const p of b.parts) {
      let c = b.chunk;
      if (c < 0) { const bb = partBounds(p); c = chunkOf((bb[0] + bb[3]) / 2, (bb[2] + bb[5]) / 2); }
      builders[c].part(p);
    }
  }
  let tris = 0;
  builders.forEach((gb, i) => {
    if (!gb.vertexCount) return;
    const a = gb.arrays();
    const geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'aInfo', 'aCol', 'aFace']) geo.setAttribute(k, new THREE.BufferAttribute(a[k].array, a[k].itemSize));
    geo.setIndex(new THREE.BufferAttribute(a.index, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, facade);
    mesh.name = `BR.city.chunk${i}`;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    tris += gb.triangleCount;
  });

  // ---- ground + lava
  const ground = createGround(THREE, shared);
  group.add(ground);
  const lava = createLava(THREE, shared, L.lava);
  group.add(lava);

  // ---- neon signs, LED screens, holograms
  const signs = await createSigns(THREE, renderer, shared, L);
  for (const o of signs.objects) group.add(o);

  // ---- flying-car traffic, flames, steam
  const traffic = createTraffic(THREE, shared, L.lanes, layout.makeRng(seed * 13 + 1));
  group.add(traffic.mesh);
  const fire = createFire(THREE, shared, L.fires, L.steam);
  for (const o of fire.objects) group.add(o);

  group.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  const vsize = new THREE.Vector2();
  window.__BR.city = { layout: L, tris, stats: L.stats };

  return {
    group,
    update(dt, t) {
      shared.uniforms.uTime.value = t;
      renderer.getDrawingBufferSize(vsize);
      traffic.uniforms.uViewH.value = Math.max(1, vsize.y);
    },
  };
}
