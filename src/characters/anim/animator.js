// Bullies Royale — per-fighter animator (owned by the Animation builder).
//
// Pipeline each frame (all allocation-free):
//   1. base pose   : keyframe track sampled at the move time (per-key easing, quaternion slerp)  OR  procedural
//                    locomotion (character stance + run blend + gait bob/twist driven by the stepping feet)
//   2. crossfade   : snapshot of the previous output slerped into the new base (inertial-ish transitions)
//   3. additive    : breathing + idle sway, head look-at toward the opponent, hit flinch spring, landing dip
//   4. FK apply    : PoseBuffer -> joints, matrixWorld update
//   5. legs        : procedural foot planting (planted feet are locked in world space; steps are triggered by the
//                    distance between the plant and the pose's "home" foot position and swung on an arc), pelvis
//                    drop when out of reach, two-bone IK, flat foot orientation, floor clamp (no sinking)
//   6. body floor  : hips / chest / head never go below the mat (lying poses are settled onto it)
//   7. hands       : (called by the director after every body is posed) two-bone IK onto the opponent's joints
import * as THREE from 'three';
import { PoseBuffer } from '../rig.js';
import { solveTwoBone, orientEnd, jointAxis, worldQuat } from './ik.js';
import { EASE, clamp, saturate, smoothstep, noise1, wrap } from './util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), _k = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'XYZ');
const _Y = new THREE.Vector3(0, 1, 0);

/** Multiply a small Euler delta onto a joint quaternion of a PoseBuffer (local, post-multiplied). */
function addEuler(pb, joint, x, y, z) {
  if (x === 0 && y === 0 && z === 0) return;
  _q.setFromEuler(_e.set(x, y, z, 'XYZ'));
  pb.q[joint].multiply(_q);
}

class Foot {
  constructor(side) {
    this.side = side;
    this.plant = new THREE.Vector3(); // world, on the mat
    this.yaw = 0; // planted yaw (world)
    this.w = 0; // IK weight actually applied (0 = pure FK)
    this.swing = false;
    this.s = 0; this.dur = 0.25;
    this.from = new THREE.Vector3(); this.fromYaw = 0;
    this.pos = new THREE.Vector3(); // current animated plant/swing position (world, sole level)
    this.curYaw = 0;
    this.lift = 0; // swing height this frame
    this.home = new THREE.Vector3();
    this.homeYaw = 0;
    this.cool = 0;
    this.init = false;
  }
}

export class Animator {
  /**
   * @param fighter  { rig, ... }   @param stance PoseBuffer (character stance)  @param run PoseBuffer
   * @param persona  { bounce, sway, breathe, seed }
   */
  constructor(rig, { stance, run, persona, floorY }) {
    this.rig = rig;
    this.dims = rig.dims;
    this.floorY = floorY;
    this.stance = stance; this.runPose = run;
    this.persona = persona;
    this.out = new PoseBuffer(); this.base = new PoseBuffer(); this.snap = new PoseBuffer();
    this.fadeT = 1; this.fadeDur = 0;
    this.track = null; this.time = 0; // keyframe source (null = locomotion)
    this.extTime = false; // true: the director drives this.time (paired moves stay frame-locked across fighters)
    // sampled per-frame channels
    this.legW = 1; this.groundW = 0; this.lookW = 1;
    this.hand = { L: { a: null, b: null, u: 0, w: 0 }, R: { a: null, b: null, u: 0, w: 0 } };
    // locomotion inputs (set by the director)
    this.vel = new THREE.Vector3(); // world velocity of the root
    this.speed = 0; this.runW = 0; this.guard = 1;
    this.lookYaw = 0; this.lookPitch = 0;
    // layers
    this.flinch = { x: 0, v: 0, side: 0, sv: 0 };
    this.dip = { x: 0, v: 0 };
    this.feet = { L: new Foot('L'), R: new Foot('R') };
    this.footList = [this.feet.L, this.feet.R];
    this.yaw = 0; // root yaw (world), set by director
    this.t = 0;
    this.stepScale = 1;
    /** optional {cx, cz, half}: planted feet never leave this square (ring apron / ropes) */
    this.bounds = null;
  }

