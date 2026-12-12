// Bullies Royale — shared atmosphere GLSL + constants (owned by the Atmosphere & Look builder).
//
// One "hell haze" model is shared by the sky dome, the far mountains, the particle shaders and the
// globally patched three.js fog chunks (see fogpatch.js), so geometry fading into fog always lands on
// exactly the colour of the sky behind it:
//   * exponential height fog (dense, lava-lit near the streets, thinning with altitude) + a thin base haze
//   * directional in-scattering toward the hell-sun (hot orange glow behind the tower)
//   * lava underglow tint that grows toward the ground.
// All colours are linear working-space HDR (pre exposure / tone mapping, which post.js applies).
import * as THREE from 'three';
import { PALETTE } from '../../config.js';

// Art bible §3: the burning black eclipse sits low in the sky at this direction.
export const SUN_DIR = new THREE.Vector3(0.25, 0.16, 1.0).normalize();

// Haze tuning. scene.fog.density is the ground-level extinction per metre; the height falloff and
// base fraction are baked into the shader as constants (three's fog chunks only expose colour+density).
export const FOG = {
  density: 0.0005, // extinction / m at street level (scene.fog.density)
  falloff: 1 / 220, // 1/m — dense, lava-lit street haze (scale height 220 m)
  highFalloff: 1 / 1400, // 1/m — thin high-altitude smoke layer (scale height 1.4 km)
  high: 0.12, // density of the high layer relative to the street layer
  floorY: 0, // street level
};

const lin = (hex, s = 1) => new THREE.Color(hex).multiplyScalar(s);
const v3 = (c) => `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(+x.toFixed(7)));

// scene.fog.color: the far haze seen side-on to the eclipse, a lifted dusky mauve (linear). References
// (refs/sky, refs/away) show night haze over a lit city as mauve/rose-grey (#886f73, #4c3645), never pure red;
// PALETTE.fog (#3a0a0c) is far too saturated and dark for a 5 km world (every frame read as one red).
// Displays as ~#544050 after ACES.
export const FOG_COLOR = new THREE.Color(0.075, 0.044, 0.058);

// Linear HDR colours of the haze model (shared by fog chunk, sky, mountains, particles).
export const HAZE = {
  gain: 1.0, // multiplier applied to scene.fog.color
  coolMul: new THREE.Vector3(0.72, 0.9, 1.3), // away from the eclipse the haze turns indigo-violet
  warm: new THREE.Color(0.13, 0.045, 0.016), // broad warming of the whole sun-facing hemisphere
  sun: new THREE.Color(1.0, 0.34, 0.09), // in-scatter toward the hell-sun
  sunCore: new THREE.Color(1.0, 0.6, 0.28).multiplyScalar(1.6), // tight forward lobe around the eclipse
  lava: new THREE.Color(0.16, 0.042, 0.014), // lava underglow of the street haze
  lavaFalloff: 1 / 140,
  neon: new THREE.Color(0.07, 0.018, 0.1), // magenta-violet neon glow band at sign height (cool counterweight)
  neonFalloff: 1 / 480,
};

// Unit vectors spanning the plane perpendicular to SUN_DIR (for polar coordinates around the sun).
const sunU = new THREE.Vector3().crossVectors(SUN_DIR, new THREE.Vector3(0, 1, 0)).normalize();
const sunV = new THREE.Vector3().crossVectors(sunU, SUN_DIR).normalize();

// Defines + functions. Guarded so a shader stage can include it more than once (e.g. through the fog
// chunk and directly) without redefinition errors.
export const GLSL_ATMO = /* glsl */ `
#ifndef BR_ATMO_GLSL
#define BR_ATMO_GLSL
#define BR_SUN_DIR vec3(${f(SUN_DIR.x)}, ${f(SUN_DIR.y)}, ${f(SUN_DIR.z)})
#define BR_SUN_U vec3(${f(sunU.x)}, ${f(sunU.y)}, ${f(sunU.z)})
#define BR_SUN_V vec3(${f(sunV.x)}, ${f(sunV.y)}, ${f(sunV.z)})
#define BR_FOG_FALLOFF ${f(FOG.falloff)}
#define BR_FOG_FALLOFF2 ${f(FOG.highFalloff)}
#define BR_FOG_HIGH ${f(FOG.high)}
#define BR_FOG_FLOOR ${f(FOG.floorY)}
#define BR_FOG_GAIN ${f(HAZE.gain)}
#define BR_HAZE_SUN ${v3(HAZE.sun)}
#define BR_HAZE_SUNCORE ${v3(HAZE.sunCore)}
#define BR_HAZE_LAVA ${v3(HAZE.lava)}
#define BR_LAVA_FALLOFF ${f(HAZE.lavaFalloff)}
#define BR_HAZE_NEON ${v3(HAZE.neon)}
#define BR_NEON_FALLOFF ${f(HAZE.neonFalloff)}
#define BR_HAZE_WARM ${v3(HAZE.warm)}
#define BR_HAZE_COOLMUL vec3(${f(HAZE.coolMul.x)}, ${f(HAZE.coolMul.y)}, ${f(HAZE.coolMul.z)})

