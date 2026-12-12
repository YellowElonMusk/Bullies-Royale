// Bullies Royale — the single "film" pass: bloom add -> edge chromatic aberration -> vignette ->
// exposure + filmic tone map (ACES or AgX, three's own chunk) -> sRGB -> display-space grade
// (lift/gamma/gain, teal-magenta split-toned shadows, warm-red highlights, saturation, black crush)
// -> animated film grain + dither. This replaces UnrealBloom's blend + OutputPass with one full-res pass.
import { Vector2, Vector3, Color } from 'three';

export const GradeShader = {
  name: 'BR.GradeShader',
  defines: { TONEMAP_ACES: 1 },
  uniforms: {
    tDiffuse: { value: null },
    tBloom: { value: null },
    tShafts: { value: null },
    uShafts: { value: 0 },
    uShaftTint: { value: new Color(1.0, 0.55, 0.28) },
    toneMappingExposure: { value: 1.0 },
    uBloomMix: { value: 1.0 },
    uBloomTint: { value: new Color(1.0, 0.92, 0.86) },
    uRes: { value: new Vector2(852, 393) },
    uTime: { value: 0 },
    uCA: { value: 0.0035 },
    uVignette: { value: 0.42 },
    uGrain: { value: 0.035 },
    uLift: { value: new Vector3(0.006, -0.004, 0.012) },
    uGamma: { value: new Vector3(1.0, 1.04, 1.0) },
    uGain: { value: new Vector3(1.04, 0.99, 0.96) },
    uShadowTeal: { value: new Vector3(-0.012, 0.010, 0.020) },
    uShadowMagenta: { value: new Vector3(0.018, -0.008, 0.026) },
    uHighTint: { value: new Vector3(1.03, 0.975, 0.93) },
    uSat: { value: 1.08 },
    uCrush: { value: 0.018 },
    uContrast: { value: 0.12 },
    uGradeMix: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */ `
#include <common>
#include <tonemapping_pars_fragment>
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform sampler2D tShafts;
uniform float uShafts;
uniform vec3 uShaftTint;
uniform float uBloomMix;
uniform vec3 uBloomTint;
uniform vec2 uRes;
uniform float uTime;
uniform float uCA;
uniform float uVignette;
uniform float uGrain;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform vec3 uShadowTeal;
uniform vec3 uShadowMagenta;
uniform vec3 uHighTint;
uniform float uSat;
uniform float uCrush;
uniform float uContrast;
uniform float uGradeMix;
varying vec2 vUv;

vec3 srgbEncode( vec3 c ) {
  c = clamp( c, 0.0, 1.0 );
  return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
}
float grainHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

void main() {
  vec2 uv = vUv;
  vec2 dc = uv - 0.5;
  vec2 dca = dc * vec2( uRes.x / uRes.y, 1.0 );
  float r2 = dot( dca, dca );

  // chromatic aberration: radial, grows with r^2 so the centre stays razor sharp
  vec2 ca = dc * ( uCA * r2 );
  vec3 col;
  col.r = texture2D( tDiffuse, uv - ca ).r;
  col.g = texture2D( tDiffuse, uv ).g;
  col.b = texture2D( tDiffuse, uv + ca ).b;

  col += texture2D( tBloom, uv ).rgb * uBloomTint * uBloomMix;
  col += texture2D( tShafts, uv ).rgb * uShaftTint * uShafts;
  col = max( col, 0.0 );   // the eclipse disc is stored slightly negative to cancel bloom veil

  // optical vignette (pre tone-map, so highlights roll off naturally)
  col *= 1.0 - uVignette * smoothstep( 0.08, 0.95, r2 );

  #ifdef TONEMAP_AGX
    col = AgXToneMapping( col );
  #else
    col = ACESFilmicToneMapping( col );
  #endif
  col = srgbEncode( col );

  // ---- display-space grade
  vec3 ungraded = col;
  col = col * uGain + uLift * ( 1.0 - col );
  col = pow( max( col, 0.0 ), uGamma );
  float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  float sh = 1.0 - smoothstep( 0.0, 0.42, l );
  float hl = smoothstep( 0.5, 1.0, l );
  // shadows: reds/oranges slide toward magenta, neutrals/cools toward teal
  float redness = clamp( ( col.r - max( col.g, col.b ) ) * 4.0, 0.0, 1.0 );
  col += mix( uShadowTeal, uShadowMagenta, redness ) * sh;
  col *= mix( vec3( 1.0 ), uHighTint, hl );
  col = mix( vec3( l ), col, uSat );
  // gentle S-curve around mid grey (adds punch without clipping) + black crush
  col = clamp( col, 0.0, 1.0 );
  col = mix( col, col * col * ( 3.0 - 2.0 * col ), uContrast );
  col = max( col - uCrush, 0.0 ) / ( 1.0 - uCrush );
  col = mix( ungraded, col, uGradeMix );

  // ---- film grain (luma-weighted, animated) + 8-bit dither
  vec2 px = floor( uv * uRes );
  float fr = floor( fract( uTime * 0.37 ) * 97.0 );
  float g = grainHash( px + fr * 13.17 ) + grainHash( px * 1.37 + fr * 7.31 ) - 1.0;
  col += g * uGrain * ( 1.0 - 0.7 * l );
  col += ( grainHash( px + 0.5 ) - 0.5 ) / 255.0;

  gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}`,
};
