// Bullies Royale — jagged volcanic mountain ring on the horizon (two silhouette layers, r ≈ 4.6–6.4 km)
// with glowing lava rivulets, hot crater rims and ridge rim-light from the hell-sun. One draw call.
// Real geometry (not painted on the sky) so the drone flythrough gets subtle parallax against the dome.
import * as THREE from 'three';
import { GLSL_ATMO, GLSL_NOISE, SUN_DIR, glslVec3 as v3 } from './glsl.js';

// Small seeded 2D value noise for the silhouette profile (JS side, build time only).
function makeNoise2(rng) {
  const N = 256, perm = new Uint8Array(N * 2), val = new Float32Array(N);
  for (let i = 0; i < N; i++) { perm[i] = i; val[i] = rng(); }
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < N; i++) perm[i + N] = perm[i];
  const h = (x, y) => val[perm[(perm[x & 255] + y) & 511]];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// Volcano azimuths (radians, measured like atan2(x, z): 0 = +Z, the drone's heading).
// Chosen so one erupts left of the eclipse on the drone approach and others ring the rooftop view.
export const VOLCANOES = [
  { az: -0.55, ring: 0, height: 1450, width: 0.30 },
  { az: 1.05, ring: 1, height: 1850, width: 0.26 },
  { az: 2.6, ring: 0, height: 1300, width: 0.28 },
  { az: -2.2, ring: 1, height: 1700, width: 0.27 },
  { az: -1.45, ring: 0, height: 1050, width: 0.22 },
];
export const RINGS = [
  { radius: 4700, segs: 480, base: 280, amp: 760, seed: 11 },
  { radius: 6100, segs: 400, base: 520, amp: 980, seed: 23 },
];

const LAVA = new THREE.Color(0xff3200).multiplyScalar(5.0);
const LAVA_HOT = new THREE.Color(0xffb040).multiplyScalar(9.0);
const ROCK = new THREE.Color(0x0e0606).multiplyScalar(0.25);
const RIM = new THREE.Color(0xff5a1a).multiplyScalar(2.6);

const SUN_AZ = Math.atan2(SUN_DIR.x, SUN_DIR.z);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