// Optical depth of the haze between camera c and point p: analytic integral of
// density * ( exp(-k1 (y - floor)) + high * exp(-k2 (y - floor)) ) along the segment.
float brLayerOD( float k, float cy, float dy ) {
  float t = k * dy;
  float integ = abs( t ) > 0.002 ? ( 1.0 - exp( - t ) ) / t : 1.0 - 0.5 * t;
  return exp( - k * ( cy - BR_FOG_FLOOR ) ) * integ;
}
float brFogOD( vec3 c, vec3 p, float density ) {
  vec3 v = p - c;
  float L = length( v );
  return density * L * ( brLayerOD( BR_FOG_FALLOFF, c.y, v.y ) + BR_FOG_HIGH * brLayerOD( BR_FOG_FALLOFF2, c.y, v.y ) );
}

// In-scattered haze colour seen along direction dir; h = representative height of the haze crossed.
// Warm toward the eclipse, cool indigo-violet away from it (one constant fog colour looks fake), lava-orange
// near the streets with a magenta-violet neon band above it.
vec3 brFogTint( vec3 dir, float h, vec3 baseCol ) {
  float sd = dot( dir, BR_SUN_DIR );
  float s = max( sd, 0.0 );
  vec3 c = baseCol * BR_FOG_GAIN * mix( vec3( 1.0 ), BR_HAZE_COOLMUL, max( - sd, 0.0 ) );
  c += BR_HAZE_WARM * ( s * s * s );
  c += BR_HAZE_SUN * ( 0.18 * pow( s, 8.0 ) + 0.6 * pow( s, 40.0 ) );
  #ifndef BR_FOG_NO_CORE   // per-vertex users (big billboards) skip the razor-thin lobe: it can't be interpolated
    c += BR_HAZE_SUNCORE * pow( s, 300.0 );
  #endif
  float hh = max( h, 0.0 );
  c += BR_HAZE_LAVA * exp( - hh * BR_LAVA_FALLOFF );
  c += BR_HAZE_NEON * smoothstep( 15.0, 170.0, hh ) * exp( - hh * BR_NEON_FALLOFF );   // above the lava-lit street layer
  return c;
}

// rgb = haze colour, a = haze opacity, for a surface point p seen from camera c.
vec4 brHellFog( vec3 c, vec3 p, vec3 baseCol, float density ) {
  vec3 v = p - c;
  float L = max( length( v ), 1e-3 );
  float od = brFogOD( c, p, density );
  float h = mix( min( c.y, p.y ), max( c.y, p.y ), 0.3 );
  return vec4( brFogTint( v / L, h, baseCol ), 1.0 - exp( - od ) );
}
#endif
`;

// Cheap, precision-safe value noise (hash without sine) + fbm. highp needed for large domains.
export const GLSL_NOISE = /* glsl */ `
#ifndef BR_NOISE_GLSL
#define BR_NOISE_GLSL
float brHash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float brHash11( float p ) {
  p = fract( p * 0.1031 );
  p *= p + 33.33;
  p *= p + p;
  return fract( p );
}
float brNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 fr = fract( p );
  vec2 u = fr * fr * ( 3.0 - 2.0 * fr );
  float a = brHash12( i );
  float b = brHash12( i + vec2( 1.0, 0.0 ) );
  float c = brHash12( i + vec2( 0.0, 1.0 ) );
  float d = brHash12( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}
const mat2 BR_ROT = mat2( 0.80, 0.60, -0.60, 0.80 );
float brFbm3( vec2 p ) {
  float v = 0.5 * brNoise( p ); p = BR_ROT * p * 2.03 + 17.1;
  v += 0.25 * brNoise( p ); p = BR_ROT * p * 2.01 + 31.7;
  v += 0.125 * brNoise( p );
  return v / 0.875;
}
float brFbm5( vec2 p ) {
  float v = 0.0, a = 0.5;
  for ( int i = 0; i < 5; i ++ ) { v += a * brNoise( p ); p = BR_ROT * p * 2.03 + 17.1; a *= 0.5; }
  return v / 0.96875;
}
#endif
`;

export const COLORS = {
  skyTop: lin(PALETTE.skyTop, 1.0),
  skyMid: lin(PALETTE.skyMid, 1.0),
  skyHorizon: lin(PALETTE.skyHorizon, 1.0),
  smoke: lin(PALETTE.smoke, 1.0),
  lava: lin(PALETTE.lava, 1.0),
  lavaHot: lin(PALETTE.lavaHot, 1.0),
  ember: lin(PALETTE.ember, 1.0),
};
export { v3 as glslVec3, f as glslFloat };
