// Bullies Royale — the bullies' signature moves (owned by the Animation builder).
// Same format as moves.js (see the header there). These are the stereotype-comedy beats from src/data/roster.js:
//   QB (qb)              Trip & Point, Atomic Wedgie                  (+ 'spike' taunt in moves.js)
//   Tank (jock)          Noogie Lock, Wet Willie, Locker Slam         (+ 'flex' taunt)
//   bosozoku             Peroxide Headbutt, Midnight Dropkick         (+ 'engineRev' taunt)
//   yakuza intern        Bow & Sucker Punch, Shakedown, Pinky Promise Lock (+ 'composure' taunt)
//   double teams         Double Suplex (ref photo motion/03), Double Clothesline (whip + both lariats)
import { MOVES } from './moves.js';

const PI = Math.PI;
const ST = '@stance';
const K = (t, spec, ease = 'io', opts) => [t, spec, ease, opts];
const R = (t, x, z, yaw = 0, ease = 'io') => [t, x, z, yaw, ease];

// shared bits (kept local so this file reads on its own)
const ARMS_UP = { aL: [0.35, 0.92, 0.15, 0.35, 0, 0, 1], aR: [0.35, 0.92, 0.15, 0.35, 0, 0, 1] };
const SNAP = { spine: [-0.12, 0.05, 0], chest: [-0.25, 0.12, 0.06], neck: [-0.2, 0.1, 0], head: [-0.45, 0.35, 0.2],
  aL: [0.55, -0.5, 0.35, 1.0, 0, 1, 0.3], aR: [0.5, -0.6, 0.3, 0.8, 0, 1, 0.3], h: [0.3, 0, 0] };
const FALL_B = { hy: 0.72, body: [0, 0.62, -0.78, 0, 0.78, 0.62], spine: [-0.05, 0, 0], chest: [-0.1, 0, 0], head: [0.35, 0, 0],
  aRoot: true, lRoot: true, aL: [0.85, 0.35, 0.25, 0.5, 0, 1, 0], aR: [0.8, 0.5, 0.1, 0.35, 0, 1, 0],
  lL: [0.12, -0.45, 0.85, 0.45, 0, 1, 0.4], lR: [0.1, -0.25, 0.95, 0.15, 0, 1, 0.4], f: [0.4, 0, 0] };
const LAND_B = { hy: 0.15, body: [0, 0.02, -1, 0, 1, 0.02], spine: [0.05, 0, 0], chest: [0.08, 0, 0], neck: [0.25, 0, 0], head: [0.2, 0.1, 0],
  aRoot: true, lRoot: true, aL: [1, 0.02, -0.35, 0.3, 0, 1, 0], aR: [1, 0.05, -0.2, 0.25, 0, 1, 0],
  lL: [0.22, 0.18, 1, 0.4, 0, 1, 0], lR: [0.12, 0.28, 1, 0.55, 0, 1, 0], f: [0.5, 0, 0] };
const HURT_UP = ['@lieUp', { aR: [0.25, -0.6, 0.6, 1.9, -1, 0.3, 0], lR: [0.14, -0.7, 0.75, 1.6, 0, 0, 1], head: [0.15, -0.35, 0] }];
const BENT = { y: -0.14, spine: [0.85, 0, 0], chest: [0.4, 0, 0], neck: [0.0, 0, 0], head: [-0.2, 0, 0],
  aL: [0.3, -0.6, 0.6, 0.7, 0, 1, 0], aR: [0.25, -0.7, 0.5, 0.9, 0, 1, 0], lL: [0.18, -1, 0.15, 0.35], lR: [0.16, -1, -0.15, 0.4] };
const KNEEL = { hy: 0.6, body: [0, 1, 0.12, 0, -0.12, 1], chest: [0.12, 0, 0], head: [-0.15, 0, 0], lRoot: true,
  lL: [0.16, -0.08, 1, 1.6, 0, 1, 0], lR: [0.12, -1, -0.12, 1.62, 0, 0, 1], fR: [0.9, 0, 0], a: [0.3, -0.8, 0.45, 0.9, 0, 1, 0.3] };
// laughing: belly bounce, head thrown back, one hand on the belly
const LAUGH_A = { y: -0.06, spine: [-0.12, 0.1, 0], chest: [-0.15, 0.1, 0], head: [-0.45, 0, 0.1], aL: [0.25, -0.55, 0.6, 2.0, -1, 0.3, 0] };
const LAUGH_B = { y: -0.1, spine: [0.22, 0.1, 0], chest: [0.12, 0.1, 0], head: [0.05, 0, -0.05], aL: [0.25, -0.6, 0.6, 2.1, -1, 0.3, 0] };
const POINT_R = { aR: [0.15, -0.35, 1, 0.08, 0, 1, 0], hR: [0, 0, -0.4] };
// headlock shape (victim bent beside the attacker's right hip, head trapped under the right arm)
const HL_A = { y: -0.12, hips: [0.08, 0.35, 0], spine: [0.2, 0.1, -0.12], chest: [0.12, 0.1, -0.1], head: [-0.1, -0.4, 0],
  aR: [0.15, -0.4, 0.85, 1.7, -1, 0.2, 0], aL: [0.5, -0.35, 0.6, 1.9, -1, 0.5, 0], lL: [0.3, -1, 0.2, 0.4], lR: [0.32, -1, -0.15, 0.4] };
const HL_GRIP = { j: 'head', o: [-0.08, 0.05, 0.0], w: 0.9 };
const HL_V = [BENT, { head: [-0.1, 0.2, 0.2], aL: [0.25, -0.4, 0.8, 1.1, -1, 0.3, 0], aR: [0.45, -0.5, 0.5, 0.8] }];
const HL_VROOT = [R(0, 0, 0.95, PI), R(0.5, -0.62, 0.32, PI * 0.5 + 0.25)];
// lariat with the right arm, the body passing on the victim's left (root offset +X)
const LARIAT_R = [ST, { y: -0.1, hips: [0.05, -0.55, 0], spine: [0.15, -0.3, 0], chest: [0.05, -0.4, 0], head: [-0.2, 0.3, 0], aR: [0.95, 0.12, 0.25, 0.06, 0, 1, 0], hR: [0, 0, -0.3] }];
const LARIAT_L = [ST, { y: -0.1, hips: [0.05, 0.55, 0], spine: [0.15, 0.3, 0], chest: [0.05, 0.4, 0], head: [-0.2, -0.3, 0], aL: [0.95, 0.12, 0.25, 0.06, 0, 1, 0], hL: [0, 0, -0.3] }];
// the victim clotheslined: legs fly up, body rotates about the neck, lands flat
const LARIATED = [
  { hy: 1.05, body: [0, 0.75, -0.65, 0, 0.65, 0.75], head: [-0.4, 0, 0], neck: [-0.3, 0, 0], aRoot: true, lRoot: true,
    aL: [0.85, 0.45, 0.25, 0.4, 0, 1, 0], aR: [0.9, 0.3, 0.2, 0.5, 0, 1, 0], lL: [0.1, -0.5, 0.85, 0.2, 0, 1, 0], lR: [0.08, -0.35, 0.95, 0.1, 0, 1, 0], f: [0.5, 0, 0] },
  { hy: 0.95, body: [0, -0.05, -1, 0, 1, -0.05], head: [0.1, 0, 0], aRoot: true, lRoot: true,
    aL: [0.95, 0.3, -0.1, 0.4, 0, 1, 0], aR: [0.95, 0.2, 0.1, 0.4, 0, 1, 0], lL: [0.1, 0.25, 0.95, 0.2, 0, 1, 0], lR: [0.05, 0.4, 0.9, 0.1, 0, 1, 0] },
];

