// Bullies Royale — impact FX pool: hot sparks (Points, additive) + dust puffs (instanced quads).
// Driven by ctx.events 'impact' {position, strength, kind}. Fixed-size ring buffers; spawning writes into
// typed arrays (no allocation). Motion is evaluated in the vertex shader from (uTime - spawnTime), so it
// is deterministic and pauses with dt = 0. Never touches the camera.
import * as THREE from 'three';

const sparkVS = /* glsl */ `
attribute vec3 aVel;
attribute vec3 aTime;   // x spawn time, y life, z size (m)
uniform float uTime;
uniform float uScale;
uniform float uFloor;
varying vec3 vColor;
void main() {
  float age = uTime - aTime.x;
  float life = aTime.y;
  if ( age < 0.0 || age > life ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); gl_PointSize = 0.0; vColor = vec3( 0.0 ); return; }
  const float drag = 2.2;
  float s = ( 1.0 - exp( - drag * age ) ) / drag;
  vec3 p = position + aVel * s;
  p.y -= 4.9 * age * age;
  p.y = max( p.y, uFloor + 0.015 );                  // skid along the mat instead of falling through
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  gl_Position = projectionMatrix * mv;
  float x = age / life;
  float px = aTime.z * uScale / max( - mv.z, 0.05 );
  float a = 1.0;
  if ( px < 1.5 ) { a = px / 1.5; px = 1.5; }
  gl_PointSize = min( px, 64.0 );
  vec3 hot = vec3( 1.0, 0.86, 0.55 ) * 16.0, cool = vec3( 1.0, 0.22, 0.02 ) * 3.0;
  vColor = mix( hot, cool, smoothstep( 0.0, 0.7, x ) ) * ( 1.0 - x * x ) * a;
  if ( aTime.z > 0.2 ) vColor = vec3( 1.0, 0.7, 0.45 ) * 2.2 * ( 1.0 - x ) * ( 1.0 - x );   // hit flash: soft, short
}`;

const sparkFS = /* glsl */ `
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot( q, q ) * 4.0;
  gl_FragColor = vec4( vColor * ( exp( - r2 * 6.0 ) + 0.5 * exp( - r2 * 30.0 ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const dustVS = /* glsl */ `
