// Bullies Royale — shared skeleton contract (models + animation both build on this).
//
// CONVENTIONS (do not change without updating every consumer):
//   * Units metres, +Y up. A character FACES +Z in its local space; the character's LEFT is +X.
//   * rig.root sits on the ground between the feet. The fight director moves/rotates rig.root
//     (position + yaw) in world space; poses never move root.
//   * Rest pose = standing straight, legs straight down, ARMS HANGING STRAIGHT DOWN at the sides.
//     All joint rotations in a pose are Euler [x, y, z] radians, order 'XYZ', relative to rest.
//   * Handy signs (left side; mirror for right with mirrorPose):
//       upperArmL  x = -PI/2 -> arm points forward (+Z)      z = +PI/2 -> arm points out sideways (+X)
//       upperArmR  x = -PI/2 -> arm points forward           z = -PI/2 -> arm points out sideways (-X)
//       foreArm    x < 0     -> elbow flexes (hand comes forward/up)
//       thigh      x < 0     -> leg lifts forward           shin x > 0 -> knee bends (foot goes back)
//       spine/chest x > 0    -> bend forward                 head x > 0 -> nod down, y > 0 -> look left
//   * Pose objects: { hipsOffset?: [x,y,z], <jointName>?: [rx,ry,rz], ... } — missing joints = rest.
//
// Mesh attachment: models either parent rigid parts to rig.joints[name] (each joint is a THREE.Bone), or build
// merged geometry in rest pose and bind a THREE.SkinnedMesh to new THREE.Skeleton(JOINT_NAMES.map(n => rig.joints[n]))
// (fewer draw calls — preferred). Rest-pose joint world positions: call rig.root.updateMatrixWorld(true) first.
// Segment directions in rest pose: limbs point -Y from their joint; spine/neck/head point +Y.
import * as THREE from 'three';

export const JOINT_NAMES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head',
  'clavicleL', 'upperArmL', 'foreArmL', 'handL',
  'clavicleR', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL',
  'thighR', 'shinR', 'footR',
];

export const PARENT = {
  hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  clavicleL: 'chest', upperArmL: 'clavicleL', foreArmL: 'upperArmL', handL: 'foreArmL',
  clavicleR: 'chest', upperArmR: 'clavicleR', foreArmR: 'upperArmR', handR: 'foreArmR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL',
  thighR: 'hips', shinR: 'thighR', footR: 'shinR',
};

const BUILDS = {
  lean: { shoulder: 0.235, hip: 0.056, girth: 0.9 },
  athletic: { shoulder: 0.26, hip: 0.06, girth: 1.0 },
  heavy: { shoulder: 0.28, hip: 0.068, girth: 1.22 },
};

/** Compute segment dimensions for a character of `height` metres and a build preset. */
export function computeDims(height = 1.85, build = 'athletic') {
  const H = height, b = BUILDS[build] || BUILDS.athletic;
  const d = {
    height: H, build, girth: b.girth,
    ankleHeight: 0.045 * H,
    shin: 0.245 * H,
    thigh: 0.245 * H,
    hipDrop: 0.035 * H, // hip joints sit this far below the hips pivot
    hipHalfWidth: b.hip * H,
    spineLen: 0.075 * H, // hips -> spine
    chestLen: 0.12 * H, // spine -> chest
    neckBase: 0.135 * H, // chest -> neck
    neckLen: 0.05 * H, // neck -> head pivot (base of skull)
    headHeight: 0.13 * H,
    shoulderHalfWidth: (b.shoulder * H) / 2,
    shoulderLift: 0.115 * H, // chest -> shoulder height
    upperArm: 0.17 * H,
    foreArm: 0.15 * H,
    hand: 0.095 * H,
    footLength: 0.15 * H,
  };
  d.hipsY = d.ankleHeight + d.shin + d.thigh + d.hipDrop;
  return d;
}

