// Bullies Royale — the single output pass: bloom + light-shaft add -> exposure + filmic tone map (ACES or
// AgX, three's own chunk) -> sRGB -> a gentle display-space grade. Replaces UnrealBloom's blend + OutputPass
// with one full-res pass.
//
// world-taste rules (ART_BIBLE §9): post is tone mapping, bloom on real light sources, fog and a gentle grade
// only — no film grain, no chromatic aberration, no vignette, no black crush. The grade does three small things:
//   1. shadow desaturation: dark pixels lose some chroma, so the murk stops reading as "everything red" while
//      neon, lava and the corona (bright) keep full saturation,
//   2. split toning: violet-teal tint in the shadows, a touch of warmth in the highlights,
//   3. lift: blacks sit on a warm violet near-black, never pure black.
// The ±0.5/255 ordered dither at the end is not grain: it is invisible and only stops 8-bit banding in the
// dark sky gradients.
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
    uBloomTint: { value: new Color(1.0, 0.94, 0.9) },
    uRes: { value: new Vector2(852, 393) },
    uShadowDesat: { value: 0.3 }, // chroma removed at the darkest end (0 = none)
    uShadowTint: { value: new Vector3(-0.004, 0.002, 0.012) }, // added in the shadows (display space)
    uHighTint: { value: new Vector3(1.02, 0.995, 0.97) }, // multiplied in the highlights
    uLift: { value: new Vector3(0.016, 0.011, 0.02) }, // display-space black level (warm violet)
    uGain: { value: new Vector3(1.0, 1.0, 1.0) },
    uGradeMix: { value: 1.0 }, // 0 = ungraded (A/B: ?grade=0)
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
uniform float uShadowDesat;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform vec3 uLift;
uniform vec3 uGain;
uniform float uGradeMix;
varying vec2 vUv;

vec3 srgbEncode( vec3 c ) {
  c = clamp( c, 0.0, 1.0 );
  return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
}
float ditherHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

void main() {
  vec3 col = texture2D( tDiffuse, vUv ).rgb;
  col += texture2D( tBloom, vUv ).rgb * uBloomTint * uBloomMix;
  col += texture2D( tShafts, vUv ).rgb * uShaftTint * uShafts;
  col = max( col, 0.0 );   // the eclipse disc is stored slightly negative to cancel the bloom veil

  #ifdef TONEMAP_AGX
    col = AgXToneMapping( col );
  #else
    col = ACESFilmicToneMapping( col );
  #endif
  col = srgbEncode( col );

  // ---- gentle display-space grade
  vec3 ungraded = col;
  float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col = mix( vec3( l ), col, 1.0 - uShadowDesat * ( 1.0 - smoothstep( 0.02, 0.2, l ) ) );
  col += uShadowTint * ( 1.0 - smoothstep( 0.0, 0.4, l ) );
  col *= mix( vec3( 1.0 ), uHighTint, smoothstep( 0.55, 1.0, l ) );
  col = clamp( col, 0.0, 1.0 );
  col = col * uGain + uLift * ( 1.0 - col );
  col = mix( ungraded, col, uGradeMix );

  col += ( ditherHash( gl_FragCoord.xy ) - 0.5 ) / 255.0;
  gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}`,
};
