// Bullies Royale — post-processing (owns the final "Unreal" look). Contract: createPost(ctx) -> { render(dt,t), setSize(w,h,dpr) }
//
// Pipeline (EffectComposer, HalfFloat HDR targets):
//   RenderPass (linear HDR, MSAA via target samples when quality.msaa > 0)
//   -> HellBloomPass (UnrealBloomPass at quality.bloomRes; soft-knee prefilter; result kept in its own texture)
//   -> LightShafts (two tiny passes at 1/4 res: eclipse god rays, only while the eclipse is near the frame)
//   -> Grade pass (bloom + shaft add, exposure + ACES/AgX tone map, sRGB, gentle grade: shadow desaturation,
//      split toning, lift) — OutputPass + grading folded into one full-res pass. No grain/CA/vignette.
//   -> FXAA (only when quality.msaa == 0)
// Full-res passes: scene + grade (+ FXAA). Bloom runs at bloomRes (≈ 0.6 full-res equivalents total).
//
// Bloom contract for other modules: bloom starts at ~1.0 linear luminance (soft knee 0.5). Keep lit
// skin/fabric below ~0.8; neon/lava/fire emissives should be 2–20 to glow.
// Fallback: without colour-renderable half floats we render straight to screen with ACES (no post).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { HellBloomPass } from './bloom.js';
import { LightShafts } from './shafts.js';
import { SUN_DIR } from '../world/atmo/glsl.js';
import { GradeShader } from './grade.js';
import { sanitizeFogMaterials } from '../world/atmo/fogpatch.js';

const EXPOSURE = 1.05; // ART_BIBLE §9
// UnrealBloomPass composites 5 mips × ~0.65 × 3.0, so strength 0.08 ≈ 0.6× the above-threshold energy.
const BLOOM_STRENGTH = 0.09;
const BLOOM_THRESHOLD = 1.0;
const BLOOM_RADIUS = 0.25;
const SHAFT_STRENGTH = 0.3; // subtle: beams should be felt in the haze, not seen as stripes
const USE_AGX = false; // ACES reads punchier on fire/neon; AgX kept as an option for comparison

export function createPost(ctx) {
  const { renderer, scene, camera, quality, params } = ctx;
  sanitizeFogMaterials(scene);

  renderer.toneMapping = USE_AGX ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;

  const ext = renderer.extensions;
  const halfOK = renderer.capabilities.isWebGL2 !== false && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
  if (!halfOK) {
    console.warn('[BR] post: half-float render targets unavailable, rendering without post-processing');
    return { render() { renderer.render(scene, camera); }, setSize() {} };
  }

  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const msaa = Math.min(quality.msaa | 0, renderer.capabilities.maxSamples || 0);
  const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
    type: THREE.HalfFloatType,
    samples: msaa,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.name = 'BR.sceneHDR';
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  let bloom = null;
  if (quality.bloom) {
    bloom = new HellBloomPass(new THREE.Vector2(size.x * pr, size.y * pr), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD, quality.bloomRes || 0.5);
    composer.addPass(bloom);
  }

  // God rays from the eclipse: low-res radial blur of the HDR scene around the sun (see shafts.js).
  let shafts = null;
  if (bloom && !params.noshafts && quality.name !== 'low') { // low tier: skip (2 passes saved)
    shafts = new LightShafts(SUN_DIR, { scale: 0.25 });
    const shaftPass = new Pass();
    shaftPass.needsSwap = false;
    shaftPass.render = (r, writeBuffer, readBuffer) => {
      const vis = shafts.updateSun(camera);
      if (vis > 0.01) shafts.render(r, readBuffer.texture);
      U.uShafts.value = vis * SHAFT_STRENGTH;
    };
    shaftPass.setSize = (w, h) => shafts.setSize(w, h);
    composer.addPass(shaftPass);
  }

  const grade = new ShaderPass(GradeShader);
  // We tone map ourselves; without this three would inject its own tone-mapping chunk when the grade
  // pass renders straight to the canvas (MSAA path, no FXAA) and the shader would fail to compile.
  grade.material.toneMapped = false;
  if (USE_AGX) { delete grade.material.defines.TONEMAP_ACES; grade.material.defines.TONEMAP_AGX = 1; }
  const U = grade.uniforms;
  U.toneMappingExposure.value = EXPOSURE;
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  U.tBloom.value = bloom ? bloom.texture : black;
  U.uBloomMix.value = bloom ? 1 : 0;
  U.tShafts.value = shafts ? shafts.texture : black;
  composer.addPass(grade);

  let fxaa = null;
  if (!msaa) { fxaa = new FXAAPass(); composer.addPass(fxaa); }

  // debug: ?post=nobloom, ?grade=0..1 (A/B the grade), ?noshafts=1 for look-dev comparisons
  if (params.post === 'nobloom') U.uBloomMix.value = 0;
  if (params.grade !== undefined) U.uGradeMix.value = Number(params.grade);

  function setSize(w, h, dpr) {
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
  }
  setSize(size.x, size.y, pr);

  return {
    composer, bloom, grade, fxaa, shafts,
    render(dt, t) {
      if (bloom) U.tBloom.value = bloom.texture;
      U.uFlash.value = Math.min(1, Math.max(0, ctx.camFade || 0)); // camera cut flash (director, early skip)
      composer.render(dt);
    },
    setSize,
  };
}
