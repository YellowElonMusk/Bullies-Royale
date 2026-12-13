// Bullies Royale — the ONE shared building material: MeshStandardMaterial (PBR, scene.environment
// reflections, hemisphere/key lights, hell fog) patched with procedural facades driven by world-space
// facade coordinates (see geo.js vertex layout):
//   * window grid per style (art-deco piers, glass curtain wall, brutalist slits, residential balconies,
//     gothic lancets, glowing sphere panels), random lit/unlit rooms, lit floor bands, dead floors,
//     warm / cool / neon tints, rare flickering windows, lit storefronts at street level
//   * multi-scale LOD: when a window column / floor shrinks below ~2 px it fades to its average so far
//     towers shimmer-free resolve to lit floor bands, then to a uniform glow
//   * emissive kinds: neon trims (static / blink / chase / pulse), blinking aircraft beacons,
//     uplit (floodlit) crowns
//   * canyon light: avenue-facing facades are lit by the opposite wall's signs (glow map) and their glass
//     mirrors it; every facade gets lava / street underglow from the top-down ground-light map.
import { CITY_GLSL } from './glsl.js';

export function createFacadeMaterial(THREE, shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  mat.name = 'BR.city.facade';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
attribute vec4 aInfo;
attribute vec3 aCol;
attribute vec2 aFace;
varying vec4 vInfo;
varying vec3 vCol;
varying vec2 vFace;
varying vec2 vFac;
varying vec3 vWPos;
varying vec3 vWNrm;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vInfo = aInfo; vCol = aCol; vFace = aFace; vFac = uv;
vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vWNrm = normalize( mat3( modelMatrix ) * objectNormal );`);

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${CITY_GLSL}
uniform float uTime;
uniform float uWinGain;
uniform vec3 uIbl;              // x: IBL specular scale, y: IBL diffuse scale, z: debug view (1 = emissive only,
                                // 2 = no emissive, 5 = no canyon fill / underglow, 6 = no wet-street mirror)
uniform sampler2D uGlow;        // avenue walls: x = (z - zFrom)/(zTo - zFrom), y: left wall [0,.5], right wall [.5,1]
uniform vec4 uGlowRect;         // zFrom, zTo, yMax, wall |x|
uniform sampler2D uGroundLight; // top-down light from lava / lamps, sqrt-encoded, x8
uniform float uGroundExtent;    // half size of the ground-light map in metres
varying vec4 vInfo;
varying vec3 vCol;
varying vec2 vFace;
varying vec2 vFac;
varying vec3 vWPos;
varying vec3 vWNrm;

vec3 brGlowSample( float wallSide, float z, float y, float lod ) {
  float u = ( z - uGlowRect.x ) / ( uGlowRect.y - uGlowRect.x );
  float v = clamp( y / uGlowRect.z, 0.02, 0.98 ) * 0.5 + ( wallSide > 0.0 ? 0.5 : 0.0 );
  if ( u < 0.0 || u > 1.0 ) return vec3( 0.0 );
  vec3 c = textureLod( uGlow, vec2( u, v ), lod ).rgb;
  return c * c * 8.0;
}
vec3 brGroundLight( vec2 xz, float lod ) {
  vec2 uv = xz / ( 2.0 * uGroundExtent ) + 0.5;
  vec3 c = textureLod( uGroundLight, uv, lod ).rgb;
  return c * c * 8.0;
}
// window tints: warm tungsten / warm white / cool LED / neon apartments
vec3 brTint( float h, int style ) {
  if ( style == 1 ) return h < 0.3 ? vec3( 0.72, 0.8, 1.0 ) : h < 0.62 ? vec3( 1.0, 0.74, 0.48 ) : h < 0.88 ? vec3( 1.0, 0.56, 0.26 ) : h < 0.95 ? vec3( 0.3, 0.9, 1.0 ) : vec3( 1.0, 0.3, 0.7 );
  if ( style == 2 ) return h < 0.7 ? vec3( 1.0, 0.45, 0.12 ) : h < 0.9 ? vec3( 1.0, 0.2, 0.05 ) : vec3( 1.0, 0.75, 0.45 );
  if ( style == 3 ) return h < 0.55 ? vec3( 1.0, 0.6, 0.3 ) : h < 0.8 ? vec3( 1.0, 0.8, 0.58 ) : h < 0.9 ? vec3( 0.7, 0.82, 1.0 ) : h < 0.94 ? vec3( 1.0, 0.25, 0.6 ) : h < 0.97 ? vec3( 0.2, 0.85, 1.0 ) : vec3( 0.65, 0.3, 1.0 );
  if ( style == 8 ) return h < 0.6 ? vec3( 1.0, 0.32, 0.06 ) : vec3( 1.0, 0.55, 0.18 );
  // mostly tungsten / sodium amber, a few warm-white offices and cool LED floors, the odd red-pink room
  return h < 0.42 ? vec3( 1.0, 0.56, 0.24 ) : h < 0.64 ? vec3( 1.0, 0.44, 0.16 ) : h < 0.84 ? vec3( 1.0, 0.76, 0.5 ) : h < 0.94 ? vec3( 0.7, 0.82, 1.0 ) : vec3( 1.0, 0.32, 0.4 );
}
`)
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
  // city occlusion of the image-based light: walls in a canyon see other walls, not the open sky
  radiance *= brSpecOcc * uIbl.x;
  iblIrradiance *= brDiffOcc * uIbl.y;`)
      .replace('#include <lights_physical_fragment>', /* glsl */ `
