// Bullies Royale — tiny shared state between atmosphere.js, fx.js and post.js (same-owner modules).
// Written by atmosphere.update(), read by the others. Plain numbers only; no per-frame allocation.
import * as THREE from 'three';

export const atmoState = {
  flash: 0, // current lightning intensity (0..~1.6)
  flashDir: new THREE.Vector3(0, 0.5, 1).normalize(),
  bolt: 0,
  wind: new THREE.Vector3(1.6, 0, 2.4), // m/s drift of ash/smoke (world space)
  fogDensity: 0.0006,
};
