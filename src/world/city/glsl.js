// Bullies Royale — shared GLSL helpers for the city shaders (hash / value noise / cell noise / lava ramp).
// Hashes are "hash without sine" (precision-safe on mobile GPUs for large world coordinates).
export const CITY_GLSL = /* glsl */ `
#ifndef BR_CITY_GLSL
#define BR_CITY_GLSL
float cH12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
vec2 cH22( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.xx + p3.yz ) * p3.zy );
}
float cH11( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
float cNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = cH12( i ), b = cH12( i + vec2( 1.0, 0.0 ) ), c = cH12( i + vec2( 0.0, 1.0 ) ), d = cH12( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}
float cFbm( vec2 p ) {
  float v = 0.5 * cNoise( p ); p = mat2( 0.8, 0.6, -0.6, 0.8 ) * p * 2.03 + 17.1;
  v += 0.25 * cNoise( p ); p = mat2( 0.8, 0.6, -0.6, 0.8 ) * p * 2.01 + 31.7;
  v += 0.125 * cNoise( p );
  return v / 0.875;
}
// Distance to the nearest cell border of a jittered grid (crust plates / cracks). x = border distance, y = cell id hash
vec2 cCells( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  float d1 = 8.0, d2 = 8.0; float id = 0.0;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    vec2 g = vec2( float( x ), float( y ) );
    vec2 o = cH22( i + g ) * 0.8 + 0.1;
    vec2 r = g + o - f;
    float d = dot( r, r );
    if ( d < d1 ) { d2 = d1; d1 = d; id = cH12( i + g ); } else if ( d < d2 ) { d2 = d; }
  }
  return vec2( sqrt( d2 ) - sqrt( d1 ), id );
}
// Black-body-ish lava ramp: heat 0..1 -> linear HDR radiance
vec3 cLavaRamp( float h ) {
  vec3 c = mix( vec3( 0.012, 0.004, 0.003 ), vec3( 0.9, 0.06, 0.0 ), smoothstep( 0.05, 0.35, h ) );
  c = mix( c, vec3( 3.2, 0.62, 0.05 ), smoothstep( 0.3, 0.65, h ) );
  c = mix( c, vec3( 7.5, 3.4, 0.75 ), smoothstep( 0.62, 0.95, h ) );
  return c;
}
#endif
`;
