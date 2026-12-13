// Bullies Royale — flames (smokestacks, the hell-spire crown, burning lots) and street steam.
// Two instanced draws of camera-facing quads, animated entirely in the shaders from uTime:
//   flames: Y-axis billboards, noise-advected flame tongues, black-body ramp, additive
//   steam:  soft rising puffs from manholes, lit by the lava/neon around them, alpha-blended
import { CITY_GLSL } from './glsl.js';

function billboardGeo(THREE, list, per, attrs) {
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  base.translate(0, 0.5, 0); // pivot at the bottom (flames rise from their source)
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('uv', base.attributes.uv);
  const n = list.length * per;
  const a = new Float32Array(n * 4);
  for (let i = 0; i < list.length; i++) for (let k = 0; k < per; k++) a.set(attrs(list[i], k), (i * per + k) * 4);
  geo.setAttribute('aSrc', new THREE.InstancedBufferAttribute(a, 4));
  geo.instanceCount = n;
  return geo;
}

export function createFire(THREE, shared, fires, steam) {
  const objects = [];
  if (fires.length) {
    // two crossed-in-time layers per fire (k = 0 big body, k = 1 tall thin tongue)
    const geo = billboardGeo(THREE, fires, 2, (f, k) => [f.x, f.y, f.z, (k === 0 ? f.s : -f.s * 0.6) + (f.crown ? 0.0 : 0.0)]);
    const seeds = new Float32Array(fires.length * 2);
    fires.forEach((f, i) => { seeds[i * 2] = f.seed; seeds[i * 2 + 1] = f.seed + 0.37; });
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      name: 'BR.city.fire',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
attribute vec4 aSrc; attribute float aSeed;
varying vec2 vUv; varying float vSeed; varying float vThin;
void main() {
  vUv = uv; vSeed = aSeed;
  float s = abs( aSrc.w );
  vThin = aSrc.w < 0.0 ? 1.0 : 0.0;
  float w = s * ( vThin > 0.5 ? 0.45 : 0.75 ), h = s * ( vThin > 0.5 ? 2.0 : 1.35 );
  // Y-axis billboard toward the camera
  vec3 toCam = cameraPosition - aSrc.xyz; toCam.y = 0.0;
  vec3 fwd = normalize( toCam + vec3( 1e-4, 0.0, 0.0 ) );
  vec3 right = vec3( fwd.z, 0.0, - fwd.x );
  float sway = sin( uTime * 1.3 + aSeed * 20.0 ) * 0.08 * position.y * w;
  vec3 transformed = aSrc.xyz + right * ( position.x * w + sway ) + vec3( 0.0, position.y * h, 0.0 );
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${CITY_GLSL}
uniform float uTime;
varying vec2 vUv; varying float vSeed; varying float vThin;
void main() {
  vec2 p = vec2( vUv.x - 0.5, vUv.y );
  float t = uTime * ( vThin > 0.5 ? 1.6 : 1.1 );
  float n = cFbm( vec2( p.x * 4.0 + vSeed * 30.0, p.y * 3.0 - t * 1.8 ) );
  float n2 = cNoise( vec2( p.x * 9.0 - vSeed * 11.0, p.y * 6.0 - t * 3.2 ) );
  float width = mix( 0.42, 0.02, pow( p.y, 0.8 ) ) * ( 0.65 + 0.7 * n );
  float body = 1.0 - smoothstep( width * 0.55, width, abs( p.x + ( n2 - 0.5 ) * 0.25 * p.y ) );
  body *= smoothstep( 0.0, 0.08, p.y ) * ( 1.0 - smoothstep( 0.55, 1.0, p.y + 0.25 * ( n - 0.5 ) ) );
  float heat = body * ( 1.15 - p.y ) * ( 0.7 + 0.5 * n2 );
  vec3 c = cLavaRamp( clamp( heat * 1.05, 0.0, 1.0 ) ) * 1.3;
  c *= smoothstep( 0.02, 0.2, heat );
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
      fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      defines: { BR_FOG_ADDITIVE: '' },
    });
    mat.uniforms.uTime = shared.uniforms.uTime;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'BR.city.fire';
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    objects.push(mesh);
  }
  if (steam.length) {
    const PER = 4;
    // aSrc.w = size (+0.5 marks a hot lava plume: size is never fractional otherwise)
    const geo = billboardGeo(THREE, steam, PER, (s, k) => [s.x, s.y, s.z, Math.floor(s.s) + (s.hot ? 0.5 : 0) + k * 0.001]);
    const ph = new Float32Array(steam.length * PER);
    steam.forEach((s, i) => { for (let k = 0; k < PER; k++) ph[i * PER + k] = s.seed + k / PER; });
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(ph, 1));
    const mat = new THREE.ShaderMaterial({
      name: 'BR.city.steam',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
attribute vec4 aSrc; attribute float aSeed;
varying vec2 vUv; varying float vLife; varying float vSeed; varying float vHot; varying float vNear;
void main() {
  vUv = uv; vSeed = aSeed;
  vHot = step( 0.25, fract( aSrc.w ) );
  float life = fract( uTime * 0.09 + aSeed );
  vLife = life;
  float s = aSrc.w * ( 0.35 + 1.1 * life );
  vec3 c = aSrc.xyz + vec3( sin( aSeed * 40.0 ) * 2.0 * life, life * aSrc.w * 1.4, cos( aSeed * 33.0 ) * 2.0 * life );
  // spherical billboard
  vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
  vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
  vec3 transformed = c + right * position.x * s + up * ( position.y - 0.5 ) * s;
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  // a puff right in front of the lens would veil the whole frame: fade it out within ~2 puff sizes
  vNear = smoothstep( s * 0.6, s * 2.2, - mvPosition.z );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${CITY_GLSL}
uniform float uTime;
varying vec2 vUv; varying float vLife; varying float vSeed; varying float vHot; varying float vNear;
void main() {
  vec2 p = vUv - 0.5;
  float r = length( p );
  float n = cFbm( p * 3.0 + vec2( vSeed * 17.0, - uTime * 0.2 ) );
  float a = ( 1.0 - smoothstep( 0.1, 0.5, r + ( n - 0.5 ) * 0.35  ) );
  a *= smoothstep( 0.0, 0.15, vLife ) * ( 1.0 - smoothstep( 0.55, 1.0, vLife ) ) * mix( 0.4, 0.5, vHot ) * vNear;
  // lit from below by lava / sodium (young puffs hottest), cooler and dimmer toward the top
  float heat = ( 1.0 - vLife ) * ( 1.0 - 0.6 * vUv.y );
  vec3 c = mix( vec3( 0.3, 0.2, 0.24 ), vec3( 1.5, 0.6, 0.25 ), heat );
  c = mix( c, c * vec3( 2.6, 1.6, 1.1 ), vHot * heat );
  gl_FragColor = vec4( c, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
      fog: true, transparent: true, depthWrite: false,
    });
    mat.uniforms.uTime = shared.uniforms.uTime;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'BR.city.steam';
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    objects.push(mesh);
  }
  return { objects };
}
