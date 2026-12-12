// Bullies Royale — LED screen material shared by the jumbotron, LED totems, barricade fascia and the
// announce-table front. One ShaderMaterial / one draw call for every screen surface on the roof.
//
// Per-vertex attributes (set via Batch extras):
//   aRect  = atlas sub-rectangle (x, y, w, h) in UV space (see SCREEN_RECT in textures.js)
//   aParam = (mode, speed)  mode 0: jumbotron (animated USA vs JPN board <-> logo board with wipes)
//                           mode 1: horizontal scroller over aRect (speed in rect-widths / s)
//                           mode 2: static rect with a slow brightness breathe
// The LED pixel grid is filtered by fwidth so it never moirés at distance.
import * as THREE from 'three';
import { SCREEN_RECT } from './textures.js';

export function createScreenMaterial(map) {
  const v4 = (r) => new THREE.Vector4(r[0], r[1], r[2], r[3]);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTex: { value: map },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uGain: { value: 1.7 },
      uMain: { value: v4(SCREEN_RECT.main) },
      uLogo: { value: v4(SCREEN_RECT.logo) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aRect; attribute vec2 aParam;
      varying vec2 vUv; varying vec4 vRect; varying vec2 vParam;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv; vRect = aRect; vParam = aParam;
        vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform float uTime; uniform float uFlash; uniform float uGain;
      uniform vec4 uMain; uniform vec4 uLogo;
      varying vec2 vUv; varying vec4 vRect; varying vec2 vParam;
      #include <fog_pars_fragment>
      vec3 sampleRect( vec4 r, vec2 uv ) { return texture2D( uTex, r.xy + clamp( uv, 0.002, 0.998 ) * r.zw ).rgb; }
      void main() {
        vec2 uv = vUv;
        vec3 col;
        float mode = vParam.x;
        if ( mode < 0.5 ) {
          // 14 s loop: board slides in (0-0.7 s), holds; 9.0 s wipe to the logo board; 13.4 s wipe back
          float cyc = mod( uTime, 14.0 );
          float slide = 1.0 - smoothstep( 0.0, 0.7, cyc );
          vec2 uvA = uv;
          uvA.x += ( uv.x < 0.5 ? 1.0 : -1.0 ) * slide * 0.5 * ( 1.0 - abs( uv.x - 0.5 ) * 2.0 + 0.5 );
          vec3 a = ( uvA.x < 0.0 || uvA.x > 1.0 ) ? vec3( 0.0 ) : sampleRect( uMain, uvA );
          // VS badge pulse (centre of the board)
          float vs = smoothstep( 0.2, 0.0, length( ( uv - vec2( 0.475, 0.41 ) ) * vec2( 1.8, 1.0 ) ) );
          a *= 1.0 + vs * ( 0.35 + 0.35 * sin( uTime * 6.0 ) );
          vec3 b = sampleRect( uLogo, uv );
          b *= 0.85 + 0.15 * sin( uTime * 3.0 + uv.y * 4.0 );
          float wipeIn = clamp( ( cyc - 9.0 ) / 0.6, 0.0, 1.0 );
          float wipeOut = clamp( ( cyc - 13.4 ) / 0.6, 0.0, 1.0 );
          float m = step( uv.x, wipeIn ) * ( 1.0 - step( uv.x, wipeOut ) );
          col = mix( a, b, m );
          // bright wipe edge
          float e = wipeIn > 0.0 && wipeIn < 1.0 ? exp( -abs( uv.x - wipeIn ) * 60.0 ) : 0.0;
          e += wipeOut > 0.0 && wipeOut < 1.0 ? exp( -abs( uv.x - wipeOut ) * 60.0 ) : 0.0;
          col += vec3( 1.0, 0.6, 0.2 ) * e * 2.0;
        } else if ( mode < 1.5 ) {
          col = sampleRect( vRect, vec2( fract( uv.x - uTime * vParam.y ), uv.y ) );
        } else {
          col = sampleRect( vRect, uv ) * ( 0.85 + 0.15 * sin( uTime * 1.3 + vRect.x * 9.0 ) );
        }
        // LED pixel grid (fades out when the cells get smaller than a pixel)
        vec2 grid = uv * vec2( 220.0, 124.0 ) * ( mode < 0.5 ? 1.0 : 0.6 );
        vec2 gf = abs( fract( grid ) - 0.5 );
        vec2 fw = fwidth( grid );
        float dots = smoothstep( 0.5, 0.32, max( gf.x, gf.y ) );
        float cellsVisible = 1.0 - smoothstep( 0.25, 0.6, max( fw.x, fw.y ) );
        col *= mix( 1.0, 0.45 + 0.75 * dots, cellsVisible );
        // scanline roll + impact flash
        col *= 0.94 + 0.06 * sin( uv.y * 18.0 - uTime * 4.0 );
        col = col * uGain * ( 1.0 + uFlash * 0.8 ) + vec3( 1.0, 0.5, 0.25 ) * uFlash * 0.25;
        gl_FragColor = vec4( col, 1.0 );
        #include <fog_fragment>
      }`,
    fog: true,
  });
  mat.name = 'arena.screens';
  return mat;
}

// Helper: append a screen quad (w x h, facing +Z before rotation) to the screens Batch.
export function addScreen(B, w, h, pos, rotY, rect, mode, speed = 0, uvRepeat = 1) {
  const g = new THREE.PlaneGeometry(w, h);
  if (uvRepeat !== 1) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * uvRepeat);
  }
  g.rotateY(rotY);
  g.translate(pos[0], pos[1], pos[2]);
  B.add(g, 0xffffff, 1, { aRect: rect, aParam: [mode, speed] });
}
