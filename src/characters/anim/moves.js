// Bullies Royale — move library (owned by the Animation builder).
//
// Every move is ONE timeline with one or more roles ('A' attacker, 'V' victim, 'B' second attacker in double-teams).
// A role has
//   keys : [[t, spec, ease, opts], ...]  pose keys (pose.js spec DSL; '@stance' etc. are per-fighter tokens) — or
//          null: the fighter stays in procedural locomotion (stance + idle + flinch) but is root-driven by the move
//   root : [[t, x, z, yaw, ease], ...]   root motion in ANCHOR space (anchor = the move's frame: +Z forward, +X left).
//          The first root key is the role's start mark; the director walks the fighter there before the move starts.
// Key opts: lk = foot-planting weight (1 = feet planted with IK, 0 = pure FK, e.g. airborne / lying),
//           gw = ground weight (1 = settle the body onto the mat: lying), lw = head look-at weight,
//           hL / hR = hand IK target { j: joint of the target fighter, o: [x,y,z] offset in that joint's frame (m,
//                 scaled by the target's height), w: weight, who: role name | 'self' (default: the first other role) }
// Move fields
//   dur, roles, hits: [{ t, kind: 'hit'|'slam'|'rope', s: strength 0..1, at: 'V.head' (role.joint) | 'V.mat'
//                        (joint projected on the mat), fl: [role, dir, side, amp] flinch, ex: [role, expression] }]
//   ev  : [[t, role, 'expr', name] | [t, role, 'prop', name, visible]]
//   need: victim state required at the start ('stand' | 'up' (lying face up) | 'down' (lying face down))
//   end : { role: 'loco' | 'up' | 'down' }  state after the move (lying fighters get up later via a get-up clip)
//   rope: d  -> the director places the anchor so that a rope is exactly d m ahead (Irish whips)
//   energy 0..1 (camera intensity), tags: ['strike' | 'grapple' | 'finisher' | 'taunt' | 'ground' | 'double' | ...]
//   who : ids allowed to perform role A (signature moves); weight: selection weight
//
// Rig sign conventions are documented in rig.js and pose.js. Arm [out, up, fwd, bend, fold...], leg [out, up, fwd,
// bend, knee...]; head x > 0 nods down; spine/chest x > 0 bends forward; hips/chest y < 0 turns the LEFT side forward.
const PI = Math.PI;
const ST = '@stance';
const K = (t, spec, ease = 'io', opts) => [t, spec, ease, opts];
const R = (t, x, z, yaw = 0, ease = 'io') => [t, x, z, yaw, ease];

/* ------------------------------------------------------------------------------------------------ shared pose bits */
// Hands
const FIST = [0.1, 0, 0.25];
// Guard re-used inside moves
const GUARD = { aL: [0.32, -0.5, 0.8, 1.95, 0, 1, 0.25], aR: [0.42, -0.78, 0.45, 2.35, -0.15, 1, 0.35], hL: FIST, hR: FIST };
// Victim: head snapped back by a punch
const SNAP = { spine: [-0.12, 0.05, 0], chest: [-0.25, 0.12, 0.06], neck: [-0.2, 0.1, 0], head: [-0.45, 0.35, 0.2],
  aL: [0.55, -0.5, 0.35, 1.0, 0, 1, 0.3], aR: [0.5, -0.6, 0.3, 0.8, 0, 1, 0.3], h: [0.3, 0, 0] };
// Victim: doubled over (gut shot)
const GUT = { y: -0.17, spine: [0.62, 0, 0], chest: [0.38, 0, 0], neck: [0.05, 0, 0], head: [-0.4, 0, 0], sh: [0.25, 0.05],
  a: [0.08, -0.62, 0.72, 2.05, -1, 0.3, 0], h: [0.2, 0, 0.3], lL: [0.14, -1, 0.22, 0.55], lR: [0.12, -1, -0.12, 0.45] };
// Falling backwards (body tilted ~50 deg back, feet leaving the mat, arms flung out)
const FALL_B = { hy: 0.72, body: [0, 0.62, -0.78, 0, 0.78, 0.62], spine: [-0.05, 0, 0], chest: [-0.1, 0, 0], head: [0.35, 0, 0],
  aRoot: true, lRoot: true, aL: [0.85, 0.35, 0.25, 0.5, 0, 1, 0], aR: [0.8, 0.5, 0.1, 0.35, 0, 1, 0],
  lL: [0.12, -0.45, 0.85, 0.45, 0, 1, 0.4], lR: [0.1, -0.25, 0.95, 0.15, 0, 1, 0.4], f: [0.4, 0, 0] };
// Impact on the back, arms splayed (bounce frame)
const LAND_B = { hy: 0.15, body: [0, 0.02, -1, 0, 1, 0.02], spine: [0.05, 0, 0], chest: [0.08, 0, 0], neck: [0.25, 0, 0], head: [0.2, 0.1, 0],
  aRoot: true, lRoot: true, aL: [1, 0.02, -0.35, 0.3, 0, 1, 0], aR: [1, 0.05, -0.2, 0.25, 0, 1, 0],
  lL: [0.22, 0.18, 1, 0.4, 0, 1, 0], lR: [0.12, 0.28, 1, 0.55, 0, 1, 0], f: [0.5, 0, 0] };
// Lying face up, hurt: one knee up, hand on the belly
const HURT_UP = ['@lieUp', { aR: [0.25, -0.6, 0.6, 1.9, -1, 0.3, 0], lR: [0.14, -0.7, 0.75, 1.6, 0, 0, 1], head: [0.15, -0.35, 0] }];
// Sitting up on the mat after a fall (legs forward, propped on the hands)
const SIT = { hy: 0.17, body: [0, 0.86, -0.5, 0, 0.5, 0.86], chest: [0.2, 0, 0], head: [0.15, 0, 0], aRoot: true, lRoot: true,
  a: [0.32, -0.82, -0.42, 0.2, 0, 0, -1], lL: [0.16, -0.12, 1, 0.3, 0, 1, 0], lR: [0.1, -0.05, 1, 0.75, 0, 1, 0] };
// Tucked: feet pulled under, hand pushing off the mat
const TUCK = { hy: 0.24, body: [0, 0.95, 0.32, 0, -0.32, 0.95], chest: [0.15, 0, 0], head: [-0.25, 0, 0], aRoot: true, lRoot: true,
  aL: [0.45, -0.88, 0.1, 0.15, 0, 0, 1], aR: [0.3, -0.55, 0.75, 1.3, 0, 1, 0.3], lL: [0.28, 0.22, 1, 2.35, 0, 1, 0.3], lR: [0.18, 0.05, 1, 2.2, 0, 1, 0.3] };
// Deep squat about to stand
const SQUAT = { y: -0.48, spine: [0.55, 0, 0], chest: [0.15, 0, 0], head: [-0.45, 0, 0], a: [0.3, -0.75, 0.6, 1.0, 0, 1, 0.3],
  lL: [0.3, -0.55, 0.78, 1.95, 0.3, 0, 1], lR: [0.26, -0.6, 0.72, 1.85, 0.3, 0, 1], f: [-0.25, 0, 0] };
// Face-down get-up stages
const PUSHUP = { hy: 0.36, body: [0, 0.38, 0.92, 0, -0.92, 0.38], head: [-0.5, 0, 0], aRoot: true, lRoot: true,
  a: [0.32, -1, -0.05, 0.1, 0, 0, -1], l: [0.12, -0.38, -0.92, 0.1], f: [1.1, 0, 0] };
const ALLFOURS = { hy: 0.56, body: [0, 0.12, 1, 0, -1, 0.12], head: [-0.55, 0, 0], aRoot: true, lRoot: true,
  a: [0.18, -1, 0.06, 0.05, 0, 0, -1], l: [0.14, -1, 0.02, 1.62, 0, 0, 1], f: [0.9, 0, 0] };
const KNEEL = { hy: 0.6, body: [0, 1, 0.12, 0, -0.12, 1], chest: [0.12, 0, 0], head: [-0.15, 0, 0], lRoot: true,
  lL: [0.16, -0.08, 1, 1.6, 0, 1, 0], lR: [0.12, -1, -0.12, 1.62, 0, 0, 1], fR: [0.9, 0, 0], a: [0.3, -0.8, 0.45, 0.9, 0, 1, 0.3] };
// Victim bent over at the waist (headlocks, tie-ups gone wrong)
const BENT = { y: -0.14, spine: [0.85, 0, 0], chest: [0.4, 0, 0], neck: [0.0, 0, 0], head: [-0.2, 0, 0],
  aL: [0.3, -0.6, 0.6, 0.7, 0, 1, 0], aR: [0.25, -0.7, 0.5, 0.9, 0, 1, 0], lL: [0.18, -1, 0.15, 0.35], lR: [0.16, -1, -0.15, 0.4] };
// Collar-and-elbow tie-up (both fighters lean in, heads beside each other)
const TIE = { y: -0.13, hips: [0.12, -0.1, 0], spine: [0.28, 0, 0], chest: [0.14, 0, 0], head: [-0.05, 0.4, 0],
  aL: [0.2, 0.15, 1, 1.25, -1, 0.3, 0], aR: [0.1, -0.35, 1, 1.5, -1, 0.3, 0.2], lL: [0.22, -1, 0.25, 0.42], lR: [0.18, -1, -0.38, 0.45] };
const TIE_HANDS = { hL: { j: 'neck', o: [0.02, 0.03, -0.07], w: 0.95 }, hR: { j: 'foreArmL', o: [0, -0.03, 0], w: 0.85 } };
// Upright hold, arms up overhead (suplex peak / showing off)
const ARMS_UP = { aL: [0.35, 0.92, 0.15, 0.35, 0, 0, 1], aR: [0.35, 0.92, 0.15, 0.35, 0, 0, 1] };
// Running
const RUN = '@run';