attribute vec4 aPos;    // xyz, w spin seed
attribute vec4 aTime;   // x spawn time, y life, z start size, w end size
uniform float uTime;
varying vec2 vUv;
varying float vA;
varying vec2 vQ;
void main() {
  float age = uTime - aTime.x;
  float x = age / aTime.y;
  if ( age < 0.0 || x > 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vUv = vec2( 0.0 ); vA = 0.0; return; }
  float ease = 1.0 - ( 1.0 - x ) * ( 1.0 - x ) * ( 1.0 - x );
  float size = mix( aTime.z, aTime.w, ease );
  // keep the whole quad above the floor: no hard intersection line with the mat (no soft particles here)
  vec3 c = aPos.xyz + vec3( 0.0, size * 0.42 + ease * 0.35, 0.0 );
  float rot = aPos.w * 6.28 + x * 0.8;
  float cs = cos( rot ), sn = sin( rot );
  vec2 corner = position.xy;
  vec4 mv = viewMatrix * vec4( c, 1.0 );
  mv.xy += corner * size;
  gl_Position = projectionMatrix * mv;
  vec2 rc = vec2( cs * corner.x - sn * corner.y, sn * corner.x + cs * corner.y );
  float cell = floor( aPos.w * 3.99 );
  vec2 off = vec2( mod( cell, 2.0 ), floor( cell / 2.0 ) );
  vUv = clamp( ( rc + 0.5 + off ) * 0.5, off * 0.5 + 0.004, off * 0.5 + 0.496 );
  vA = smoothstep( 0.0, 0.08, x ) * ( 1.0 - x ) * ( 1.0 - x );
  vQ = corner;
}`;

const dustFS = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vA;
varying vec2 vQ;
void main() {
  vec4 tx = texture2D( uMap, vUv );
  float a = tx.r * vA * 0.7 * smoothstep( 0.5, 0.3, length( vQ ) );
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( mix( vec3( 0.10, 0.06, 0.045 ), vec3( 0.34, 0.21, 0.15 ), tx.g ), a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createBursts(ctx, { atlas }) {
  const { quality, layout } = ctx;
  const rng = layout.makeRng(9091);
  const N = Math.max(96, Math.round(320 * (quality.particles ?? 1)));
  const D = 16;

  // ---- sparks
  const sPos = new Float32Array(N * 3), sVel = new Float32Array(N * 3), sTime = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) sTime[i * 3] = -1e6; // inactive
  const sg = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.BufferAttribute(sVel, 3).setUsage(THREE.DynamicDrawUsage);
  const aTim = new THREE.BufferAttribute(sTime, 3).setUsage(THREE.DynamicDrawUsage);
  sg.setAttribute('position', aPos);
  sg.setAttribute('aVel', aVel);
  sg.setAttribute('aTime', aTim);
  const sU = { uTime: { value: 0 }, uScale: { value: 400 }, uFloor: { value: layout.MAT_Y } };
  const sparks = new THREE.Points(sg, new THREE.ShaderMaterial({
    name: 'BR.sparks', uniforms: sU, vertexShader: sparkVS, fragmentShader: sparkFS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  sparks.name = 'BR.impactSparks';
  sparks.frustumCulled = false;
  sparks.renderOrder = 12;

  // ---- dust puffs
  const quad = new THREE.PlaneGeometry(1, 1);
  const dg = new THREE.InstancedBufferGeometry();
  dg.index = quad.index;
  dg.setAttribute('position', quad.attributes.position);
  const dPos = new Float32Array(D * 4), dTime = new Float32Array(D * 4);
  for (let i = 0; i < D; i++) dTime[i * 4] = -1e6;
  const aDPos = new THREE.InstancedBufferAttribute(dPos, 4).setUsage(THREE.DynamicDrawUsage);
  const aDTim = new THREE.InstancedBufferAttribute(dTime, 4).setUsage(THREE.DynamicDrawUsage);
  dg.setAttribute('aPos', aDPos);
  dg.setAttribute('aTime', aDTim);
  dg.instanceCount = D;
  const dU = { uTime: { value: 0 }, uMap: { value: atlas } };
  const dust = new THREE.Mesh(dg, new THREE.ShaderMaterial({
    name: 'BR.dust', uniforms: dU, vertexShader: dustVS, fragmentShader: dustFS,
    transparent: true, depthWrite: false, fog: false,
  }));
  dust.name = 'BR.impactDust';
  dust.frustumCulled = false;
  dust.renderOrder = 11;

  let sHead = 0, dHead = 0;
  let now = 0;

  function spawn(detail) {
    if (!detail) return;
    const p = detail.position;
    let x, y, z;
    if (p && p.isVector3) { x = p.x; y = p.y; z = p.z; }
    else if (p && p.length >= 3) { x = +p[0]; y = +p[1]; z = +p[2]; }
    else return;
    if (!Number.isFinite(x + y + z)) return;
    const str = Math.min(2, Math.max(0.15, Number(detail.strength) || 0.6));
    const slam = detail.kind === 'slam';
    const n = Math.min(N >> 1, Math.round((slam ? 70 : 28) * (0.5 + 0.6 * str) * Math.max(0.5, quality.particles ?? 1)));
    for (let i = 0; i < n; i++) {
      const j = sHead; sHead = (sHead + 1) % N;
      const az = rng() * Math.PI * 2;
      // slams spray low and radial along the mat; strikes burst in a cone
      const el = slam ? 0.05 + rng() * 0.45 : 0.2 + rng() * 1.1;
      const sp = (slam ? 3.5 : 2.5) + rng() * (slam ? 6.5 : 5.0) * str;
      sPos[j * 3] = x + (rng() - 0.5) * 0.2; sPos[j * 3 + 1] = y + (rng() - 0.5) * 0.2; sPos[j * 3 + 2] = z + (rng() - 0.5) * 0.2;
      sVel[j * 3] = Math.cos(az) * Math.cos(el) * sp; sVel[j * 3 + 1] = Math.sin(el) * sp; sVel[j * 3 + 2] = Math.sin(az) * Math.cos(el) * sp;
      sTime[j * 3] = now; sTime[j * 3 + 1] = 0.3 + rng() * (slam ? 0.9 : 0.6); sTime[j * 3 + 2] = 0.03 + rng() * 0.045;
    }
    if (!slam) {
      // one short soft flash sprite at the contact point (sizes > 0.2 m are flagged as flashes in the shader)
      const j = sHead; sHead = (sHead + 1) % N;
      sPos[j * 3] = x; sPos[j * 3 + 1] = y + 0.2; sPos[j * 3 + 2] = z; // +0.2: gravity over 0.1 s pulls it 5 cm
      sVel[j * 3] = 0; sVel[j * 3 + 1] = 0; sVel[j * 3 + 2] = 0;
      sTime[j * 3] = now; sTime[j * 3 + 1] = 0.11; sTime[j * 3 + 2] = 0.3 + 0.2 * Math.min(1, str);
    }
    aPos.needsUpdate = true; aVel.needsUpdate = true; aTim.needsUpdate = true;
    const puffs = slam ? 3 : 1;
    for (let i = 0; i < puffs; i++) {
      const j = dHead; dHead = (dHead + 1) % D;
      const a = (i / puffs) * Math.PI * 2 + rng();
      const off = slam ? 0.5 + rng() * 0.4 : 0.1;
      dPos[j * 4] = x + Math.cos(a) * off;
      dPos[j * 4 + 1] = Math.min(y, layout.MAT_Y + 0.3);
      dPos[j * 4 + 2] = z + Math.sin(a) * off;
      dPos[j * 4 + 3] = rng();
      dTime[j * 4] = now; dTime[j * 4 + 1] = slam ? 1.4 + rng() * 0.6 : 0.8;
      dTime[j * 4 + 2] = slam ? 0.6 : 0.3; dTime[j * 4 + 3] = (slam ? 3.2 : 1.4) * (0.7 + 0.3 * str);
    }
    aDPos.needsUpdate = true; aDTim.needsUpdate = true;
  }

  return {
    objects: [sparks, dust],
    sparkUniforms: sU,
    spawn,
    update(t, scale) {
      now = t;
      sU.uTime.value = t; sU.uScale.value = scale;
      dU.uTime.value = t;
    },
    setNow(t) { now = t; },
  };
}
