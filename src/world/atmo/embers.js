// Bullies Royale — ambient embers + ash: camera-local wrapping particle volumes (THREE.Points).
//   embers: ONE draw call holding three nested layers (near 36 m box, mid 240 m, far 1.5 km) of additive,
//           glowing, rising/swirling sparks (white-yellow -> orange -> deep red), attenuated by the haze.
//   ash:    ONE draw call of dark falling flakes (normal blending), fluttering, lit warm from below.
// Positions are generated once; all motion happens in the vertex shader from uTime, so update() only
// writes a few uniforms (allocation-free, dt = 0 safe, deterministic).
import * as THREE from 'three';
import { GLSL_ATMO } from './glsl.js';

// [box size m, count at particles=1, size range m, rise m/s range, swirl amplitude m]
const EMBER_LAYERS = [
  { box: 36, count: 900, size: [0.012, 0.04], rise: [0.5, 1.8], swirl: 0.8 },
  { box: 240, count: 1100, size: [0.3, 0.8], rise: [2.5, 6.0], swirl: 6.0 },
  { box: 1500, count: 1100, size: [2.2, 5.5], rise: [7.0, 18.0], swirl: 40.0 },
];

const emberVS = /* glsl */ `
attribute vec4 aSeed;   // x size(m), y phase, z speed01, w heat01
attribute vec3 aLayer;  // x box size, y rise speed (m/s), z swirl amplitude (m)
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uWind;
uniform float uScale;
uniform float uFogDensity;
uniform float uIntensity;
varying vec3 vColor;
${GLSL_ATMO}
void main() {
  float box = aLayer.x;
  float t = uTime;
  vec3 p = position * box;
  float ph = aSeed.y * 6.2831853;
  float sp = 0.6 + 0.8 * aSeed.z;
  p.y += t * aLayer.y;
  p.x += sin( t * 0.55 * sp + ph ) * aLayer.z + sin( t * 1.7 * sp + ph * 3.0 ) * aLayer.z * 0.3 + uWind.x * t;
  p.z += cos( t * 0.45 * sp + ph * 1.3 ) * aLayer.z + uWind.z * t;
  vec3 rel = mod( p - uCamPos + 0.5 * box, box ) - 0.5 * box;   // wrap into a box around the camera
  vec3 wp = uCamPos + rel;
  vec4 mv = viewMatrix * vec4( wp, 1.0 );
  gl_Position = projectionMatrix * mv;
  float dist = max( - mv.z, 0.05 );
  float px = aSeed.x * uScale / dist;
  float a = 1.0;
  if ( px < 1.6 ) { a = px / 1.6; px = 1.6; }                     // sub-pixel: fade instead of shimmer
  // cap the sprite: a 40 px ember right in front of the lens reads as a bokeh ball, not a spark
  if ( px > 9.0 ) { a *= 9.0 / px; px = 9.0; }
  gl_PointSize = px;
  vec3 e = abs( rel ) / ( 0.5 * box );
  a *= 1.0 - smoothstep( 0.7, 1.0, max( e.x, max( e.y, e.z ) ) ); // no popping when wrapping
  a *= smoothstep( 0.8, 3.0, dist );                               // never blob the lens
  a *= exp( - brFogOD( uCamPos, wp, uFogDensity ) );               // haze extinction (additive => attenuate)
  float flick = 0.55 + 0.45 * sin( t * ( 4.0 + 7.0 * aSeed.z ) + ph * 7.0 );
  float heat = clamp( aSeed.w * ( 0.75 + 0.25 * flick ), 0.0, 1.0 );
  vec3 c = mix( vec3( 0.55, 0.035, 0.0 ), vec3( 1.0, 0.32, 0.04 ), smoothstep( 0.0, 0.5, heat ) );
  c = mix( c, vec3( 1.0, 0.82, 0.45 ), smoothstep( 0.6, 1.0, heat ) );
  vColor = c * ( 2.5 + 9.0 * heat * heat ) * flick * a * uIntensity;
}`;