float brSpecOcc = 1.0, brDiffOcc = 1.0;
{
  float seed = vInfo.x;
  int style = int( vInfo.y + 0.5 );
  float litP = vInfo.z;
  int kind = int( vInfo.w + 0.5 );
  vec3 albedo = vCol;
  float rough = 0.85;
  float metal = 0.0;
  vec3 emit = vec3( 0.0 );
  float glassAmt = 0.0;

  if ( kind == 2 ) {
    // neon trim: 0 static, 1 blink, 2 chase upward, 3 hot pulse
    int an = int( litP + 0.5 );
    float a = 1.0;
    if ( an == 1 ) a = 0.15 + 0.85 * step( 0.35, fract( uTime * 0.6 + seed * 7.0 ) );
    else if ( an == 2 ) a = 0.3 + 0.7 * pow( fract( vWPos.y * 0.015 - uTime * 0.5 + seed ), 2.0 );
    else if ( an == 3 ) a = 0.8 + 0.2 * sin( uTime * 1.7 + seed * 30.0 + vWPos.x * 0.03 + vWPos.z * 0.03 );
    emit = vCol * a;
    albedo = vec3( 0.03 ); rough = 0.35;
  } else if ( kind == 3 ) {
    // aircraft beacon: short bright blink, staggered per tower
    float ph = fract( uTime * 0.5 + seed * 13.0 );
    float on = smoothstep( 0.0, 0.02, ph ) * ( 1.0 - smoothstep( 0.08, 0.2, ph ) );
    emit = vec3( 1.0, 0.07, 0.02 ) * ( 0.5 + 28.0 * on );
    albedo = vec3( 0.05 ); rough = 0.4;
  } else if ( kind == 4 ) {
    // floodlit crown tier: uplight gradient from the tier base (local v) + pier rhythm
    float g = exp( - vFac.y * 0.11 );
    float piers = 0.6 + 0.4 * smoothstep( 0.2, 0.3, abs( fract( vFac.x / 2.4 ) - 0.5 ) );
    emit = vCol * ( 0.22 + 0.9 * g ) * piers;
    albedo = vec3( 0.1, 0.09, 0.085 ); rough = 0.6;
    float ny = normalize( vWNrm ).y;
    if ( ny >= 0.9 ) {
      // flat cap of a floodlit tier (its uv is world xz, not the local uplight height)
      emit = vCol * 0.1; albedo = vec3( 0.05, 0.045, 0.045 ); rough = 0.7;
    } else if ( ny > 0.15 ) {
      // slanted glass top: a dark mirror with thin LED floor lines (the sky / neighbours reflect in it)
      float fy = vWPos.y / 3.9, wy = max( fwidth( fy ), 1e-3 );
      float line = 1.0 - smoothstep( 0.03, 0.03 + wy * 1.5, 0.5 - abs( fract( fy ) - 0.5 ) );
      line = mix( line, 0.06, smoothstep( 0.3, 0.8, wy ) );
      emit = vCol * 2.2 * line * ( 0.5 + 0.5 * step( 0.4, cH12( vec2( floor( vWPos.y / 3.9 ), seed * 9.0 ) ) ) );
      albedo = vec3( 0.015, 0.017, 0.02 ); rough = 0.1; metal = 0.75; glassAmt = 1.0;
    }
  } else if ( kind == 1 ) {
    // roof: tar / gravel, wet patches, sparse skylights + a helipad ring on some
    float n = cNoise( vFac * 0.35 + seed * 40.0 );
    albedo = vCol * ( 0.4 + 0.3 * n );
    float wet = smoothstep( 0.55, 0.72, cNoise( vFac * 0.06 + seed * 13.0 ) );
    rough = mix( 0.8, 0.3, wet );
    albedo *= 1.0 - 0.35 * wet;
    vec2 rc = floor( vFac / 7.0 );
    float rh = cH12( rc + seed * 31.0 );
    vec2 rf = fract( vFac / 7.0 ) - 0.5;
    if ( rh > 0.965 ) emit += vec3( 1.0, 0.7, 0.42 ) * 0.7 * ( 1.0 - smoothstep( 0.1, 0.16, max( abs( rf.x ), abs( rf.y ) ) ) );
  } else if ( style == 6 ) {
    // plain surfaces (street furniture, plinths, stacks' caps): grime only
    albedo *= 0.8 + 0.4 * cNoise( vFac * vec2( 0.5, 0.08 ) + seed * 9.0 );
    rough = 0.7;
  } else if ( style == 7 ) {
    // sphere: dark glass with glowing panel seams (pulsing) and a lit window belt
    vec2 g = vec2( vFac.x / 4.6, vFac.y / 4.0 );
    vec2 f = abs( fract( g ) - 0.5 );
    vec2 fw = fwidth( g );
    float seam = 1.0 - smoothstep( 0.0, max( fw.x, fw.y ) * 1.5 + 0.03, 0.5 - max( f.x, f.y ) );
    float lodS = smoothstep( 0.25, 0.7, max( fw.x, fw.y ) );
    seam = mix( seam, 0.15, lodS );
    float belt = 1.0 - smoothstep( 2.0, 3.5, abs( vWPos.y - ( vFace.y - 0.5 * ( vFace.x / 6.2832 ) ) ) );
    float pulse = 0.7 + 0.3 * sin( uTime * 1.3 - vWPos.y * 0.05 + seed * 6.0 );
    emit += vec3( 1.0, 0.12, 0.38 ) * seam * 2.2 * pulse;
    float pane = cH12( floor( g ) + seed * 17.0 );
    emit += vec3( 1.0, 0.62, 0.35 ) * belt * step( 0.35, pane ) * ( 1.0 - seam ) * 1.4;
    emit += vec3( 0.9, 0.2, 0.4 ) * litP * step( 0.8, pane ) * ( 1.0 - seam ) * 0.6;
    albedo = vec3( 0.03, 0.02, 0.025 ); rough = 0.12; metal = 0.6; glassAmt = 0.8;
  } else {
    // ---------------- windowed wall ----------------
    vec2 cell = vec2( 3.2, 3.8 ); vec2 win = vec2( 0.42, 0.56 );
    float wallRough = 0.85, glassRough = 0.1, wallMetal = 0.0, glassMetal = 0.25;
    if ( style == 1 || style == 4 ) { cell = vec2( 1.55, 3.9 ); win = vec2( 0.9, 0.74 ); wallRough = 0.4; wallMetal = 0.6; glassRough = 0.06; glassMetal = 0.55; }
    else if ( style == 2 ) { cell = vec2( 4.8, 4.4 ); win = vec2( 0.26, 0.3 ); wallRough = 0.95; }
    else if ( style == 3 ) { cell = vec2( 2.8, 3.1 ); win = vec2( 0.52, 0.48 ); wallRough = 0.8; }
    else if ( style == 5 ) { cell = vec2( 7.0, 6.0 ); win = vec2( 0.12, 0.5 ); wallRough = 0.9; }
    else if ( style == 8 ) { cell = vec2( 3.6, 9.5 ); win = vec2( 0.34, 0.78 ); wallRough = 0.7; }
    bool store = vWPos.y < 6.4 && style != 2 && style != 5 && style != 8;
    if ( store ) { cell = vec2( 6.0, 6.4 ); win = vec2( 0.86, 0.62 ); }

    float fwid = vFace.x;
    float ncol = max( 1.0, floor( fwid / cell.x + 0.001 ) );
    float margin = 0.5 * ( fwid - ncol * cell.x );
    float u = vFac.x - margin;
    vec2 g = vec2( u / cell.x, ( store ? vFac.y + 0.6 : vFac.y ) / cell.y );
    vec2 id = floor( g );
    vec2 f = fract( g ) - 0.5;
    vec2 fw = max( fwidth( g ), vec2( 1e-4 ) );
    float lodX = smoothstep( 0.28, 0.75, fw.x );
    float lodY = smoothstep( 0.28, 0.75, fw.y );
    float inX = smoothstep( -fw.x, fw.x, g.x ) * ( 1.0 - smoothstep( ncol - fw.x, ncol + fw.x, g.x ) );

    vec2 hw = win * 0.5;
    float mx = 1.0 - smoothstep( hw.x - fw.x, hw.x + fw.x, abs( f.x ) );
    float my = 1.0 - smoothstep( hw.y - fw.y, hw.y + fw.y, abs( f.y ) );
    if ( style == 8 ) {
      // lancet: pointed arch top
      float arch = hw.y - 2.2 * f.x * f.x / max( hw.x, 0.01 ) * hw.x;
      my = ( 1.0 - smoothstep( arch - fw.y, arch + fw.y, f.y ) ) * ( 1.0 - smoothstep( hw.y - fw.y, hw.y + fw.y, - f.y ) );
    }
    mx = mix( mx, win.x, lodX ) * inX;
    my = mix( my, win.y, lodY );
    float wm = mx * my;
    // recessed windows: at grazing angles the piers / sills hide the glass (curtain walls are almost flush)
    {
      vec3 Nf = normalize( vWNrm );
      vec3 Vf = normalize( cameraPosition - vWPos );
      float cn = max( abs( dot( Vf, Nf ) ), 0.03 );
      vec3 Tf = normalize( vec3( Nf.z, 0.0, - Nf.x ) + 1e-5 );
      float depth = ( style == 1 || style == 4 ) ? 0.06 : style == 2 ? 0.6 : 0.32;
      float visX = clamp( 1.0 - depth * abs( dot( Vf, Tf ) ) / cn / ( win.x * cell.x ), 0.0, 1.0 );
      float visY = clamp( 1.0 - depth * abs( Vf.y ) / cn / ( win.y * cell.y ), 0.0, 1.0 );
      wm *= mix( 1.0, visX * visY, 0.85 );
    }

    // which rooms are lit
    float roomW = 1.0 + floor( seed * 3.0 );
    float hf = cH12( vec2( id.y * 1.17 + 3.0, seed * 93.1 ) );
    float hr = cH12( vec2( floor( id.x / roomW ), id.y ) + seed * 157.3 );
    bool band = hf > 0.975, dead = hf < 0.1;
    // the top two floors are mechanical (dark) except on glass towers (lit crown band)
    float fromTop = vFace.y - vFac.y;
    // Occupancy is correlated per floor (busy floors, empty floors) so towers read in horizontal bands.
    // Pixel-adaptive: lit / dark is decided per block of 2^lx rooms x 2^ly floors, the block size tracking
    // the pixel footprint (~2.5 px per block), with neighbouring levels cross-faded (no popping). Far
    // facades keep the fine lit / dark grain of a real night skyline instead of a flat grey average.
    // Sparse: most rooms of a hell-city night are dark (refs/avenue, refs/wide: dark towers, warm dots), so the lit
    // share is ~0.7 of the layout's ratio and floors are less correlated (no fully lit rows of cream windows).
    float litW = litP * 0.7;
    float floorP = clamp( litW + ( cH12( vec2( id.y * 0.73 + 1.0, seed * 41.0 ) ) - 0.5 ) * 1.1, 0.0, 1.0 );
    vec2 lv = clamp( log2( max( fw * 2.5, vec2( 1.0 ) ) ), vec2( 0.0 ), vec2( 5.0 ) );
    vec2 l0 = floor( lv ), lf = lv - l0;
    float occ[ 4 ];
    vec2 b00 = vec2( 0.0 );
    for ( int k = 0; k < 4; k ++ ) {
      vec2 l = l0 + vec2( float( k & 1 ), float( k >> 1 ) );
      vec2 b = floor( id / exp2( l ) );
      if ( k == 0 ) b00 = b + l * 31.7;
      float P = l.y < 0.5 ? floorP : clamp( litW + ( cH12( vec2( b.y * 0.91 + l.y * 3.1, seed * 43.0 ) ) - 0.5 ) * 1.1, 0.0, 1.0 );
      // far away fewer, warmer points read better than a dense grey grain (refs/wide: dark towers, gold dots)
      P *= 1.0 - 0.07 * ( l.x + l.y );
      float h = ( l.x + l.y < 0.5 ) ? hr : cH12( b + seed * 23.9 + l * vec2( 7.1, 3.7 ) );
      float o = step( h, P );
      if ( l.y < 0.5 ) o = band ? 1.0 : dead ? 0.0 : o;
      occ[ k ] = o;
    }
    float lit = mix( mix( occ[ 0 ], occ[ 1 ], lf.x ), mix( occ[ 2 ], occ[ 3 ], lf.x ), lf.y );
    if ( store ) lit = mix( step( 0.25, hr ), 0.75, lodX );
    bool blocky = l0.x + l0.y > 0.5;
    if ( fromTop < cell.y * 1.6 && !store ) lit *= ( style == 1 ) ? 1.6 : 0.15;
    // rare flicker (failing tubes)
    float hfl = cH12( id + seed * 3.7 + 0.5 );
    if ( hfl < 0.012 && lodX < 0.5 ) lit *= step( 0.35, cNoise( vec2( uTime * 9.0, hfl * 300.0 ) ) );

    float ht = cH12( vec2( floor( id.x / roomW ), id.y ) * 1.37 + seed * 11.0 );
    vec3 tintAvg = style == 1 ? vec3( 1.0, 0.76, 0.5 ) : style == 2 ? vec3( 1.0, 0.42, 0.12 ) : style == 3 ? vec3( 1.0, 0.6, 0.42 ) : vec3( 1.0, 0.64, 0.32 );
    // blocks keep their own tint / brightness (warm offices, some cool LED floors), slightly pulled to the mean
    float bh = cH12( b00 * 1.37 + seed * 11.0 );
    vec3 tint = blocky ? mix( brTint( bh, store ? 3 : style ), tintAvg, 0.3 ) : brTint( ht, store ? 3 : style );
    if ( store ) tint = mix( brTint( ht, 3 ), tintAvg, lodX );
    // skewed: many dim rooms (TV glow, a desk lamp), a few bright ones
    float inten = mix( 0.28, 1.3, pow( cH12( ( blocky ? b00 : id ) + seed * 7.1 ), 1.6 ) );
    inten = mix( inten, 0.7, 0.4 * lodX );
    // interior read: ceiling brighter than the sill, some drawn blinds
    float interior = mix( 0.72 + 0.45 * ( f.y + 0.5 ), 0.95, lodY );
    if ( style == 3 && lodY < 0.5 ) interior *= mix( 1.0, 0.35, step( 0.8, ht ) * step( abs( f.x ), 0.12 ) );
    if ( store ) {
      // shop interior: bright ceiling strip, dark shelving / counter silhouettes, some half-down shutters
      float sh = 1.0 - 0.75 * step( f.y, -0.05 ) * step( 0.45, fract( f.x * 5.0 + ht * 3.0 ) );
      float ceil = 0.45 + 0.9 * smoothstep( 0.1, 0.28, f.y );
      float shutter = step( 0.72, ht ) * step( 0.31 - 0.5 * fract( ht * 7.0 ), f.y );
      interior = mix( ceil * sh * ( 1.0 - shutter * 0.92 ), 0.7, lodY );
    }
    float gain = store ? 0.85 : ( style == 1 || style == 4 ) ? 0.6 : 1.0;
    emit += tint * inten * interior * lit * wm * uWinGain * gain;

    // wall: grime streaks, darker spandrels, piers (deco), balcony slabs with LED strips (resi)
    float grime = 0.78 + 0.44 * cNoise( vec2( vFac.x * 0.45, vFac.y * 0.018 ) + seed * 50.0 );
    vec3 wall = vCol * grime;
    if ( style == 0 ) {
      float pier = smoothstep( 0.3, 0.45, abs( fract( g.x * 0.5 ) - 0.5 ) );
      wall *= mix( 1.0, 1.35, pier * ( 1.0 - lodX ) );
      wall *= mix( 0.8, 1.0, smoothstep( 0.0, 0.08, abs( f.y + 0.5 ) ) );
    } else if ( style == 3 && !store ) {
      float slab = 1.0 - smoothstep( 0.06, 0.06 + fw.y * 1.5, abs( f.y + 0.38 ) );
      slab = mix( slab, 0.12, lodY );
      wall = mix( wall, vCol * 1.8, slab );
      float led = slab * step( 0.93, cH12( vec2( id.y, seed * 51.0 ) ) ) * step( 0.55, cH12( vec2( floor( id.x / 4.0 ), id.y + seed * 7.0 ) ) );
      vec3 ledC = cH12( vec2( id.y, seed * 3.0 ) ) < 0.5 ? vec3( 1.0, 0.18, 0.55 ) : vec3( 0.1, 0.85, 1.0 );
      emit += ledC * led * 1.8 * ( 1.0 - lodY * 0.6 );
    } else if ( style == 1 || style == 4 ) {
      wall *= 0.8;
    }
    albedo = mix( wall, vec3( 0.012, 0.014, 0.018 ), wm );
    rough = mix( wallRough, glassRough, wm );
    metal = mix( wallMetal, glassMetal, wm );
    glassAmt = wm;
  }

  // ---- canyon light: the avenue walls light each other with their signs; glass mirrors the far wall
  vec3 N = normalize( vWNrm );
  float side = sign( vWPos.x );
  float facing = - side * N.x;
  if ( facing > 0.6 && abs( vWPos.x ) < 190.0 && vWPos.z > uGlowRect.x && vWPos.z < uGlowRect.y && kind != 2 && kind != 3 ) {
    float near = 1.0 - smoothstep( 60.0, 190.0, abs( vWPos.x ) );
    // opposite wall (broad, ~88 m away) + the wall's own signs / screens / shopfronts (local pools)
    vec3 fill = brGlowSample( - side, vWPos.z, vWPos.y, 4.0 ) * 0.12 + brGlowSample( side, vWPos.z, vWPos.y, 2.5 ) * 0.3;
    emit += albedo * fill * near * ( abs( uIbl.z - 5.0 ) < 0.5 ? 0.0 : 1.0 );
    // mirror reflection of the opposite wall in the glass
    vec3 V = normalize( vWPos - cameraPosition );
    vec3 R = reflect( V, N );
    float wallX = - side * uGlowRect.w;
    if ( R.x * ( - side ) > 0.02 ) {
      float s = ( wallX - vWPos.x ) / R.x;
      vec3 hit = vWPos + R * s;
      float fres = 0.04 + 0.96 * pow( 1.0 - max( dot( - V, N ), 0.0 ), 5.0 );
      vec3 refl = brGlowSample( - side, hit.z, hit.y, 0.8 + rough * 3.0 );
      // real curtain walls are tinted and slightly wavy: a weak, roughness-blurred mirror
      emit += refl * min( fres, 0.6 ) * glassAmt * near * 0.3;
    }
  }
  // ---- underglow from lava rivers / street lights (top-down light map, blurred), fades with height
  if ( kind == 0 || kind == 1 ) {
    vec3 gl = brGroundLight( vWPos.xz + N.xz * 10.0, 1.5 );
    float hfall = exp( - max( vWPos.y, 0.0 ) / 22.0 );
    emit += albedo * gl * hfall * 0.6 * max( 0.25, 1.0 - N.y ) * ( abs( uIbl.z - 5.0 ) < 0.5 ? 0.0 : 1.0 );
  }

  // IBL occlusion: reflections below the local skyline hit neighbouring towers (dark), sky visibility
  // grows with height; roofs see the whole sky
  {
    vec3 Vv = normalize( vWPos - cameraPosition );
    vec3 Rr = reflect( Vv, N );
    float hN = clamp( vWPos.y / 320.0, 0.0, 1.0 );
    float horizon = mix( 0.45, -0.05, hN );
    // (roofs: parapets, plant and the taller neighbours still hide the low sky)
    brSpecOcc = mix( smoothstep( horizon - 0.08, horizon + 0.25, Rr.y ), 0.3 + 0.4 * smoothstep( 0.2, 0.7, Rr.y ), step( 0.5, N.y ) );
    brSpecOcc = max( brSpecOcc, 0.04 );
    brDiffOcc = mix( mix( 0.22, 0.85, hN ), 0.7, step( 0.5, N.y ) );
  }
  diffuseColor.rgb = albedo;
  roughnessFactor = rough;
  metalnessFactor = metal;
  totalEmissiveRadiance += emit;
  if ( uIbl.z > 0.5 && uIbl.z < 1.5 ) { diffuseColor.rgb = vec3( 0.0 ); roughnessFactor = 1.0; }
  if ( abs( uIbl.z - 2.0 ) < 0.5 ) totalEmissiveRadiance = vec3( 0.0 );
}
#include <lights_physical_fragment>`);
  };
  mat.customProgramCacheKey = () => 'BR.city.facade.v1';
  return mat;
}