/**
 * Create a skeleton. Returns { root, joints, dims, rest } where joints[name] is a THREE.Object3D.
 * rest[name] = { position: Vector3 } (rest rotations are identity by construction).
 */
export function createRig({ height = 1.85, build = 'athletic', name = 'bully' } = {}) {
  const dims = computeDims(height, build);
  const joints = {};
  for (const j of JOINT_NAMES) {
    const o = new THREE.Bone(); // Bone (an Object3D) so models may bind a SkinnedMesh: new THREE.Skeleton(JOINT_NAMES.map(n => rig.joints[n]))
    o.name = `${name}:${j}`;
    o.rotation.order = 'XYZ';
    joints[j] = o;
  }
  const D = dims;
  const pos = {
    root: [0, 0, 0],
    hips: [0, D.hipsY, 0],
    spine: [0, D.spineLen, 0],
    chest: [0, D.chestLen, 0],
    neck: [0, D.neckBase, -0.01 * D.height],
    head: [0, D.neckLen, 0.005 * D.height],
    clavicleL: [D.shoulderHalfWidth * 0.3, D.shoulderLift, 0],
    upperArmL: [D.shoulderHalfWidth * 0.7, 0, 0],
    foreArmL: [0, -D.upperArm, 0],
    handL: [0, -D.foreArm, 0],
    clavicleR: [-D.shoulderHalfWidth * 0.3, D.shoulderLift, 0],
    upperArmR: [-D.shoulderHalfWidth * 0.7, 0, 0],
    foreArmR: [0, -D.upperArm, 0],
    handR: [0, -D.foreArm, 0],
    thighL: [D.hipHalfWidth, -D.hipDrop, 0],
    shinL: [0, -D.thigh, 0],
    footL: [0, -D.shin, 0],
    thighR: [-D.hipHalfWidth, -D.hipDrop, 0],
    shinR: [0, -D.thigh, 0],
    footR: [0, -D.shin, 0],
  };
  const rest = {};
  for (const j of JOINT_NAMES) {
    joints[j].position.fromArray(pos[j]);
    rest[j] = { position: joints[j].position.clone() };
    if (PARENT[j]) joints[PARENT[j]].add(joints[j]);
  }
  const rig = { name, root: joints.root, joints, dims, rest };
  joints.root.userData.rig = rig;
  return rig;
}

const _e = new THREE.Euler(0, 0, 0, 'XYZ');

/** Reset to rest pose. */
export function resetPose(rig) {
  for (const j of JOINT_NAMES) {
    if (j === 'root') continue;
    rig.joints[j].quaternion.identity();
    rig.joints[j].position.copy(rig.rest[j].position);
  }
}

/** Apply a pose object directly (no blending). Missing joints go to rest. */
export function applyPose(rig, pose) {
  resetPose(rig);
  for (const j of JOINT_NAMES) {
    if (j === 'root') continue;
    const r = pose[j];
    if (r) rig.joints[j].quaternion.setFromEuler(_e.set(r[0] || 0, r[1] || 0, r[2] || 0, 'XYZ'));
  }
  if (pose.hipsOffset) rig.joints.hips.position.add(_v.fromArray(pose.hipsOffset));
}
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Mirror a pose left<->right (for mirrored versions of moves). */
export function mirrorPose(pose) {
  const out = {};
  for (const k of Object.keys(pose)) {
    const v = pose[k];
    let key = k;
    if (k.endsWith('L')) key = k.slice(0, -1) + 'R';
    else if (k.endsWith('R')) key = k.slice(0, -1) + 'L';
    if (k === 'hipsOffset') out[k] = [-v[0], v[1], v[2]];
    else out[key] = [v[0], -(v[1] || 0), -(v[2] || 0)];
  }
  return out;
}

/**
 * Quaternion pose buffer for blending. Typical use in an animator:
 *   const a = PoseBuffer.from(poseA), b = PoseBuffer.from(poseB);
 *   out.copy(a).slerp(b, t).applyTo(rig);
 */
