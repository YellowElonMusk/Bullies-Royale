// Bullies Royale — shared assembly for character models (owned by the Character builder).
// Creates per-material MeshBuilders, routes head parts, and turns everything into SkinnedMeshes that share one
// THREE.Skeleton (bone texture uploaded once per frame per character).
import * as THREE from 'three';
import { JOINT_NAMES } from '../rig.js';
import { MeshBuilder, rigid } from './kit.js';
import { Body } from './body.js';
import { Atlas } from './textures.js';
import { makeMaterials } from './materials.js';
import { buildHead, faceTileUV, MORPHS } from './head.js';

export const MATERIAL_KEYS = ['skin', 'cloth', 'knit', 'satin', 'leather', 'hair', 'eye', 'metal', 'glass'];
// Which families keep shadows on (tiny/inner parts skip the shadow pass to save draw calls).
const SHADOW = { skin: true, cloth: true, knit: false, satin: true, leather: true, hair: true, eye: false, metal: false, glass: false };
const MORPHED = { skin: true, eye: true };

export function makeCharacterContext(rig, ctx, meta, layout = null) {
  const q = ctx.quality?.name || 'med';
  const atlas = new Atlas(q === 'low' ? 512 : q === 'high' ? 2048 : 1024, layout);
  const body = new Body(rig);
  const B = {};
  for (const k of MATERIAL_KEYS) B[k] = new MeshBuilder(`${meta.id}-${k}`, MORPHED[k] ? MORPHS : []);
  const lod = q === 'low' ? 0.55 : 0.72; // med + high keep each bully under ~40k triangles (high gets the 2048 atlas)
  body.lod = lod;
  return { rig, ctx, meta, atlas, body, B, quality: q, lod, L: body.L, k: body.k, P: body.P };
}

/** Build the head and route its parts into the skin/eye builders. Returns the head info. */
export function addHead(C, opts) {
  const head = buildHead({ ...opts, headP: C.P.head, lod: C.lod });
  const W = rigid('head');
  const A = C.atlas;
  const faceUV = (u, v, p) => { const q = head.info.toRef(p); const t = faceTileUV(q[0], q[1], q[2]); return A.uv('face', t[0], t[1], 0.01); };
  for (const it of head.skin) C.B.skin.add(it.s, { color: it.color, morphs: it.morphs, weights: W, uv: it.faceUV ? faceUV : null, detail: 6 });
  for (const it of head.eye) {
    const e = it.eyeUV;
    C.B.eye.add(it.s, {
      color: it.color ?? 0xffffff, morphs: it.morphs, weights: W,
      // planar projection in the head's reference frame (stays centred when the head is pitched)
      uv: e ? (u, v, p) => { const q = e.toRef(p); return A.uv('eye', 0.5 + (q[0] - e.E[0]) / (2 * e.r), 0.5 + (q[1] - e.E[1]) / (2 * e.r), 0); } : null,
    });
  }
  return head.info;
}

/** Finish: build all SkinnedMeshes and attach them to the rig root. Returns { meshes, morphMeshes, materials, skeleton }. */
export function finish(C, materials) {
  const rig = C.rig;
  rig.root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(JOINT_NAMES.map((n) => rig.joints[n]));
  const meshes = [], morphMeshes = [];
  for (const k of MATERIAL_KEYS) {
    const b = C.B[k];
    if (!b.parts.length) continue;
    const mesh = b.build({ material: materials[k], skeleton, white: C.atlas.white, castShadow: SHADOW[k], receiveShadow: true });
    if (!mesh) continue;
    mesh.userData.family = k;
    rig.root.add(mesh);
    meshes.push(mesh);
    if (mesh.morphTargetInfluences) morphMeshes.push(mesh);
  }
  return { meshes, morphMeshes, skeleton };
}

export { makeMaterials };