function buildGeometry(rng) {
  const rows = 6;
  const pos = [], uv = [], volc = [], nrm = [], idx = [];
  let vbase = 0;
  RINGS.forEach((ring, ri) => {
    const noise = makeNoise2(rng);
    const { radius, segs, base, amp } = ring;
    for (let i = 0; i <= segs; i++) {
      const az = (i / segs) * Math.PI * 2 - Math.PI; // atan2(x,z) convention
      const cx = Math.cos(az), cy = Math.sin(az);
      // ridged multi-octave profile sampled on a circle (seamless)
      let hgt = 0, amp0 = 1, freq = 1.6, sum = 0;
      for (let o = 0; o < 5; o++) {
        const n = noise(cx * freq + 7.3 * o + ri * 31, cy * freq + 3.1 * o);
        const r = 1 - Math.abs(2 * n - 1);
        hgt += r * r * amp0; sum += amp0;
        amp0 *= 0.5; freq *= 2.15;
      }
      hgt = base + amp * (hgt / sum) * 1.35;
      // a broad valley frames the eclipse (keeps the disc clear of the ridgeline from the city)
      const dSun = Math.abs(wrapAngle(az - SUN_AZ));
      hgt *= 0.32 + 0.68 * smoothstep(0.05, 0.42, dSun);
      // volcanoes: truncated concave cones with a wide crater notch
      let vk = 0;
      for (const v of VOLCANOES) {
        if (v.ring !== ri) continue;
        const da = Math.abs(wrapAngle(az - v.az)) / v.width;
        if (da < 1) {
          const cone = Math.pow(Math.min(1, (1 - da) / 0.86), 1.7);
          const crater = smoothstep(0.1, 0.0, da) * 0.07;
          // broken flanks: lava-flow shoulders and gullies so the cone is not a perfect triangle
          const rough = 0.9 + 0.2 * noise(az * 38 + ri * 5, 4.2) + 0.08 * noise(az * 140, 9.7);
          const shoulder = 0.12 * smoothstep(0.35, 0.6, da) * smoothstep(0.95, 0.6, da) * (wrapAngle(az - v.az) > 0 ? 1 : 0.4);
          hgt = Math.max(hgt, base * 0.5 + v.height * ((cone - crater) * rough + shoulder * (1 - cone)));
          vk = Math.max(vk, Math.pow(1 - da, 2));
        }
      }
      const sx = Math.sin(az), sz = Math.cos(az);
      for (let j = 0; j <= rows; j++) {
        const v = j / rows;
        const r = radius + (1 - v) * 900; // base spreads outward: slope faces the city
        const y = -120 + (hgt + 120) * Math.pow(v, 0.85);
        pos.push(sx * r, y, sz * r);
        uv.push(az * radius, v);
        volc.push(vk);
        // inward-facing slope normal (toward the city centre, tilted up)
        const nx = -sx, nz = -sz, ny = 900 / Math.max(hgt, 200) * 0.6;
        const l = Math.hypot(nx, ny, nz);
        nrm.push(nx / l, ny / l, nz / l);
      }
    }
    const stride = rows + 1;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < rows; j++) {
        const a = vbase + i * stride + j, b = a + stride, c = a + 1, d = b + 1;
        idx.push(a, c, b, c, d, b); // CCW as seen from the city (inside the ring)
      }
    }
    vbase += (segs + 1) * stride;
  });
  // crater summit positions (used by the sky's eruption glow and the fx smoke plumes)
  for (const v of VOLCANOES) {
    const R = RINGS[v.ring].radius;
    v.top = new THREE.Vector3(Math.sin(v.az) * R, RINGS[v.ring].base * 0.5 + v.height * 0.93, Math.cos(v.az) * R);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aVolc', new THREE.Float32BufferAttribute(volc, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const vertexShader = /* glsl */ `
attribute vec2 aUv;
attribute float aVolc;
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv2;
varying float vVolc;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorld = wp.xyz;
  vN = normal;
  vUv2 = aUv;
  vVolc = aVolc;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const fragmentShader = /* glsl */ `
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv2;
varying float vVolc;
uniform float uTime;
uniform float uFlash;
uniform vec3 uFogColor;
uniform float uFogDensity;
${GLSL_ATMO}
${GLSL_NOISE}
#define LAVA ${v3(LAVA)}
#define LAVA_HOT ${v3(LAVA_HOT)}
#define ROCK ${v3(ROCK)}
#define RIM ${v3(RIM)}
void main() {
  float s = vUv2.x;           // arc length along the ring (m)
  float v = vUv2.y;           // 0 base .. 1 ridge
  float y = vWorld.y;
  vec3 n = normalize( vN );
  // rock: dark basalt with faint strata, lit by the low sun on the far side of the ring
  float strata = brNoise( vec2( s * 0.0025, y * 0.02 ) );
  float sunFace = max( dot( n, BR_SUN_DIR ), 0.0 );
  // faint warm key on the slopes facing the eclipse (kept low: the range should read as hazed silhouettes)
  vec3 col = ROCK * ( 0.6 + 0.8 * strata ) + vec3( 0.05, 0.018, 0.01 ) * sunFace;
  // thin hot rim along the ridge line, only where silhouetted against the eclipse glow
  vec3 dirFromCam = normalize( vWorld - cameraPosition );
  float back = pow( max( dot( dirFromCam, BR_SUN_DIR ), 0.0 ), 10.0 );
  float ridge = smoothstep( 0.965, 1.0, v ) * smoothstep( 0.45, 0.8, brNoise( vec2( s * 0.004, 1.0 ) ) ) * ( 0.4 + 0.6 * brNoise( vec2( s * 0.03, 2.0 ) ) );
  col += RIM * ridge * ( 0.01 + 0.55 * back );
  // lava veins: ridged noise stretched along the fall line -> meandering, branching, broken channels
  // running down from the crater (refs/lava/03: thin bright streaks of uneven width, not even stripes)
  float rid = 1.0 - abs( 2.0 * brNoise( vec2( s * 0.006, y * 0.0024 - uTime * 0.004 ) ) - 1.0 );
  float rid2 = 1.0 - abs( 2.0 * brNoise( vec2( s * 0.014 + 3.1, y * 0.005 ) ) - 1.0 );
  float veins = smoothstep( 0.9, 0.98, rid ) + 0.45 * smoothstep( 0.93, 0.985, rid2 ) * smoothstep( 0.6, 0.9, v );
  float breakup = smoothstep( 0.3, 0.65, brNoise( vec2( s * 0.0025, y * 0.006 - uTime * 0.03 ) ) );
  float mask = smoothstep( 0.985, 0.88, v ) * smoothstep( 0.3, 0.55, v ) * vVolc * vVolc * vVolc * mix( breakup, 1.0, smoothstep( 0.8, 0.95, v ) );
  float pulse = 0.75 + 0.25 * sin( uTime * 0.9 + s * 0.002 );
  col += mix( LAVA, LAVA_HOT, smoothstep( 0.65, 1.0, v ) ) * min( veins, 1.0 ) * mask * pulse * 0.7;
  // lava lake glow along the foot of the range
  col += LAVA * 0.05 * smoothstep( 0.2, 0.0, v ) * smoothstep( 0.45, 0.75, brNoise( vec2( s * 0.003, uTime * 0.05 ) ) );
  // crater: glowing notch at the summit + heat glow spilling down the upper flanks
  float vv = vVolc * vVolc * vVolc;
  col += LAVA_HOT * vv * smoothstep( 0.965, 1.0, v ) * ( 0.7 + 0.3 * sin( uTime * 3.1 + s * 0.01 ) );
  col += LAVA * vv * smoothstep( 0.6, 1.0, v ) * 0.12;
  // lightning flash rakes across the slopes
  col += vec3( 0.75, 0.65, 1.0 ) * uFlash * 0.1 * ( 0.4 + 0.6 * strata );
  // aerial perspective with the shared haze model (thinned so the peaks rise out of the haze)
  // full density at the foot (melts into the ground haze), thinned toward the peaks so they rise out of it
  vec4 fog = brHellFog( cameraPosition, vWorld, uFogColor, uFogDensity * mix( 1.0, 0.38, smoothstep( 0.0, 0.55, v ) ) );
  col = mix( col, fog.rgb, fog.a );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createMountains(ctx) {
  const { scene, layout } = ctx;
  const rng = layout.makeRng(4242);
  const geometry = buildGeometry(rng);
  const uniforms = {
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.0005 },
  };
  const material = new THREE.ShaderMaterial({ name: 'BR.mountains', uniforms, vertexShader, fragmentShader, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'BR.mountains';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  // default renderOrder: opaque sorting draws it last (farthest), so the city's depth rejects most of it
  scene.add(mesh);
  return { mesh, uniforms };
}
