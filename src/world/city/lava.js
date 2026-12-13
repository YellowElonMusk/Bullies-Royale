// Bullies Royale — flowing lava (avenue canal + cross-street rivers): one merged mesh, one ShaderMaterial.
// uv = (across metres, along-flow metres). The shader advects crust plates (jittered cells) downstream,
// faster in the middle (parabolic profile), with glowing cracks, a molten hot core channel, crusted
// banks and a slow "breathing". Far away (plates < 2 px) it resolves to the average glow (no sparkle).
import { CITY_GLSL } from './glsl.js';

export function createLava(THREE, shared, strips) {
  const pos = [], uv = [], info = [], idx = [];
  let v = 0;
  for (const s of strips) {
    // segmented so long strips keep good per-vertex fog interpolation
    const len = Math.abs(s.a1 - s.a0), dir = Math.sign(s.a1 - s.a0);
    const n = Math.max(1, Math.ceil(len / 40));
    for (let i = 0; i <= n; i++) {
      const a = s.a0 + dir * len * (i / n), along = len * (i / n);
      for (const c of [-1, 1]) {
        const across = c * s.half;
        if (s.axis === 'z') pos.push(s.c + across * dir * -1, s.y, a); else pos.push(a, s.y, s.c + across * dir);
        uv.push(across, along);
        info.push(s.half, s.speed);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = v + i * 2;
      // winding: ensure +y facing (checked below by normal flip test)
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    v += (n + 1) * 2;
    if (s.end) {
      // round basin at the downstream end
      const seg = 12, cx = s.axis === 'z' ? s.c : s.a1, cz = s.axis === 'z' ? s.a1 : s.c;
      const c0 = v; pos.push(cx, s.y, cz); uv.push(0, len); info.push(s.half, s.speed); v++;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI;
        const ox = Math.cos(t) * s.half, oz = Math.sin(t) * s.half * dir;
        pos.push(cx + ox, s.y, cz + oz); uv.push(Math.cos(t) * s.half, len + Math.sin(t) * s.half); info.push(s.half, s.speed); v++;
      }
      for (let i = 0; i < seg; i++) idx.push(c0, c0 + 1 + i, c0 + 2 + i);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aLava', new THREE.Float32BufferAttribute(info, 2));
  geo.setIndex(idx);
  // make every triangle face up (+y) regardless of strip direction
  const P = geo.attributes.position.array, I = geo.index.array;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wz = P[c + 2] - P[a + 2];
    if (uz * wx - ux * wz < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    name: 'BR.city.lava',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec2 aLava;
varying vec2 vUv;
varying vec2 vLava;
void main() {
  vUv = uv; vLava = aLava;
  vec3 transformed = position;
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${CITY_GLSL}
uniform float uTime;
varying vec2 vUv;
varying vec2 vLava;
void main() {
  float half_ = vLava.x;
  float across = clamp( vUv.x / half_, -1.0, 1.0 );
  float prof = 1.0 - across * across;
  float t = uTime * vLava.y;
  vec2 p = vec2( vUv.x, vUv.y - t * ( 0.35 + 0.65 * prof ) );
  vec2 q = p * vec2( 0.34, 0.16 );
  vec2 fw = fwidth( q );
  float lod = smoothstep( 0.25, 0.8, max( fw.x, fw.y ) );
  vec2 c = cCells( q );
  float n = cFbm( p * vec2( 0.09, 0.05 ) + vec2( 0.0, uTime * 0.03 ) );
  float n2 = cNoise( p * 0.6 + uTime * 0.2 );
  // crust plates (dark, mottled by their own id) with glowing cracks between them
  float crack = 1.0 - smoothstep( 0.0, 0.06 + 0.16 * prof + 0.05 * n2, c.x );
  float crust = 0.1 + 0.22 * c.y * n;
  float heat = max( crust, crack * ( 0.62 + 0.3 * n ) );
  heat = mix( heat, 0.42 + 0.2 * n, lod );
  // molten core channel wanders slightly
  float core = 1.0 - smoothstep( 0.0, 0.42, abs( across - 0.18 * sin( vUv.y * 0.02 + uTime * 0.15 ) ) );
  heat = mix( heat, 0.78 + 0.2 * n2, core * 0.75 * ( 0.7 + 0.3 * n ) );
  // banks cool and crust over
  heat *= mix( 0.6, 1.0, ( 1.0 - smoothstep( 0.7, 1.0, abs( across )  ) ) );
  heat *= 0.9 + 0.1 * sin( uTime * 1.2 + vUv.y * 0.04 );
  gl_FragColor = vec4( cLavaRamp( clamp( heat, 0.0, 1.0 ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    fog: true,
  });
  mat.uniforms.uTime = shared.uniforms.uTime;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'BR.city.lava';
  return mesh;
}
