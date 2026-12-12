// Bullies Royale — pose authoring DSL (owned by the Animation builder).
//
// Poses are authored as small spec objects and compiled once per character into rig.js PoseBuffers (quaternions),
// so all runtime blending is slerp on prebuilt buffers (no Euler math, no allocation per frame).
//
// Rig sign conventions (rig.js): character faces +Z, its LEFT is +X. Euler order XYZ.
//   spine/chest x > 0 bends forward · head x > 0 nods down, y > 0 looks left · hips y < 0 turns the left side forward.
//
// Spec fields (all optional; missing = relaxed default):
//   y      hips height offset (m, negative = crouch)          hy   absolute hips height above the mat (lying/kneeling)
//   ox,oz  hips offset sideways/forward (m, root space)
//   hips, spine, chest, neck, head : [x, y, z] Euler radians
//   body   [ux,uy,uz, fx,fy,fz] — hips orientation as two directions in ROOT space: where the head/spine points
//          (u) and where the belly faces (f). Overrides `hips`. Ideal for lifts, flips and lying poses.
//   sh / shL / shR : clavicle [protract, shrug] (mirrored: same numbers do the same thing on both sides)
//   a / aL / aR    : arm  [dx, dy, dz, bend, hx, hy, hz]  — upper-arm DIRECTION in chest space with x = OUTWARD
//                    (mirrored for the right arm), elbow flex in radians, and the direction the forearm folds toward.
//   h / hL / hR    : hand Euler (mirrored)
//   l / lL / lR    : leg  [dx, dy, dz, bend, kx, ky, kz]  — thigh direction in hips space (x = outward), knee flex
//                    (>= 0) and the direction the knee points.
//   f / fL / fR    : foot Euler (mirrored; x > 0 points the toes down)
//   turn   rotate the WHOLE pose about the vertical axis (radians, applied last, hips offset included). Lets a lift or
//          a lying pose be authored in a convenient frame; the director re-roots the fighter with def.endTurn so the
//          standard lying pose continues seamlessly after the move.
//   aRoot / lRoot  : true -> arm / leg directions and hints above are given in ROOT space ([out, up, fwd] of the
//                    character's root, still mirrored for the right side) instead of chest / hips space. Use for
//                    lifts, flips and lying poses where the torso is rotated and "reach forward" means the world.
//
// Limb directions are far easier to author and to read back than chained Euler angles, and they cannot produce a
// backwards elbow or an inverted knee: bends are always about the joint's own hinge axis with the right sign.
import * as THREE from 'three';
import { PoseBuffer } from '../rig.js';

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler(0, 0, 0, 'XYZ');

/** Quaternion that maps the bone's rest direction (local -Y) to `d` and local +Z toward the hint `h`. */
export function aimQuat(q, dx, dy, dz, hx, hy, hz) {
  _y.set(-dx, -dy, -dz);
  if (_y.lengthSq() < 1e-9) _y.set(0, 1, 0);
  _y.normalize();
  _z.set(hx, hy, hz);
  _z.addScaledVector(_y, -_z.dot(_y));
  if (_z.lengthSq() < 1e-6) { // hint parallel to the bone: fall back to up, then forward
    _z.set(0, 1, 0).addScaledVector(_y, -_y.y);
    if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  }
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  return q.setFromRotationMatrix(_m);
}

/** Quaternion mapping local +Y -> u and local +Z -> f (orthogonalised against u). */
export function bodyQuat(q, b) {
  _y.set(b[0], b[1], b[2]).normalize();
  _z.set(b[3], b[4], b[5]);
  _z.addScaledVector(_y, -_z.dot(_y));
  if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  return q.setFromRotationMatrix(_m);
}

const _d = new THREE.Vector3(), _h = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qc = new THREE.Quaternion();
const ARM_DEF = [0.2, -1, 0.04, 0.25, 0, 0, 1];
const LEG_DEF = [0.05, -1, 0.0, 0.05, 0.12, 0, 1];

function euler(q, r, mirror) {
  if (!r) return q.identity();
  const s = mirror ? -1 : 1;
  return q.setFromEuler(_e.set(r[0] || 0, (r[1] || 0) * s, (r[2] || 0) * s, 'XYZ'));
}

/**
 * Compile a spec into a PoseBuffer for a rig with `dims` (rig.dims). `out` is reused if given.
 * Specs may be arrays of specs (merged left to right) so variations can be layered: [STANCE, { head: [...] }].
 */
