// Bullies Royale — infernal sky dome: blood-red gradient, churning fire-lit smoke ceiling, the black
// eclipse hell-sun with a roaring corona, crepuscular streaks, in-cloud lightning, and (env mode only)
// a fake burning city in the lower hemisphere for the PMREM reflections.
//
// Rendered as a camera-centred direction box pinned to the far plane and drawn after all opaque geometry
// (renderOrder 1000, depth test <=, no depth write): effectively at infinity, and only uncovered pixels
// run the (expensive) sky shader. The haze toward the horizon
// uses the same model as the global fog (glsl.js) so the fogged skyline melts seamlessly into it.
import * as THREE from 'three';
import { GLSL_ATMO, GLSL_NOISE, COLORS, glslVec3 as v3 } from './glsl.js';

// Linear HDR (pre-exposure). Calibrated against ACES (exposure 1.05): 0.015 ≈ warm near-black,
// 0.05 ≈ dusky mauve, 0.1 ≈ mid haze, 0.5 ≈ hot orange. Saturation is kept for the eclipse, fire and neon;
// smoke and open sky are low-chroma violet/mauve greys (see refs/sky, refs/away).
const C = {
  top: new THREE.Color(0.016, 0.011, 0.02), // zenith: violet near-black, never pure black
  mid: new THREE.Color(0.042, 0.027, 0.046), // mid sky, side-on/away from the eclipse: smoky mauve-violet
  midWarm: new THREE.Color(0.095, 0.043, 0.032), // mid sky on the eclipse side: rust-mauve
  smoke: new THREE.Color(0.017, 0.012, 0.017), // unlit smoke body
  fire: new THREE.Color(0.38, 0.12, 0.06), // cloud base lit by fires / lava fields: oxide / rose-orange
  fireHot: new THREE.Color(1.1, 0.40, 0.12),
  neonA: new THREE.Color(0.15, 0.03, 0.15), // cloud base over the city: magenta neon spill
  neonB: new THREE.Color(0.05, 0.05, 0.17), // ... and blue-violet districts
  flash: new THREE.Color(0xc9a8ff).multiplyScalar(5.0),
  coronaHot: new THREE.Color(1.0, 0.82, 0.6).multiplyScalar(7.0),
  corona: new THREE.Color(1.0, 0.45, 0.13).multiplyScalar(2.6),
  coronaDeep: new THREE.Color(1.0, 0.2, 0.05).multiplyScalar(1.3),
  halo: new THREE.Color(1.0, 0.32, 0.09).multiplyScalar(0.45),
  disc: new THREE.Color(0x120203).multiplyScalar(0.06),
  erupt: new THREE.Color(1.0, 0.3, 0.06).multiplyScalar(1.6),
};

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  // Direction-only transform: rotation part of the view matrix, w = 0 drops the translation.
  vec4 clip = projectionMatrix * vec4( mat3( viewMatrix ) * position, 0.0 );
  // Pin to (just inside) the far plane: drawn after the opaque pass with depthFunc <=, so early-z skips
  // every pixel already covered by the city / ring / fighters (the sky shader is the priciest pixel).
  clip.z = clip.w * 0.999999;
  gl_Position = clip;
}`;

const fragmentShader = /* glsl */ `
#define NUM_VOLC 5
varying vec3 vDir;
uniform float uTime;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform float uBolt;
uniform float uEnv;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCamPos;
uniform vec4 uVolc[ NUM_VOLC ]; // crater summit xyz, w = eruption strength
${GLSL_ATMO}
${GLSL_NOISE}
#define SKY_TOP ${v3(C.top)}
#define SKY_MID ${v3(C.mid)}
#define SKY_MID_WARM ${v3(C.midWarm)}
#define SMOKE ${v3(C.smoke)}
#define FIRE ${v3(C.fire)}
#define FIRE_HOT ${v3(C.fireHot)}
#define NEON_A ${v3(C.neonA)}
#define NEON_B ${v3(C.neonB)}
#define DECK_Y 1700.0
#define FLASH_COL ${v3(C.flash)}
#define CORONA_HOT ${v3(C.coronaHot)}
#define CORONA ${v3(C.corona)}
#define CORONA_DEEP ${v3(C.coronaDeep)}
#define HALO ${v3(C.halo)}
#define DISC ${v3(C.disc)}
#define ERUPT ${v3(C.erupt)}
#define SUN_R 0.068

