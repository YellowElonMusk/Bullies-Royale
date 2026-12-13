// Bullies Royale — shared assembly for character models (owned by the Character builder).
// Creates per-material MeshBuilders, routes head parts, and turns everything into SkinnedMeshes that share one
// THREE.Skeleton (bone texture uploaded once per frame per character).
import * as THREE from 'three';
import { JOINT_NAMES } from '../rig.js';
import { MeshBuilder, rigid, computeNormals, smooth, lerp } from './kit.js';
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
  C.atlas.faceInfo = head.info; // painted brows / surface-true face painting (textures.js paintFaceBase)
  const W = rigid('head');
  const A = C.atlas;
  const faceUV = (u, v, p) => { const q = head.info.toRef(p); const t = faceTileUV(q[0], q[1], q[2]); return A.uv('face', t[0], t[1], 0.01); };
  // detail normal map on the head: a smooth cylindrical projection (arc length along the ray-cast grid jumps beside
  // the nose and smeared the skin grain into streaks under the key light)
  // HEAD_HERO heads get no skin grain at all (constant uv1 -> zero derivatives -> the normal map is a no-op): any
  // single projection stretches beside the nose and the grain read as a pale smear in 3/4 view
  const hero = !!head.info.h.browPaint;
  const faceDetail = hero ? () => [0, 0] : (x, y, z) => { const q = head.info.toRef([x, y, z]); return [Math.atan2(q[0], q[2] - 0.01) * 0.085, q[1]]; };
  for (const it of head.skin) C.B.skin.add(it.s, { color: it.color, morphs: it.morphs, weights: W, uv: it.faceUV ? faceUV : null, detailUV: it.faceUV ? faceDetail : null, detail: 6 });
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

/**
 * Keep the body neck under the head above the jaw line: body-neck vertices higher than y0 (head reference frame)
 * that stand proud of the head surface are pushed just inside it (fully above y1). The jaw line then reads as one
 * clean edge instead of a coarse neck cylinder poking out between the jaw corner and the ear. Mutates `s`.
 */
export function tuckUnderHead(info, s, { y0 = -0.07, y1 = -0.035, depth = 0.003 } = {}) {
  const sdf = info.sdf, ep = 0.0006;
  for (let k = 0; k < s.n; k++) {
    const q = info.toRef([s.pos[k * 3], s.pos[k * 3 + 1], s.pos[k * 3 + 2]]);
    const f = smooth(y0, y1, q[1]);
    if (f <= 0) continue;
    const d = sdf(q[0], q[1], q[2]) + depth;
    if (d <= 0) continue;
    let gx = sdf(q[0] + ep, q[1], q[2]) - sdf(q[0] - ep, q[1], q[2]), gy = sdf(q[0], q[1] + ep, q[2]) - sdf(q[0], q[1] - ep, q[2]), gz = sdf(q[0], q[1], q[2] + ep) - sdf(q[0], q[1], q[2] - ep);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    const m = d * f;
    const r = info.toRig([q[0] - gx * m, q[1] - gy * m, q[2] - gz * m]);
    s.pos[k * 3] = r[0]; s.pos[k * 3 + 1] = r[1]; s.pos[k * 3 + 2] = r[2];
  }
  computeNormals(s);
  // where the neck meets the jaw it takes the head's shading normal, so the (coarse) intersection line under the jaw
  // doesn't read as a jagged light/dark seam
  for (let k = 0; k < s.n; k++) {
    const q = info.toRef([s.pos[k * 3], s.pos[k * 3 + 1], s.pos[k * 3 + 2]]);
    const f = smooth(y0 - 0.03, y0 + 0.01, q[1]);
    if (f <= 0) continue;
    const d = sdf(q[0], q[1], q[2]);
    const w = f * (1 - smooth(0.0, 0.012, d));
    if (w <= 0) continue;
    let gx = sdf(q[0] + ep, q[1], q[2]) - sdf(q[0] - ep, q[1], q[2]), gy = sdf(q[0], q[1] + ep, q[2]) - sdf(q[0], q[1] - ep, q[2]), gz = sdf(q[0], q[1], q[2] + ep) - sdf(q[0], q[1], q[2] - ep);
    const gl = Math.hypot(gx, gy, gz) || 1;
    const n = info.toRigN([gx / gl, gy / gl, gz / gl]);
    let nx = lerp(s.nor[k * 3], n[0], w), ny = lerp(s.nor[k * 3 + 1], n[1], w), nz = lerp(s.nor[k * 3 + 2], n[2], w);
    const l = Math.hypot(nx, ny, nz) || 1; s.nor[k * 3] = nx / l; s.nor[k * 3 + 1] = ny / l; s.nor[k * 3 + 2] = nz / l;
  }
  return s;
}
