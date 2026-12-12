// Bullies Royale — HellBloomPass: three's UnrealBloomPass (5-mip gaussian chain) tuned for mobile + film:
//   * runs at `resScale` of the frame (quality.bloomRes) instead of the fixed 1/2,
//   * soft-knee threshold + 4×4 Karis-weighted prefilter (no flicker from tiny embers / sub-pixel neon),
//   * progressively warmer tint on the wide mips (cinematic hot halos),
//   * does NOT blend back into the frame: the composite stays in `this.texture`, which the grade pass
//     adds before tone mapping. That saves one full-resolution additive pass on the phone.
import { Vector2, Vector3, ShaderMaterial } from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const prefilterVS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;

const prefilterFS = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;            // 1 / source size
uniform float luminosityThreshold;
uniform float uKnee;
uniform float uClamp;
varying vec2 vUv;
float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 tap( vec2 o, inout float wsum ) {
  vec3 c = clamp( texture2D( tDiffuse, vUv + o * uTexel ).rgb, 0.0, uClamp );   // the eclipse disc is stored negative
  float w = 1.0 / ( 1.0 + lum( c ) * 0.25 );   // Karis-style weight: tames fireflies
  wsum += w;
  return c * w;
}
void main() {
  float ws = 0.0;
  vec3 c = tap( vec2( -1.0, -1.0 ), ws ) + tap( vec2( 1.0, -1.0 ), ws ) + tap( vec2( -1.0, 1.0 ), ws ) + tap( vec2( 1.0, 1.0 ), ws );
  c /= ws;
  float br = max( c.r, max( c.g, c.b ) );
  float soft = clamp( br - luminosityThreshold + uKnee, 0.0, 2.0 * uKnee );
  soft = soft * soft / ( 4.0 * uKnee + 1e-4 );
  float contrib = max( soft, br - luminosityThreshold ) / max( br, 1e-4 );
  gl_FragColor = vec4( c * contrib, 1.0 );
}`;

export class HellBloomPass extends UnrealBloomPass {
  constructor(resolution, strength, radius, threshold, resScale = 0.5) {
    super(resolution, strength, radius, threshold);
    this.resScale = resScale;
    this.materialHighPassFilter.dispose();
    this.highPassUniforms = {
      tDiffuse: { value: null },
      uTexel: { value: new Vector2(1 / resolution.x, 1 / resolution.y) },
      luminosityThreshold: { value: threshold },
      uKnee: { value: 0.5 },
      uClamp: { value: 60.0 },
    };
    this.materialHighPassFilter = new ShaderMaterial({
      name: 'BR.bloomPrefilter',
      uniforms: this.highPassUniforms,
      vertexShader: prefilterVS,
      fragmentShader: prefilterFS,
      depthTest: false,
      depthWrite: false,
    });
    // warmer, wider halos on the large mips
    const tints = [[1, 1, 1], [1, 0.96, 0.92], [1, 0.9, 0.82], [1, 0.82, 0.7], [1, 0.74, 0.6]];
    this.bloomTintColors = tints.map(([r, g, b]) => new Vector3(r, g, b));
    this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    this.needsSwap = false;
  }

  get texture() { return this.renderTargetsHorizontal[0].texture; }

  setSize(width, height) {
    // UnrealBloomPass halves internally, so feed it 2 × resScale × frame size.
    const w = Math.max(4, Math.round(width * this.resScale * 2));
    const h = Math.max(4, Math.round(height * this.resScale * 2));
    super.setSize(w, h);
    this.highPassUniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  // Same as UnrealBloomPass.render minus the final additive blend into readBuffer.
  render(renderer, writeBuffer, readBuffer) {
    renderer.getClearColor(this._oldClearColor);
    this._oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);

    this.highPassUniforms.tDiffuse.value = readBuffer.texture;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this._fsQuad.material = this.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright);
    renderer.clear();
    this._fsQuad.render(renderer);

    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i];
      this._fsQuad.material = m;
      m.uniforms.colorTexture.value = input.texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]);
      renderer.clear();
      this._fsQuad.render(renderer);
      m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      renderer.setRenderTarget(this.renderTargetsVertical[i]);
      renderer.clear();
      this._fsQuad.render(renderer);
      input = this.renderTargetsVertical[i];
    }

    this._fsQuad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]);
    renderer.clear();
    this._fsQuad.render(renderer);

    renderer.setClearColor(this._oldClearColor, this._oldClearAlpha);
    renderer.autoClear = oldAutoClear;
  }
}
