// Bullies Royale — street level: one big ground plane (MeshStandardMaterial + procedural street shader).
//   * block grid streets (asphalt), sidewalks, plaza paving, courtyards — classified from world x,z with
//     the same GRID constants the layout uses (no textures, no seams, no tiling repeats)
//   * wet asphalt: puddle field drives roughness 0.04..0.65, so scene.environment (hell sky) shows in puddles
//   * mirror reflections of the avenue's neon walls: the reflected view ray is intersected with the two
//     facade planes (|x| = 44) and looks up the wall glow map, blurred by roughness and distance
//   * avenue light map (lamp pools, kiosks, bridge lights, canal spill) + sodium pools on all other streets,
//     lava spill from rivers (ground-light map), glowing manholes, lane markings, crosswalks
import { CITY_GLSL } from './glsl.js';
import { GRID, AVE } from './layout.js';

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export function createGround(THREE, shared, size = 12000) {
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.0 });
  mat.name = 'BR.city.ground';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${CITY_GLSL}
#define AVE_HALF ${f(AVE.half)}
#define AVE_BANK ${f(AVE.bank)}
#define AVE_CURB ${f(AVE.curb)}
#define AVE_Z0 ${f(AVE.zFrom)}
#define AVE_Z1 ${f(AVE.zTo)}
#define ROW_PITCH ${f(GRID.rowPitch)}
#define ROW_HALF ${f((GRID.rowPitch - GRID.rowBlock) / 2)}
#define COL_PITCH ${f(GRID.colPitch)}
#define COL_HALF ${f((GRID.colPitch - GRID.colBlock) / 2)}
#define COL_FIRST ${f(GRID.firstCol + GRID.colBlock + (GRID.colPitch - GRID.colBlock) / 2)}
#define CENTRAL_HALF ${f(GRID.centralHalf)}
uniform float uTime;
uniform sampler2D uGlow;
uniform vec4 uGlowRect;
uniform sampler2D uGroundLight;
uniform float uGroundExtent;
uniform sampler2D uAveLight;      // avenue strip light map: x = (|x|-signed)/AVE_HALF, y = z
uniform float uCityR;             // the street grid ends here (basalt flats beyond)
uniform vec3 uIbl;                // z: look-dev debug (1 = emissive only, 2 = no emissive), shared with the facades
varying vec3 vWPos;
vec3 gGlow( float wallSide, float z, float y, float lod ) {
  float u = ( z - uGlowRect.x ) / ( uGlowRect.y - uGlowRect.x );
  if ( u < 0.0 || u > 1.0 || y < 0.0 || y > uGlowRect.z ) return vec3( 0.0 );
  float v = clamp( y / uGlowRect.z, 0.02, 0.98 ) * 0.5 + ( wallSide > 0.0 ? 0.5 : 0.0 );
  vec3 c = textureLod( uGlow, vec2( u, v ), lod ).rgb;
  return c * c * 8.0;
}
vec3 gGround( vec2 xz, float lod ) {
  vec3 c = textureLod( uGroundLight, xz / ( 2.0 * uGroundExtent ) + 0.5, lod ).rgb;
  return c * c * 8.0;
}
vec3 gAve( vec2 xz ) {
  vec2 uv = vec2( xz.x / ( 2.0 * AVE_HALF ) + 0.5, ( xz.y - AVE_Z0 ) / ( AVE_Z1 - AVE_Z0 ) );
  vec3 c = texture( uAveLight, uv ).rgb;
  return c * c * 8.0;
}
`)
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
  radiance *= brSpecOcc;
  iblIrradiance *= brDiffOcc;`)
      .replace('#include <lights_physical_fragment>', /* glsl */ `
float brSpecOcc = 1.0, brDiffOcc = 0.45;
{
  vec2 p = vWPos.xz;
  float ax = abs( p.x );
  float dist = length( vWPos - cameraPosition );
  vec2 pw = fwidth( p );
  float pix = max( pw.x, pw.y ); // metres per pixel
  bool aveZ = p.y > AVE_Z0 && p.y < AVE_Z1;
  bool onAve = aveZ && ax < AVE_HALF;
  // cross streets (E–W, centred on z = k * ROW_PITCH) and N–S streets
  float zc = p.y - ROW_PITCH * floor( p.y / ROW_PITCH + 0.5 );
  float dEW = abs( zc );
  float q = ax - COL_FIRST;
  float xc = q - COL_PITCH * floor( q / COL_PITCH + 0.5 );
  float dNS = ax > AVE_HALF + 80.0 ? abs( xc ) : 1e4;
  // central-column side streets where the avenue does not run
  float dCS = ( !aveZ && ax < AVE_HALF + 2.0 ) ? abs( ax - 0.5 * ( CENTRAL_HALF + AVE_HALF ) ) : 1e4;
  float rP = length( p );

  // surface classes: 0 courtyard, 1 sidewalk, 2 road
  float road = 0.0, walk = 0.0;
  if ( onAve ) {
    road = step( AVE_BANK, ax ) * ( 1.0 - step( AVE_CURB, ax ) );
    walk = step( AVE_CURB, ax );
  } else {
    float dS = min( min( dEW / ROW_HALF, dNS / COL_HALF ), dCS / 6.0 );
    road = 1.0 - step( 0.62, dS );
    walk = step( 0.62, dS ) * ( 1.0 - step( 1.0, dS ) );
  }
  if ( aveZ && ax < AVE_HALF + 0.5 && !onAve ) walk = 1.0;
  bool plaza = rP < 76.0;
  if ( plaza ) { road = 0.0; walk = 1.0; }

  // ---- base materials
  float n1 = cNoise( p * 0.9 );
  float n2 = cFbm( p * 0.07 );
  vec3 asphalt = vec3( 0.03, 0.028, 0.03 ) * ( 0.75 + 0.5 * n1 );
  vec3 paving = vec3( 0.075, 0.066, 0.064 ) * ( 0.8 + 0.3 * n1 );
  vec3 court = vec3( 0.045, 0.04, 0.04 ) * ( 0.8 + 0.4 * n2 );
  // sidewalk / plaza slabs
  vec2 sl = abs( fract( p / 1.8 ) - 0.5 );
  float joint = 1.0 - smoothstep( 0.0, 0.03 + pix * 0.6, 0.5 - max( sl.x, sl.y ) );
  paving *= 1.0 - 0.45 * joint * ( 1.0 - smoothstep( 0.3, 1.0, pix ) );
  if ( plaza ) {
    float ring = abs( fract( rP / 6.0 ) - 0.5 );
    paving *= 0.85 + 0.3 * smoothstep( 0.42, 0.5, ring );
  }
  vec3 alb = mix( court, paving, walk );
  alb = mix( alb, asphalt, road );
  float outside = smoothstep( uCityR - 120.0, uCityR + 80.0, rP );
  road *= 1.0 - outside; walk *= 1.0 - outside;
  alb = mix( alb, vec3( 0.022, 0.018, 0.018 ) * ( 0.7 + 0.6 * n2 ), outside );

  // ---- wetness: puddles everywhere on roads, damp sidewalks
  float puddle = smoothstep( 0.48, 0.62, n2 + 0.08 * cNoise( p * 0.4 ) );
  float wet = mix( 0.35, 1.0, puddle ) * road + 0.4 * walk * puddle;
  if ( onAve ) wet = max( wet, road * 0.55 );
  float rough = mix( 0.85, 0.62, road );
  rough = mix( rough, 0.035, wet * ( 0.4 + 0.6 * puddle ) );
  alb *= 1.0 - 0.45 * wet;

  // ---- markings (avenue lanes, crosswalks, cross-street centre lines), faded and broken
  float fade = 1.0 - smoothstep( 0.15, 0.6, pix );
  float wear = smoothstep( 0.25, 0.6, cNoise( p * 0.35 ) );
  float mark = 0.0;
  vec3 markC = vec3( 0.42, 0.4, 0.36 );
  if ( onAve && road > 0.5 ) {
    float lane = ( ax - AVE_BANK ) / 6.1;
    float lf = abs( fract( lane ) - 0.5 );
    float dash = step( 0.5, fract( p.y / 12.0 ) );
    mark += ( 1.0 - smoothstep( 0.0, 0.025 + pix * 0.1, 0.5 - lf ) ) * dash * step( 0.9, lane ) * step( lane, 3.5 );
    mark += 1.0 - smoothstep( 0.12, 0.12 + pix, abs( ax - AVE_BANK - 0.8 ) );
    // crosswalk where the cross streets meet the avenue
    if ( dEW > 6.0 && dEW < 10.0 ) mark += step( 0.5, fract( p.x / 1.3 ) );
  } else if ( road > 0.5 && dEW < ROW_HALF ) {
    float dashE = step( 0.45, fract( p.x / 9.0 ) );
    mark += ( 1.0 - smoothstep( 0.1, 0.1 + pix, dEW ) ) * dashE;
    markC = vec3( 0.45, 0.3, 0.06 );
  }
  mark = clamp( mark, 0.0, 1.0 ) * fade * wear;
  alb = mix( alb, markC * ( 1.0 - 0.4 * wet ), mark );
  rough = mix( rough, 0.5, mark * 0.5 );

  vec3 emit = vec3( 0.0 );
  // ---- sodium pools on ordinary streets (lamps every 30 m along both kerbs), fade to a glow line far away
  if ( !onAve && road + walk > 0.0 ) {
    float lz = zc - sign( zc ) * ( ROW_HALF - 2.0 );
    float lx = p.x - 30.0 * floor( p.x / 30.0 + 0.5 );
    float poolE = exp( - ( lx * lx + lz * lz ) / 55.0 ) * step( dEW, ROW_HALF + 3.0 );
    float lxn = xc - sign( xc ) * ( COL_HALF - 2.0 );
    float lzn = p.y - 30.0 * floor( p.y / 30.0 + 0.5 );
    float poolN = exp( - ( lxn * lxn + lzn * lzn ) / 55.0 ) * step( dNS, COL_HALF + 3.0 );
    float pools = max( poolE, poolN );
    float lineGlow = ( 1.0 - smoothstep( 0.0, 1.0, min( dEW / ROW_HALF, dNS / COL_HALF ) ) ) * 0.12;
    pools = mix( pools, lineGlow + 0.08, smoothstep( 1.0, 5.0, pix ) );
    emit += vec3( 1.0, 0.5, 0.16 ) * pools * 0.55 * ( 0.6 + 0.4 * wet );
  }
  // ---- avenue: lamp pools / kiosks / bridge lights (avenue light map) + canal spill
  if ( onAve ) {
    // light pools: diffuse bounce off the paving + a glossy sheen where it is wet
    vec3 eAve = gAve( p ) * ( alb * 7.0 + 0.35 * wet );
    if ( abs( uIbl.z - 5.0 ) < 0.5 ) eAve *= 0.0;
    emit += eAve;
    float dc = max( ax - 8.0, 0.0 );
    emit += vec3( 1.0, 0.28, 0.05 ) * 1.6 * exp( - dc / 3.5 ) * ( 0.85 + 0.15 * sin( uTime * 1.1 + p.y * 0.03 ) );
  }
  // ---- lava rivers, distant fires (coarse top-down map; the avenue has its own sharp map above)
  if ( !onAve ) emit += gGround( p, 0.5 ) * 0.45 * ( road + walk * 0.7 + 0.2 );
  // ---- manholes venting lava light
  {
    vec2 mc = onAve ? vec2( sign( p.x ) * 22.0, 40.0 * floor( p.y / 40.0 ) + 20.0 ) : vec2( 60.0 * floor( p.x / 60.0 ) + 30.0, p.y - zc + 3.0 );
    float dm = length( p - mc );
    if ( ( onAve || dEW < ROW_HALF ) && pix < 1.2 ) {
      float hole = 1.0 - smoothstep( 0.62, 0.7, dm );
      float grate = step( 0.5, fract( ( p.x - mc.x ) * 3.0 ) );
      float pulse = 0.6 + 0.4 * sin( uTime * 2.0 + mc.y * 0.7 );
      emit += vec3( 1.0, 0.3, 0.05 ) * hole * ( 0.4 + 1.6 * grate ) * pulse * 1.5;
      emit += vec3( 1.0, 0.25, 0.04 ) * exp( - dm * dm / 3.0 ) * 0.35 * pulse;
      alb *= 1.0 - hole * 0.6;
    }
  }

  // ---- mirror reflection of the neon walls in the wet avenue (and the first stretch of cross streets)
  vec3 V = normalize( vWPos - cameraPosition );
  vec3 R = vec3( V.x, - V.y, V.z );
  // the sky is only seen in reflections that clear the surrounding roofline
  brSpecOcc = 0.12 + 0.88 * smoothstep( 0.12, 0.6, R.y );
  if ( plaza ) brSpecOcc = 0.6 + 0.4 * brSpecOcc;
  if ( aveZ && ax < AVE_HALF + 70.0 ) {
    float wallSide = R.x >= 0.0 ? 1.0 : -1.0;
    float wallX = wallSide * AVE_HALF;
    float s = ( wallX - p.x ) / ( abs( R.x ) < 1e-3 ? 1e-3 * wallSide : R.x );
    if ( s > 0.0 && ax < AVE_HALF ) {
      vec3 hit = vWPos + R * s;
      // rays that hit the canyon walls below their roofline do not see the sky, nor do rays running
      // down the avenue below the tower / skyline at its end
      float toEnd = max( AVE_Z1 - p.y, 1.0 );
      float clearEnd = R.z > 0.0 ? smoothstep( 0.9, 1.6, R.y * toEnd / ( abs( R.z ) * 300.0 ) ) : 1.0;
      brSpecOcc = ( 0.06 + 0.94 * smoothstep( 160.0, 300.0, hit.y ) ) * mix( 0.15, 1.0, clearEnd );
      // sharp in standing water, smeared on damp asphalt; blur grows with the reflected distance
      float mirror = wet * ( 0.25 + 0.75 * puddle );
      float lod = mix( 4.5, 0.6, mirror ) + log2( 1.0 + s / 40.0 ) * 0.8;
      vec3 refl = gGlow( wallSide, hit.z, hit.y, lod );
      // vertical smear: wet streets stretch reflections along the view direction
      refl += gGlow( wallSide, hit.z + R.z * 14.0, hit.y * 1.3, lod + 1.0 ) * 0.5;
      float cosv = max( - V.y, 0.0 );
      float fres = 0.04 + 0.96 * pow( 1.0 - cosv, 5.0 );
      emit += refl * fres * ( 0.1 + 0.9 * mirror ) * 0.9 * ( abs( uIbl.z - 6.0 ) < 0.5 ? 0.0 : 1.0 );
    }
  }
  if ( outside > 0.0 ) {
    // cooling lava veins in the basalt beyond the last blocks
    // (fixed width in metres, antialiased, fading to its coverage average once a vein is sub-pixel;
    // only ~35% of the cell borders are still hot) + a sparse grid of sodium slum lights, so the
    // flats read as the sprawl continuing into the haze rather than a glittering sea
    vec2 cv = cCells( p * 0.009 );
    float cpx = pix * 0.009;
    float vein = 1.0 - smoothstep( 0.012 - cpx, 0.012 + cpx, cv.x );
    vein = mix( vein, 0.03, smoothstep( 0.01, 0.04, cpx ) );
    float hot = step( 0.65, cH12( vec2( cv.y, 3.0 ) ) ) * ( 0.5 + cH12( vec2( cv.y, 7.0 ) ) );
    vec2 sc = floor( p / 60.0 );
    vec2 sf = fract( p / 60.0 ) - 0.5 - ( cH22( sc + 5.0 ) - 0.5 ) * 0.6;
    float lamp = step( 0.7, cH12( sc + 11.0 ) ) * exp( - dot( sf, sf ) * 100.0 );
    lamp = mix( lamp, 0.3 * 0.0314, smoothstep( 2.0, 6.0, pix ) );
    vec3 outE = vec3( 1.0, 0.2, 0.025 ) * vein * hot * 0.7 + vec3( 1.0, 0.5, 0.18 ) * lamp * 0.6;
    emit = mix( emit, outE, outside );
    rough = mix( rough, 0.8, outside );
  }
  diffuseColor.rgb = alb;
  roughnessFactor = rough;
  metalnessFactor = 0.0;
  totalEmissiveRadiance += emit;
  if ( uIbl.z > 0.5 && uIbl.z < 1.5 ) { diffuseColor.rgb = vec3( 0.0 ); roughnessFactor = 1.0; brSpecOcc = 0.0; }
  if ( abs( uIbl.z - 2.0 ) < 0.5 ) totalEmissiveRadiance = vec3( 0.0 );
}
#include <lights_physical_fragment>`);
  };
  mat.customProgramCacheKey = () => 'BR.city.ground.v1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BR.city.ground';
  mesh.frustumCulled = false;
  return mesh;
}