export function buildPose(spec, dims, out = new PoseBuffer()) {
  const s = Array.isArray(spec) ? Object.assign({}, ...spec) : spec;
  const q = out.q;
  for (const k in q) q[k].identity();
  if (s.body) bodyQuat(q.hips, s.body); else euler(q.hips, s.hips);
  euler(q.spine, s.spine); euler(q.chest, s.chest);
  euler(q.neck, s.neck); euler(q.head, s.head);
  // clavicles: [protract, shrug]; left: protract = -y, shrug = +z ; right mirrored
  const shL = s.shL || s.sh, shR = s.shR || s.sh;
  if (shL) q.clavicleL.setFromEuler(_e.set(0, -(shL[0] || 0), shL[1] || 0, 'XYZ'));
  if (shR) q.clavicleR.setFromEuler(_e.set(0, shR[0] || 0, -(shR[1] || 0), 'XYZ'));
  for (const side of ['L', 'R']) {
    const m = side === 'R' ? -1 : 1;
    const a = s['a' + side] || s.a || ARM_DEF;
    _d.set(a[0] * m, a[1], a[2]); _h.set((a[4] ?? 0) * m, a[5] ?? 0, a[6] ?? 1);
    if (s.aRoot) { // root space -> clavicle (parent of the upper arm) space
      _qa.copy(q.hips).multiply(q.spine).multiply(q.chest).multiply(q['clavicle' + side]).invert();
      _d.applyQuaternion(_qa); _h.applyQuaternion(_qa);
    }
    aimQuat(q['upperArm' + side], _d.x, _d.y, _d.z, _h.x, _h.y, _h.z);
    q['foreArm' + side].setFromAxisAngle(_x.set(1, 0, 0), -(a[3] || 0)); // elbow flex: x < 0
    euler(q['hand' + side], s['h' + side] || s.h, side === 'R');
    const l = s['l' + side] || s.l || LEG_DEF;
    _d.set(l[0] * m, l[1], l[2]); _h.set((l[4] ?? 0.12) * m, l[5] ?? 0, l[6] ?? 1);
    if (s.lRoot) { _qc.copy(q.hips).invert(); _d.applyQuaternion(_qc); _h.applyQuaternion(_qc); }
    aimQuat(q['thigh' + side], _d.x, _d.y, _d.z, _h.x, _h.y, _h.z);
    q['shin' + side].setFromAxisAngle(_x.set(1, 0, 0), Math.max(0, l[3] || 0)); // knee flex: x > 0
    euler(q['foot' + side], s['f' + side] || s.f, side === 'R');
  }
  const y = s.hy !== undefined ? s.hy - dims.hipsY : (s.y || 0);
  out.hipsOffset.set(s.ox || 0, y, s.oz || 0);
  if (s.turn) {
    _qa.setFromAxisAngle(_h.set(0, 1, 0), s.turn);
    q.hips.premultiply(_qa);
    out.hipsOffset.applyQuaternion(_qa);
  }
  return out;
}

/* ============================================================================================================
 * Shared pose specs. Clips (clips.js) combine these with inline variations.
 * Arm cheat sheet: [out, up, fwd, bend, ...fold]. Guard fists: upper arm forward-down, forearm folded UP.
 * ========================================================================================================== */
const GUARD_LEAD = [0.32, -0.5, 0.8, 1.95, 0, 1, 0.25];
const GUARD_REAR = [0.42, -0.78, 0.45, 2.35, -0.15, 1, 0.35];

export const POSES = {
  // Relaxed upright stand.
  stand: { y: -0.01, spine: [0.03, 0, 0], head: [-0.02, 0, 0], a: [0.2, -1, 0.05, 0.3], l: [0.07, -1, 0, 0.06] },

  // Orthodox fighting stance: bladed hips (left side forward), chest re-squared, chin down, fists up.
  stance: {
    y: -0.09, hips: [0, -0.32, 0], spine: [0.14, 0.12, 0.02], chest: [0.1, 0.12, 0], neck: [0, 0.04, 0], head: [-0.16, 0.05, 0],
    sh: [0.1, 0.04], aL: GUARD_LEAD, aR: GUARD_REAR, hL: [0.1, 0, 0.2], hR: [0.1, 0, 0.2],
    lL: [0.25, -1, 0.3, 0.32], lR: [0.22, -1, -0.28, 0.3, 0.25, 0, 1],
  },
  // High guard / covering up (blocking).
  cover: {
    y: -0.12, hips: [0, -0.2, 0], spine: [0.3, 0.05, 0], chest: [0.15, 0.05, 0], head: [0.15, 0, 0],
    sh: [0.2, 0.08], a: [0.2, -0.2, 0.9, 2.45, -0.3, 1, 0], h: [0.2, 0, 0],
    lL: [0.25, -1, 0.25, 0.4], lR: [0.22, -1, -0.25, 0.4],
  },
  // Running / Irish-whip run: torso forward, arms pumping.
  run: {
    y: -0.06, hips: [0.08, 0, 0], spine: [0.22, 0, 0], chest: [0.08, 0, 0], head: [-0.25, 0, 0],
    aL: [0.12, -0.75, 0.55, 1.5, 0, 1, 0.3], aR: [0.12, -0.75, -0.45, 1.4, 0, 0.5, 1],
    l: [0.05, -1, 0.1, 0.3],
  },
  // Flat on the back (face up). Body axis along local Z: legs toward +Z, head toward -Z.
  lieUp: {
    hy: 0.13, hips: [-1.5708, 0, 0], spine: [0.08, 0, 0], chest: [0.04, 0, 0], neck: [0.12, 0, 0], head: [0.05, 0.25, 0],
    aL: [1, 0.25, -0.14, 0.35, 0, 1, 0], aR: [1, -0.15, -0.14, 0.55, 0, 1, 0],
    lL: [0.24, -1, -0.1, 0.08], lR: [0.12, -1, 0.05, 0.5], f: [0.5, 0, 0],
  },
  // Face down. Head toward +Z.
  lieDown: {
    hy: 0.12, hips: [1.5708, 0, 0], spine: [-0.05, 0, 0], chest: [-0.05, 0, 0], neck: [-0.2, 0, 0], head: [-0.3, 0.8, 0],
    aL: [0.95, 0.3, 0.15, 1.1, 0, 1, 0], aR: [0.6, -0.7, 0.15, 0.5, 0, 1, 0],
    lL: [0.15, -1, 0.1, 0.1], lR: [0.2, -1, 0.1, 0.7], f: [1.2, 0, 0],
  },
};