export class PoseBuffer {
  constructor() {
    this.q = {};
    for (const j of JOINT_NAMES) this.q[j] = new THREE.Quaternion();
    this.hipsOffset = new THREE.Vector3();
  }
  static from(pose) { return new PoseBuffer().set(pose); }
  set(pose) {
    for (const j of JOINT_NAMES) {
      const r = pose[j];
      if (r) this.q[j].setFromEuler(_e.set(r[0] || 0, r[1] || 0, r[2] || 0, 'XYZ'));
      else this.q[j].identity();
    }
    if (pose.hipsOffset) this.hipsOffset.fromArray(pose.hipsOffset); else this.hipsOffset.set(0, 0, 0);
    return this;
  }
  copy(o) {
    for (const j of JOINT_NAMES) this.q[j].copy(o.q[j]);
    this.hipsOffset.copy(o.hipsOffset);
    return this;
  }
  slerp(o, t) {
    for (const j of JOINT_NAMES) this.q[j].slerp(o.q[j], t);
    this.hipsOffset.lerp(o.hipsOffset, t);
    return this;
  }
  /** Additive layer: this = this * (identity slerp toward o by w). */
  addLayer(o, w = 1) {
    for (const j of JOINT_NAMES) {
      _q.identity().slerp(o.q[j], w);
      this.q[j].multiply(_q);
    }
    this.hipsOffset.addScaledVector(o.hipsOffset, w);
    return this;
  }
  applyTo(rig) {
    for (const j of JOINT_NAMES) {
      if (j === 'root') continue;
      rig.joints[j].quaternion.copy(this.q[j]);
      rig.joints[j].position.copy(rig.rest[j].position);
    }
    rig.joints.hips.position.add(this.hipsOffset);
    return this;
  }
}

/** World-space position of a joint. */
export function jointWorld(rig, name, target = new THREE.Vector3()) {
  rig.joints[name].updateWorldMatrix(true, false);
  return target.setFromMatrixPosition(rig.joints[name].matrixWorld);
}

/**
 * Debug / fallback mannequin: capsules along every bone. Returns a THREE.Group of meshes already
 * parented to joints (call before adding real meshes, or use when a model fails to build).
 */
export function buildMannequin(rig, { color = 0x8a8a8a, emissive = 0x000000 } = {}) {
  const D = rig.dims;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, emissive });
  const r = 0.045 * D.height * D.girth;
  const seg = (joint, len, radius, dir = -1) => {
    const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, len - radius * 2), 6, 12);
    g.translate(0, (dir * len) / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    rig.joints[joint].add(m);
    return m;
  };
  seg('upperArmL', D.upperArm, r * 0.85); seg('foreArmL', D.foreArm, r * 0.72); seg('handL', D.hand, r * 0.6);
  seg('upperArmR', D.upperArm, r * 0.85); seg('foreArmR', D.foreArm, r * 0.72); seg('handR', D.hand, r * 0.6);
  seg('thighL', D.thigh, r * 1.15); seg('shinL', D.shin, r * 0.95);
  seg('thighR', D.thigh, r * 1.15); seg('shinR', D.shin, r * 0.95);
  seg('spine', D.chestLen, r * 1.9, 1);
  seg('chest', D.neckBase, r * 2.2, 1);
  seg('neck', D.neckLen, r * 0.8, 1);
  const head = new THREE.Mesh(new THREE.SphereGeometry(D.headHeight * 0.52, 20, 16), mat);
  head.position.y = D.headHeight * 0.5; head.castShadow = true; rig.joints.head.add(head);
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(r * 2.0, 16, 12), mat);
  pelvis.scale.set(1.25, 0.8, 0.9); rig.joints.hips.add(pelvis);
  for (const s of ['L', 'R']) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(r * 1.6, r * 1.2, D.footLength), mat);
    f.position.set(0, -D.ankleHeight * 0.5, D.footLength * 0.3); f.castShadow = true;
    rig.joints['foot' + s].add(f);
  }
  return mat;
}
