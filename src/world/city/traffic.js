// Bullies Royale — flying-car traffic: streams of tiny head/tail lights on altitude lanes.
// One instanced draw: every car is a camera-facing streak whose head position is evaluated in the
// vertex shader from (lane, phase, speed, uTime) — fully deterministic, no CPU work per frame.
// Cars driving toward the camera show white-blue headlights, cars driving away red tail lights; a few
// amber cabs and blue/red "hell patrol" blinkers. Segment lanes fade in/out at their ends (no popping).
// Lanes were verified against the drone corridor in layout.js (every 8 m sample).

export function createTraffic(THREE, shared, lanes, rng) {
  const cars = [];
  for (const l of lanes) {
    const len = l.type === 0 ? Math.hypot(l.bx - l.ax, l.bz - l.az) : Math.PI * 2 * l.r;
    for (let i = 0; i < l.n; i++) {
      // bunch cars into platoons (traffic reads as streams, not evenly spaced beads)
      const phase = (i + 0.35 * rng()) / l.n + (rng() < 0.3 ? 0.004 : 0);
      const speed = l.speed * (0.85 + 0.3 * rng()) * (l.dir || 1);
      const kindR = rng();
      const kind = kindR < 0.9 ? 0 : kindR < 0.97 ? 1 : 2; // 0 normal, 1 amber cab, 2 patrol
      cars.push([l.type, l.ax, l.az, l.y + (rng() - 0.5) * 3, l.type === 0 ? l.bx : 0, l.type === 0 ? l.bz : 0, l.r || 0, len, phase, speed, kind, rng()]);
    }
  }
  const n = cars.length;
  const geo = new THREE.InstancedBufferGeometry();
  // 4 corners: x = along (0 tail .. 1 head), y = side (-1..1)
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 4);
  cars.forEach((k, i) => {
    a.set([k[0], k[1], k[2], k[3]], i * 4);
    b.set([k[4], k[5], k[6], k[7]], i * 4);
    c.set([k[8], k[9], k[10], k[11]], i * 4);
  });
  geo.setAttribute('aLaneA', new THREE.InstancedBufferAttribute(a, 4));
  geo.setAttribute('aLaneB', new THREE.InstancedBufferAttribute(b, 4));
  geo.setAttribute('aCar', new THREE.InstancedBufferAttribute(c, 4));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    name: 'BR.city.traffic',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uViewH: { value: 393 } }]),
    vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
uniform float uViewH;
attribute vec4 aLaneA; attribute vec4 aLaneB; attribute vec4 aCar;
varying vec2 vQ; varying vec3 vColor;
vec3 lanePos( float s ) {
  if ( aLaneA.x < 0.5 ) return vec3( mix( aLaneA.y, aLaneB.x, s ), aLaneA.w, mix( aLaneA.z, aLaneB.y, s ) );
  float an = s * 6.2831853;
  return vec3( aLaneA.y + sin( an ) * aLaneB.z, aLaneA.w, aLaneA.z + cos( an ) * aLaneB.z );
}
void main() {
  float L = aLaneB.w;
  float spd = aCar.y;
  float s = fract( aCar.x + uTime * spd / L );
  vec3 head = lanePos( s );
  float trail = clamp( abs( spd ) * 0.12, 2.5, 6.0 ) / L;
  vec3 tail = lanePos( s - sign( spd ) * trail );
  // ends of segment lanes: fade in/out instead of popping
  float fade = aLaneA.x < 0.5 ? smoothstep( 0.0, 0.04, s ) * smoothstep( 1.0, 0.96, s ) * step( trail, s ) : 1.0;
  vec3 dir = normalize( head - tail );
  vec3 toCam = cameraPosition - head;
  float towards = dot( dir, normalize( toCam ) );
  float kind = aCar.z;
  vec3 headC = vec3( 1.0, 0.92, 0.8 ) * 6.0;
  vec3 tailC = vec3( 1.0, 0.06, 0.03 ) * 5.0;
  vec3 col = mix( tailC, headC, smoothstep( -0.15, 0.15, towards ) );
  if ( kind > 0.5 && kind < 1.5 ) col = vec3( 1.0, 0.55, 0.05 ) * 5.0;
  if ( kind > 1.5 ) col = mix( vec3( 0.1, 0.3, 1.0 ), vec3( 1.0, 0.05, 0.05 ), step( 0.5, fract( uTime * 2.0 + aCar.w ) ) ) * 7.0;
  vColor = col * fade;
  vec3 P = mix( tail, head, position.x );
  vec4 mvPosition = viewMatrix * vec4( P, 1.0 );
  // camera-facing ribbon: offset perpendicular to the streak and the view ray, >= ~1.3 px wide
  vec3 hv = ( viewMatrix * vec4( head, 1.0 ) ).xyz, tv = ( viewMatrix * vec4( tail, 1.0 ) ).xyz;
  vec3 ax = hv - tv;
  vec3 side = normalize( cross( ax + vec3( 1e-4 ), mvPosition.xyz ) );
  float depth = max( - mvPosition.z, 1.0 );
  float pxW = 2.0 * depth / ( projectionMatrix[ 1 ][ 1 ] * uViewH );
  float w = max( 0.45, pxW * 0.8 );
  vColor *= min( 1.0, 0.45 / w + 0.25 ); // sub-pixel cars dim instead of thinning (no flicker)
  mvPosition.xyz += side * position.y * w;
  // stretch the head a little past the car so it reads as a lamp, not a line end
  vQ = vec2( position.x, position.y );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec2 vQ; varying vec3 vColor;
void main() {
  float across = 1.0 - abs( vQ.y );
  float along = vQ.x;
  float a = across * across * ( 0.12 + 0.88 * pow( along, 3.0 ) );
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    defines: { BR_FOG_ADDITIVE: '' },
  });
  mat.uniforms.uTime = shared.uniforms.uTime;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BR.city.traffic';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, uniforms: mat.uniforms, count: n };
}