// Fbm sampled on a circle (periodic in angle) — for the crepuscular rays.
float ringNoise( float th, float freq, vec2 off ) {
  return brFbm3( vec2( cos( th ), sin( th ) ) * freq + off );
}
// Value noise that tiles with period P along x (lattice units) — seamless flames around the disc.
float tileNoise( vec2 p, float P ) {
  vec2 i = floor( p );
  vec2 fr = fract( p );
  vec2 u = fr * fr * ( 3.0 - 2.0 * fr );
  float x0 = mod( i.x, P ), x1 = mod( i.x + 1.0, P );
  float a = brHash12( vec2( x0, i.y ) ), b = brHash12( vec2( x1, i.y ) );
  float c = brHash12( vec2( x0, i.y + 1.0 ) ), dd = brHash12( vec2( x1, i.y + 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, dd, u.x ), u.y );
}
// Flame tongues licking outward from the eclipse limb. u = angle/2pi in [0,1), x = radial distance.
float coronaFlames( float u, float x, float t ) {
  float f = 0.0, amp = 0.5, P = 18.0;
  vec2 p = vec2( u * P, x * 2.2 - t * 0.9 );
  for ( int i = 0; i < 3; i ++ ) {
    f += amp * tileNoise( p, P );
    P *= 2.0; p = vec2( p.x * 2.0, p.y * 2.0 + 3.1 ); amp *= 0.5;
  }
  return f / 0.875;
}