export const SPECIALS = {
  /* ============================================================== QB "Blindside" */
  tripPoint: { // leg sweep, the victim's feet fly out, then point-and-laugh and a football spike
    dur: 4.4, energy: 0.8, tags: ['special', 'knockdown'], who: ['qb'], weight: 1.2,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.28, [ST, { y: -0.2, hips: [0.1, 0.45, 0], spine: [0.25, 0.25, 0], chest: [0.1, 0.2, 0], head: [-0.2, -0.3, 0], aL: [0.6, -0.4, 0.4, 1.0], lR: [0.3, -0.85, -0.45, 0.6, 0.2, 0, 1] }], 'io', { lw: 0.6 }),
          // the sweep: right leg scythes low across the front
          K(0.48, [ST, { y: -0.36, hips: [0.2, -0.45, 0], spine: [0.3, -0.25, 0.1], chest: [0.1, -0.2, 0], head: [-0.3, 0.2, 0], aL: [0.7, -0.6, 0.2, 0.5], aR: [0.7, -0.3, -0.3, 0.6],
            lL: [0.35, -1, 0.15, 0.9], lR: [-0.25, -0.55, 0.85, 0.1, 0.2, 1, 0.2], fR: [-0.3, 0, 0.4] }], 'snap', { lw: 0.3 }),
          K(0.85, ST, 'io'),
          // point & laugh
          K(1.15, [ST, POINT_R, LAUGH_A], 'snap', { lw: 1 }),
          K(1.4, [ST, POINT_R, LAUGH_B], 'io', { lw: 1 }),
          K(1.65, [ST, POINT_R, LAUGH_A], 'io', { lw: 1 }),
          K(1.9, [ST, POINT_R, LAUGH_B], 'io', { lw: 1 }),
          K(2.15, [ST, POINT_R, LAUGH_A], 'io', { lw: 1 }),
          // the ball appears, cock the arm, SPIKE
          K(2.75, [ST, { y: -0.02, hips: [0, -0.3, 0], spine: [-0.15, -0.2, 0], chest: [-0.2, -0.2, 0], head: [-0.25, 0.1, 0], aR: [0.45, 0.85, -0.2, 1.4, 0, 0, 1], hR: [-0.4, 0, 0],
            aL: [0.6, 0.3, 0.7, 0.3, 0, 1, 0] }], 'io', { lw: 0.5 }),
          K(3.0, [ST, { y: -0.24, hips: [0.2, 0.3, 0], spine: [0.55, 0.3, 0], chest: [0.25, 0.3, 0], head: [0.2, 0, 0], aR: [0.15, -0.6, 0.75, 0.1, 0, 1, 0], hR: [0.8, 0, 0],
            aL: [0.7, -0.4, -0.2, 0.4, 0, 1, 0] }], 'snap', { lw: 0 }),
          K(3.6, [ST, ARMS_UP, { y: -0.02, spine: [-0.15, 0, 0], chest: [-0.15, 0, 0], head: [-0.4, 0, 0] }], 'back', { lw: 0 }),
          K(4.4, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.48, 0.1, 0.12, -0.2), R(1.0, 0, 0.05, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.45, ST),
          // feet swept out from under: legs fly forward, body drops straight back
          K(0.58, [FALL_B, { hy: 0.85, body: [0, 0.72, -0.7, 0, 0.7, 0.72], lL: [0.1, -0.05, 1, 0.1, 0, 1, 0], lR: [0.05, 0.1, 1, 0.1, 0, 1, 0], head: [-0.3, 0, 0] }], 'snap', { lk: 0, lw: 0 }),
          K(0.82, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(1.0, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(1.35, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0.95, PI), R(0.45, 0, 0.95, PI), R(0.82, 0, 1.3, PI, 'out')],
      },
    },
    hits: [{ t: 0.5, kind: 'hit', s: 0.4, at: 'V.footL', ex: ['V', 'hurt'] }, { t: 0.82, kind: 'slam', s: 0.6, at: 'V.mat' }, { t: 3.02, kind: 'hit', s: 0.2, at: 'A.handR.mat' }],
    ev: [[0.2, 'A', 'expr', 'smug'], [1.0, 'A', 'expr', 'laugh'], [2.5, 'A', 'prop', 'football', true], [3.05, 'A', 'prop', 'football', false], [3.2, 'A', 'expr', 'shout']],
    end: { A: 'loco', V: 'up' },
  },

  atomicWedgie: { // from behind: grab the waistband and HOIST — tiptoes, kicking, then the walk of shame
    dur: 4.2, energy: 0.75, tags: ['special'], who: ['qb'], weight: 1.1,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.4, [ST, { y: -0.12, spine: [0.3, 0, 0], chest: [0.1, 0, 0], head: [-0.1, 0, 0], a: [0.12, -0.55, 0.8, 0.8, 0, 1, 0] }], 'io',
            { lw: 0.5, hL: { j: 'hips', o: [0.07, 0.07, -0.15], w: 0.95 }, hR: { j: 'hips', o: [-0.07, 0.07, -0.15], w: 0.95 } }),
          ...[0, 1, 2, 3].flatMap((i) => [
            K(0.8 + i * 0.42, [ST, { y: 0.0, spine: [-0.22, 0, 0], chest: [-0.15, 0, 0], head: [-0.25, 0, 0], a: [0.15, 0.05, 0.9, 1.7, 0, 1, 0] }], i ? 'io' : 'snap',
              { lw: 0.6, hL: { j: 'hips', o: [0.06, 0.07, -0.15], w: 0.95 }, hR: { j: 'hips', o: [-0.06, 0.07, -0.15], w: 0.95 } }),
            K(1.0 + i * 0.42, [ST, { y: -0.05, spine: [-0.15, 0, 0], chest: [-0.1, 0, 0], head: [-0.4, 0, 0.1], a: [0.15, -0.1, 0.9, 1.6, 0, 1, 0] }], 'io',
              { lw: 0.6, hL: { j: 'hips', o: [0.06, 0.07, -0.15], w: 0.95 }, hR: { j: 'hips', o: [-0.06, 0.07, -0.15], w: 0.95 } }),
          ]),
          K(2.75, [ST, ARMS_UP, { y: 0.0, spine: [-0.15, 0, 0], head: [-0.4, 0, 0] }], 'snap', { lw: 0.4 }),
          K(3.2, [ST, POINT_R, LAUGH_A], 'io', { lw: 1 }),
          K(3.5, [ST, POINT_R, LAUGH_B], 'io', { lw: 1 }),
          K(3.8, [ST, POINT_R, LAUGH_A], 'io', { lw: 1 }),
          K(4.2, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.4, 0, 0.12), R(2.7, 0, 0.12), R(3.2, 0, 0.0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.4, [ST, { head: [-0.1, -0.6, 0] }], 'io', { lw: 0 }), // glance back over the shoulder
          // hoisted onto (and off) the tiptoes: back arched, arms flailing, legs kicking
          ...[0, 1, 2, 3].flatMap((i) => [
            K(0.8 + i * 0.42, { y: 0.2, spine: [-0.25, 0, 0.05], chest: [-0.15, 0, 0], head: [-0.55, 0, 0], sh: [0.0, 0.3],
              aL: [0.75, 0.55, 0.3, 0.7, 0, 1, 0], aR: [0.8, 0.35, 0.1, 0.9, 0, 1, 0],
              lL: [0.15, -0.85, 0.5, 1.4], lR: [0.1, -1, -0.15, 0.25], f: [1.1, 0, 0] }, i ? 'io' : 'snap', { lk: 0, lw: 0 }),
            K(1.0 + i * 0.42, { y: 0.15, spine: [-0.2, 0, -0.05], chest: [-0.12, 0, 0], head: [-0.4, 0, 0.1], sh: [0.0, 0.3],
              aL: [0.8, 0.3, 0.1, 0.9, 0, 1, 0], aR: [0.75, 0.6, 0.3, 0.6, 0, 1, 0],
              lL: [0.1, -1, -0.15, 0.25], lR: [0.15, -0.85, 0.5, 1.4], f: [1.1, 0, 0] }, 'io', { lk: 0, lw: 0 }),
          ]),
          // dropped: knock-kneed landing, both hands to the seat of the trousers
          K(2.85, { y: -0.18, spine: [0.35, 0, 0], chest: [0.1, 0, 0], head: [-0.3, 0, 0], a: [0.35, -0.8, -0.4, 1.0, 0, 0, -1],
            lL: [0.0, -1, 0.15, 0.6, -0.4, 0, 1], lR: [0.0, -1, 0.0, 0.6, -0.4, 0, 1] }, 'in',
          { lk: 1, lw: 0, hL: { who: 'self', j: 'hips', o: [0.08, -0.06, -0.16], w: 0.9 }, hR: { who: 'self', j: 'hips', o: [-0.08, -0.06, -0.16], w: 0.9 } }),
          // waddle away
          K(3.4, { y: -0.12, hips: [0, 0.15, 0.08], spine: [0.3, -0.1, 0], head: [-0.2, 0, 0], a: [0.35, -0.8, -0.4, 1.0, 0, 0, -1], l: [0.0, -1, 0.1, 0.4, -0.4, 0, 1] }, 'io',
            { lk: 1, lw: 0, hL: { who: 'self', j: 'hips', o: [0.08, -0.06, -0.16], w: 0.9 }, hR: { who: 'self', j: 'hips', o: [-0.08, -0.06, -0.16], w: 0.9 } }),
          K(3.8, { y: -0.12, hips: [0, -0.15, -0.08], spine: [0.3, 0.1, 0], head: [-0.2, 0, 0], a: [0.35, -0.8, -0.4, 1.0, 0, 0, -1], l: [0.0, -1, 0.1, 0.4, -0.4, 0, 1] }, 'io',
            { lk: 1, lw: 0, hL: { who: 'self', j: 'hips', o: [0.08, -0.06, -0.16], w: 0.9 }, hR: { who: 'self', j: 'hips', o: [-0.08, -0.06, -0.16], w: 0.9 } }),
          K(4.2, ST, 'io', { lw: 0.5 }),
        ],
        // the victim has its BACK to the attacker (same yaw)
        root: [R(0, 0, 0.56, 0), R(2.7, 0, 0.56, 0), R(4.0, 0, 1.3, 0.3)],
      },
    },
    hits: [{ t: 0.82, kind: 'hit', s: 0.35, at: 'V.hips', ex: ['V', 'shout'] }],
    ev: [[0.3, 'A', 'expr', 'smug'], [0.9, 'A', 'expr', 'laugh'], [2.85, 'V', 'expr', 'hurt'], [3.1, 'A', 'expr', 'laugh']],
    end: { A: 'loco', V: 'loco' },
  },

  /* ============================================================== Tank */
  noogieLock: { // side headlock + knuckle grind on the scalp
    dur: 3.8, energy: 0.6, tags: ['special', 'grapple'], who: ['jock'], weight: 1.2,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.5, HL_A, 'io', { lw: 0, hR: HL_GRIP }),
          ...[0, 1, 2, 3, 4, 5].map((i) => K(0.8 + i * 0.3, [HL_A, { aL: [0.2, -0.05, 0.7, 2.1, -1, 0.2, 0], chest: [0.15, 0.05 + (i % 2) * 0.12, -0.1], head: [0.1, -0.2, 0] }], 'io',
            { lw: 0, hR: HL_GRIP, hL: { j: 'head', o: [i % 2 ? 0.04 : -0.04, 0.16, i % 2 ? -0.03 : 0.04], w: 0.95 } })),
          K(2.85, [HL_A, { aL: [0.45, 0.6, 0.4, 1.6], head: [-0.4, -0.2, 0] }], 'io', { lw: 0, hR: HL_GRIP }), // look at me, ma
          K(3.15, { y: -0.14, hips: [0, 0.1, 0], spine: [0.2, 0, 0], aR: [0.1, -0.2, 1, 0.3, 0, 1, 0], aL: [0.3, -0.5, 0.6, 1.4] }, 'snap', { lw: 0.5 }),
          K(3.8, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.5, 0.05, 0.1, -0.25), R(2.95, 0.05, 0.1, -0.25), R(3.6, 0, 0, 0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.5, HL_V, 'io', { lw: 0, hL: { j: 'hips', o: [0.0, 0.05, 0.16], w: 0.7 } }),
          ...[0, 1, 2, 3, 4, 5].map((i) => K(0.8 + i * 0.3, [HL_V, { aR: [0.6, 0.1 + (i % 2) * 0.4, 0.3, 0.6], lL: [0.18, -1, 0.15 + (i % 2) * 0.2, 0.4], head: [-0.1, 0.2 + (i % 2) * 0.1, 0.2] }], 'io',
            { lw: 0, hL: { j: 'hips', o: [0.0, 0.05, 0.16], w: 0.7 } })),
          K(3.22, [ST, SNAP, { spine: [0.1, 0, 0] }], 'snap', { lw: 0 }),
          K(3.8, ST, 'io', { lw: 0.5 }),
        ],
        root: [...HL_VROOT, R(2.95, -0.62, 0.32, PI * 0.5 + 0.25), R(3.6, -0.95, 1.2, PI * 0.75, 'out')],
      },
    },
    hits: [{ t: 0.8, kind: 'hit', s: 0.25, at: 'V.head', ex: ['V', 'hurt'] }, { t: 3.15, kind: 'hit', s: 0.25, at: 'V.chest' }],
    ev: [[0.5, 'A', 'expr', 'laugh'], [2.8, 'A', 'expr', 'shout'], [3.4, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  wetWillie: { // lick the finger... into the ear. The victim's whole body shudders.
    dur: 3.8, energy: 0.55, tags: ['special'], who: ['jock'], weight: 1.0,
    roles: {
      A: {
        keys: [
          K(0, ST),
          // grab the shoulder, lick the finger (hand to own mouth)
          K(0.45, [ST, { y: -0.06, head: [0.1, 0.2, 0.1], aR: [0.2, -0.1, 0.95, 0.6, 0, 1, 0], aL: [0.1, -0.3, 0.6, 2.4, -1, 0.5, 0.2], hL: [0.3, 0, 0.3] }], 'io',
            { lw: 0.3, hR: { j: 'chest', o: [0.16, 0.2, 0.06], w: 0.9 }, hL: { who: 'self', j: 'head', o: [0, 0.03, 0.13], w: 0.95 } }),
          K(0.85, [ST, { y: -0.06, head: [-0.15, 0.2, -0.1], aR: [0.2, -0.1, 0.95, 0.6, 0, 1, 0], aL: [0.1, -0.3, 0.6, 2.4, -1, 0.5, 0.2], hL: [0.2, 0, 0.2] }], 'io',
            { lw: 0.3, hR: { j: 'chest', o: [0.16, 0.2, 0.06], w: 0.9 }, hL: { who: 'self', j: 'head', o: [0, 0.04, 0.14], w: 0.95 } }),
          // ...into the ear, with a twist
          K(1.25, [ST, { y: -0.08, spine: [0.15, -0.15, 0], head: [0, 0.1, 0], aR: [0.2, -0.1, 0.95, 0.6, 0, 1, 0], aL: [0.3, 0.15, 0.9, 0.9, -1, 0, 0], hL: [0, 0, 1.2] }], 'snap',
            { lw: 0.6, hR: { j: 'chest', o: [0.16, 0.2, 0.06], w: 0.9 }, hL: { j: 'head', o: [-0.085, 0.07, 0.0], w: 1 } }),
          K(1.6, [ST, { y: -0.08, spine: [0.15, -0.15, 0], head: [0, 0.1, 0], aR: [0.2, -0.1, 0.95, 0.6, 0, 1, 0], aL: [0.3, 0.15, 0.9, 0.9, -1, 0, 0], hL: [0, 0, -0.6] }], 'io',
            { lw: 0.6, hR: { j: 'chest', o: [0.16, 0.2, 0.06], w: 0.9 }, hL: { j: 'head', o: [-0.085, 0.07, 0.0], w: 1 } }),
          K(1.9, [ST, { y: -0.08, spine: [0.15, -0.15, 0], head: [0, 0.1, 0], aR: [0.2, -0.1, 0.95, 0.6, 0, 1, 0], aL: [0.3, 0.15, 0.9, 0.9, -1, 0, 0], hL: [0, 0, 1.0] }], 'io',
            { lw: 0.6, hR: { j: 'chest', o: [0.16, 0.2, 0.06], w: 0.9 }, hL: { j: 'head', o: [-0.085, 0.07, 0.0], w: 1 } }),
          K(2.3, [ST, LAUGH_A, { aL: [0.3, -0.6, 0.6, 2.0, -1, 0.3, 0] }], 'io', { lw: 1 }),
          K(2.6, [ST, LAUGH_B], 'io', { lw: 1 }),
          K(2.9, [ST, LAUGH_A], 'io', { lw: 1 }),
          K(3.8, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.45, 0, 0.12), R(2.1, 0, 0.12), R(3.4, 0, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.5, [ST, { head: [0, -0.2, 0] }], 'io', { lw: 0.5 }), K(1.15, [ST, { head: [0, -0.15, 0] }], 'io', { lw: 0.5 }),
          // the shudder: shoulders to the ears, head tilted away, knees knocking, hands flapping
          ...[0, 1, 2, 3].map((i) => K(1.3 + i * 0.2, { y: -0.12 - (i % 2) * 0.05, spine: [0.1, 0, i % 2 ? 0.12 : -0.05], chest: [-0.1, 0, i % 2 ? 0.1 : 0], head: [-0.2, 0.3, 0.5 + (i % 2) * 0.15], sh: [0.1, 0.35],
            aL: [0.7, -0.2 + (i % 2) * 0.4, 0.3, 1.6, 0, 1, 0], aR: [0.7, 0.2 - (i % 2) * 0.4, 0.3, 1.6, 0, 1, 0], h: [-0.8, 0, 0],
            lL: [0.0, -1, 0.1, 0.5, -0.5, 0, 1], lR: [0.0, -1, 0.1, 0.5, -0.5, 0, 1] }, i ? 'io' : 'snap', { lw: 0 })),
          // jump away rubbing the ear
          K(2.3, [ST, { y: -0.04, head: [0.1, 0.2, 0.5], spine: [0.1, 0, 0.15], aR: [0.2, -0.1, 0.5, 2.5, -1, 0.5, 0.2] }], 'out',
            { lw: 0, hR: { who: 'self', j: 'head', o: [-0.09, 0.07, 0], w: 0.9 } }),
          K(3.1, [ST, { head: [0.05, 0.1, 0.4], aR: [0.2, -0.1, 0.5, 2.5, -1, 0.5, 0.2] }], 'io', { lw: 0.3, hR: { who: 'self', j: 'head', o: [-0.09, 0.07, 0.02], w: 0.9 } }),
          K(3.8, ST, 'io', { lw: 0.8 }),
        ],
        root: [R(0, 0, 0.78, PI), R(2.1, 0, 0.78, PI), R(2.4, 0.15, 1.35, PI - 0.2, 'out'), R(3.6, 0.1, 1.45, PI - 0.1)],
      },
    },
    hits: [{ t: 1.25, kind: 'hit', s: 0.15, at: 'V.head', ex: ['V', 'hurt'] }],
    ev: [[0.4, 'A', 'expr', 'smug'], [0.9, 'A', 'expr', 'laugh'], [1.3, 'V', 'expr', 'shout'], [2.2, 'A', 'expr', 'laugh']],
    end: { A: 'loco', V: 'loco' },
  },

  lockerSlam: { // collar + belt, ram him into an imaginary locker, cram him in, slam the door... then a gorilla-press slam
    dur: 5.0, energy: 1, tags: ['special', 'knockdown', 'big'], who: ['jock'], weight: 1.0,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.4, [ST, { y: -0.12, spine: [0.25, 0, 0], a: [0.1, -0.3, 0.95, 1.0, 0, 1, 0] }], 'io',
            { lw: 0.4, hR: { j: 'chest', o: [-0.03, 0.17, 0.12], w: 0.95 }, hL: { j: 'hips', o: [0.03, 0.03, 0.15], w: 0.95 } }),
          K(1.0, [ST, { y: -0.06, spine: [0.2, 0, 0], chest: [-0.05, 0, 0], head: [-0.2, 0, 0], a: [0.1, 0.05, 0.95, 0.7, 0, 1, 0], lL: [0.25, -1, 0.4, 0.3], lR: [0.22, -1, -0.45, 0.25] }], 'io',
            { lw: 0.4, hR: { j: 'chest', o: [-0.03, 0.17, 0.12], w: 0.95 }, hL: { j: 'hips', o: [0.03, 0.03, 0.15], w: 0.95 } }),
          // cram him in: lean over and press down on head and shoulder
          K(1.6, [ST, { y: -0.22, spine: [0.6, 0, 0], chest: [0.2, 0, 0], head: [-0.2, 0, 0], a: [0.12, -0.5, 0.85, 0.5, 0, 1, 0] }], 'io',
            { lw: 0.3, hR: { j: 'head', o: [0, 0.16, 0.02], w: 0.9 }, hL: { j: 'chest', o: [0.12, 0.2, 0.05], w: 0.9 } }),
          // slam the locker door: right arm swings across
          K(1.85, [ST, { y: -0.08, hips: [0, 0.4, 0], chest: [0, 0.3, 0], aR: [0.95, 0.15, -0.2, 0.3, 0, 1, 0] }], 'io', { lw: 0.5 }),
          K(2.05, [ST, { y: -0.12, hips: [0, -0.3, 0], chest: [0.1, -0.35, 0], aR: [-0.3, 0.12, 0.95, 0.2, 0, 1, 0], hR: [0, 0, -1.4] }], 'snap', { lw: 0.5 }),
          // dust off the hands
          K(2.35, [ST, { y: -0.04, a: [0.05, -0.3, 0.8, 1.5, -1, 0.3, 0] }], 'io', { lw: 0.8 }),
          // grab him for the press
          K(2.75, { y: -0.36, hips: [0.3, 0, 0], spine: [0.5, 0, 0], chest: [0.2, 0, 0], head: [-0.4, 0, 0], a: [0.2, -0.6, 0.75, 0.5, 0, 1, 0],
            lL: [0.4, -1, 0.3, 0.95], lR: [0.38, -1, -0.12, 0.95] }, 'io',
          { lw: 0.2, hR: { j: 'chest', o: [0, 0.1, 0.1], w: 0.9 }, hL: { j: 'hips', o: [0, 0.0, 0.14], w: 0.9 } }),
          // gorilla press overhead
          K(3.3, [ARMS_UP, { y: -0.05, spine: [-0.12, 0, 0], chest: [-0.12, 0, 0], head: [-0.45, 0, 0], lL: [0.38, -1, 0.12, 0.25], lR: [0.36, -1, -0.12, 0.25] }], 'io3',
            { lw: 0, hR: { j: 'chest', o: [0, 0.1, 0.12], w: 0.9 }, hL: { j: 'hips', o: [0, 0.0, 0.14], w: 0.9 } }),
          K(3.7, [ARMS_UP, { y: -0.08, spine: [-0.14, 0, 0], chest: [-0.12, 0, 0], head: [-0.45, 0, 0], lL: [0.38, -1, 0.12, 0.3], lR: [0.36, -1, -0.12, 0.3] }], 'io',
            { lw: 0, hR: { j: 'chest', o: [0, 0.1, 0.12], w: 0.9 }, hL: { j: 'hips', o: [0, 0.0, 0.14], w: 0.9 } }),
          // and DOWN
          K(4.0, [ST, { y: -0.2, spine: [0.45, 0, 0], chest: [0.15, 0, 0], head: [0.1, 0, 0], a: [0.2, -0.5, 0.8, 0.3, 0, 1, 0] }], 'in', { lw: 0 }),
          K(5.0, [ST, ARMS_UP, { y: -0.08, spine: [-0.1, 0, 0], head: [-0.4, 0, 0], a: [1, 0.15, -0.05, 2.1, 0, 1, 0.1] }], 'io', { lw: 0.3 }),
        ],
        root: [R(0, 0, 0), R(0.4, 0, 0.15), R(1.0, 0, 0.55), R(2.4, 0, 0.55), R(2.75, 0, 0.62)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.4, [ST, { head: [-0.2, 0, 0], a: [0.2, -0.3, 0.9, 1.4, -1, 0.3, 0] }], 'io', { lw: 0.5 }),
          // lifted and rammed back: toes off the mat, back against the "locker"
          K(1.0, { y: 0.16, spine: [-0.2, 0, 0], chest: [-0.15, 0, 0], head: [-0.55, 0.1, 0], aL: [0.75, 0.0, 0.3, 0.5], aR: [0.75, 0.1, 0.2, 0.6],
            l: [0.08, -1, 0.15, 0.25], f: [0.9, 0, 0] }, 'io', { lk: 0, lw: 0 }),
          // crammed in: squashed into a crouch, arms tucked
          K(1.6, { y: -0.5, spine: [0.5, 0, 0], chest: [0.35, 0, 0], head: [0.2, 0, 0], sh: [0.3, 0.2], a: [0.25, -0.6, 0.7, 2.2, -1, 0.4, 0],
            lL: [0.2, -0.45, 0.85, 2.1, 0.2, 0, 1], lR: [0.15, -0.5, 0.8, 2.0, 0.2, 0, 1] }, 'io', { lw: 0 }),
          K(2.05, { y: -0.52, spine: [0.55, 0, 0], chest: [0.38, 0, 0], head: [0.35, 0, 0], sh: [0.35, 0.25], a: [0.25, -0.6, 0.7, 2.3, -1, 0.4, 0],
            lL: [0.2, -0.45, 0.85, 2.1, 0.2, 0, 1], lR: [0.15, -0.5, 0.8, 2.0, 0.2, 0, 1] }, 'snap', { lw: 0 }),
          K(2.6, { y: -0.4, spine: [0.45, 0, 0], chest: [0.3, 0, 0], head: [-0.2, 0, 0], a: [0.3, -0.6, 0.6, 1.4, -1, 0.4, 0],
            lL: [0.2, -0.6, 0.75, 1.7, 0.2, 0, 1], lR: [0.15, -0.6, 0.75, 1.7, 0.2, 0, 1] }, 'io', { lw: 0.3 }),
          // hoisted overhead face-down (authored as the standard face-down pose turned so the head points to the attacker's left)
          K(3.3, ['@lieDown', { turn: -PI / 2, hy: 2.18, neck: [-0.3, 0, 0], head: [-0.4, 0, 0], aL: [0.6, -0.6, 0.4, 0.5, 0, 1, 0], aR: [0.7, -0.7, 0.2, 0.4, 0, 1, 0], lL: [0.15, -1, -0.2, 0.4], lR: [0.2, -1, -0.15, 0.8] }], 'io3', { lk: 0, lw: 0 }),
          K(3.7, ['@lieDown', { turn: -PI / 2, hy: 2.2, neck: [-0.3, 0, 0], head: [-0.4, 0, 0], aL: [0.7, -0.6, 0.2, 0.6, 0, 1, 0], aR: [0.6, -0.6, 0.4, 0.4, 0, 1, 0], lL: [0.2, -1, -0.15, 0.8], lR: [0.15, -1, -0.2, 0.4] }], 'io', { lk: 0, lw: 0 }),
          K(4.0, ['@lieDown', { turn: -PI / 2, hy: 0.14 }], 'in', { lk: 0, lw: 0, gw: 1 }),
          K(4.15, ['@lieDown', { turn: -PI / 2, hy: 0.2, neck: [-0.4, 0, 0], lL: [0.15, -1, 0.1, 0.6], lR: [0.2, -1, 0.1, 1.0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(4.5, ['@lieDown', { turn: -PI / 2 }], 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0.8, PI), R(0.4, 0, 0.75, PI), R(1.0, 0, 1.15, PI), R(2.4, 0, 1.15, PI), R(2.75, 0, 1.1, PI), R(3.3, 0.0, 0.72, PI), R(3.7, 0.0, 0.72, PI), R(4.0, 0.0, 1.25, PI, 'in')],
      },
    },
    endTurn: { V: -PI / 2 },
    hits: [{ t: 1.0, kind: 'hit', s: 0.55, at: 'V.chest', fl: ['V', 1, 0, 0.8], ex: ['V', 'hurt'] }, { t: 2.05, kind: 'hit', s: 0.5, at: 'A.handR' }, { t: 4.0, kind: 'slam', s: 1, at: 'V.mat' }],
    ev: [[0.4, 'A', 'expr', 'shout'], [1.5, 'A', 'expr', 'laugh'], [2.3, 'A', 'expr', 'smug'], [2.8, 'A', 'expr', 'shout'], [2.8, 'V', 'expr', 'shout'], [4.4, 'A', 'expr', 'shout']],
    end: { A: 'loco', V: 'down' },
  },

  /* ============================================================== bosozoku "Yoroshiku" */
  peroxideHeadbutt: { // grab the shoulders, rear back, CLONK — then check the hair is still perfect
    dur: 3.8, energy: 0.85, tags: ['special', 'knockdown'], who: ['bosozoku'], weight: 1.2,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.35, [ST, { y: -0.06, spine: [0.15, 0, 0], a: [0.25, -0.1, 0.95, 0.5, 0, 1, 0] }], 'io',
            { lw: 0.8, hL: { j: 'upperArmR', o: [0, -0.03, 0], w: 0.9 }, hR: { j: 'upperArmL', o: [0, -0.03, 0], w: 0.9 } }),
          K(0.72, [ST, { y: -0.02, spine: [-0.32, 0, 0], chest: [-0.2, 0, 0], neck: [-0.2, 0, 0], head: [-0.4, 0, 0], a: [0.25, -0.05, 0.95, 0.35, 0, 1, 0] }], 'io',
            { lw: 0, hL: { j: 'upperArmR', o: [0, -0.03, 0], w: 0.9 }, hR: { j: 'upperArmL', o: [0, -0.03, 0], w: 0.9 } }),
          K(0.86, [ST, { y: -0.12, spine: [0.5, 0, 0], chest: [0.25, 0, 0], neck: [0.2, 0, 0], head: [0.35, 0, 0], a: [0.25, -0.25, 0.95, 0.7, 0, 1, 0] }], 'snap',
            { lw: 0, hL: { j: 'upperArmR', o: [0, -0.03, 0], w: 0.7 }, hR: { j: 'upperArmL', o: [0, -0.03, 0], w: 0.7 } }),
          // ...ow. Wobble back, hand to the forehead
          K(1.3, [ST, { y: -0.08, spine: [-0.1, 0, 0.12], head: [-0.2, 0.2, 0.2], aR: [0.15, -0.2, 0.7, 2.5, -1, 0.5, 0.2], aL: [0.2, -0.96, 0.1, 0.35, 0, 0, -1] }], 'out',
            { lw: 0, hR: { who: 'self', j: 'head', o: [0, 0.12, 0.13], w: 0.95 } }),
          K(1.7, [ST, { y: -0.06, spine: [-0.05, 0, -0.1], head: [-0.1, -0.2, -0.15], aR: [0.15, -0.2, 0.7, 2.5, -1, 0.5, 0.2], aL: [0.2, -0.96, 0.1, 0.35, 0, 0, -1] }], 'io',
            { lw: 0, hR: { who: 'self', j: 'head', o: [0, 0.12, 0.13], w: 0.95 } }),
          // comb the bleached hair back: front to crown
          K(2.15, [ST, { y: -0.02, spine: [-0.05, 0, 0], head: [-0.25, 0, 0], aR: [0.4, 0.4, 0.5, 2.2, -1, 0, 0], h: [0, 0, 0], aL: [0.2, -0.96, 0.1, 0.35, 0, 0, -1] }], 'io',
            { lw: 0.3, hR: { who: 'self', j: 'head', o: [-0.02, 0.2, 0.1], w: 0.9 } }),
          K(2.55, [ST, { y: -0.02, spine: [-0.08, 0, 0], head: [-0.35, 0, 0], aR: [0.5, 0.6, 0.1, 2.1, -1, 0, 0], aL: [0.2, -0.96, 0.1, 0.35, 0, 0, -1] }], 'io',
            { lw: 0.3, hR: { who: 'self', j: 'head', o: [-0.03, 0.22, -0.08], w: 0.9 } }),
          K(3.0, [ST, { y: -0.04, head: [-0.3, 0, 0], aR: [0.2, -0.2, 0.7, 1.6, -1, 0.3, 0] }], 'io', { lw: 0.8 }),
          K(3.8, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(0.35, 0, 0.1), R(0.86, 0, 0.18, 0, 'snap'), R(1.4, 0, -0.15, 0.2, 'out'), R(2.2, 0, -0.1, 0)],
      },
      V: {
        keys: [
          K(0, ST), K(0.7, [ST, { head: [0.05, 0, 0] }], 'io', { lw: 0.8 }),
          K(0.9, [ST, SNAP, { head: [-0.7, 0, 0.1], chest: [-0.3, 0, 0] }], 'snap', { lw: 0, lk: 0.6 }),
          K(1.15, [FALL_B, { hy: 0.9, body: [0, 0.82, -0.57, 0, 0.57, 0.82] }], 'io', { lk: 0, lw: 0 }),
          K(1.4, { hy: 0.17, body: [0, 0.86, -0.5, 0, 0.5, 0.86], chest: [0.1, 0, 0], head: [0.45, 0, 0.2], aRoot: true, lRoot: true, // on the seat, dazed
            a: [0.32, -0.82, -0.42, 0.2, 0, 0, -1], lL: [0.16, -0.12, 1, 0.3, 0, 1, 0], lR: [0.1, -0.05, 1, 0.75, 0, 1, 0] }, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(1.9, { hy: 0.17, body: [0, 0.86, -0.5, 0, 0.5, 0.86], chest: [0.1, 0, 0.1], head: [0.4, 0.3, -0.25], aRoot: true, lRoot: true,
            a: [0.32, -0.82, -0.42, 0.2, 0, 0, -1], lL: [0.16, -0.12, 1, 0.3, 0, 1, 0], lR: [0.1, -0.05, 1, 0.75, 0, 1, 0] }, 'io', { lk: 0, lw: 0, gw: 1 }),
          K(2.4, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }), // ...and keels over
          K(3.0, HURT_UP, 'io', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 0.82, PI), R(0.86, 0, 0.82, PI), R(1.0, 0, 1.0, PI, 'out'), R(1.4, 0, 1.35, PI, 'out'), R(2.4, 0, 1.6, PI)],
      },
    },
    hits: [{ t: 0.86, kind: 'hit', s: 0.85, at: 'A.head', ex: ['V', 'hurt'] }, { t: 1.4, kind: 'slam', s: 0.45, at: 'V.mat' }],
    ev: [[0.3, 'A', 'expr', 'shout'], [1.1, 'A', 'expr', 'hurt'], [2.1, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  /* ============================================================== yakuza intern */
  bowSuckerPunch: { // a polite bow... the victim bows back... uppercut from the bow
    dur: 3.4, energy: 0.9, tags: ['special', 'knockdown'], who: ['yakuza'], weight: 1.3,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.35, ['@stand', { a: [0.06, -1, 0.05, 0.08] }], 'io', { lw: 1 }),
          K(0.8, ['@stand', { spine: [0.55, 0, 0], chest: [0.15, 0, 0], head: [-0.05, 0, 0], a: [0.04, -1, 0.15, 0.08] }], 'io', { lw: 0.2 }),
          K(1.3, ['@stand', { spine: [0.6, 0, 0], chest: [0.15, 0, 0], head: [-0.35, 0, 0], a: [0.04, -1, 0.15, 0.08], aR: [0.12, -1, 0.0, 0.5] }], 'io', { lw: 0.4 }), // peeks up
          K(1.48, [ST, { y: -0.18, spine: [0.45, -0.2, 0], chest: [0.15, -0.2, 0], head: [-0.4, 0, 0], aR: [0.25, -0.95, 0.15, 1.2, 0, 1, 0.4] }], 'in', { lw: 0.5 }),
          K(1.62, [ST, { y: 0.03, hips: [-0.05, 0.25, 0], spine: [-0.08, 0.3, -0.1], chest: [-0.05, 0.35, 0], head: [-0.25, 0, 0],
            aR: [0.06, 0.55, 0.85, 1.75, 0, 1, 0], hR: [0.3, 0, -0.4], lR: [0.18, -1, -0.15, 0.08, 0.2, 0, 1], fR: [0.5, 0, 0] }], 'snap',
          { hR: { j: 'head', o: [0, -0.02, 0.1], w: 0.9 } }),
          K(1.95, [ST, { y: 0.0, spine: [-0.05, 0.25, -0.05], chest: [0, 0.3, 0], aR: [0.15, 0.85, 0.35, 1.2, 0, 0, 1] }], 'out', { lw: 0.5 }),
          // straighten the collar
          K(2.5, [ST, { y: -0.02, head: [-0.1, 0, 0], a: [0.05, -0.3, 0.6, 2.4, -1, 0.5, 0] }], 'io',
            { hL: { who: 'self', j: 'chest', o: [0.06, 0.2, 0.12], w: 0.8 }, hR: { who: 'self', j: 'chest', o: [-0.06, 0.2, 0.12], w: 0.8 } }),
          K(3.4, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(1.3, 0, 0), R(1.62, 0, 0.18, 0.1, 'snap'), R(2.4, 0, 0.15, 0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.6, [ST, { head: [0.1, 0.15, 0.2] }], 'io', { lw: 0.8 }), // ...huh?
          K(1.2, ['@stand', { spine: [0.5, 0, 0], chest: [0.15, 0, 0], head: [0.05, 0, 0], a: [0.04, -1, 0.15, 0.08] }], 'io', { lw: 0 }), // bows back
          K(1.6, ['@stand', { spine: [0.55, 0, 0], chest: [0.15, 0, 0], head: [0.1, 0, 0], a: [0.04, -1, 0.15, 0.08] }], 'io', { lw: 0 }),
          K(1.72, [ST, SNAP, { y: 0.06, head: [-0.75, 0.1, 0.1], chest: [-0.35, 0, 0], aL: [0.7, -0.2, 0.3, 0.6], aR: [0.6, -0.15, 0.2, 0.5], f: [0.5, 0, 0] }], 'snap', { lw: 0, lk: 0.5 }),
          K(1.98, FALL_B, 'in', { lk: 0, lw: 0 }),
          K(2.18, LAND_B, 'in', { lk: 0, lw: 0, gw: 1 }),
          K(2.34, [LAND_B, { hy: 0.2, neck: [0.4, 0, 0] }], 'out', { lk: 0, lw: 0, gw: 0.5 }),
          K(2.7, HURT_UP, 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        root: [R(0, 0, 1.08, PI), R(1.6, 0, 1.08, PI), R(1.75, 0, 1.2, PI, 'out'), R(2.18, 0, 1.75, PI, 'in')],
      },
    },
    hits: [{ t: 1.62, kind: 'hit', s: 0.9, at: 'A.handR', ex: ['V', 'hurt'] }, { t: 2.18, kind: 'slam', s: 0.55, at: 'V.mat' }],
    ev: [[0.1, 'A', 'expr', 'smug'], [0.2, 'V', 'expr', 'neutral'], [1.45, 'A', 'expr', 'shout'], [2.4, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'up' },
  },

  shakedown: { // lift the downed victim by the ankles, upside down, and shake out the lunch money
    dur: 4.6, energy: 0.8, tags: ['special', 'ground'], need: 'up', who: ['yakuza'], weight: 1.4,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.55, { y: -0.3, hips: [0.25, 0, 0], spine: [0.7, 0, 0], chest: [0.25, 0, 0], head: [-0.4, 0, 0], a: [0.15, -0.6, 0.75, 0.2, 0, 1, 0],
            lL: [0.35, -1, 0.3, 0.9], lR: [0.32, -1, -0.1, 0.9] }, 'io',
          { lw: 0, hL: { j: 'footR', o: [0, 0.02, 0], w: 0.95 }, hR: { j: 'footL', o: [0, 0.02, 0], w: 0.95 } }),
          K(1.35, [ARMS_UP, { y: -0.04, spine: [-0.1, 0, 0], chest: [-0.12, 0, 0], head: [-0.25, 0, 0], a: [0.25, 0.85, 0.45, 0.5, 0, 0, 1], lL: [0.3, -1, 0.12, 0.2], lR: [0.28, -1, -0.12, 0.2] }], 'io3',
            { lw: 0, hL: { j: 'footR', o: [0, 0.02, 0], w: 0.95 }, hR: { j: 'footL', o: [0, 0.02, 0], w: 0.95 } }),
          ...[0, 1, 2, 3, 4].flatMap((i) => [
            K(1.6 + i * 0.3, [ARMS_UP, { y: -0.1, spine: [-0.05, 0, 0], chest: [-0.1, 0, 0], head: [-0.2, 0, 0], a: [0.25, 0.7, 0.6, 0.9, 0, 0, 1], lL: [0.3, -1, 0.12, 0.35], lR: [0.28, -1, -0.12, 0.35] }], 'io',
              { lw: 0, hL: { j: 'footR', o: [0, 0.02, 0], w: 0.95 }, hR: { j: 'footL', o: [0, 0.02, 0], w: 0.95 } }),
            K(1.75 + i * 0.3, [ARMS_UP, { y: -0.02, spine: [-0.12, 0, 0], chest: [-0.12, 0, 0], head: [-0.3, 0, 0], a: [0.25, 0.85, 0.45, 0.45, 0, 0, 1], lL: [0.3, -1, 0.12, 0.2], lR: [0.28, -1, -0.12, 0.2] }], 'io',
              { lw: 0, hL: { j: 'footR', o: [0, 0.02, 0], w: 0.95 }, hR: { j: 'footL', o: [0, 0.02, 0], w: 0.95 } }),
          ]),
          K(3.25, [ST, { y: -0.02, head: [-0.2, 0, 0], a: [0.5, 0.6, 0.6, 0.4, 0, 1, 0] }], 'out', { lw: 0.3 }), // let go
          K(3.7, [ST, { y: -0.02, a: [0.05, -0.3, 0.8, 1.5, -1, 0.3, 0] }], 'io', { lw: 0.6 }), // dust the hands
          K(4.6, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(4.6, 0, 0)],
      },
      V: {
        keys: [
          K(0, HURT_UP, 'io', { lk: 0, gw: 1, lw: 0 }),
          K(0.55, ['@lieUp', { lL: [0.1, -1, 0.1, 0.05], lR: [0.05, -1, 0.1, 0.05], f: [0.3, 0, 0] }], 'io', { lk: 0, gw: 1, lw: 0 }),
          // legs up first...
          K(0.95, { hy: 0.35, body: [0, 0.25, 0.97, 0, 0.97, -0.25], aRoot: true, lRoot: true, head: [0.3, 0, 0],
            aL: [0.8, -0.3, 0.5, 0.3, 0, 1, 0], aR: [0.8, -0.25, 0.4, 0.4, 0, 1, 0], lL: [0.06, 0.75, -0.65, 0.05, 0, 0, -1], lR: [0.03, 0.75, -0.65, 0.05, 0, 0, -1] }, 'io',
          { lk: 0, lw: 0, gw: 0 }),
          // ...then hanging upside down, back to the attacker, arms dangling to the mat
          ...[0, 1, 2, 3, 4, 5].map((i) => K(1.35 + i * 0.3 - (i ? 0.15 : 0), { hy: i === 0 ? 1.18 : (i % 2 ? 1.1 : 1.24), body: [0, -1, 0.02, 0, 0.02, -1], aRoot: true, lRoot: true, head: [i % 2 ? -0.2 : 0.15, 0, 0],
            aL: [0.3, -1, i % 2 ? 0.25 : -0.1, 0.25, 0, 0, 1], aR: [0.25, -1, i % 2 ? -0.1 : 0.25, 0.3, 0, 0, 1],
            lL: [0.08, 1, 0.0, 0.05, 0, 0, -1], lR: [0.05, 1, 0.02, 0.05, 0, 0, -1], f: [0.2, 0, 0] }, i === 0 ? 'io3' : 'io', { lk: 0, lw: 0, gw: 0 })),
          // dropped: crumples face down
          K(3.25, { hy: 1.12, body: [0, -1, 0.02, 0, 0.02, -1], aRoot: true, lRoot: true, aL: [0.3, -1, 0, 0.25], aR: [0.25, -1, 0.1, 0.3], lL: [0.08, 1, 0, 0.1], lR: [0.05, 1, 0.02, 0.1] }, 'io', { lk: 0, lw: 0 }),
          K(3.55, { hy: 0.42, body: [0, -0.5, 0.86, 0, -0.86, -0.5], aRoot: true, lRoot: true, aL: [0.4, -0.6, 0.6, 0.3], aR: [0.4, -0.6, 0.5, 0.4], lL: [0.1, 0.6, -0.8, 0.3, 0, 0, -1], lR: [0.06, 0.5, -0.85, 0.4, 0, 0, -1] }, 'in', { lk: 0, lw: 0 }),
          K(3.8, '@lieDown', 'in', { lk: 0, lw: 0, gw: 1 }),
        ],
        // the victim lies with its feet toward the attacker (V yaw PI, feet +Z_V = toward the attacker)
        root: [R(0, 0, 1.2, PI), R(0.55, 0, 1.2, PI), R(0.95, 0, 0.8, PI), R(1.35, 0, 0.32, PI), R(3.25, 0, 0.32, PI), R(3.8, 0, 1.0, PI, 'in')],
        anchor: true,
      },
    },
    hits: [{ t: 1.6, kind: 'hit', s: 0.2, at: 'V.head', ex: ['V', 'shout'] }, { t: 2.2, kind: 'hit', s: 0.2, at: 'V.head' }, { t: 3.8, kind: 'slam', s: 0.55, at: 'V.mat' }],
    ev: [[0.3, 'A', 'expr', 'smug'], [1.5, 'A', 'expr', 'laugh'], [3.4, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'down' },
  },

  pinkyPromise: { // offer a pinky promise... then twist it until the victim kneels and taps
    dur: 4.0, energy: 0.6, tags: ['special'], who: ['yakuza'], weight: 1.1,
    roles: {
      A: {
        keys: [
          K(0, ST),
          K(0.5, [ST, { y: -0.02, spine: [0.05, 0, 0], head: [-0.1, 0, 0.12], aR: [0.15, -0.1, 0.95, 0.55, 0, 1, 0], hR: [0, 0, -1.3] }], 'io', { lw: 1 }),
          K(1.1, [ST, { y: -0.02, spine: [0.05, 0, 0], head: [-0.1, 0, 0.12], aR: [0.15, -0.1, 0.95, 0.55, 0, 1, 0], hR: [0, 0, -1.3] }], 'io', { lw: 1 }),
          // twist and press down
          K(1.45, [ST, { y: -0.2, hips: [0, 0.25, 0], spine: [0.3, 0.2, 0], chest: [0.1, 0.2, 0], head: [0.2, 0, 0], aR: [0.25, -0.6, 0.75, 0.3, 0, 1, 0], hR: [0, 0, 1.4], aL: [0.1, -0.5, 0.85, 0.5, 0, 1, 0] }], 'snap', { lw: 1, hL: { j: 'handR', o: [0, 0.05, 0], w: 0.85 } }),
          K(2.4, [ST, { y: -0.24, hips: [0, 0.25, 0], spine: [0.35, 0.2, 0], chest: [0.1, 0.2, 0], head: [0.3, 0, 0], aR: [0.25, -0.7, 0.65, 0.25, 0, 1, 0], hR: [0, 0, 1.6], aL: [0.1, -0.55, 0.8, 0.5, 0, 1, 0] }], 'io', { lw: 1, hL: { j: 'handR', o: [0, 0.05, 0], w: 0.85 } }),
          // a pat on the head and a little bow
          K(2.9, [ST, { y: -0.12, spine: [0.3, 0, 0], aL: [0.2, -0.3, 0.9, 0.8, 0, 1, 0] }], 'io', { lw: 1, hL: { j: 'head', o: [0, 0.17, 0], w: 0.9 } }),
          K(3.35, ['@stand', { spine: [0.4, 0, 0], head: [0.2, 0, 0] }], 'io', { lw: 0 }),
          K(4.0, ST, 'io'),
        ],
        root: [R(0, 0, 0), R(1.45, 0.1, 0.05, -0.15), R(3.4, 0, 0, 0)],
      },
      V: {
        keys: [
          K(0, ST),
          K(0.7, [ST, { head: [0.1, 0.1, 0.25] }], 'io', { lw: 0.8 }),
          K(1.1, [ST, { y: -0.04, aR: [0.15, -0.15, 0.95, 0.5, 0, 1, 0] }], 'io', { lw: 0.8, hR: { j: 'handR', o: [0, -0.04, 0], w: 0.9 } }),
          // forced to one knee, arm pinned up to the attacker's hand, free hand slapping the mat
          K(1.5, [KNEEL, { spine: [0.35, 0.3, 0.3], chest: [0.2, 0.2, 0.2], head: [-0.4, 0.3, 0.3], aR: [0.3, 0.3, 0.9, 0.2, 0, 1, 0], aL: [0.4, -0.9, 0.3, 0.2] }], 'snap',
            { lk: 0.3, lw: 0, hR: { j: 'handR', o: [0, -0.04, 0], w: 0.9 } }),
          ...[0, 1, 2].flatMap((i) => [
            K(1.75 + i * 0.3, [KNEEL, { spine: [0.4, 0.3, 0.3], chest: [0.2, 0.2, 0.2], head: [-0.3, 0.3, 0.3], aR: [0.3, 0.3, 0.9, 0.2, 0, 1, 0], aL: [0.5, -0.2, 0.4, 0.4] }], 'io',
              { lk: 0.3, lw: 0, hR: { j: 'handR', o: [0, -0.04, 0], w: 0.9 } }),
            K(1.9 + i * 0.3, [KNEEL, { spine: [0.45, 0.3, 0.3], chest: [0.2, 0.2, 0.2], head: [-0.3, 0.3, 0.3], aR: [0.3, 0.3, 0.9, 0.2, 0, 1, 0], aL: [0.4, -0.95, 0.3, 0.15] }], 'snap',
              { lk: 0.3, lw: 0, hR: { j: 'handR', o: [0, -0.04, 0], w: 0.9 } }),
          ]),
          K(2.9, [KNEEL, { spine: [0.3, 0, 0], head: [0.3, 0, 0], aR: [0.15, -0.3, 0.7, 2.2, -1, 0.3, 0] }], 'io', { lk: 0.3, lw: 0 }),
          K(3.5, [KNEEL, { spine: [0.2, 0, 0], head: [-0.2, 0, 0], aR: [0.15, -0.3, 0.7, 2.2, -1, 0.3, 0], aL: [0.15, -0.3, 0.7, 2.1, -1, 0.3, 0] }], 'io', { lk: 0.5, lw: 0.6 }),
          K(4.0, ST, 'io', { lk: 1 }),
        ],
        root: [R(0, 0, 0.82, PI), R(1.1, 0, 0.78, PI), R(1.5, -0.1, 0.84, PI + 0.35), R(3.5, -0.1, 0.84, PI + 0.35), R(4.0, -0.1, 0.9, PI)],
      },
    },
    hits: [{ t: 1.45, kind: 'hit', s: 0.3, at: 'V.handR', ex: ['V', 'hurt'] }, { t: 1.9, kind: 'hit', s: 0.12, at: 'V.handL.mat' }, { t: 2.2, kind: 'hit', s: 0.12, at: 'V.handL.mat' }, { t: 2.5, kind: 'hit', s: 0.12, at: 'V.handL.mat' }],
    ev: [[0.2, 'A', 'expr', 'smug'], [1.0, 'V', 'expr', 'neutral'], [1.5, 'A', 'expr', 'laugh'], [3.0, 'A', 'expr', 'smug']],
    end: { A: 'loco', V: 'loco' },
  },

  /* ============================================================== double teams (three roles: A + B attack V) */
  doubleSuplex: {
    dur: 3.8, energy: 1, tags: ['double', 'knockdown', 'big'], weight: 1,
    roles: {
      A: { keys: null, root: null }, // filled from the suplex below (A on the victim's left, B mirrored on its right)
      B: { keys: null, root: null },
      V: { keys: null, root: null },
    },
    hits: [{ t: 2.95, kind: 'slam', s: 1, at: 'V.mat', ex: ['V', 'hurt'] }, { t: 2.96, kind: 'slam', s: 0.5, at: 'A.mat' }, { t: 2.97, kind: 'slam', s: 0.5, at: 'B.mat' }],
    ev: [[0.3, 'A', 'expr', 'shout'], [0.3, 'B', 'expr', 'shout'], [1.5, 'V', 'expr', 'shout'], [1.5, 'A', 'expr', 'laugh'], [1.5, 'B', 'expr', 'laugh']],
    endTurn: { V: PI },
    end: { A: 'up', B: 'up', V: 'up' },
  },

  doubleClothesline: {
    dur: 3.4, energy: 1, tags: ['double', 'whip', 'knockdown', 'big'], rope: 3.4, weight: 1,
    roles: { A: null, B: null, V: null }, // built below from whipClothesline
    hits: [],
    ev: [[0.5, 'A', 'expr', 'shout'], [1.8, 'B', 'expr', 'shout'], [2.6, 'A', 'expr', 'laugh'], [2.6, 'B', 'expr', 'laugh']],
    end: { A: 'loco', B: 'loco', V: 'up' },
  },
};

