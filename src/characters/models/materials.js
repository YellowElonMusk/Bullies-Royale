// Bullies Royale — character material families (owned by the Character builder).
// MeshPhysicalMaterial everywhere: sheen on fabric/skin (cheap velvet rim that reads well against the dark
// red/neon background), clearcoat on leather/shoes/hair gloss, metal for jewellery. Colours come from vertex
// colours (x atlas map), so one material per family serves many garments -> few draw calls.
import * as THREE from 'three';
import { detailMap } from './textures.js';

export function makeMaterials(atlasTex, { quality = 'med', hairColor = 0x222222, skinSheen = 0xff8a6a } = {}) {
  const low = quality === 'low';
  const det = (kind, s) => (low ? {} : { normalMap: detailMap(kind), normalScale: new THREE.Vector2(s, s) });
  const common = { vertexColors: true, map: atlasTex };
  const M = {
    skin: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.48, metalness: 0, specularIntensity: 0.55,
      sheen: 0.55, sheenRoughness: 0.42, sheenColor: new THREE.Color(skinSheen).multiplyScalar(0.55),
      ...det('skin', 0.22),
    }),
    cloth: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.8, metalness: 0, specularIntensity: 0.35,
      sheen: 1.0, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.32),
      ...det('cloth', 0.55),
    }),
    satin: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.36, metalness: 0, specularIntensity: 0.7,
      sheen: 0.8, sheenRoughness: 0.28, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.4),
      ...det('cloth', 0.35),
    }),
    leather: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.42, metalness: 0, specularIntensity: 0.6,
      clearcoat: 0.75, clearcoatRoughness: 0.22,
      ...det('leather', 0.45),
    }),
    hair: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.4, metalness: 0, specularIntensity: 0.7,
      sheen: 0.7, sheenRoughness: 0.35, sheenColor: new THREE.Color(hairColor).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(0.6),
      clearcoat: 0.35, clearcoatRoughness: 0.3,
      ...det('hair', 0.6),
    }),
    eye: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.9,
    }),
    metal: new THREE.MeshPhysicalMaterial({
      ...common, color: 0xffffff, roughness: 0.24, metalness: 1.0, clearcoat: 0.3, clearcoatRoughness: 0.2,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      ...common, roughness: 0.06, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1,
    }),
  };
  for (const [k, m] of Object.entries(M)) m.name = 'bully-' + k;
  return M;
}
