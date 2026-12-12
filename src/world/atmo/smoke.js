// Bullies Royale — huge slow smoke columns rising from fires in the city + ash plumes over the volcanoes.
// One InstancedMesh of camera-facing soft puffs; every puff cycles (rise, grow, fade) purely from uTime.
// Bases glow with the fire below them (HDR -> bloom), tops are dark smoke lit warm from beneath.
import * as THREE from 'three';
import { GLSL_ATMO } from './glsl.js';

// Procedural 2×2 atlas of billowy puffs. R = density (alpha), G = "lit from below" term.
export function makePuffAtlas(rng, size = 256) {
  const half = size / 2;
  // tiny value noise
  const N = 64, grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const g = (a, b) => grid[((b & (N - 1)) * N) + (a & (N - 1))];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const dens = new Float32Array(size * size);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * half, oy = Math.floor(cell / 2) * half, off = cell * 17.3;
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const u = (x + 0.5) / half * 2 - 1, v = (y + 0.5) / half * 2 - 1;
        let f = 0, amp = 0.5, fr = 3.0;
        for (let o = 0; o < 4; o++) { f += amp * vn(u * fr + off, v * fr + off * 0.7); amp *= 0.5; fr *= 2.1; }
        const r = Math.hypot(u, v * 1.05);
        const d = Math.max(0, 1 - r) ** 1.4 * (0.45 + 1.1 * f);
        dens[(oy + y) * size + ox + x] = Math.min(1, Math.max(0, (d - 0.12) * 1.6));
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const d = dens[i];
      // brighter where density falls off toward the bottom (light from below scatters into thin underside)
      const below = y > 2 ? dens[i - 2 * size] : 0;
      const lit = Math.min(1, Math.max(0, 0.5 + (below - d) * 3.0 + (1 - d) * 0.4));
      data[i * 4] = Math.round(d * 255);
      data[i * 4 + 1] = Math.round(lit * 255);
      data[i * 4 + 2] = 0;
      data[i * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = /* glsl */ `
attribute vec4 aBase;   // xyz base, w column height (m)
attribute vec4 aPuff;   // x phase, y start size, z end size, w heat (fire glow strength at the base)
attribute vec4 aMisc;   // x rate (cycles/s), y atlas cell, z spin (rad/s), w haze scale
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying vec2 vUv;
varying float vLocalY;
varying float vLocalX;
varying float vAlpha;
varying float vHeat;
varying vec4 vFog;
#define BR_FOG_NO_CORE
${GLSL_ATMO}
void main() {
  float age = fract( uTime * aMisc.x + aPuff.x );
  float H = aBase.w;
  vec3 c = aBase.xyz;
  c.y += H * ( 1.0 - ( 1.0 - age ) * ( 1.0 - age ) * 0.6 - 0.4 * ( 1.0 - age ) ) ;  // rises, slowing near the top
  c.xz += uWind.xz * ( age * age ) * H * 0.11;                                    // leans downwind with height
  float size = mix( aPuff.y, aPuff.z, sqrt( age ) );
  float rot = aMisc.z * uTime + aPuff.x * 37.0;
  float cs = cos( rot ), sn = sin( rot );
  vec2 corner = position.xy;
  vec2 rc = vec2( cs * corner.x - sn * corner.y, sn * corner.x + cs * corner.y );
  vec4 mv = viewMatrix * vec4( c, 1.0 );
  mv.xy += corner * size;          // screen-aligned quad (texture spins instead -> stable silhouette)
  gl_Position = projectionMatrix * mv;
  vec2 cell = vec2( mod( aMisc.y, 2.0 ), floor( aMisc.y / 2.0 ) );
  vUv = ( rc + 0.5 + cell ) * 0.5;
  vUv = clamp( vUv, cell * 0.5 + 0.004, cell * 0.5 + 0.496 );
  vLocalY = corner.y;
  vLocalX = corner.x;
  vAlpha = smoothstep( 0.0, 0.06, age ) * pow( 1.0 - age, 0.85 );
  vHeat = aPuff.w * ( 1.0 - smoothstep( 0.0, 0.3, age ) );
  vFog = brHellFog( uCamPos, c, uFogColor, uFogDensity * aMisc.w );
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uFlash;
varying vec2 vUv;
varying float vLocalY;
varying float vLocalX;
varying float vAlpha;
varying float vHeat;
varying vec4 vFog;
void main() {
  vec4 tx = texture2D( uMap, vUv );
  float dens = tx.r;
  float a = min( dens * vAlpha * uOpacity, 0.92 ) * smoothstep( 0.5, 0.32, length( vec2( vLocalX, vLocalY ) ) );
  if ( a < 0.004 ) discard;
  float below = 0.5 - vLocalY;                                   // 1 at the bottom of the puff
  // rose-grey smoke lit from below by the city / crater (a black puff reads as a hole in the sky)
  vec3 smoke = mix( vec3( 0.022, 0.016, 0.019 ), vec3( 0.13, 0.055, 0.045 ), clamp( tx.g * 0.55 + below * 0.45, 0.0, 1.0 ) );
  vec3 fire = vec3( 1.0, 0.26, 0.04 ) * vHeat * vHeat * ( 0.2 + 1.0 * tx.g * below * below ) * 1.6;
  vec3 col = smoke + fire + vec3( 0.6, 0.55, 0.9 ) * uFlash * 0.08 * tx.g;
  col = mix( col, vFog.rgb, vFog.a );
  gl_FragColor = vec4( col, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSmoke(ctx, { atlas, volcanoes = [] }) {
  const { layout, quality } = ctx;
  const rng = layout.makeRng(7331);
  // City fire columns: positions chosen off the avenue, framing both the drone run and the rooftop view.
  const cityCols = [
    [-620, 0, 420, 780], [900, 0, -480, 700], [-1250, 0, -980, 880], [1500, 0, 950, 900],
    [-380, 0, 1650, 820], [430, 0, -1380, 640], [-1700, 0, 600, 760], [1150, 0, 1900, 860],
  ];
  const puffsCity = quality.name === 'low' ? 9 : 14;
  const puffsVolc = quality.name === 'low' ? 8 : 12;
  const count = cityCols.length * puffsCity + volcanoes.length * puffsVolc;
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const base = new Float32Array(count * 4), puff = new Float32Array(count * 4), misc = new Float32Array(count * 4);
  let k = 0;
  const push = (x, y, z, H, ph, s0, s1, heat, rate, spin, haze) => {
    base.set([x, y, z, H], k * 4);
    puff.set([ph, s0, s1, heat], k * 4);
    misc.set([rate, Math.floor(rng() * 4), spin, haze], k * 4);
    k++;
  };
  for (const [x, y, z, H] of cityCols) {
    const rate = (5 + 3 * rng()) / H; // 5–8 m/s rise
    for (let i = 0; i < puffsCity; i++) {
      push(x + (rng() - 0.5) * 30, y + 10, z + (rng() - 0.5) * 30, H, i / puffsCity + rng() * 0.04,
        40 + 25 * rng(), 380 + 160 * rng(), 1.0, rate, (rng() - 0.5) * 0.06, 0.55);
    }
  }
  for (const v of volcanoes) {
    const H = 3000 + 700 * rng();
    const rate = (14 + 6 * rng()) / H;
    for (let i = 0; i < puffsVolc; i++) {
      push(v.top.x, v.top.y - 60, v.top.z, H, i / puffsVolc + rng() * 0.05,
        260 + 120 * rng(), 1700 + 600 * rng(), 1.6, rate, (rng() - 0.5) * 0.03, 0.4);
    }
  }
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
  geo.setAttribute('aPuff', new THREE.InstancedBufferAttribute(puff, 4));
  geo.setAttribute('aMisc', new THREE.InstancedBufferAttribute(misc, 4));
  geo.instanceCount = count;
  const uniforms = {
    uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uCamPos: { value: new THREE.Vector3() },
    uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.0006 }, uMap: { value: atlas },
    uOpacity: { value: 1.6 }, uFlash: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'BR.smokeColumns', uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BR.smokeColumns';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10; // far away: draw before nearer transparents
  mesh.onBeforeRender = (r, s, cam) => uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
  return { object: mesh, uniforms };
}