/* ---- derived moves -------------------------------------------------------------------------------------------- */

// Midnight Dropkick: the bosozoku's version of the whip + dropkick (the generic one stays available to the others)
SPECIALS.midnightDropkick = { ...MOVES.whipDropkick, who: ['bosozoku'], tags: ['special', 'whip', 'knockdown', 'big'], weight: 1.3,
  ev: [[0.15, 'A', 'expr', 'shout'], ...MOVES.whipDropkick.ev.slice(1)] };
MOVES.whipDropkick.who = ['qb', 'jock', 'yakuza'];

// Double suplex: both attackers run the single suplex's attacker track side by side (the victim's hand IK targets
// the A role); the victim's track is the suplex victim's, its root shifted to land between/behind them.
{
  const S = MOVES.suplex, D = SPECIALS.doubleSuplex;
  const shiftRoot = (root, dx) => root.map(([t, x, z, yaw, e]) => [t, x + dx, z, yaw, e]);
  // the attackers grab with the inner arm only: drop the tie-up hand targets that would cross
  const att = (side) => S.roles.A.keys.map(([t, spec, ease, o]) => {
    if (!o) return [t, spec, ease, o];
    const oo = { ...o };
    // side +1 = left attacker: right hand (inner) keeps its grip, -1 mirrored; the outer hand grabs the victim's waist
    // instead of crossing the body to the neck, so both attackers visibly share the lift
    const outer = { j: 'hips', o: [0, 0.04, 0], w: 0.75 };
    if (side > 0) { if (oo.hL) oo.hL = outer; } else if (oo.hR) oo.hR = outer;
    return [t, spec, ease, oo];
  });
  D.roles.A = { keys: att(1), root: shiftRoot(S.roles.A.root, 0.48) };
  D.roles.B = { keys: att(-1), root: shiftRoot(S.roles.A.root, -0.48) };
  D.roles.V = { keys: S.roles.V.keys.map(([t, spec, ease, o]) => [t, spec, ease, o && { ...o, hR: undefined }]), root: S.roles.V.root.map(([t, x, z, yaw, e]) => [t, x * 0, z - (t > 2.5 ? 0.2 : 0), yaw, e]) };
}

// Double clothesline: A whips the victim into the ropes; on the rebound A and B both lariat it (A right arm, B left arm)
{
  const W = MOVES.whipClothesline, D = SPECIALS.doubleClothesline;
  const lariatKeys = (L) => [
    K(0, ST), K(1.6, ST),
    K(1.9, [ST, { y: -0.14, chest: [0.1, L ? -0.3 : 0.3, 0] }], 'io'),
    K(2.08, L ? LARIAT_L : LARIAT_R, 'snap'),
    K(2.4, ST, 'out', { lw: 0.4 }),
    K(2.65, [ST, ARMS_UP], 'io', { lw: 0 }),
    K(3.4, ST, 'io'),
  ];
  D.roles.A = { keys: W.roles.A.keys, root: W.roles.A.root };
  D.roles.B = { keys: lariatKeys(true), root: [R(0, -1.3, 0.5), R(1.6, -1.3, 0.5), R(1.9, -0.78, 0.45), R(2.1, -0.6, 0.55, -0.15, 'snap'), R(3.0, -0.65, 0.5, 0)] };
  D.roles.V = { keys: W.roles.V.keys, root: W.roles.V.root };
  D.hits = [...W.hits];
}