void main() {
  vec3 d = normalize( vDir );
  float h = d.y;
  float t = uTime;
  float up = clamp( h, 0.0, 1.0 );
  float cs = dot( d, BR_SUN_DIR );

  // horizontal "toward the eclipse" factor: the sun side of the sky is hot, the far side cool
  vec2 dh = normalize( d.xz + 1e-5 );
  float warmSide = smoothstep( 0.15, 0.98, dot( dh, normalize( BR_SUN_DIR.xz ) ) );

  // ---- 1. base gradient: violet near-black zenith -> smoky mauve (rust on the eclipse side)
  vec3 midCol = mix( SKY_MID, SKY_MID_WARM, warmSide * warmSide );
  vec3 col = mix( midCol, SKY_TOP, smoothstep( 0.04, 0.6, up ) );

  // ---- 2. horizon haze: identical model to the scene fog, ray to "infinity" (8 km) or to the ground
  float dist = 8000.0;
  if ( h < 0.0 ) dist = min( dist, ( uCamPos.y - BR_FOG_FLOOR ) / max( - h, 1e-4 ) );
  vec4 haze = brHellFog( uCamPos, uCamPos + d * dist, uFogColor, uFogDensity );
  float hazeA = haze.a;
  if ( h < 0.0 ) {
    // ray-cast hell plain at street level: scorched dark crust cracked by lava fields, seen through the haze
    vec3 gp = uCamPos + d * dist;
    float lf = brFbm3( gp.xz * 0.0011 + 4.0 );
    float cracks = smoothstep( 0.035, 0.0, abs( brNoise( gp.xz * 0.006 ) - 0.5 ) );
    float lava = smoothstep( 0.58, 0.8, lf ) + cracks * smoothstep( 0.45, 0.62, lf ) * 0.6;
    col = vec3( 0.02, 0.012, 0.012 ) + vec3( 1.0, 0.22, 0.03 ) * lava * ( 1.2 + 0.4 * sin( t * 0.7 + lf * 20.0 ) );
    if ( dist >= 8000.0 ) hazeA = 1.0;
  }
  col = mix( col, haze.rgb, hazeA );

  // ---- 3. churning smoke ceiling lit from beneath: neon spill over the city, hellfire beyond it and
  //         toward the eclipse. Domain-warped fbm on a deck at DECK_Y (parallax with the camera),
  //         composited over the haze and dissolving into it toward the horizon.
  float cloud = 0.0;
  if ( h > -0.02 ) {
    float hh = max( h, 0.0 ) + 0.07;
    float dz = max( DECK_Y - uCamPos.y, 300.0 );
    vec2 hit = uCamPos.xz + d.xz * ( dz / hh );          // where the view ray meets the deck (m)
    vec2 uv = hit * ( 0.55 / 1500.0 );
    uv += vec2( 0.012, 0.022 ) * t;                      // slow drift
    vec2 q = vec2( brFbm3( uv * 0.45 + vec2( 0.0, t * 0.012 ) ),
                   brFbm3( uv * 0.45 + vec2( 5.2, 1.3 ) - vec2( t * 0.010, 0.0 ) ) );
    vec2 w = uv + 2.4 * q + vec2( t * 0.02, - t * 0.008 );
    float n = brFbm5( w );
    // second tap displaced toward the horizon -> billow relief (bright undersides, dark tops)
    float n2 = brFbm3( w + dh * 0.12 );
    cloud = smoothstep( 0.26, 0.62, n );
    float relief = clamp( ( n - n2 ) * 7.0 + 0.3, 0.0, 1.0 );
    relief *= relief;
    // what lights the deck from below: the city's neon (within ~3.5 km of the tower), big fires, the horizon
    float cityGlow = smoothstep( 4200.0, 900.0, length( hit ) );
    float zone = smoothstep( 0.45, 0.9, brNoise( uv * 0.1 + q * 0.7 + 3.7 ) );
    float horizonLit = exp( - up * 4.0 );
    float sunLit = pow( max( cs, 0.0 ), 10.0 );
    // lava streets light the whole deck a dull oxide; big fires light hot zones; neon districts spill
    // magenta / blue-violet in patches (not an even wash)
    float fireAmt = 0.14 + 0.6 * horizonLit * ( 0.25 + 0.75 * warmSide ) + 1.0 * zone * ( 0.2 + horizonLit );
    float nz = brNoise( hit * 0.00035 + 9.1 );
    vec3 neon = mix( NEON_A, NEON_B, smoothstep( 0.45, 0.75, nz ) ) * smoothstep( 0.25, 0.6, abs( nz - 0.5 ) * 2.0 + 0.2 );
    vec3 under = FIRE * fireAmt + neon * cityGlow * ( 1.0 - 0.5 * warmSide * horizonLit ) * 1.3 + FIRE_HOT * sunLit * 0.5;
    vec3 cloudCol = SMOKE * ( 0.7 + 0.6 * n ) + under * ( 0.2 + 0.8 * relief );
    cloudCol *= mix( 1.0, 0.4, smoothstep( 0.62, 0.95, n ) );               // thick cores self-shadow
    cloudCol += FIRE_HOT * sunLit * cloud * pow( 1.0 - cloud, 2.0 ) * 3.0;  // backlit (fire) lining
    // lightning flash lighting the inside of the clouds
    float fdot = dot( d, uFlashDir ) - 1.0;
    float fl = uFlash * ( exp( fdot * 70.0 ) + 0.06 * exp( fdot * 14.0 ) );
    cloudCol += FLASH_COL * 0.32 * fl * ( 0.12 + 1.8 * n * n );
    col += FLASH_COL * 0.004 * uFlash;
    // aerial perspective of the deck itself: far deck melts into the horizon haze
    float deckVis = smoothstep( -0.01, 0.2, h );
    cloudCol = mix( haze.rgb * 0.85, cloudCol, deckVis );
    col = mix( col, cloudCol, cloud * ( 0.35 + 0.65 * deckVis ) );
  }

  // ---- 3b. eruption glow: each crater lights its ash column and the cloud base above it
  if ( uEnv < 0.5 && h > -0.02 ) {
    for ( int i = 0; i < NUM_VOLC; i ++ ) {
      vec3 vp = uVolc[ i ].xyz - uCamPos;
      float dv = length( vp );
      vec3 vd = vp / dv;
      vec3 hz = normalize( vec3( vd.x, 0.0, vd.z ) );
      if ( dot( d.xz, hz.xz ) <= 0.0 ) continue;
      float sc = 4800.0 / dv;                            // angular scale of a ~1.5 km plume
      float dx = dot( d, vec3( hz.z, 0.0, - hz.x ) ) / sc;
      float dy = ( d.y - vd.y ) / sc;
      float wid = 0.025 + max( dy, 0.0 ) * 0.42;
      float column = exp( - dx * dx / ( wid * wid ) ) * exp( - max( dy, 0.0 ) * 5.5 ) * smoothstep( -0.012, 0.004, dy );
      float bloomGlow = exp( - ( dx * dx + dy * dy ) / 0.03 );
      float flick = 0.8 + 0.2 * sin( uTime * 4.7 + float( i ) * 1.7 ) * sin( uTime * 2.3 + float( i ) );
      col += ERUPT * ( column * 0.9 + bloomGlow * 0.35 ) * uVolc[ i ].w * flick * ( 1.0 - 0.5 * cloud * smoothstep( 0.1, 0.3, dy ) );
    }
  }

  // ---- 3c. forked lightning bolt from the flash point down to the horizon (some strikes only)
  if ( uEnv < 0.5 && uFlash > 0.05 && uBolt > 0.45 ) {
    vec3 fd = uFlashDir;
    vec3 rgt = normalize( vec3( fd.z, 0.0, - fd.x ) );
    float bx = dot( d, rgt );
    float by = d.y;
    float seed = uBolt * 97.0;
    if ( dot( d.xz, fd.xz ) > 0.0 && by < fd.y && by > -0.02 ) {
      float yy = ( fd.y - by );
      float path = ( brNoise( vec2( yy * 9.0, seed ) ) - 0.5 ) * 0.09 + ( brNoise( vec2( yy * 40.0, seed + 5.0 ) ) - 0.5 ) * 0.025
                 + ( brNoise( vec2( yy * 160.0, seed + 9.0 ) ) - 0.5 ) * 0.006;
      float dx = abs( bx - path );
      float split = fd.y * 0.45;
      float branch = path + ( by < split ? 0.0 : 1e3 ) + ( split - by ) * ( uBolt > 0.7 ? 0.6 : -0.6 ) + ( brNoise( vec2( yy * 60.0, seed + 2.0 ) ) - 0.5 ) * 0.02;
      dx = min( dx, abs( bx - branch ) * 1.6 );
      float core = smoothstep( 0.0022, 0.0, dx );
      float glow = exp( - dx * 160.0 );
      float fade = smoothstep( -0.02, 0.03, by ) * smoothstep( 0.0, 0.03, yy );
      col += FLASH_COL * ( core * 4.0 + glow * 0.35 ) * min( uFlash, 1.0 ) * fade;
    }
  }

  // ---- 4. crepuscular streaks radiating from the eclipse through the haze
  float a = acos( clamp( cs, -1.0, 1.0 ) );          // angular distance to the sun (rad)
  float th = atan( dot( d, BR_SUN_V ), dot( d, BR_SUN_U ) );
  if ( uEnv < 0.5 ) {
    float rays = smoothstep( 0.4, 0.85, ringNoise( th, 11.0, vec2( t * 0.008, 0.0 ) ) );
    float rf = exp( - a * 3.0 ) * ( 1.0 - exp( - a * 12.0 ) ) * ( 0.3 + 0.7 * hazeA ) * smoothstep( -0.01, 0.06, h );
    col *= 1.0 + ( rays - 0.4 ) * 0.5 * rf;
    col += BR_HAZE_SUN * rays * rf * 0.05;
  }

  // ---- 5. the hell-sun: black disc, thin white-gold limb, flame tongues, faint streamers, halo.
  //         Kept below the white clip so the tone mapper preserves gold -> orange -> red (refs/lava: hot
  //         cores desaturate to white-yellow only in a thin band).
  {
    float x = ( a - SUN_R ) / SUN_R;               // distance beyond the limb in disc radii
    float u = th / 6.2831853 + 0.5;
    float roar = 1.0 + 0.1 * sin( t * 2.3 ) + 0.06 * sin( t * 5.1 + 1.3 );
    vec3 sun = vec3( 0.0 );
    if ( x > -0.05 && x < 4.0 ) {
      float xf = max( x, 0.0 );
      float fl = coronaFlames( u, xf, t );
      // flame tongues: reach further where fl is high, thin out and redden toward the tips
      float tongue = smoothstep( 0.0, 0.22, fl - 0.12 - xf * 0.55 );
      float limb = exp( - xf * 30.0 );                              // razor-thin white-hot limb
      float streamer = tileNoise( vec2( u * 56.0, t * 0.04 ), 56.0 );
      streamer = streamer * streamer * streamer * exp( - xf * 1.1 ) * smoothstep( 0.0, 0.25, xf );
      sun += CORONA_HOT * limb * ( 0.45 + 0.7 * fl );
      sun += mix( CORONA, CORONA_DEEP, smoothstep( 0.0, 0.8, xf ) ) * tongue * exp( - xf * 0.8 ) * 1.25;
      sun += CORONA * exp( - xf * 3.0 ) * 0.35;                     // soft inner glow under the flames
      sun += CORONA_DEEP * streamer * 0.9;
      sun *= roar;
    }
    sun += HALO * ( exp( - a / 0.25 ) * 0.6 + exp( - a / 0.09 ) * 1.6 );
    float cloudVeil = 1.0 - 0.6 * cloud * smoothstep( 0.1, 0.22, h );
    col += sun * cloudVeil * ( uEnv > 0.5 ? 0.35 : 1.0 );
    // the black disc (eclipse) with a faint mottled ember surface
    float disc = smoothstep( SUN_R, SUN_R * 0.985, a );
    float mott = 0.5;
    if ( disc > 0.0 ) mott = brFbm3( vec2( dot( d, BR_SUN_U ), dot( d, BR_SUN_V ) ) / SUN_R * 3.0 + vec2( t * 0.03, 0.0 ) );
    // Slightly negative in the HDR buffer on purpose: cancels the bloom/glare veil that the low-res
    // bloom smears over the disc, so the eclipse still reads pitch black (the grade clamps at 0).
    vec3 discCol = DISC * ( 0.6 + mott ) + CORONA_DEEP * 0.04 * pow( a / SUN_R, 8.0 ) - ( uEnv > 0.5 ? vec3( 0.0 ) : vec3( 0.45, 0.3, 0.15 ) );
    col = mix( col, discCol, disc );
  }

  // ---- 6. env-map only: fake burning city below the horizon (lava glow + neon specks)
  if ( uEnv > 0.5 && h < 0.02 ) {
    float g = clamp( - h, 0.0, 1.0 );
    vec2 p = d.xz / max( - h, 0.04 );
    float lava = smoothstep( 0.55, 0.9, brNoise( p * 1.5 ) ) * 2.5;
    float specks = step( 0.93, brHash12( floor( d.xz * 60.0 ) ) );
    vec3 neon = mix( vec3( 1.0, 0.05, 0.35 ), vec3( 0.0, 0.8, 1.0 ), step( 0.5, brHash12( floor( d.xz * 60.0 ) + 7.0 ) ) );
    vec3 city = vec3( 0.03, 0.006, 0.004 ) + FIRE * lava * ( 0.3 + 0.7 * g ) + neon * specks * 3.0 * ( 1.0 - g * 0.6 );
    col = mix( col, city, smoothstep( 0.02, -0.06, h ) );
  }

  gl_FragColor = vec4( col, 1.0 );
  // only active when rendering straight to the canvas (?nopost=1); no-ops in the HDR post path
  #ifdef TONE_MAPPING
    gl_FragColor.rgb = max( gl_FragColor.rgb, 0.0 );
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(ctx) {
  const { scene } = ctx;
  const uniforms = {
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uFlashDir: { value: new THREE.Vector3(0, 0.5, 1).normalize() },
    uBolt: { value: 0 },
    uEnv: { value: 0 },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.0005 },
    uCamPos: { value: new THREE.Vector3() },
    uVolc: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };
  const material = new THREE.ShaderMaterial({
    name: 'BR.sky',
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    fog: false,
  });
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'BR.skyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000; // last opaque; transparents (embers, smoke, glass) still blend over it
  mesh.matrixAutoUpdate = false;
  // keep the haze anchor (camera position) current for whichever camera renders the dome
  mesh.onBeforeRender = (renderer, sc, camera) => { uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld); };
  scene.add(mesh);
  return { mesh, material, uniforms };
}
