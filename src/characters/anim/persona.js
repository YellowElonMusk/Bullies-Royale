// Bullies Royale — per-bully body language (owned by the Animation builder).
// Stances are pose specs (pose.js DSL) layered on the shared fighting stance; persona numbers drive the idle layer.
import { POSES } from './pose.js';

const S = POSES.stance;

export const PERSONA = {
  // Varsity QB: upright, chin up, hands low and loose — he does not respect you. Light bounce on the toes.
  qb: {
    stance: [S, {
      y: -0.06, hips: [0, -0.28, 0], spine: [0.04, 0.12, 0], chest: [0.0, 0.1, 0], head: [-0.24, 0.06, 0.07],
      aL: [0.38, -0.72, 0.5, 1.55, 0, 1, 0.35], aR: [0.42, -0.9, 0.22, 1.75, -0.2, 1, 0.35], hL: [0.1, 0, 0.3], hR: [0.1, 0, 0.3],
    }],
    bounce: 0.014, bounceHz: 1.7, sway: 0.5, breathe: 1.0, breatheHz: 0.33, seed: 1,
    neutralDist: 1.75, speed: 1.35,
  },
  // Linebacker meathead: wide, low and hunched, arms out like he is about to tackle a fridge. Heavy side-to-side sway.
  jock: {
    stance: [S, {
      y: -0.15, hips: [0.12, -0.18, 0], spine: [0.26, 0.08, 0], chest: [0.14, 0.08, 0], head: [-0.34, 0.04, 0], sh: [0.18, 0.12],
      aL: [0.62, -0.62, 0.55, 1.45, 0, 1, 0.35], aR: [0.66, -0.66, 0.42, 1.55, 0, 1, 0.35], hL: [0.25, 0, 0.3], hR: [0.25, 0, 0.3],
      lL: [0.42, -1, 0.22, 0.5], lR: [0.4, -1, -0.2, 0.5],
    }],
    bounce: 0.004, bounceHz: 1.1, sway: 1.0, breathe: 1.35, breatheHz: 0.27, seed: 2,
    neutralDist: 1.9, speed: 1.15,
  },
  // Bosozoku leader: delinquent "yankee" posture — hips forward, shoulders back, chin up, loose hands. Twitchy bounce.
  bosozoku: {
    stance: [S, {
      y: -0.1, hips: [-0.1, -0.26, 0], spine: [-0.02, 0.1, 0], chest: [-0.06, 0.12, 0], head: [-0.12, 0.1, -0.1], sh: [-0.05, 0.06],
      aL: [0.42, -0.78, 0.35, 1.25, 0, 1, 0.4], aR: [0.36, -0.88, 0.28, 1.65, -0.2, 1, 0.35], hL: [0.2, 0, 0.2], hR: [0.2, 0, 0.2],
    }],
    bounce: 0.02, bounceHz: 2.3, sway: 0.55, breathe: 0.9, breatheHz: 0.38, seed: 3,
    neutralDist: 1.7, speed: 1.45,
  },
  // Yakuza intern: tidy, compact boxer's guard, very still (eerily polite). Minimal bounce.
  yakuza: {
    stance: [S, {
      y: -0.1, spine: [0.16, 0.12, 0], chest: [0.1, 0.12, 0], head: [-0.13, 0.05, 0],
      aL: [0.26, -0.45, 0.84, 2.1, 0, 1, 0.2], aR: [0.3, -0.74, 0.5, 2.4, -0.2, 1, 0.3],
    }],
    bounce: 0.006, bounceHz: 1.2, sway: 0.3, breathe: 0.8, breatheHz: 0.3, seed: 4,
    neutralDist: 1.8, speed: 1.3,
  },
};

export const DEFAULT_PERSONA = PERSONA.qb;
