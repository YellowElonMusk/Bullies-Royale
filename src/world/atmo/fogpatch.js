// Bullies Royale — global "hell haze" fog for every material in the scene.
//
// three.js only offers uniform-colour distance fog. We replace its four fog chunks (once, before any
// material compiles) with the shared height-fog + sun in-scatter model from glsl.js, so every built-in
// material AND every custom ShaderMaterial that includes the standard fog chunks gets the same
// atmospheric perspective as the sky. Only FOG_EXP2 (scene.fog = FogExp2) takes the new path; linear
// Fog keeps three's original behaviour.
//
// Contract for custom ShaderMaterials (fog: true):
//   vertex:   #include <fog_pars_vertex>   ...   #include <fog_vertex>   (needs a view-space `mvPosition`)
//   fragment: #include <fog_pars_fragment> ...   #include <fog_fragment>
// Optional defines (material.defines):
//   BR_FOG_ADDITIVE  — for additive-blended materials: fog attenuates instead of tinting (no glowing quads).
//   BR_FOG_SIMPLE    — classic exp2 fog without the world-position varying (set automatically by
//                      sanitizeFogMaterials() on shaders that include only the fragment-side chunks).
import * as THREE from 'three';
import { GLSL_ATMO } from './glsl.js';

let installed = false;

export function installHellFog() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;

  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  #if defined( FOG_EXP2 ) && ! defined( BR_FOG_SIMPLE )
    varying vec3 vFogWorldPos;
  #endif
#endif`;

  // View space -> world: rotate by the transpose of the view rotation and add the camera position.
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  #if defined( FOG_EXP2 ) && ! defined( BR_FOG_SIMPLE )
    vFogWorldPos = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
  #endif
#endif`;

  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  #ifdef FOG_EXP2
    uniform float fogDensity;
    #ifndef BR_FOG_SIMPLE
      varying vec3 vFogWorldPos;
      ${GLSL_ATMO}
    #endif
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;

  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #if defined( FOG_EXP2 ) && ! defined( BR_FOG_SIMPLE )
    vec4 brFog = brHellFog( cameraPosition, vFogWorldPos, fogColor, fogDensity );
    #ifdef BR_FOG_ADDITIVE
      gl_FragColor.rgb *= 1.0 - brFog.a;
    #else
      gl_FragColor.rgb = mix( gl_FragColor.rgb, brFog.rgb, brFog.a );
    #endif
  #else
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    #ifdef BR_FOG_ADDITIVE
      gl_FragColor.rgb *= 1.0 - fogFactor;
    #else
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif
  #endif
#endif`;
}

// Safety net for other modules' custom shaders: a ShaderMaterial that uses the fragment fog chunks but
// not the vertex ones would fail to link (missing vFogWorldPos varying). Mark those BR_FOG_SIMPLE.
// Cheap; called from fx/post creation (after world modules exist, before main.js compiles the scene).
const VTX_RE = /#include\s*<fog_vertex>/;
const FRAG_RE = /#include\s*<fog_(pars_)?fragment>/;
export function sanitizeFogMaterials(scene) {
  let fixed = 0;
  const check = (m) => {
    if (!m || !m.isShaderMaterial || m.isRawShaderMaterial || !m.fog) return;
    if (m.defines && 'BR_FOG_SIMPLE' in m.defines) return;
    const fs = m.fragmentShader || '', vs = m.vertexShader || '';
    if (FRAG_RE.test(fs) && !VTX_RE.test(vs)) {
      m.defines = m.defines || {};
      m.defines.BR_FOG_SIMPLE = '';
      m.needsUpdate = true;
      fixed++;
    }
  };
  scene.traverse((o) => {
    if (!o.material) return;
    if (Array.isArray(o.material)) o.material.forEach(check); else check(o.material);
  });
  if (fixed) console.info(`[BR] hell fog: ${fixed} material(s) fell back to simple fog (no <fog_vertex>)`);
  return fixed;
}
