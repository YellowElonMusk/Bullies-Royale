// Bullies Royale — screen-space light shafts ("god rays") from the hell-sun through the skyline.
// Two tiny passes at ~1/4 resolution:
//   1. prefilter: 4x4 box-downsample of the HDR scene (4 bilinear taps), threshold, clamp and mask to
//      the glowing sky around the eclipse. Averaging first keeps single bright texels (embers, flame
//      tongues) from sparkling through the sparse radial taps.
//   2. radial blur of that smooth buffer toward the sun's screen position (dark silhouettes cut beams).
// The result is added in the grade pass.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vs = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;

const prefilterFs = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexel;        // 1 / full-res size
uniform vec2 uSun;
uniform float uAspect;
uniform float uThreshold;
uniform float uRadius;
varying vec2 vUv;
vec3 tap( vec2 o ) { return clamp( texture2D( tScene, vUv + o * uTexel ).rgb, 0.0, 24.0 ); }
void main() {
  vec3 c = 0.25 * ( tap( vec2( -1.0, -1.0 ) ) + tap( vec2( 1.0, -1.0 ) ) + tap( vec2( -1.0, 1.0 ) ) + tap( vec2( 1.0, 1.0 ) ) );
  c = min( max( c - uThreshold, 0.0 ), vec3( 4.0 ) );
  vec2 sd = ( vUv - uSun ) * vec2( uAspect, 1.0 );
  c *= exp( - dot( sd, sd ) / ( uRadius * uRadius ) );   // only the sky around the eclipse feeds the beams
  gl_FragColor = vec4( c, 1.0 );
}`;

const blurFs = /* glsl */ `
#define TAPS 24
uniform sampler2D tSrc;
uniform vec2 uSun;          // sun position in uv space (may lie off screen)
uniform float uAspect;
uniform float uDensity;     // fraction of the way to the sun covered by the taps
uniform float uDecay;
uniform float uJitter;
uniform float uFall;
varying vec2 vUv;
void main() {
  vec2 delta = ( vUv - uSun ) * ( uDensity / float( TAPS ) );
  // interleaved-gradient dither of the start position hides banding without white-noise sparkle
  float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec2 uv = vUv - delta * ign * uJitter;
  float w = 1.0;
  vec3 acc = vec3( 0.0 );
  float wsum = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) {
    float inside = step( 0.0, uv.x ) * step( uv.x, 1.0 ) * step( 0.0, uv.y ) * step( uv.y, 1.0 );
    acc += texture2D( tSrc, uv ).rgb * ( w * inside );
    wsum += w;
    w *= uDecay;
    uv -= delta;
  }
  vec2 dd = ( vUv - uSun ) * vec2( uAspect, 1.0 );
  float fall = 1.0 / ( 1.0 + dot( dd, dd ) * uFall );     // stronger near the sun
  gl_FragColor = vec4( acc / wsum * fall, 1.0 );
}`;

function makeRT(name) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  rt.texture.name = name;
  rt.texture.generateMipmaps = false;
  return rt;
}

export class LightShafts {
  constructor(sunDir, { scale = 0.25 } = {}) {
    this.sunDir = sunDir.clone().normalize();
    this.scale = scale;
    this.rtPre = makeRT('BR.lightShafts.pre');
    this.rt = makeRT('BR.lightShafts');
    const sun = new THREE.Vector2(0.5, 0.5);
    const aspect = { value: 2 };
    this.preUniforms = {
      tScene: { value: null },
      uTexel: { value: new THREE.Vector2(1 / 4, 1 / 4) },
      uSun: { value: sun },
      uAspect: aspect,
      uThreshold: { value: 0.3 },
      uRadius: { value: 0.45 },
    };
    this.uniforms = {
      tSrc: { value: this.rtPre.texture },
      uSun: { value: sun },
      uAspect: aspect,
      uDensity: { value: 0.85 },
      uDecay: { value: 0.955 },
      uJitter: { value: 0.85 },
      uFall: { value: 4.0 },
    };
    const common = { vertexShader: vs, depthTest: false, depthWrite: false };
    this.preMaterial = new THREE.ShaderMaterial({ name: 'BR.lightShafts.pre', uniforms: this.preUniforms, fragmentShader: prefilterFs, ...common });
    this.material = new THREE.ShaderMaterial({ name: 'BR.lightShafts', uniforms: this.uniforms, fragmentShader: blurFs, ...common });
    this.quad = new FullScreenQuad(this.preMaterial);
    this.strength = 0; // set each frame from the sun's visibility
    this._v = new THREE.Vector4();
  }

  setSize(w, h) {
    const sw = Math.max(4, Math.round(w * this.scale)), sh = Math.max(4, Math.round(h * this.scale));
    this.rtPre.setSize(sw, sh);
    this.rt.setSize(sw, sh);
    this.preUniforms.uTexel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
    this.uniforms.uAspect.value = w / Math.max(1, h);
  }

  // Projects the sun; returns visibility (0 when behind the camera / far off screen).
  updateSun(camera) {
    const v = this._v.set(this.sunDir.x, this.sunDir.y, this.sunDir.z, 0);
    v.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    if (v.w <= 1e-4) { this.strength = 0; return 0; }
    const x = v.x / v.w, y = v.y / v.w;
    this.uniforms.uSun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5);
    // fade as the sun leaves the frame (beams still visible a bit beyond the edge)
    const off = Math.max(Math.abs(x), Math.abs(y));
    this.strength = 1 - Math.min(1, Math.max(0, (off - 1.1) / 0.9));
    return this.strength;
  }

  render(renderer, sceneTexture) {
    this.preUniforms.tScene.value = sceneTexture;
    this.quad.material = this.preMaterial;
    renderer.setRenderTarget(this.rtPre);
    this.quad.render(renderer);
    this.quad.material = this.material;
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
  }

  get texture() { return this.rt.texture; }

  dispose() {
    this.rtPre.dispose(); this.rt.dispose();
    this.preMaterial.dispose(); this.material.dispose(); this.quad.dispose();
  }
}