  /** Switch to a keyframe track (or null for locomotion) with a crossfade of `fade` seconds. */
  play(track, fade = 0.2, startTime = 0) {
    this.snap.copy(this.out);
    this.fadeT = 0; this.fadeDur = fade;
    this.track = track; this.time = startTime;
  }

  /** Hit flinch: dir +1 = snapped back (head/chest hit), -1 = doubled forward (gut), side = lateral (-1..1). */
  hit(strength, dir = 1, side = 0) {
    this.flinch.v += 9 * strength * dir;
    this.flinch.sv += 7 * strength * side;
  }

  sampleTrack(out) {
    const tr = this.track, keys = tr.keys, t = this.time;
    let i = 0;
    while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
    const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)];
    let u = 0;
    if (k1 !== k0 && k1.t > k0.t) u = k1.ease(saturate((t - k0.t) / (k1.t - k0.t)));
    if (t >= k1.t) u = 1;
    out.copy(k0.pose).slerp(k1.pose, u);
    this.legW = k0.lk + (k1.lk - k0.lk) * u;
    this.groundW = k0.gw + (k1.gw - k0.gw) * u;
    this.lookW = k0.lw + (k1.lw - k0.lw) * u;
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si], h = this.hand[s], a = si === 0 ? k0.hL : k0.hR, b = si === 0 ? k1.hL : k1.hR;
      h.a = a || b; h.b = b || a; h.u = u;
      h.w = (a ? a.w : 0) * (1 - u) + (b ? b.w : 0) * u;
    }
  }

  sampleLoco(out, t) {
    const P = this.persona;
    out.copy(this.stance);
    if (this.runW > 0.001) out.slerp(this.runPose, this.runW);
    this.legW = 1; this.groundW = 0; this.lookW = 1 - this.runW * 0.7;
    this.hand.L.w = 0; this.hand.R.w = 0;
    // personality idle: bounce on the toes / heavy sway / shoulder roll
    const b = P.bounce * (1 - this.runW);
    out.hipsOffset.y += b * (0.5 + 0.5 * Math.sin(t * P.bounceHz * Math.PI * 2)) - b * 0.5;
    const sway = P.sway * noise1(t * 0.45, P.seed);
    out.hipsOffset.x += sway * 0.03;
    addEuler(out, 'spine', 0, sway * 0.08, sway * 0.04);
    // gait: chest counter-twists toward the swinging foot, hips bob up mid-swing
    const fl = this.feet.L, fr = this.feet.R;
    const sl = fl.swing ? Math.sin(fl.s * Math.PI) : 0, sr = fr.swing ? Math.sin(fr.s * Math.PI) : 0;
    const g = Math.min(1, this.speed / 1.2);
    addEuler(out, 'chest', 0, (sl - sr) * 0.09 * g, 0);
    addEuler(out, 'hips', 0, (sr - sl) * 0.07 * g, (sl - sr) * 0.04 * g);
    out.hipsOffset.y += (sl + sr) * 0.018 * g;
    // forward lean into the direction of travel (local)
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const fwd = this.vel.x * s + this.vel.z * c, lat = this.vel.x * c - this.vel.z * s;
    addEuler(out, 'spine', clamp(fwd * 0.06, -0.1, 0.12), 0, clamp(-lat * 0.04, -0.08, 0.08));
  }

  /** Build the FK pose for this frame and apply it to the rig. */
  pose(dt, t) {
    this.t = t;
    if (this.track) { if (!this.extTime) this.time += dt; this.sampleTrack(this.base); }
    else this.sampleLoco(this.base, t);
    const out = this.out;
    if (this.fadeT < this.fadeDur) {
      this.fadeT += dt;
      const w = EASE.io(saturate(this.fadeT / this.fadeDur));
      out.copy(this.snap).slerp(this.base, w);
    } else out.copy(this.base);
    this.additive(dt, t, out);
    out.applyTo(this.rig);
    this.rig.root.updateMatrixWorld(true);
  }

  additive(dt, t, out) {
    const P = this.persona;
    // breathing (faster + deeper when exerted)
    const br = Math.sin(t * P.breatheHz * Math.PI * 2);
    const amp = P.breathe;
    addEuler(out, 'chest', -br * 0.035 * amp, 0, 0);
    addEuler(out, 'spine', br * 0.012 * amp, 0, 0);
    addEuler(out, 'clavicleL', 0, 0, br * 0.03 * amp);
    addEuler(out, 'clavicleR', 0, 0, -br * 0.03 * amp);
    addEuler(out, 'head', br * 0.02 * amp, 0, 0);
    // look-at the opponent (yaw/pitch relative to the chest), split over neck + head
    const lw = this.lookW;
    if (lw > 0.001) {
      const y = clamp(this.lookYaw, -1.1, 1.1) * lw, p = clamp(this.lookPitch, -0.6, 0.6) * lw;
      addEuler(out, 'neck', p * 0.35, y * 0.4, 0);
      addEuler(out, 'head', p * 0.65, y * 0.6, 0);
    }
    // flinch: damped spring (snaps the head/chest then settles)
    const f = this.flinch;
    if (dt > 0) {
      const k = 160, c = 15;
      f.v += (-k * f.x - c * f.v) * dt; f.x += f.v * dt;
      f.sv += (-k * f.side - c * f.sv) * dt; f.side += f.sv * dt;
      const d = this.dip; d.v += (-90 * d.x - 16 * d.v) * dt; d.x += d.v * dt;
    }
    if (Math.abs(f.x) + Math.abs(f.side) > 1e-4) {
      addEuler(out, 'chest', -f.x * 0.25, f.side * 0.2, f.side * 0.1);
      addEuler(out, 'neck', -f.x * 0.3, f.side * 0.25, 0);
      addEuler(out, 'head', -f.x * 0.45, f.side * 0.45, f.side * 0.15);
    }
    out.hipsOffset.y += this.dip.x;
  }

  /* ------------------------------------------------------------------------------------------------ feet */
  resetFeet() { this.feet.L.init = false; this.feet.R.init = false; }

  solveLegs(dt) {
    const rig = this.rig, J = rig.joints, D = this.dims, floor = this.floorY;
    const ank = D.ankleHeight;
    const legLen = D.thigh + D.shin;
    const L = this.feet.L, R = this.feet.R;
    const speed = this.speed;
    const FL = this.footList;
    // 1. homes from FK
    for (let fi = 0; fi < 2; fi++) {
      const F = FL[fi], foot = J[FOOT[fi]];
      F.home.setFromMatrixPosition(foot.matrixWorld);
      F.fkH = F.home.y - floor - ank; // FK ankle height above standing level
      jointAxis(foot, 0, 0, 1, _v);
      F.homeYaw = Math.atan2(_v.x, _v.z);
      if (Math.abs(_v.y) > 0.9) F.homeYaw = this.yaw;
      F.home.y = floor;
      const target = this.legW * (1 - smoothstep(0.05, 0.2, F.fkH));
      if (!F.init || (F.w < 0.02 && target > 0.02)) { // touchdown / first frame: plant where the FK foot is
        F.plant.copy(F.home); this.clampXZ(F.plant); F.yaw = F.homeYaw; F.swing = false; F.init = true;
        F.pos.copy(F.plant); F.curYaw = F.yaw;
      }
      F.w = target;
      F.cool = Math.max(0, F.cool - dt);
    }
    // 2. step triggers (one foot in the air at a time; the foot with the larger error goes first)
    const lead = 0.5;
    if (!L.swing && !R.swing && dt > 0) {
      const thr = (this.track ? 0.16 : 0.11) * this.stepScale;
      const eL = L.w > 0.5 ? this.stepErr(L, lead) : 0, eR = R.w > 0.5 ? this.stepErr(R, lead) : 0;
      const yL = L.w > 0.5 ? Math.abs(wrap(L.homeYaw - L.yaw)) : 0, yR = R.w > 0.5 ? Math.abs(wrap(R.homeYaw - R.yaw)) : 0;
      const sL = Math.max(eL / thr, yL / 0.55), sR = Math.max(eR / thr, yR / 0.55);
      const F = sL >= sR ? L : R, sc = Math.max(sL, sR);
      // settle: small residual errors are cleaned up after a short wait so idle stances look planted & tidy
      const settle = F.cool <= 0 && (F === L ? eL : eR) > 0.045 && speed < 0.15;
      if (sc > 1 || settle) {
        F.swing = true; F.s = 0;
        F.dur = clamp(0.3 - speed * 0.05, 0.15, 0.3) * (this.track ? 0.75 : 1);
        F.from.copy(F.plant); F.fromYaw = F.yaw;
      }
    }
    // 3. advance swings
    for (let fi = 0; fi < 2; fi++) {
      const F = FL[fi];
      if (F.swing) {
        F.s = Math.min(1, F.s + (dt > 0 ? dt / F.dur : 0));
        const u = EASE.io(F.s);
        _w.copy(F.home).addScaledVector(this.vel, lead * F.dur * (1 - F.s));
        this.clampXZ(_w);
        F.pos.lerpVectors(F.from, _w, u);
        F.curYaw = F.fromYaw + wrap(F.homeYaw - F.fromYaw) * u;
        F.lift = Math.sin(F.s * Math.PI) * clamp(0.06 + speed * 0.035, 0.06, 0.2);
        if (F.s >= 1) {
          F.swing = false; F.plant.copy(F.pos); F.yaw = F.curYaw; F.lift = 0; F.cool = 0.35;
          this.dip.v -= 0.25 * Math.min(1.5, 0.4 + speed * 0.5); // weight lands: small body dip
        }
      } else { F.pos.copy(F.plant); F.curYaw = F.yaw; F.lift = 0; }
    }
    // 4. pelvis drop if a planted foot is out of reach
    let drop = 0;
    for (let fi = 0; fi < 2; fi++) {
      const F = FL[fi];
      if (F.w < 0.3) continue;
      _p.setFromMatrixPosition(J[THIGH[fi]].matrixWorld);
      _w.set(F.pos.x, floor + ank + F.lift, F.pos.z);
      const d = _p.distanceTo(_w), over = d - legLen * 0.985;
      if (over > drop) {
        // vertical drop needed so that the distance becomes reachable
        const hz = Math.hypot(_p.x - _w.x, _p.z - _w.z), dy = _p.y - _w.y;
        const need = dy - Math.sqrt(Math.max(0, (legLen * 0.985) ** 2 - hz * hz));
        drop = Math.max(drop, Math.min(0.18, need) * F.w);
      }
    }
    if (drop > 0) { J.hips.position.y -= drop; J.hips.updateMatrixWorld(true); }
    // 5. IK + flat feet
    for (let fi = 0; fi < 2; fi++) {
      const F = FL[fi], thigh = J[THIGH[fi]], shin = J[SHIN[fi]], foot = J[FOOT[fi]];
      _p.setFromMatrixPosition(foot.matrixWorld); // FK ankle
      const minY = floor + ank * 0.92;
      let w = F.w;
      _w.set(F.pos.x, floor + ank + F.lift, F.pos.z);
      _k.copy(_p).lerp(_w, w);
      if (_k.y < minY) { _k.y = minY; w = Math.max(w, 1e-3); } // never sink
      if (w <= 0) continue;
      // knee points along the FK knee direction, nudged toward the foot's planted direction
      jointAxis(thigh, 0, 0, 1, _v);
      _v.x += Math.sin(F.curYaw) * 0.5 * F.w; _v.z += Math.cos(F.curYaw) * 0.5 * F.w;
      solveTwoBone(thigh, shin, foot, _k, _v, 1, 1);
      // flat foot with planted yaw (blend with FK orientation when lifting)
      if (F.w > 0) {
        _q2.setFromAxisAngle(_Y, F.curYaw);
        worldQuat(foot, _q);
        _q.slerp(_q2, F.w);
        orientEnd(foot, _q, 1);
      }
    }
  }

  clampXZ(v) {
    const b = this.bounds;
    if (!b) return;
    v.x = clamp(v.x, b.cx - b.half, b.cx + b.half);
    v.z = clamp(v.z, b.cz - b.half, b.cz + b.half);
  }

  stepErr(F, lead) {
    _w.copy(F.home).addScaledVector(this.vel, lead * F.dur);
    this.clampXZ(_w);
    return Math.hypot(_w.x - F.plant.x, _w.z - F.plant.z);
  }

  /** Keep the body above the mat. groundW > 0 also pulls hovering lying bodies down onto it. */
  floorBody() {
    const J = this.rig.joints, D = this.dims, floor = this.floorY, g = D.girth;
    const k = D.height / 1.9;
    // body half-depths include the clothing bulk (jackets, hoods, wide trousers): with bare-torso radii a lying
    // body's cloth sank 3–8 cm into the mat (measured on the dressed models)
    let low = Infinity;
    _p.setFromMatrixPosition(J.hips.matrixWorld); low = Math.min(low, _p.y - 0.15 * k * g);
    _p.setFromMatrixPosition(J.spine.matrixWorld); low = Math.min(low, _p.y - 0.15 * k * g);
    _p.setFromMatrixPosition(J.chest.matrixWorld); low = Math.min(low, _p.y - 0.16 * k * g);
    _p.set(0, 0.1 * k, 0.01 * k).applyMatrix4(J.head.matrixWorld);
    if (_p.y - 0.125 * k < low) low = _p.y - 0.125 * k;
    let dy = floor - low;
    if (dy < 0) dy *= this.groundW; // hovering: only settle when asked
    if (Math.abs(dy) > 1e-4) {
      J.hips.position.y += dy;
      J.hips.updateMatrixWorld(true);
    }
  }

  /**
   * Hand IK. resolve(spec, outVec3) must write the world target of a hand spec and return true.
   */
  solveHands(resolve) {
    const J = this.rig.joints;
    for (let si = 0; si < 2; si++) {
      const s = SIDES[si], h = this.hand[s];
      if (!(h.w > 0.001) || !h.a) continue;
      if (!resolve(h.a, _p)) continue;
      if (h.b !== h.a && h.u > 0) { if (resolve(h.b, _w)) _p.lerp(_w, h.u); }
      const upper = J[UPPER[si]];
      jointAxis(upper, 0, 0, -1, _v); // FK elbow direction
      _v.y -= 0.35; // elbows prefer to hang down/out
      _v.x += (s === 'L' ? 1 : -1) * 0.3 * Math.cos(this.yaw); _v.z -= (s === 'L' ? 1 : -1) * 0.3 * Math.sin(this.yaw);
      solveTwoBone(upper, J[FORE[si]], J[HAND[si]], _p, _v, -1, h.w);
    }
  }
}

const SIDES = ['L', 'R'];
const FOOT = ['footL', 'footR'], THIGH = ['thighL', 'thighR'], SHIN = ['shinL', 'shinR'];
const UPPER = ['upperArmL', 'upperArmR'], FORE = ['foreArmL', 'foreArmR'], HAND = ['handL', 'handR'];
