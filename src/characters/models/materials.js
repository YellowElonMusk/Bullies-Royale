// Bullies Royale — character material families (owned by the Character builder).
// MeshPhysicalMaterial everywhere: sheen on fabric/skin (cheap velvet rim that reads well against the dark
// red/neon background), clearcoat on leather/shoes/hair gloss, metal for jewellery. Colours come from vertex
// colours (x atlas map), so one material per family serves many garments -> few draw calls.
import * as THREE from 'three';
import { detailMap } from './textures.js';

const lerp = (a, b, t) => a + (b - a) * t;

export function makeMaterials(atlasTex, { quality = 'med', hairColor = 0x222222, skinSheen = 0xff8a6a, hairGloss = 0, hairDetail = 'hair', glassOpacity = 1 } = {}) {
  const low = quality === 'low';
  const det = (kind, s) => (low || (typeof location !== "undefined" && location.search.includes("nodetail")) ? {} : { normalMap: detailMap(kind), normalScale: new THREE.Vector2(s, s) });
  const common = { vertexColors: true, map: atlasTex };
  const M = {
    skin: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.48, metalness: 0, specularIntensity: 0.55,
      sheen: 0.55, sheenRoughness: 0.42, sheenColor: new THREE.Color(skinSheen).multiplyScalar(0.55),
      ...det('skin', 0.12),
    }),
    cloth: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.8, metalness: 0, specularIntensity: 0.35,
      sheen: 1.0, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.32),
      ...det('cloth', 0.22),
    }),
    // rib-knit trims (collars, cuffs, hems, tank tops): vertical rib normal detail, matte with a soft sheen
    knit: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.86, metalness: 0, specularIntensity: 0.3,
      sheen: 0.9, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.28),
      ...det('knit', 0.7),
    }),
    satin: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.36, metalness: 0, specularIntensity: 0.7,
      sheen: 0.8, sheenRoughness: 0.28, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.4),
      ...det('cloth', 0.15),
    }),
    leather: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.42, metalness: 0, specularIntensity: 0.6,
      clearcoat: 0.75, clearcoatRoughness: 0.22,
      ...det('leather', 0.2),
    }),
    // hairGloss (0..1): pomade shine (regent, slicked perm) -> lacquer-like clearcoat over darker base
    hair: new THREE.MeshPhysicalMaterial({
      ...common, roughness: lerp(0.4, 0.28, hairGloss), metalness: 0, specularIntensity: lerp(0.7, 1.0, hairGloss),
      sheen: 0.7, sheenRoughness: 0.35, sheenColor: new THREE.Color(hairColor).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(0.6),
      clearcoat: lerp(0.35, 1.0, hairGloss), clearcoatRoughness: lerp(0.3, 0.1, hairGloss),
      ...det(hairDetail, hairDetail === 'curl' ? 1.0 : 0.35),
    }),
    eye: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.9,
    }),
    metal: new THREE.MeshPhysicalMaterial({
      ...common, color: 0xffffff, roughness: 0.24, metalness: 1.0, clearcoat: 0.3, clearcoatRoughness: 0.2,
    }),
    // tinted lenses: glassOpacity < 1 lets the eyes show faintly through (refs: aviators, eyes just visible)
    glass: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.06, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1,
      transparent: glassOpacity < 1, opacity: glassOpacity,
    }),
  };
  for (const [k, m] of Object.entries(M)) m.name = 'bully-' + k;
  return M;
}
