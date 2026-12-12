// Bullies Royale — analytic two-bone IK for the rig.js skeleton (owned by the Animation builder).
//
// The middle joint is a true hinge about its local X axis, with the rig's signs:
//   knee  (shin)    flex = +x  -> the knee points toward the thigh's local +Z   (hingeSign = +1)
//   elbow (foreArm) flex = -x  -> the elbow points toward the upper arm's local -Z (hingeSign = -1)
// so a solved limb can never hyper-extend or bend backwards. The upper bone is oriented with a basis match
// (limb plane contains the pole direction), which keeps the limb's twist stable and frame-coherent.
// Everything works on matrixWorld: call root.updateMatrixWorld(true) after setting the FK pose.
// Allocation-free (module scratch objects).
import * as THREE from 'three';

const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _v = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _e3 = new THREE.Vector3();
const _E1 = new THREE.Vector3(), _E2 = new THREE.Vector3(), _E3 = new THREE.Vector3();
const _pole = new THREE.Vector3(), _s = new THREE.Vector3();
const _mL = new THREE.Matrix4(), _mW = new THREE.Matrix4();
const _pq = new THREE.Quaternion(), _qW = new THREE.Quaternion(), _qU = new THREE.Quaternion(), _qM = new THREE.Quaternion();
const _qMid = new THREE.Quaternion(), _qEnd = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0);

/** World quaternion of an object from its (up to date) matrixWorld. */
export function worldQuat(obj, out) {
  obj.matrixWorld.decompose(_s, out, _v);
  return out;
}

/**
 * Solve upper/mid joints so that `end` reaches `target` (world), bending toward `poleDir` (world direction).
 * weight 0..1 blends from the current (FK) rotations. Returns the reach ratio |target-a| / (l1+l2) (>1 = out of reach).
 * Updates matrixWorld of the chain afterwards.
 */
export function solveTwoBone(upper, mid, end, target, poleDir, hingeSign, weight = 1) {
  if (weight <= 0) return 0;
  const l1 = mid.position.length(), l2 = end.position.length();
  _a.setFromMatrixPosition(upper.matrixWorld);
  _t.copy(target).sub(_a);
  const dist = _t.length();
  const maxR = (l1 + l2) * 0.9995, minR = Math.abs(l1 - l2) + 1e-3;
  const d = Math.min(maxR, Math.max(minR, dist));
  // interior angle at the hinge -> flex angle
  const cosK = (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2);
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosK)));
  const th = hingeSign * bend;
  // upper-to-end vector in the upper bone's local frame, and the local bend direction
  _e1.set(0, -l1 - l2 * Math.cos(th), -l2 * Math.sin(th)).normalize();
  _e2.set(0, 0, hingeSign); _e2.addScaledVector(_e1, -_e2.dot(_e1)).normalize();
  _e3.crossVectors(_e1, _e2);
  // same basis in world space
  if (dist < 1e-5) return 0;
  _E1.copy(_t).multiplyScalar(1 / dist);
  _pole.copy(poleDir).addScaledVector(_E1, -poleDir.dot(_E1));
  if (_pole.lengthSq() < 1e-8) { // pole parallel to the limb: keep the current bend plane
    worldQuat(upper, _qW);
    _pole.set(0, 0, hingeSign).applyQuaternion(_qW).addScaledVector(_E1, -_pole.dot(_E1));
    if (_pole.lengthSq() < 1e-8) _pole.set(0, 1, 0).addScaledVector(_E1, -_E1.y);
  }
  _E2.copy(_pole).normalize();
  _E3.crossVectors(_E1, _E2);
  _mL.makeBasis(_e1, _e2, _e3).transpose(); // inverse of a rotation basis
  _mW.makeBasis(_E1, _E2, _E3).multiply(_mL);
  _qW.setFromRotationMatrix(_mW); // desired world rotation of the upper bone
  worldQuat(upper.parent, _pq);
  _qU.copy(_pq).invert().multiply(_qW); // -> local
  _qM.setFromAxisAngle(_X, th);
  if (weight >= 1) { upper.quaternion.copy(_qU); mid.quaternion.copy(_qM); }
  else { upper.quaternion.slerp(_qU, weight); mid.quaternion.slerp(_qM, weight); }
  upper.updateMatrixWorld(true);
  return dist / (l1 + l2);
}

/**
 * Orient `end` (foot/hand) to a desired WORLD rotation, blended by weight, given that its parent chain is current.
 */
export function orientEnd(end, desiredWorld, weight = 1) {
  if (weight <= 0) return;
  worldQuat(end.parent, _qMid);
  _qEnd.copy(_qMid).invert().multiply(desiredWorld);
  if (weight >= 1) end.quaternion.copy(_qEnd); else end.quaternion.slerp(_qEnd, weight);
  end.updateMatrixWorld(true);
}

/** World direction of a joint's local axis (x,y,z) (uses matrixWorld). */
export function jointAxis(obj, x, y, z, out) {
  worldQuat(obj, _qW);
  return out.set(x, y, z).applyQuaternion(_qW);
}
