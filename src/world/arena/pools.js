// Bullies Royale — fake local lights for the wet rooftop deck.
//
// Real three.js lights are global (every lit material in the scene would pay for them), so the deck alone
// evaluates a small list of analytic "pool" lights: braziers, work lights, LED totems, the apron LED strip
// and the pyro jets (intensity driven per frame). Diffuse is Lambert; the wet look comes from a Blinn-Phong
// lobe normalised by roughness (puddles ~ mirror) weighted by the deck's wetness (clearcoat map), so fire and
// neon smear into long streaks across the puddles at grazing angles — the art bible's signature shot.
import * as THREE from 'three';

export const MAX_POOLS = 24;

// pools: [{ pos:[x,y,z], color:hex, intensity, radius, jet?: 0..3 }]
export function patchDeckPools(mat, pools) {
  const list = pools.slice(0, MAX_POOLS);
  const n = list.length;
  const pos = Array.from({ length: Math.max(1, n) }, () => new THREE.Vector4());
  const col = Array.from({ length: Math.max(1, n) }, () => new THREE.Color(0, 0, 0));
  const base = list.map((p) => new THREE.Color(p.color).multiplyScalar(p.intensity));
  list.forEach((p, i) => { pos[i].set(p.pos[0], p.pos[1], p.pos[2], p.radius || 8); col[i].copy(base[i]); });
  const uniforms = { uPoolPos: { value: pos }, uPoolCol: { value: col } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.defines = sh.defines || {};
    sh.defines.AR_POOLS = Math.max(1, n);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvArWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArWPos;
        uniform vec4 uPoolPos[ AR_POOLS ];
        uniform vec3 uPoolCol[ AR_POOLS ];`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 Vw = normalize( cameraPosition - vArWPos );
          #ifdef USE_CLEARCOAT
            float wet = material.clearcoat;
            float rgh = mix( material.roughness, material.clearcoatRoughness, wet );
          #else
            float wet = 0.3;
            float rgh = material.roughness;
          #endif
          rgh = max( rgh, 0.045 );
          float r4 = rgh * rgh * rgh * rgh;
          float pw = clamp( 2.0 / r4 - 2.0, 4.0, 6000.0 );
          float norm = ( pw + 8.0 ) * 0.0397887; // (n+8) / (8 pi)
          for ( int i = 0; i < AR_POOLS; i++ ) {
            vec3 Lv = uPoolPos[ i ].xyz - vArWPos;
            float d2 = dot( Lv, Lv );
            float rr = uPoolPos[ i ].w * uPoolPos[ i ].w;
            float win = clamp( 1.0 - d2 / rr, 0.0, 1.0 );
            win *= win;
            if ( win <= 0.0 ) continue;
            vec3 L = Lv * inversesqrt( d2 );
            float ndl = max( L.y, 0.0 );
            vec3 H = normalize( L + Vw );
            float ndh = max( H.y, 0.0 );
            float vdh = max( dot( Vw, H ), 0.0 );
            float fres = 0.04 + 0.96 * pow( 1.0 - vdh, 5.0 );
            vec3 Li = uPoolCol[ i ] * win / ( d2 + 0.5 );
            reflectedLight.directDiffuse += Li * ndl * diffuseColor.rgb * RECIPROCAL_PI;
            reflectedLight.directSpecular += Li * ndl * norm * pow( ndh, pw ) * fres * ( 0.35 + 0.65 * wet );
          }
        }`);
  };
  mat.customProgramCacheKey = () => 'br-arena-deck-pools-' + n;
  return {
    // jets: array of 4 envelopes (0..1); scales pools with a `jet` index
    update(jets) {
      for (let i = 0; i < n; i++) {
        const j = list[i].jet;
        if (j === undefined || j < 0) continue;
        col[i].copy(base[i]).multiplyScalar(jets[j] || 0);
      }
    },
  };
}
