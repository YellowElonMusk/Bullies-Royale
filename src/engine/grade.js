// Bullies Royale — the single output pass: bloom + light-shaft add -> exposure + filmic tone map (ACES or
// AgX, three's own chunk) -> sRGB -> a gentle display-space grade. Replaces UnrealBloom's blend + OutputPass
// with one full-res pass.
//
// world-taste rules (ART_BIBLE §9): post is tone mapping, bloom on real light sources, fog and a gentle grade
// only — no film grain, no chromatic aberration, no vignette, no black crush. The grade does three small things:
//   1. shadow desaturation: dark and low-mid pixels (murk, haze) lose some chroma, so they stop reading as
//      "everything red", while neon, lava and the corona (bright) keep full saturation; then a chroma trim on
//      everything that is not a bright, pure source (refs average ~0.33 HSV saturation, the scene ~0.5 untrimmed:
//      lit surfaces, sky and haze read "dirty filmic" instead of candy, lava / neon / the corona stay hot),
//   2. split toning: violet-teal tint in the shadows, a touch of warmth in the highlights,
//   3. lift: blacks sit on a warm violet near-black, never pure black.
// The ±0.5/255 ordered dither at the end is not grain: it is invisible and only stops 8-bit banding in the
// dark sky gradients.
import { Vector3, Color } from 'three';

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
    uShadowDesat: { value: 0.35 }, // chroma removed at the darkest end, fading out by mid-grey (0 = none)
    uChromaTrim: { value: 0.4 }, // chroma removed from everything below the bright-source range (max channel < 0.6)
    uShadowTint: { value: new Vector3(-0.003, 0.001, 0.008) }, // added in the shadows (display space)
    uHighTint: { value: new Vector3(1.02, 0.995, 0.97) }, // multiplied in the highlights
    uLift: { value: new Vector3(0.016, 0.013, 0.018) }, // display-space black level (a hint of warm violet)
    uGain: { value: new Vector3(1.0, 1.0, 1.0) },
    uGradeMix: { value: 1.0 }, // 0 = ungraded (A/B: ?grade=0)
    uFlash: { value: 0 }, // camera cut flash (early intro skip), 0..1 — ctx.camFade from camera/director.js
    uFlashColor: { value: new Vector3(1.0, 0.93, 0.84) }, // warm white, like a pyro flash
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
uniform float uShadowDesat;
uniform float uChromaTrim;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform vec3 uLift;
uniform vec3 uGain;
uniform float uGradeMix;
uniform float uFlash;
uniform vec3 uFlashColor;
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
  col = mix( vec3( l ), col, 1.0 - uShadowDesat * ( 1.0 - smoothstep( 0.02, 0.32, l ) ) );
  float mxc = max( col.r, max( col.g, col.b ) );
  col = mix( vec3( l ), col, 1.0 - uChromaTrim * ( 1.0 - smoothstep( 0.6, 0.95, mxc ) ) );
  col += uShadowTint * ( 1.0 - smoothstep( 0.0, 0.4, l ) );
  col *= mix( vec3( 1.0 ), uHighTint, smoothstep( 0.55, 1.0, l ) );
  col = clamp( col, 0.0, 1.0 );
  col = col * uGain + uLift * ( 1.0 - col );
  col = mix( ungraded, col, uGradeMix );
  col = mix( col, uFlashColor, uFlash );

  col += ( ditherHash( gl_FragCoord.xy ) - 0.5 ) / 255.0;
  gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}`,
};