const emberFS = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot( q, q ) * 4.0;
  float g = exp( - r2 * 5.0 ) + 0.8 * exp( - r2 * 22.0 );
  gl_FragColor = vec4( vColor * g, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ashVS = /* glsl */ `
attribute vec4 aSeed;   // x size, y phase, z speed01, w tone
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uWind;
uniform float uScale;
uniform float uFogDensity;
uniform vec3 uFogColor;
uniform float uBox;
varying vec4 vCol;
varying float vRot;
varying float vSquash;
#define BR_FOG_NO_CORE
${GLSL_ATMO}
void main() {
  float t = uTime;
  float ph = aSeed.y * 6.2831853;
  vec3 p = position * uBox;
  p.y -= t * ( 0.35 + 0.6 * aSeed.z );
  p.x += sin( t * 0.8 + ph ) * 0.9 + uWind.x * t * 0.6;
  p.z += cos( t * 0.6 + ph * 1.7 ) * 0.9 + uWind.z * t * 0.6;
  vec3 rel = mod( p - uCamPos + 0.5 * uBox, uBox ) - 0.5 * uBox;
  vec3 wp = uCamPos + rel;
  vec4 mv = viewMatrix * vec4( wp, 1.0 );
  gl_Position = projectionMatrix * mv;
  float dist = max( - mv.z, 0.05 );
  float px = aSeed.x * uScale / dist;
  float a = 0.85;
  if ( px < 1.4 ) { a *= px / 1.4; px = 1.4; }
  gl_PointSize = min( px, 40.0 );
  vec3 e = abs( rel ) / ( 0.5 * uBox );
  a *= 1.0 - smoothstep( 0.7, 1.0, max( e.x, max( e.y, e.z ) ) );
  a *= smoothstep( 0.3, 1.2, dist );
  vec3 c = mix( vec3( 0.018, 0.014, 0.014 ), vec3( 0.16, 0.07, 0.04 ), aSeed.w );   // cold ash .. warm-lit flake
  vec4 fog = brHellFog( uCamPos, wp, uFogColor, uFogDensity );
  vCol = vec4( mix( c, fog.rgb, fog.a ), a );
  vRot = ph + t * ( 1.5 + 3.0 * aSeed.z );
  vSquash = 0.35 + 0.65 * abs( sin( t * ( 2.0 + 3.0 * aSeed.z ) + ph ) );          // tumbling flake
}`;

const ashFS = /* glsl */ `
varying vec4 vCol;
varying float vRot;
varying float vSquash;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float c = cos( vRot ), s = sin( vRot );
  q = vec2( c * q.x - s * q.y, s * q.x + c * q.y );
  q.y /= vSquash;
  float r = length( q ) * 2.0;
  float a = smoothstep( 1.0, 0.55, r ) * vCol.a;
  gl_FragColor = vec4( vCol.rgb, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createEmbers(ctx) {
  const { quality, layout } = ctx;
  const rng = layout.makeRng(5150);
  const mul = Math.max(0.15, quality.particles ?? 1);
  let total = 0;
  for (const L of EMBER_LAYERS) total += Math.round(L.count * mul);
  const pos = new Float32Array(total * 3), seed = new Float32Array(total * 4), lay = new Float32Array(total * 3);
  let k = 0;
  for (const L of EMBER_LAYERS) {
    const n = Math.round(L.count * mul);
    for (let i = 0; i < n; i++, k++) {
      pos[k * 3] = rng(); pos[k * 3 + 1] = rng(); pos[k * 3 + 2] = rng();
      const sz = L.size[0] + (L.size[1] - L.size[0]) * Math.pow(rng(), 2.0);
      seed[k * 4] = sz; seed[k * 4 + 1] = rng(); seed[k * 4 + 2] = rng(); seed[k * 4 + 3] = Math.pow(rng(), 1.25);
      lay[k * 3] = L.box;
      lay[k * 3 + 1] = L.rise[0] + (L.rise[1] - L.rise[0]) * rng();
      lay[k * 3 + 2] = L.swirl * (0.4 + 0.6 * rng());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.setAttribute('aLayer', new THREE.BufferAttribute(lay, 3));
  const uniforms = {
    uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() },
    uScale: { value: 400 }, uFogDensity: { value: 0.0006 }, uIntensity: { value: 1 },
  };
  const m = new THREE.ShaderMaterial({
    name: 'BR.embers', uniforms, vertexShader: emberVS, fragmentShader: emberFS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const points = new THREE.Points(g, m);
  points.name = 'BR.embers';
  points.frustumCulled = false;
  points.renderOrder = 10;
  points.onBeforeRender = (r, s, cam) => uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
  return { object: points, uniforms };
}

export function createAsh(ctx) {
  const { quality, layout } = ctx;
  const rng = layout.makeRng(6160);
  const n = Math.round(650 * Math.max(0.15, quality.particles ?? 1));
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rng(); pos[i * 3 + 1] = rng(); pos[i * 3 + 2] = rng();
    seed[i * 4] = 0.03 + 0.07 * rng(); seed[i * 4 + 1] = rng(); seed[i * 4 + 2] = rng(); seed[i * 4 + 3] = rng();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const uniforms = {
    uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() },
    uScale: { value: 400 }, uFogDensity: { value: 0.0006 }, uFogColor: { value: new THREE.Color() }, uBox: { value: 28 },
  };
  const m = new THREE.ShaderMaterial({
    name: 'BR.ash', uniforms, vertexShader: ashVS, fragmentShader: ashFS,
    transparent: true, depthWrite: false, fog: false,
  });
  const points = new THREE.Points(g, m);
  points.name = 'BR.ash';
  points.frustumCulled = false;
  points.renderOrder = 9;
  points.onBeforeRender = (r, s, cam) => uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
  return { object: points, uniforms };
}