/* ------------------------------------------------------------------------------------------------ the library */
export const MOVES = {
  /* ============================================================== strikes */
  jab: {
    dur: 0.9, energy: 0.35, tags: ['strike'], weight: 1.6,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.1, [ST, { y: -0.12, chest: [0.12, 0.2, 0], aL: [0.3, -0.45, 0.75, 2.1, 0, 1, 0.2] }], 'io'),
          K(0.22, [ST, { y: -0.1, hips: [0, -0.45, 0], spine: [0.2, -0.1, 0], chest: [0.08, -0.22, 0], aL: [0.05, 0.12, 1, 0.12, 0, 1, 0], hL: [0, 0, 1.4] }], 'snap',
            { hL: { j: 'head', o: [0, 0.07, 0.12], w: 0.85 } }),
          K(0.4, [ST, { aL: [0.3, -0.35, 0.85, 1.7, 0, 1, 0.2] }], 'out'),
          K(0.9, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.22, 0, 0.14, 0, 'snap'), R(0.7, 0, 0.04)],
      },
      V: { keys: null, root: [R(0, 0, 0.98, PI), R(0.3, 0, 1.08, PI, 'out')] },
    },
    hits: [{ t: 0.22, kind: 'hit', s: 0.3, at: 'A.handL', fl: ['V', 0.7, 0.3, 1], ex: ['V', 'hurt'] }],
    end: { A: 'loco', V: 'loco' },
  },

  combo: { // jab - cross - lead hook; the hook staggers the victim
    dur: 1.75, energy: 0.6, tags: ['strike'], weight: 1.7,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.2, [ST, { y: -0.1, hips: [0, -0.45, 0], spine: [0.2, -0.1, 0], chest: [0.08, -0.22, 0], aL: [0.05, 0.12, 1, 0.12, 0, 1, 0], hL: [0, 0, 1.4] }], 'snap',
            { hL: { j: 'head', o: [0, 0.07, 0.12], w: 0.8 } }),
          K(0.32, ST, 'io'),
          K(0.5, [ST, { y: -0.12, hips: [0, 0.2, 0], spine: [0.22, 0.25, 0], chest: [0.08, 0.3, 0], aR: [-0.02, 0.1, 1, 0.1, 0, 1, 0], hR: [0, 0, -1.4], lR: [0.2, -1, -0.32, 0.3, 0.2, 0, 1], fR: [-0.25, 0, 0] }], 'snap',
            { hR: { j: 'head', o: [0, 0.06, 0.12], w: 0.85 } }),
          K(0.66, ST, 'io'),
          K(0.82, [ST, { y: -0.16, hips: [0, 0.1, 0], chest: [0.15, 0.3, 0], aL: [0.65, -0.35, 0.45, 1.5, -1, 0.2, 0] }], 'in'),
          K(1.0, [ST, { y: -0.12, hips: [0, -0.55, 0], spine: [0.15, -0.25, 0.05], chest: [0.1, -0.35, 0], aL: [0.55, 0.12, 0.85, 1.55, -1, 0, 0], hL: [0, 0, 0.6] }], 'snap',
            { hL: { j: 'head', o: [0.09, 0.06, 0.03], w: 0.8 } }),
          K(1.25, [ST, { aL: [0.5, -0.2, 0.6, 1.6, -1, 0.3, 0] }], 'out'),
          K(1.75, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.2, 0, 0.12, 0, 'snap'), R(0.5, 0, 0.2, 0, 'snap'), R(1.0, 0, 0.32, 0.1, 'snap'), R(1.6, 0, 0.3, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.95, ST),
          K(1.06, [ST, SNAP, { head: [-0.35, -0.55, -0.25], chest: [-0.15, -0.3, -0.1] }], 'snap', { lw: 0 }),
          K(1.4, [ST, { spine: [0.25, -0.2, 0.1], head: [0.1, -0.3, 0], aL: [0.5, -0.7, 0.3, 0.6], aR: [0.55, -0.6, 0.3, 0.5] }], 'out', { lw: 0.3 }),
          K(1.75, ST, 'io'),
        ],
        root: [R(0, 0, 0.98, PI), R(0.25, 0, 1.08, PI, 'out'), R(0.55, 0, 1.18, PI, 'out'), R(1.05, 0, 1.2, PI), R(1.5, -0.12, 1.75, PI - 0.35, 'out')],
      },
    },
    hits: [
      { t: 0.2, kind: 'hit', s: 0.3, at: 'A.handL', fl: ['V', 0.6, 0.2, 1], ex: ['V', 'hurt'] },
      { t: 0.5, kind: 'hit', s: 0.45, at: 'A.handR', fl: ['V', 0.8, -0.3, 1] },
      { t: 1.0, kind: 'hit', s: 0.7, at: 'A.handL', fl: ['V', 0.4, -0.8, 1], ex: ['A', 'shout'] },
    ],
    ev: [[1.5, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  uppercut: {
    dur: 1.5, energy: 0.75, tags: ['strike', 'knockdown'], weight: 0.8,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { y: -0.26, hips: [0.1, -0.1, 0], spine: [0.35, -0.15, 0.08], chest: [0.15, -0.15, 0], head: [-0.3, 0, 0],
            aR: [0.25, -0.95, 0.15, 1.2, 0, 1, 0.4] }], 'io'),
          K(0.46, [ST, { y: 0.02, hips: [-0.05, 0.25, 0], spine: [-0.08, 0.3, -0.1], chest: [-0.05, 0.35, 0], head: [-0.25, 0, 0],
            aR: [0.06, 0.55, 0.85, 1.75, 0, 1, 0], hR: [0.3, 0, -0.4], lR: [0.18, -1, -0.15, 0.08, 0.2, 0, 1], fR: [0.5, 0, 0] }], 'snap',
          { hR: { j: 'head', o: [0, -0.02, 0.1], w: 0.9 } }),
          K(0.75, [ST, { y: 0.0, spine: [-0.05, 0.25, -0.05], chest: [0, 0.3, 0], aR: [0.15, 0.85, 0.35, 1.2, 0, 0, 1] }], 'out', { lw: 0.5 }),
          K(1.5, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.3, 0, 0.1), R(0.46, 0, 0.24, 0.1, 'snap'), R(1.2, 0, 0.2, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.44, ST),
          K(0.56, [ST, SNAP, { y: 0.04, head: [-0.75, 0.1, 0.1], chest: [-0.35, 0, 0], aL: [0.7, -0.2, 0.3, 0.6], aR: [0.6, -0.15, 0.2, 0.5], f: [0.5, 0, 0] }], 'snap', { lw: 0, lk: 0.6 }),
          K(0.82, FALL_B, 'in', { lk: 0, lw: 0 }),
          K(1.02, LAND_B, 'in', { lk: 0, gw: 1, lw: 0 }),
          K(1.18, ['@lieUp', { hy: 0.18, head: [0.35, 0.1, 0], lL: [0.2, -0.8, 0.2, 0.4], lR: [0.12, -0.7, 0.3, 0.6] }], 'out', { lk: 0, gw: 0.6, lw: 0 }),
          K(1.5, HURT_UP, 'in', { lk: 0, gw: 1, lw: 0 }),
        ],
        root: [R(0, 0, 0.98, PI), R(0.44, 0, 0.98, PI), R(0.6, 0, 1.1, PI, 'out'), R(1.02, 0, 1.6, PI, 'in')],
      },
    },
    hits: [
      { t: 0.46, kind: 'hit', s: 0.8, at: 'A.handR', ex: ['A', 'shout'] },
      { t: 0.47, kind: 'hit', s: 0, at: 'V.head', ex: ['V', 'hurt'] },
      { t: 1.02, kind: 'slam', s: 0.55, at: 'V.mat' },
    ],
    ev: [[1.2, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  gutPunch: {
    dur: 1.6, energy: 0.55, tags: ['strike'], weight: 1.2,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.25, [ST, { y: -0.12, hips: [0, -0.5, 0], chest: [0.1, -0.25, 0], aR: [0.35, -0.75, -0.1, 1.6, 0, 1, 0.3] }], 'io'),
          K(0.42, [ST, { y: -0.24, hips: [0.1, 0.25, 0], spine: [0.35, 0.25, 0], chest: [0.1, 0.25, 0], aR: [0.02, -0.32, 1, 0.15, 0, 1, 0], hR: [0, 0, -1.2],
            lL: [0.25, -1, 0.42, 0.62], lR: [0.2, -1, -0.38, 0.4, 0.2, 0, 1] }], 'snap',
          { hR: { j: 'spine', o: [0, 0.03, 0.15], w: 0.9 } }),
          K(0.8, [ST, { y: -0.14, chest: [0.1, 0.1, 0] }], 'out'),
          K(1.6, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.42, 0, 0.2, 0, 'snap'), R(1.3, 0, 0.1)],
      },
      V: {
        keys: [K(0, ST), K(0.4, ST), K(0.52, GUT, 'snap', { lw: 0.2 }), K(1.15, [GUT, { spine: [0.5, 0, 0], head: [-0.6, 0, 0] }], 'io', { lw: 0.6 }), K(1.6, ST, 'io')],
        root: [R(0, 0, 0.95, PI), R(0.4, 0, 0.95, PI), R(0.6, 0, 1.15, PI, 'out'), R(1.4, 0, 1.25, PI)],
      },
    },
    hits: [{ t: 0.42, kind: 'hit', s: 0.55, at: 'A.handR', ex: ['V', 'hurt'] }],
    ev: [[0.42, 'A', 'expr', 'shout'], [1.1, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  kick: { // front push kick to the gut
    dur: 1.7, energy: 0.6, tags: ['strike'], weight: 1.0,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.28, [ST, { y: -0.04, hips: [-0.15, -0.2, 0], spine: [-0.1, 0, 0], lL: [0.12, 0.35, 0.95, 2.1, 0, 1, 0.3], fL: [-0.2, 0, 0] }], 'io'),
          K(0.44, [ST, { y: 0.0, hips: [-0.32, -0.15, 0], spine: [-0.25, 0, 0], chest: [0.05, 0, 0], head: [0.05, 0, 0], lL: [0.06, 0.12, 1, 0.12, 0, 1, 0.3], fL: [-0.5, 0, 0],
            aL: [0.6, -0.2, 0.5, 1.6, 0, 1, 0.3], aR: [0.65, -0.35, 0.1, 1.6, 0, 1, 0.3] }], 'snap'),
          K(0.7, [ST, { y: -0.05, lL: [0.12, 0.2, 0.95, 1.9, 0, 1, 0.3] }], 'out'),
          K(1.0, ST, 'io'),
          K(1.7, ST),
        ],
        root: [R(0, 0, 0), R(0.44, 0, 0.12, 0, 'snap'), R(1.1, 0, 0.3)],
      },
      V: {
        keys: [K(0, ST), K(0.42, ST), K(0.54, GUT, 'snap', { lw: 0.2 }), K(1.2, [GUT, { head: [-0.6, 0, 0] }], 'io'), K(1.7, ST, 'io')],
        root: [R(0, 0, 1.22, PI), R(0.42, 0, 1.22, PI), R(0.75, 0, 1.7, PI, 'out'), R(1.4, 0, 1.75, PI)],
      },
    },
    hits: [{ t: 0.44, kind: 'hit', s: 0.6, at: 'A.footL', ex: ['V', 'hurt'] }],
    ev: [[0.44, 'A', 'expr', 'shout'], [1.1, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  /* ============================================================== grapples & throws */
  bodySlam: { // scoop slam: crouch, scoop between the legs, invert, slam flat across the front
    dur: 3.0, energy: 0.9, tags: ['grapple', 'knockdown', 'big'], weight: 0.7,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.45, { y: -0.34, hips: [0.3, 0.2, 0], spine: [0.42, 0.1, 0], chest: [0.15, 0.1, 0], head: [-0.4, -0.3, 0],
            aL: [0.3, -0.05, 1, 1.4, -1, 0.3, 0], aR: [0.05, -0.7, 0.75, 0.5, 0, 0, 1], lL: [0.35, -1, 0.25, 0.85], lR: [0.32, -1, -0.15, 0.85] }, 'io',
          { lw: 0.2, hL: { j: 'chest', o: [-0.05, 0.08, -0.12], w: 0.9 }, hR: { j: 'hips', o: [0.02, -0.1, 0.1], w: 0.9 } }),
          K(1.0, { y: -0.12, hips: [-0.05, 0.1, 0], spine: [0.05, 0.05, 0], chest: [-0.1, 0, 0], head: [-0.15, -0.2, 0],
            aL: [0.35, 0.35, 0.8, 1.6, -1, 0.3, 0], aR: [0.15, 0.1, 0.9, 1.3, 0, 1, 0], lL: [0.38, -1, 0.15, 0.4], lR: [0.36, -1, -0.12, 0.4] }, 'io3',
          { lw: 0.2, hL: { j: 'chest', o: [0, 0.05, -0.12], w: 0.9 }, hR: { j: 'hips', o: [0, -0.05, 0.12], w: 0.9 } }),
          K(1.35, { y: -0.06, spine: [-0.08, 0, 0], chest: [-0.12, 0, 0], head: [-0.2, 0, 0],
            aL: [0.45, 0.35, 0.75, 1.5, -1, 0.3, 0], aR: [0.25, 0.25, 0.85, 1.2, 0, 1, 0], lL: [0.4, -1, 0.12, 0.3], lR: [0.38, -1, -0.12, 0.3] }, 'io',
          { lw: 0, hL: { j: 'chest', o: [0, 0.05, -0.14], w: 0.9 }, hR: { j: 'hips', o: [0, -0.05, 0.13], w: 0.9 } }),
          K(1.72, { y: -0.36, hips: [0.3, 0, 0], spine: [0.5, 0, 0], chest: [0.25, 0, 0], head: [-0.3, 0, 0],
            aL: [0.2, -0.75, 0.65, 0.4, 0, 0, 1], aR: [0.25, -0.75, 0.7, 0.3, 0, 0, 1], lL: [0.4, -1, 0.3, 0.95], lR: [0.38, -1, -0.12, 0.95] }, 'in',
          { lw: 0, hL: { j: 'chest', o: [0, 0.0, -0.13], w: 0.8 }, hR: { j: 'hips', o: [0, -0.05, 0.12], w: 0.8 } }),
          K(2.1, { y: -0.2, spine: [0.25, 0, 0], chest: [0.1, 0, 0], head: [-0.2, 0, 0], aL: [0.4, -0.6, 0.4, 0.8], aR: [0.4, -0.6, 0.4, 0.8],
            lL: [0.35, -1, 0.15, 0.5], lR: [0.33, -1, -0.12, 0.5] }, 'out', { lw: 1 }),
          K(3.0, [ST, ARMS_UP, { y: -0.02, spine: [-0.08, 0, 0], head: [-0.3, 0, 0] }], 'io', { lw: 0.4 }),
        ],
        root: [R(0, 0, 0), R(0.45, 0, 0.22), R(1.72, 0, 0.18), R(2.6, 0, 0.0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.45, [BENT, { spine: [0.55, 0, 0], chest: [0.35, 0, 0], head: [-0.1, 0, 0], aL: [0.4, -0.3, 0.7, 0.6], aR: [0.4, -0.3, 0.7, 0.6] }], 'io', { lw: 0 }),
          // The cartwheel happens in the attacker's frontal plane. These keys use turn: PI/2, i.e. they are authored in a
          // frame whose -Z points to the attacker's LEFT (where the head goes) and -X toward the attacker, so the landing
          // is the standard "lying face up" pose (re-rooted by endTurn when the move ends).
          // inverted diagonal across the attacker's chest: head down toward its left hip, legs up past its right shoulder
          K(1.0, { turn: PI / 2, hy: 1.45, body: [0, -0.66, -0.75, -1, 0, 0], aRoot: true, lRoot: true, head: [-0.25, 0, 0], neck: [-0.1, 0, 0],
            aL: [-0.35, -0.93, 0.1, 0.5, 0, 0, 1], aR: [0.25, -0.9, -0.3, 0.7, 0, 0, 1],
            lL: [0, 0.77, 0.65, 0.35, -1, 0, 0], lR: [0, 0.55, 0.85, 0.55, 1, 0, 0], f: [0.5, 0, 0] }, 'io3', { lk: 0, lw: 0 }),
          // pressed horizontal at chest height, belly turning up
          K(1.35, { turn: PI / 2, hy: 1.62, body: [0, 0.12, -1, -0.55, 0.83, 0], aRoot: true, lRoot: true, head: [0.05, 0, 0],
            aL: [0.45, -0.75, -0.45, 0.6, 0, 0, 1], aR: [0.55, -0.8, -0.2, 0.5, 0, 0, 1],
            lL: [0.1, -0.05, 1, 0.25, -0.55, 0.83, 0], lR: [0.1, -0.19, 0.98, 0.35, 0.55, 0.83, 0], f: [0.4, 0, 0] }, 'io', { lk: 0, lw: 0 }),
          // flat on the back across the attacker's front, then a small bounce
          K(1.72, [LAND_B, { turn: PI / 2 }], 'bounce', { lk: 0, lw: 0, gw: 1 }),
          K(1.9, [LAND_B, { turn: PI / 2, hy: 0.2, neck: [0.4, 0, 0], lL: [0.22, 0.05, 1, 0.5, 0, 1, 0] }], 'out', { lk: 0, lw: 0, gw: 0.4 }),
          K(2.3, [HURT_UP, { turn: PI / 2 }], 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0.78, PI), R(0.45, 0, 0.62, PI), R(1.0, -0.04, 0.5, PI), R(1.35, -0.12, 0.48, PI), R(1.72, -0.22, 0.86, PI), R(2.3, -0.22, 0.86, PI)],
      },
    },
    endTurn: { V: PI / 2 },
    hits: [{ t: 1.72, kind: 'slam', s: 1, at: 'V.mat', ex: ['V', 'hurt'] }],
    ev: [[0.45, 'A', 'expr', 'shout'], [2.0, 'A', 'expr', 'smug'], [2.6, 'A', 'expr', 'shout']],
    end: { A: 'loco', V: 'up' },
  },

  suplex: { // vertical suplex: front facelock, hoist upside down, hang... then fall back together
    dur: 3.6, energy: 1, tags: ['grapple', 'knockdown', 'big'], weight: 0.55,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.4, TIE, 'io', { lw: 0.3, ...TIE_HANDS }),
          K(0.8, { y: -0.2, hips: [0.2, 0, 0], spine: [0.3, 0, 0], chest: [0.15, 0, 0], head: [-0.2, -0.4, 0],
            aL: [0.05, -0.15, 1, 1.9, -1, 0, 0], aR: [0.35, -0.55, 0.7, 0.9, 0, 0, 1], lL: [0.3, -1, 0.2, 0.6], lR: [0.28, -1, -0.15, 0.6] }, 'io',
          { lw: 0, hL: { j: 'neck', o: [0, 0.02, -0.06], w: 0.9 }, hR: { j: 'hips', o: [-0.12, 0.05, -0.06], w: 0.9 } }),
          K(1.35, { y: -0.04, hips: [-0.1, 0, 0], spine: [-0.12, 0, 0], chest: [-0.15, 0, 0], head: [-0.3, 0, 0],
            aL: [0.35, 0.75, 0.55, 1.4, -1, 0, 0], aR: [0.35, 0.75, 0.45, 1.3, 0, 0, 1], lL: [0.3, -1, 0.1, 0.25], lR: [0.28, -1, -0.1, 0.25] }, 'io3',
          { lw: 0, hL: { j: 'chest', o: [0, 0.15, 0.0], w: 0.85 }, hR: { j: 'hips', o: [-0.12, 0.02, 0.05], w: 0.9 } }),
          K(2.25, { y: -0.02, hips: [-0.14, 0, 0], spine: [-0.15, 0, 0], chest: [-0.18, 0, 0], head: [-0.35, 0, 0],
            aL: [0.35, 0.78, 0.5, 1.35, -1, 0, 0], aR: [0.35, 0.78, 0.4, 1.25, 0, 0, 1], lL: [0.3, -1, 0.12, 0.2], lR: [0.28, -1, -0.1, 0.2] }, 'io',
          { lw: 0, hL: { j: 'chest', o: [0, 0.15, 0.0], w: 0.85 }, hR: { j: 'hips', o: [-0.12, 0.02, 0.05], w: 0.9 } }),
          // fall back: sitting through
          K(2.6, { hy: 0.55, body: [0, 0.6, -0.8, 0, 0.8, 0.6], head: [0.2, 0, 0], aRoot: true, lRoot: true,
            aL: [0.4, 0.85, -0.3, 1.2, 0, 0, 1], aR: [0.4, 0.85, -0.3, 1.2, 0, 0, 1], lL: [0.25, -0.3, 0.95, 0.8, 0, 1, 0.3], lR: [0.22, -0.25, 0.95, 0.8, 0, 1, 0.3] }, 'in',
          { lk: 0, lw: 0 }),
          K(2.85, [LAND_B, { aL: [0.5, 0.3, -0.9, 0.6, 0, 1, 0], aR: [0.5, 0.3, -0.9, 0.6, 0, 1, 0] }], 'in', { lk: 0, lw: 0, gw: 1 }),
          K(3.6, ['@lieUp', { head: [0.3, 0.3, 0], lR: [0.14, -0.7, 0.75, 1.5, 0, 0, 1] }], 'io', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0), R(0.4, 0, 0.12), R(2.25, 0, 0.12), R(2.85, 0, -0.45, 0, 'in')],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.4, TIE, 'io', { lw: 0.3, ...TIE_HANDS }),
          K(0.8, [BENT, { y: -0.1, spine: [0.7, 0, 0], head: [0.1, 0.3, 0], aR: [0.35, 0.1, 0.9, 0.7, 0, 1, 0] }], 'io', { lw: 0, hR: { j: 'chest', o: [-0.12, 0.1, -0.1], w: 0.8 } }),
          // straight upside down above the attacker
          K(1.35, { hy: 2.08, body: [0.0, -0.98, -0.12, 0, -0.12, -0.99], aRoot: true, lRoot: true, head: [0.2, 0, 0], spine: [0.08, 0, 0],
            aL: [0.4, -0.85, -0.1, 0.5, 0, 1, 0], aR: [0.3, -0.85, 0.2, 0.9, 0, 1, 0], lL: [0.12, 1, 0.05, 0.25, 0, 1, 0], lR: [0.08, 1, -0.06, 0.4, 0, 1, 0], f: [0.6, 0, 0] }, 'io3',
          { lk: 0, lw: 0 }),
          K(1.8, { hy: 2.12, body: [0.03, -0.99, -0.1, 0, -0.1, -0.99], aRoot: true, lRoot: true, head: [0.25, 0, 0], spine: [0.08, 0, 0],
            aL: [0.5, -0.8, -0.1, 0.4, 0, 1, 0], aR: [0.4, -0.85, 0.15, 0.7, 0, 1, 0], lL: [0.05, 1, 0.12, 0.6, 0, 1, 0], lR: [0.15, 1, -0.1, 0.1, 0, 1, 0], f: [0.6, 0, 0] }, 'io',
          { lk: 0, lw: 0 }),
          K(2.25, { hy: 2.12, body: [-0.03, -0.99, -0.12, 0, -0.12, -0.99], aRoot: true, lRoot: true, head: [0.25, 0, 0], spine: [0.08, 0, 0],
            aL: [0.45, -0.8, -0.1, 0.4, 0, 1, 0], aR: [0.4, -0.85, 0.15, 0.7, 0, 1, 0], lL: [0.12, 1, -0.05, 0.15, 0, 1, 0], lR: [0.05, 1, 0.1, 0.5, 0, 1, 0], f: [0.6, 0, 0] }, 'io',
          { lk: 0, lw: 0 }),
          // over the top...
          K(2.6, { hy: 1.35, body: [0, -0.7, 0.7, 0, 0.7, -0.7], aRoot: true, lRoot: true, head: [0.3, 0, 0],
            aL: [0.6, -0.4, 0.6, 0.4, 0, 1, 0], aR: [0.6, -0.4, 0.6, 0.4, 0, 1, 0], lL: [0.15, 0.35, -0.92, 0.3, 0, 1, 0], lR: [0.1, 0.4, -0.9, 0.4, 0, 1, 0] }, 'in',
          { lk: 0, lw: 0 }),
          // ...flat on the back behind the attacker (head further back): the standard pose turned by PI
          K(2.85, [LAND_B, { turn: PI }], 'in', { lk: 0, lw: 0, gw: 1 }),
          K(3.1, [LAND_B, { turn: PI, hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.4 }),
          K(3.6, [HURT_UP, { turn: PI }], 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        // the victim faces the attacker while standing (yaw PI) and turns its root to face away on the way over,
        // so the landing pose is plain "lying face up" in its own frame (head toward the anchor's -Z)
        root: [R(0, 0, 0.62, PI), R(0.4, 0, 0.58, PI), R(1.35, 0.0, 0.1, PI), R(2.25, 0.0, 0.08, PI), R(2.6, 0.3, -0.85, PI, 'in'), R(2.85, 0.5, -1.72, PI, 'out')],
      },
    },
    endTurn: { V: PI },
    hits: [{ t: 2.85, kind: 'slam', s: 1, at: 'V.mat', ex: ['V', 'hurt'] }, { t: 2.86, kind: 'slam', s: 0.4, at: 'A.mat' }],
    ev: [[0.4, 'A', 'expr', 'shout'], [1.4, 'V', 'expr', 'shout'], [1.4, 'A', 'expr', 'smug'], [2.6, 'A', 'expr', 'shout']],
    end: { A: 'up', V: 'up' },
  },

  headlock: { // side headlock + three short punches to the trapped head, then a shove
    dur: 3.4, energy: 0.6, tags: ['grapple'], weight: 0.9,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.5, { y: -0.12, hips: [0.08, 0.35, 0], spine: [0.2, 0.1, -0.12], chest: [0.12, 0.1, -0.1], head: [-0.1, -0.4, 0],
            aR: [0.15, -0.4, 0.85, 1.7, -1, 0.2, 0], aL: [0.5, -0.35, 0.6, 1.9, -1, 0.5, 0], lL: [0.3, -1, 0.2, 0.4], lR: [0.32, -1, -0.15, 0.4] }, 'io',
          { lw: 0, hR: { j: 'head', o: [-0.08, 0.05, 0.0], w: 0.9 } }),
          ...[0, 1, 2].flatMap((i) => [
            K(0.9 + i * 0.55, { y: -0.12, hips: [0.08, 0.35, 0], spine: [0.22, 0.05, -0.12], chest: [0.15, -0.15, -0.1], head: [-0.1, -0.4, 0],
              aR: [0.15, -0.4, 0.85, 1.7, -1, 0.2, 0], aL: [0.6, 0.2, 0.2, 2.2, -1, 0, 0.3], lL: [0.3, -1, 0.2, 0.4], lR: [0.32, -1, -0.15, 0.4] }, 'io',
            { lw: 0, hR: { j: 'head', o: [-0.08, 0.05, 0.0], w: 0.9 } }),
            K(1.08 + i * 0.55, { y: -0.14, hips: [0.08, 0.3, 0], spine: [0.3, -0.1, -0.12], chest: [0.2, -0.3, -0.1], head: [-0.05, -0.45, 0],
              aR: [0.15, -0.4, 0.85, 1.7, -1, 0.2, 0], aL: [0.0, -0.3, 0.95, 1.1, -1, 0, 0], lL: [0.3, -1, 0.2, 0.42], lR: [0.32, -1, -0.15, 0.42] }, 'snap',
            { lw: 0, hR: { j: 'head', o: [-0.08, 0.05, 0.0], w: 0.9 }, hL: { j: 'head', o: [0.0, 0.08, 0.1], w: 0.8 } }),
          ]),
          K(2.7, { y: -0.14, hips: [0, 0.1, 0], spine: [0.2, 0, 0], aR: [0.1, -0.2, 1, 0.3, 0, 1, 0], aL: [0.3, -0.5, 0.6, 1.4] }, 'snap', { lw: 0.5 }),
          K(3.4, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.5, 0.05, 0.1, -0.25), R(2.5, 0.05, 0.1, -0.25), R(3.2, 0, 0, 0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.5, [BENT, { head: [-0.1, 0.2, 0.2], aL: [0.25, -0.4, 0.8, 1.1, -1, 0.3, 0], aR: [0.45, -0.5, 0.5, 0.8] }], 'io',
            { lw: 0, hL: { j: 'hips', o: [0.0, 0.05, 0.16], w: 0.7 } }),
          K(1.5, [BENT, { spine: [0.9, 0.1, 0], head: [0.1, 0.3, 0.2], aL: [0.25, -0.4, 0.8, 1.1, -1, 0.3, 0], aR: [0.6, -0.2, 0.2, 0.5] }], 'io',
            { lw: 0, hL: { j: 'hips', o: [0.0, 0.05, 0.16], w: 0.7 } }),
          K(2.5, [BENT, { head: [-0.1, 0.2, 0.2], aL: [0.25, -0.4, 0.8, 1.1, -1, 0.3, 0], aR: [0.45, -0.7, 0.3, 0.8] }], 'io',
            { lw: 0, hL: { j: 'hips', o: [0.0, 0.05, 0.16], w: 0.7 } }),
          K(2.82, [ST, SNAP, { spine: [0.1, 0, 0] }], 'snap', { lw: 0 }),
          K(3.4, ST, 'io', { lw: 0.5 }),
        ],
        // beside the attacker's right hip, facing it, bent over with the head trapped under the right arm
        root: [R(0, 0, 0.95, PI), R(0.5, -0.62, 0.32, PI * 0.5 + 0.25), R(2.6, -0.62, 0.32, PI * 0.5 + 0.25), R(3.2, -0.95, 1.2, PI * 0.75, 'out')],
      },
    },
    hits: [
      { t: 1.08, kind: 'hit', s: 0.3, at: 'A.handL', fl: ['V', 0.4, 0.3, 1], ex: ['V', 'hurt'] },
      { t: 1.63, kind: 'hit', s: 0.35, at: 'A.handL', fl: ['V', 0.4, 0.3, 1] },
      { t: 2.18, kind: 'hit', s: 0.4, at: 'A.handL', fl: ['V', 0.5, 0.3, 1] },
      { t: 2.7, kind: 'hit', s: 0.25, at: 'V.chest' },
    ],
    ev: [[0.5, 'A', 'expr', 'smug'], [1.0, 'A', 'expr', 'laugh'], [2.6, 'A', 'expr', 'shout'], [3.2, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  clothesline: { // step-in lariat: the victim's legs fly up and it flips onto its back
    dur: 2.0, energy: 0.85, tags: ['strike', 'knockdown', 'big'], weight: 0.6,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { y: -0.12, hips: [0, 0.2, 0], chest: [0.1, 0.3, 0], aR: [0.95, 0.0, -0.3, 0.3, 0, 1, 0] }], 'io'),
          K(0.55, [RUN, { hips: [0.05, -0.5, 0], spine: [0.15, -0.3, 0], chest: [0.05, -0.35, 0], head: [-0.2, 0.3, 0], aR: [0.95, 0.1, 0.25, 0.08, 0, 1, 0], hR: [0, 0, -0.3] }], 'snap',
            { hR: { j: 'neck', o: [-0.05, 0.03, 0.1], w: 0.5 } }),
          K(0.85, [ST, { y: -0.08, hips: [0, -0.4, 0], chest: [0, -0.4, 0], aR: [0.8, 0.25, -0.35, 0.25, 0, 1, 0] }], 'out', { lw: 0.4 }),
          K(2.0, ST, 'io'),
        ],
        // the attacker runs past the victim's left side so the right arm (not the body) meets the neck
        root: [R(0, 0.42, 0), R(0.3, 0.42, -0.1), R(0.55, 0.42, 0.95, 0.15, 'in'), R(0.95, 0.42, 1.45, 0.2, 'out'), R(1.8, 0.42, 1.35, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.5, ST),
          K(0.62, { hy: 1.05, body: [0, 0.75, -0.65, 0, 0.65, 0.75], head: [-0.4, 0, 0], neck: [-0.3, 0, 0], aRoot: true, lRoot: true,
            aL: [0.85, 0.45, 0.25, 0.4, 0, 1, 0], aR: [0.9, 0.3, 0.2, 0.5, 0, 1, 0], lL: [0.1, -0.65, 0.75, 0.2, 0, 1, 0], lR: [0.08, -0.5, 0.85, 0.1, 0, 1, 0], f: [0.5, 0, 0] }, 'snap',
          { lk: 0, lw: 0 }),
          K(0.82, { hy: 0.95, body: [0, -0.05, -1, 0, 1, -0.05], head: [0.1, 0, 0], aRoot: true, lRoot: true,
            aL: [0.95, 0.3, -0.1, 0.4, 0, 1, 0], aR: [0.95, 0.2, 0.1, 0.4, 0, 1, 0], lL: [0.1, 0.25, 0.95, 0.2, 0, 1, 0], lR: [0.05, 0.4, 0.9, 0.1, 0, 1, 0] }, 'out',
          { lk: 0, lw: 0 }),
          K(1.05, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(1.22, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0], lL: [0.22, 0.05, 1, 0.5, 0, 1, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(1.55, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 2.0, PI), R(0.3, 0, 1.85, PI), R(0.55, 0, 1.55, PI, 'in'), R(0.62, 0, 1.58, PI), R(1.05, 0, 2.05, PI, 'out')],
      },
    },
    hits: [{ t: 0.57, kind: 'hit', s: 0.85, at: 'V.neck', ex: ['V', 'hurt'] }, { t: 1.05, kind: 'slam', s: 0.7, at: 'V.mat' }],
    ev: [[0.3, 'A', 'expr', 'shout'], [1.3, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  dropkick: { // standing dropkick: both feet to the chest, attacker lands on his back too
    dur: 2.1, energy: 0.95, tags: ['strike', 'knockdown', 'big'], weight: 0.4,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { y: -0.3, spine: [0.35, 0, 0], chest: [0.1, 0, 0], a: [0.35, -0.9, -0.4, 0.5, 0, 1, 0.3], l: [0.25, -0.85, 0.5, 1.3] }], 'io'),
          K(0.55, { hy: 1.05, body: [0, 0.45, -0.89, 0, 0.89, 0.45], aRoot: true, lRoot: true, head: [0.25, 0, 0],
            aL: [0.75, 0.2, -0.6, 0.4, 0, 1, 0], aR: [0.75, 0.25, -0.6, 0.4, 0, 1, 0], lL: [0.12, 0.25, 1, 0.12, 0, 1, 0], lR: [0.06, 0.2, 1, 0.08, 0, 1, 0], f: [-0.4, 0, 0] }, 'out',
          { lk: 0, lw: 0 }),
          K(0.8, { hy: 0.65, body: [0, 0.1, -1, 0, 1, 0.1], aRoot: true, lRoot: true, head: [0.4, 0, 0],
            aL: [0.9, -0.2, -0.3, 0.4, 0, 1, 0], aR: [0.9, -0.15, -0.35, 0.4, 0, 1, 0], lL: [0.1, 0.4, 0.9, 0.5, 0, 1, 0], lR: [0.06, 0.45, 0.88, 0.4, 0, 1, 0] }, 'in',
          { lk: 0, lw: 0 }),
          K(0.98, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(1.35, SIT, 'io', { lk: 0, lw: 0.5, gw: 1 }),
          K(1.7, TUCK, 'io', { lk: 0.6, lw: 0.5, gw: 0 }),
          K(2.1, ST, 'io', { lk: 1 }),
        ],
        root: [R(0, 0, 0), R(0.3, 0, -0.05), R(0.55, 0, 0.45, 0, 'out'), R(0.98, 0, 0.55, 0, 'lin'), R(1.35, 0, 0.6), R(2.1, 0, 1.0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.5, ST),
          K(0.62, [FALL_B, { hy: 0.95, body: [0, 0.85, -0.5, 0, 0.5, 0.85] }], 'snap', { lk: 0.2, lw: 0 }),
          K(0.92, FALL_B, 'in', { lk: 0, lw: 0 }),
          K(1.12, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(1.3, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(1.6, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 1.75, PI), R(0.5, 0, 1.75, PI), R(0.62, 0, 1.95, PI, 'out'), R(1.12, 0, 2.55, PI, 'out')],
      },
    },
    hits: [{ t: 0.56, kind: 'hit', s: 0.9, at: 'V.chest', ex: ['V', 'hurt'] }, { t: 0.98, kind: 'slam', s: 0.4, at: 'A.mat' }, { t: 1.12, kind: 'slam', s: 0.7, at: 'V.mat' }],
    ev: [[0.25, 'A', 'expr', 'shout'], [1.6, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  /* ============================================================== ground attacks (victim lying face up) */
  stomp: {
    dur: 2.6, energy: 0.5, tags: ['ground'], need: 'up', weight: 0.8,
    roles: {
      A: {
        keys: [
          K(0, ST),
          ...[0, 1, 2].flatMap((i) => [
            K(0.35 + i * 0.62, { y: 0.0, hips: [-0.1, -0.1, 0], spine: [0.2, 0, 0], chest: [0.1, 0, 0], head: [0.4, 0, 0], aL: [0.55, -0.4, 0.3, 1.2], aR: [0.55, -0.45, 0.2, 1.3],
              lL: [0.1, 0.1, 0.95, 1.9, 0, 1, 0.3], lR: [0.15, -1, -0.05, 0.12], fL: [-0.2, 0, 0] }, 'out', { lw: 0.2 }),
            K(0.55 + i * 0.62, { y: -0.12, hips: [0.1, 0, 0], spine: [0.3, 0, 0], chest: [0.1, 0, 0], head: [0.45, 0, 0], aL: [0.6, -0.5, 0.1, 0.9], aR: [0.55, -0.55, 0.1, 1.0],
              lL: [0.12, -0.75, 0.62, 0.3, 0, 1, 0.3], lR: [0.18, -1, -0.12, 0.35], fL: [0.1, 0, 0] }, 'in', { lw: 0.2 }),
          ]),
          K(2.6, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(2.6, 0, 0)],
      },
      V: {
        keys: [
          K(0, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
          ...[0, 1, 2].flatMap((i) => [
            K(0.55 + i * 0.62, ['@lieUp', { spine: [0.25, 0, 0], chest: [0.2, 0, 0], neck: [0.3, 0, 0], lL: [0.2, -0.75, 0.6, 1.0], lR: [0.15, -0.7, 0.7, 1.2], a: [0.3, -0.55, 0.65, 1.8, -1, 0.3, 0] }], 'snap', { lk: 0, gw: 1, lw: 0 }),
            K(0.8 + i * 0.62, HURT_UP, 'out', { lk: 0, gw: 1, lw: 0 }),
          ]),
        ],
        // the victim lies across the attacker's front (its feet to the attacker's left); the stomping foot lands on the belly
        root: [R(0, 0.32, 0.58, PI / 2), R(2.6, 0.32, 0.58, PI / 2)],
        anchor: true, // the anchor is placed from this role (the victim does not move)
      },
    },
    hits: [0, 1, 2].map((i) => ({ t: 0.55 + i * 0.62, kind: 'hit', s: 0.45, at: 'A.footL', ex: i === 0 ? ['V', 'hurt'] : null })),
    ev: [[0.2, 'A', 'expr', 'shout'], [2.0, 'A', 'expr', 'laugh']],
    end: { A: 'loco', V: 'up' },
  },

  elbowDrop: {
    dur: 3.0, energy: 0.85, tags: ['ground', 'big'], need: 'up', weight: 0.5,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.6, [ST, { y: -0.02, spine: [-0.1, 0, 0], head: [-0.45, 0.2, 0], aR: [0.3, 0.95, 0.1, 0.1, 0, 0, 1], hR: [0, 0, -0.3], aL: [0.6, -0.4, 0.4, 1.4] }], 'io', { lw: 0 }),
          K(0.95, [ST, { y: -0.02, spine: [-0.1, 0, 0], head: [-0.45, 0.2, 0], aR: [0.25, 0.9, 0.2, 1.9, -1, 0, 0], aL: [0.6, -0.4, 0.4, 1.4] }], 'io', { lw: 0 }),
          K(1.25, { hy: 0.75, body: [0, 0.3, 0.95, 0, -0.95, 0.3], aRoot: true, lRoot: true, head: [-0.3, 0, 0],
            aR: [0.3, -0.7, 0.6, 2.1, -1, 0, 0], aL: [0.7, -0.3, 0.6, 0.5], lL: [0.15, -0.3, -0.95, 0.3], lR: [0.1, -0.2, -0.98, 0.2] }, 'in', { lk: 0, lw: 0 }),
          K(1.45, { hy: 0.32, body: [0, 0.15, 0.99, 0, -0.99, 0.15], aRoot: true, lRoot: true, head: [-0.4, 0, 0],
            aR: [0.3, -0.9, 0.2, 2.2, -1, 0, 0], aL: [0.75, -0.6, 0.3, 0.4], lL: [0.18, -0.15, -0.98, 0.3], lR: [0.12, -0.1, -0.99, 0.3] }, 'in', { lk: 0, lw: 0, gw: 0.6 }),
          K(1.9, [PUSHUP, { hy: 0.4 }], 'io', { lk: 0, lw: 0, gw: 0 }),
          K(2.3, ALLFOURS, 'io', { lk: 0, lw: 0 }),
          K(2.6, KNEEL, 'io', { lk: 0.5, lw: 0.4 }),
          K(3.0, ST, 'io', { lk: 1 }),
        ],
        root: [R(0, 0, 0), R(0.95, 0, 0), R(1.25, 0, 0.15, 0, 'in'), R(1.45, 0, 0.28, 0), R(2.3, 0, 0.32), R(3.0, 0, 0.5)],
      },
      V: {
        keys: [
          K(0, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
          K(1.45, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
          K(1.55, ['@lieUp', { spine: [0.35, 0, 0], chest: [0.25, 0, 0], neck: [0.35, 0, 0], lL: [0.2, -0.7, 0.65, 1.2], lR: [0.15, -0.65, 0.7, 1.3], a: [0.4, -0.3, 0.75, 1.4, 0, 1, 0] }], 'snap', { lk: 0, gw: 1, lw: 0 }),
          K(2.2, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
        ],
        // the victim lies parallel to the attacker's fall line, off to its right (head forward): the right elbow lands on the chest
        root: [R(0, -0.5, 0.42, PI), R(3, -0.5, 0.42, PI)],
        anchor: true,
      },
    },
    hits: [{ t: 1.45, kind: 'slam', s: 0.85, at: 'V.chest', ex: ['V', 'hurt'] }],
    ev: [[0.5, 'A', 'expr', 'shout'], [2.6, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  /* ============================================================== Irish whip into the ropes, rebound into a finisher */
  whipClothesline: {
    dur: 3.3, energy: 0.95, tags: ['whip', 'knockdown', 'big'], rope: 3.4, weight: 0.5,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { aR: [0.25, -0.3, 0.95, 0.6, 0, 1, 0] }], 'io', { hR: { j: 'handR', o: [0, 0, 0], w: 0.9 } }),
          K(0.6, [ST, { hips: [0, 0.5, 0], spine: [0.1, 0.3, 0], chest: [0, 0.35, 0], aR: [0.4, -0.1, 0.9, 0.2, 0, 1, 0] }], 'snap', { hR: { j: 'handR', o: [0, 0, 0], w: 0.6 } }),
          K(1.0, ST, 'io'),
          K(1.9, [ST, { y: -0.14, hips: [0, 0.2, 0], chest: [0.1, 0.3, 0], aR: [0.95, -0.05, -0.3, 0.3, 0, 1, 0] }], 'io'),
          K(2.08, [ST, { y: -0.1, hips: [0.05, -0.55, 0], spine: [0.15, -0.3, 0], chest: [0.05, -0.4, 0], head: [-0.2, 0.3, 0], aR: [0.95, 0.12, 0.25, 0.06, 0, 1, 0], hR: [0, 0, -0.3] }], 'snap',
            { hR: { j: 'neck', o: [-0.05, 0.03, 0.1], w: 0.4 } }),
          K(2.4, [ST, { y: -0.08, hips: [0, -0.4, 0], chest: [0, -0.4, 0], aR: [0.8, 0.25, -0.35, 0.25, 0, 1, 0] }], 'out', { lw: 0.4 }),
          K(3.3, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.6, 0, 0, -0.35), R(1.2, 0.3, 0.2, 0), R(1.9, 0.45, 0.35, 0), R(2.1, 0.45, 0.55, 0.15, 'snap'), R(3.0, 0.45, 0.5, 0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { aR: [0.25, -0.4, 0.9, 0.3, 0, 1, 0] }], 'io'),
          K(0.65, [RUN, { spine: [0.35, 0, 0], head: [-0.3, 0, 0], aR: [0.3, -0.1, -0.9, 0.2, 0, 1, 0] }], 'snap', { lw: 0 }),
          K(0.8, RUN, 'io', { lw: 0 }),
          K(1.28, RUN, 'io', { lw: 0 }),
          // brake and turn: feet stay in front of the body so nothing pokes under the ropes
          K(1.42, [ST, { y: -0.12, oz: -0.12, spine: [-0.2, 0, 0], a: [0.6, -0.2, -0.3, 0.4, 0, 1, 0], l: [0.14, -1, 0.3, 0.45] }], 'io', { lw: 0 }),
          // back into the ropes (seen from the victim: the ropes are behind it after it turns)
          K(1.5, [ST, { y: -0.16, oz: -0.28, spine: [-0.42, 0, 0], chest: [-0.25, 0, 0], head: [0.2, 0, 0], a: [0.75, -0.1, -0.55, 0.4, 0, 1, 0], l: [0.15, -1, 0.35, 0.5] }], 'out', { lw: 0 }),
          K(1.68, [RUN, { spine: [0.1, 0, 0] }], 'out', { lw: 0.3 }),
          K(2.05, RUN, 'io', { lw: 0.5 }),
          K(2.14, { hy: 1.05, body: [0, 0.75, -0.65, 0, 0.65, 0.75], head: [-0.4, 0, 0], neck: [-0.3, 0, 0], aRoot: true, lRoot: true,
            aL: [0.85, 0.45, 0.25, 0.4, 0, 1, 0], aR: [0.9, 0.3, 0.2, 0.5, 0, 1, 0], lL: [0.1, -0.5, 0.85, 0.2, 0, 1, 0], lR: [0.08, -0.35, 0.95, 0.1, 0, 1, 0], f: [0.5, 0, 0] }, 'snap',
          { lk: 0, lw: 0 }),
          K(2.36, { hy: 0.95, body: [0, -0.05, -1, 0, 1, -0.05], head: [0.1, 0, 0], aRoot: true, lRoot: true,
            aL: [0.95, 0.3, -0.1, 0.4, 0, 1, 0], aR: [0.95, 0.2, 0.1, 0.4, 0, 1, 0], lL: [0.1, 0.25, 0.95, 0.2, 0, 1, 0], lR: [0.05, 0.4, 0.9, 0.1, 0, 1, 0] }, 'out',
          { lk: 0, lw: 0 }),
          K(2.58, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(2.75, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(3.1, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        // whipped toward the anchor's +Z rope, rebounds back into the lariat
        root: [R(0, 0, 0.7, PI), R(0.3, 0, 0.7, PI), R(0.6, 0, 0.95, 0, 'in'), R(1.22, 0, 3.0, 0, 'lin'), R(1.42, 0, 3.4, PI, 'out'), R(1.52, 0, 3.4, PI), R(1.64, 0, 3.22, PI, 'in'), R(2.1, 0, 1.0, PI, 'lin'),
          R(2.14, 0, 0.92, PI, 'out'), R(2.58, 0, 1.25, PI, 'out')],
      },
    },
    hits: [{ t: 1.48, kind: 'rope', s: 0.7, at: 'V.chest' }, { t: 2.1, kind: 'hit', s: 0.9, at: 'V.neck', ex: ['V', 'hurt'] }, { t: 2.58, kind: 'slam', s: 0.75, at: 'V.mat' }],
    ev: [[0.5, 'A', 'expr', 'shout'], [1.9, 'A', 'expr', 'shout'], [2.6, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  whipDropkick: { // Irish whip into the ropes, rebound into a flying dropkick ("Midnight Dropkick" for the bosozoku)
    dur: 3.7, energy: 1, tags: ['whip', 'knockdown', 'big'], rope: 3.4, weight: 0.4,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { aR: [0.25, -0.3, 0.95, 0.6, 0, 1, 0] }], 'io', { hR: { j: 'handR', o: [0, 0, 0], w: 0.9 } }),
          K(0.6, [ST, { hips: [0, 0.5, 0], spine: [0.1, 0.3, 0], chest: [0, 0.35, 0], aR: [0.4, -0.1, 0.9, 0.2, 0, 1, 0] }], 'snap', { hR: { j: 'handR', o: [0, 0, 0], w: 0.6 } }),
          K(1.2, ST, 'io'),
          K(1.75, [ST, { y: -0.3, spine: [0.35, 0, 0], chest: [0.1, 0, 0], a: [0.35, -0.9, -0.4, 0.5, 0, 1, 0.3], l: [0.25, -0.85, 0.5, 1.3] }], 'io'),
          K(1.98, { hy: 1.12, body: [0, 0.45, -0.89, 0, 0.89, 0.45], aRoot: true, lRoot: true, head: [0.25, 0, 0],
            aL: [0.75, 0.2, -0.6, 0.4, 0, 1, 0], aR: [0.75, 0.25, -0.6, 0.4, 0, 1, 0], lL: [0.12, 0.25, 1, 0.12, 0, 1, 0], lR: [0.06, 0.2, 1, 0.08, 0, 1, 0], f: [-0.4, 0, 0] }, 'out',
          { lk: 0, lw: 0 }),
          K(2.24, { hy: 0.65, body: [0, 0.1, -1, 0, 1, 0.1], aRoot: true, lRoot: true, head: [0.4, 0, 0],
            aL: [0.9, -0.2, -0.3, 0.4, 0, 1, 0], aR: [0.9, -0.15, -0.35, 0.4, 0, 1, 0], lL: [0.1, 0.4, 0.9, 0.5, 0, 1, 0], lR: [0.06, 0.45, 0.88, 0.4, 0, 1, 0] }, 'in',
          { lk: 0, lw: 0 }),
          K(2.42, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(2.85, SIT, 'io', { lk: 0, lw: 0.5, gw: 1 }),
          K(3.25, TUCK, 'io', { lk: 0.6, lw: 0.5, gw: 0 }),
          K(3.7, ST, 'io', { lk: 1 }),
        ],
        root: [R(0, 0, 0), R(0.6, 0, 0, -0.35), R(1.2, 0, 0.15, 0), R(1.75, 0, 0.2, 0), R(1.98, 0, 0.62, 0, 'out'), R(2.42, 0, 0.72, 0, 'lin'), R(2.85, 0, 0.78), R(3.7, 0, 1.15)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.3, [ST, { aR: [0.25, -0.4, 0.9, 0.3, 0, 1, 0] }], 'io'),
          K(0.65, [RUN, { spine: [0.35, 0, 0], head: [-0.3, 0, 0], aR: [0.3, -0.1, -0.9, 0.2, 0, 1, 0] }], 'snap', { lw: 0 }),
          K(0.8, RUN, 'io', { lw: 0 }),
          K(1.28, RUN, 'io', { lw: 0 }),
          // brake and turn: feet stay in front of the body so nothing pokes under the ropes
          K(1.42, [ST, { y: -0.12, oz: -0.12, spine: [-0.2, 0, 0], a: [0.6, -0.2, -0.3, 0.4, 0, 1, 0], l: [0.14, -1, 0.3, 0.45] }], 'io', { lw: 0 }),
          K(1.5, [ST, { y: -0.16, oz: -0.28, spine: [-0.42, 0, 0], chest: [-0.25, 0, 0], head: [0.2, 0, 0], a: [0.75, -0.1, -0.55, 0.4, 0, 1, 0], l: [0.15, -1, 0.35, 0.5] }], 'out', { lw: 0 }),
          K(1.68, [RUN, { spine: [0.1, 0, 0] }], 'out', { lw: 0.3 }),
          K(1.98, RUN, 'io', { lw: 0.6 }),
          K(2.06, [FALL_B, { hy: 0.95, body: [0, 0.85, -0.5, 0, 0.5, 0.85] }], 'snap', { lk: 0.2, lw: 0 }),
          K(2.36, FALL_B, 'in', { lk: 0, lw: 0 }),
          K(2.56, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(2.74, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(3.1, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0.7, PI), R(0.3, 0, 0.7, PI), R(0.6, 0, 0.95, 0, 'in'), R(1.22, 0, 3.0, 0, 'lin'), R(1.42, 0, 3.4, PI, 'out'), R(1.52, 0, 3.4, PI), R(1.64, 0, 3.22, PI, 'in'), R(1.98, 0, 1.95, PI, 'lin'),
          // the kick reverses the run: knocked back toward the ropes, clear of the attacker's landing spot
          R(2.06, 0, 2.02, PI, 'out'), R(2.56, 0, 2.7, PI, 'out')],
      },
    },
    hits: [{ t: 1.48, kind: 'rope', s: 0.7, at: 'V.chest' }, { t: 2.0, kind: 'hit', s: 1, at: 'V.chest', ex: ['V', 'hurt'] },
      { t: 2.42, kind: 'slam', s: 0.4, at: 'A.mat' }, { t: 2.56, kind: 'slam', s: 0.75, at: 'V.mat' }],
    ev: [[0.5, 'A', 'expr', 'shout'], [1.7, 'A', 'expr', 'shout'], [3.2, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },
};

/* ------------------------------------------------------------------------------------------------ lying holds (re-root targets) */
export const HOLDS = {
  hold_up: { dur: 0.1, keys: [K(0, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 })] },
  hold_down: { dur: 0.1, keys: [K(0, '@lieDown', 'io', { lk: 0, gw: 1, lw: 0 })] },
};

/* ------------------------------------------------------------------------------------------------ get-ups (single role) */
export const GETUPS = {
  fromBack: {
    dur: 1.9,
    keys: [
      K(0, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
      K(0.5, SIT, 'io', { lk: 0, gw: 1, lw: 0.3 }),
      K(0.95, TUCK, 'io', { lk: 0.7, gw: 0, lw: 0.5 }),
      K(1.35, SQUAT, 'io', { lk: 1, lw: 0.8 }),
      K(1.9, ST, 'out', { lk: 1 }),
    ],
    root: [R(0, 0, 0), R(0.5, 0, 0), R(0.95, 0, 0.12), R(1.35, 0, 0.4), R(1.9, 0, 0.42)],
  },
  fromFront: {
    dur: 2.0,
    keys: [
      K(0, '@lieDown', 'io', { lk: 0, gw: 1, lw: 0 }),
      K(0.45, PUSHUP, 'io', { lk: 0, gw: 0, lw: 0 }),
      K(0.9, ALLFOURS, 'io', { lk: 0, lw: 0.3 }),
      K(1.35, KNEEL, 'io', { lk: 0.6, lw: 0.7 }),
      K(2.0, ST, 'io', { lk: 1 }),
    ],
    root: [R(0, 0, 0), R(0.9, 0, 0.05), R(1.35, 0, 0.12), R(2.0, 0, 0.18)],
  },
};

/* ------------------------------------------------------------------------------------------------ taunts (single role) */
export const TAUNTS = {
  // generic: arms wide "come on!" beckon
  beckon: {
    dur: 2.2, ex: 'shout',
    keys: [
      K(0, ST),
      K(0.35, [ST, { y: -0.05, spine: [-0.08, 0, 0], chest: [-0.12, 0, 0], head: [-0.3, 0, 0], aL: [0.9, -0.15, 0.4, 1.3, 0, 1, 0], aR: [0.9, -0.15, 0.4, 1.3, 0, 1, 0], h: [-0.4, 0, 0] }], 'io'),
      K(0.65, [ST, { y: -0.05, spine: [-0.08, 0, 0], chest: [-0.12, 0, 0], head: [-0.3, 0, 0], aL: [0.85, -0.1, 0.45, 2.0, 0, 1, 0], aR: [0.85, -0.1, 0.45, 2.0, 0, 1, 0], h: [-0.6, 0, 0] }], 'io'),
      K(0.95, [ST, { y: -0.05, spine: [-0.08, 0, 0], chest: [-0.12, 0, 0], head: [-0.3, 0, 0], aL: [0.9, -0.15, 0.4, 1.3, 0, 1, 0], aR: [0.9, -0.15, 0.4, 1.3, 0, 1, 0], h: [-0.4, 0, 0] }], 'io'),
      K(1.25, [ST, { y: -0.05, spine: [-0.08, 0, 0], chest: [-0.12, 0, 0], head: [-0.3, 0, 0], aL: [0.85, -0.1, 0.45, 2.0, 0, 1, 0], aR: [0.85, -0.1, 0.45, 2.0, 0, 1, 0], h: [-0.6, 0, 0] }], 'io'),
      K(2.2, ST, 'io'),
    ],
  },
  // QB: points at the downed victim and laughs, then spikes the football
  spike: {
    dur: 3.4, ex: 'laugh', who: ['qb'],
    keys: [
      K(0, ST),
      K(0.35, [ST, { y: -0.02, hips: [0, 0.2, 0], spine: [-0.05, 0.1, 0], chest: [-0.1, 0.2, 0], head: [0.1, 0, 0], aR: [0.12, -0.15, 1, 0.08, 0, 1, 0], hR: [0, 0, -0.4],
        aL: [0.35, -0.3, 0.6, 2.1, -1, 0.3, 0] }], 'snap', { lw: 1 }),
      K(0.7, [ST, { y: -0.08, hips: [0.1, 0.2, 0], spine: [0.25, 0.1, 0.05], chest: [0.1, 0.2, 0], head: [0.1, 0, 0.1], aR: [0.2, -0.1, 1, 0.12, 0, 1, 0],
        aL: [0.4, -0.5, 0.5, 2.2, -1, 0.3, 0] }], 'io', { lw: 1 }),
      K(1.05, [ST, { y: -0.04, hips: [0, 0.2, 0], spine: [-0.1, 0.1, -0.05], chest: [-0.12, 0.2, 0], head: [-0.15, 0, -0.1], aR: [0.15, -0.05, 1, 0.1, 0, 1, 0],
        aL: [0.35, -0.3, 0.6, 2.1, -1, 0.3, 0] }], 'io', { lw: 1 }),
      // ball appears: cock the arm
      K(1.6, [ST, { y: -0.02, hips: [0, -0.3, 0], spine: [-0.15, -0.2, 0], chest: [-0.2, -0.2, 0], head: [-0.25, 0.1, 0], aR: [0.45, 0.85, -0.2, 1.4, 0, 0, 1], hR: [-0.4, 0, 0],
        aL: [0.6, 0.3, 0.7, 0.3, 0, 1, 0] }], 'io', { lw: 0.5 }),
      K(1.85, [ST, { y: -0.24, hips: [0.2, 0.3, 0], spine: [0.55, 0.3, 0], chest: [0.25, 0.3, 0], head: [0.2, 0, 0], aR: [0.15, -0.6, 0.75, 0.1, 0, 1, 0], hR: [0.8, 0, 0],
        aL: [0.7, -0.4, -0.2, 0.4, 0, 1, 0] }], 'snap', { lw: 0 }),
      K(2.4, [ST, ARMS_UP, { y: -0.02, spine: [-0.15, 0, 0], chest: [-0.15, 0, 0], head: [-0.4, 0, 0] }], 'back', { lw: 0 }),
      K(3.4, ST, 'io'),
    ],
    ev: [[1.4, 'prop', 'football', true], [1.95, 'prop', 'football', false]],
    hit: { t: 1.9, kind: 'hit', s: 0.25, at: 'self.handR.mat' },
  },
  // Tank: double-biceps flex and a roar
  flex: {
    dur: 2.6, ex: 'shout', who: ['jock'],
    keys: [
      K(0, ST),
      K(0.45, [ST, { y: -0.16, spine: [0.05, 0, 0], chest: [-0.15, 0, 0], head: [-0.35, 0, 0], sh: [-0.1, 0.12],
        aL: [1, 0.12, -0.05, 2.0, 0, 1, 0.1], aR: [1, 0.12, -0.05, 2.0, 0, 1, 0.1], h: [0, 0, 0.6], l: [0.45, -1, 0.15, 0.5] }], 'out'),
      K(1.1, [ST, { y: -0.2, spine: [0.08, 0, 0], chest: [-0.18, 0, 0], head: [-0.4, 0, 0], sh: [-0.12, 0.16],
        aL: [1, 0.18, -0.08, 2.25, 0, 1, 0.1], aR: [1, 0.18, -0.08, 2.25, 0, 1, 0.1], h: [0, 0, 0.8], l: [0.47, -1, 0.15, 0.6] }], 'io'),
      // crab flex
      K(1.5, [ST, { y: -0.2, spine: [0.4, 0, 0], chest: [0.3, 0, 0], head: [-0.6, 0, 0], sh: [0.35, 0.2],
        a: [0.35, -0.8, 0.45, 1.2, -1, 0.3, 0], h: [0.4, 0, 0.5], l: [0.47, -1, 0.15, 0.6] }], 'snap'),
      K(2.0, [ST, { y: -0.22, spine: [0.42, 0, 0], chest: [0.32, 0, 0], head: [-0.65, 0, 0], sh: [0.38, 0.22],
        a: [0.32, -0.82, 0.45, 1.3, -1, 0.3, 0], h: [0.4, 0, 0.5], l: [0.47, -1, 0.15, 0.62] }], 'io'),
      K(2.6, ST, 'io'),
    ],
  },
  // bosozoku: Engine-Rev — squat bike stance, wrist-twist revs, head bob, pop a wheelie
  engineRev: {
    dur: 3.2, ex: 'shout', who: ['bosozoku'],
    keys: [
      K(0, ST),
      ...[0, 1, 2, 3].flatMap((i) => [
        K(0.4 + i * 0.45, [{ y: -0.38, hips: [0.15, 0, 0], spine: [0.3, 0, 0], chest: [0.05, 0, 0], head: [-0.35 + 0.15, 0, 0],
          aL: [0.4, -0.2, 0.9, 1.1, 0, 1, 0.2], aR: [0.4, -0.2, 0.9, 1.1, 0, 1, 0.2], hL: [0, 0, 1.5], hR: [0, 0, 1.5],
          lL: [0.55, -0.85, 0.5, 1.5, 0.4, 0, 1], lR: [0.55, -0.85, 0.45, 1.45, 0.4, 0, 1] }], 'io', { lw: 0.3 }),
        K(0.62 + i * 0.45, [{ y: -0.34, hips: [0.15, 0, 0], spine: [0.28, 0, 0], chest: [0.02, 0, 0], head: [-0.35 - 0.12, 0, 0],
          aL: [0.4, -0.2, 0.9, 1.1, 0, 1, 0.2], aR: [0.4, -0.18, 0.9, 1.05, 0, 1, 0.2], hL: [0, 0, 1.5], hR: [-0.9, 0, 1.5],
          lL: [0.55, -0.85, 0.5, 1.45, 0.4, 0, 1], lR: [0.55, -0.85, 0.45, 1.4, 0.4, 0, 1] }], 'snap', { lw: 0.3 }),
      ]),
      // wheelie
      K(2.4, [{ y: -0.28, hips: [-0.15, 0, 0], spine: [-0.25, 0, 0], chest: [-0.15, 0, 0], head: [-0.1, 0, 0],
        aL: [0.4, 0.1, 0.9, 0.6, 0, 1, 0.2], aR: [0.4, 0.1, 0.9, 0.6, 0, 1, 0.2], hL: [0, 0, 1.5], hR: [-0.9, 0, 1.5],
        lL: [0.5, -0.8, 0.6, 1.3, 0.4, 0, 1], lR: [0.5, -0.8, 0.55, 1.3, 0.4, 0, 1] }], 'back', { lw: 0 }),
      K(3.2, ST, 'io'),
    ],
  },
  // yakuza intern: adjusts the sunglasses, straightens the collar, a small polite bow to the crowd
  composure: {
    dur: 3.0, ex: 'smug', who: ['yakuza'],
    keys: [
      K(0, ST),
      K(0.45, [ST, { y: -0.02, spine: [0, 0, 0], head: [-0.1, 0, 0], aR: [0.1, -0.2, 0.7, 2.6, -1, 0.5, 0.2], hR: [0.2, 0, 0], aL: [0.2, -1, 0.05, 0.3] }], 'io',
        { hR: { who: 'self', j: 'head', o: [-0.05, 0.12, 0.12], w: 0.9 } }),
      K(0.9, [ST, { y: -0.02, head: [-0.2, 0, 0], aR: [0.1, -0.2, 0.7, 2.6, -1, 0.5, 0.2], hR: [0.2, 0, 0], aL: [0.2, -1, 0.05, 0.3] }], 'io',
        { hR: { who: 'self', j: 'head', o: [-0.05, 0.16, 0.12], w: 0.9 } }),
      K(1.4, [ST, { y: -0.02, head: [-0.1, 0, 0], a: [0.05, -0.3, 0.6, 2.4, -1, 0.5, 0] }], 'io',
        { hL: { who: 'self', j: 'chest', o: [0.06, 0.2, 0.12], w: 0.8 }, hR: { who: 'self', j: 'chest', o: [-0.06, 0.2, 0.12], w: 0.8 } }),
      K(1.9, ['@stand', { spine: [0.45, 0, 0], chest: [0.15, 0, 0], head: [0.25, 0, 0], a: [0.05, -1, 0.15, 0.1] }], 'io', { lw: 0 }),
      K(2.3, ['@stand', { spine: [0.45, 0, 0], chest: [0.15, 0, 0], head: [0.25, 0, 0], a: [0.05, -1, 0.15, 0.1] }], 'io', { lw: 0 }),
      K(3.0, ST, 'io'),
    ],
  },
};

// Signature taunt per bully id
export const SIGNATURE_TAUNT = { qb: 'spike', jock: 'flex', bosozoku: 'engineRev', yakuza: 'composure' };
