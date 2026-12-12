// Bullies Royale — arena light effects: volumetric beam cones, glow sprites, flames, steam.
// Every family is ONE draw call (InstancedMesh / InstancedBufferGeometry) and every shader includes the
// shared fog chunks (additive ones with BR_FOG_ADDITIVE so fog dims them instead of tinting quads).
// Animation is driven by a uTime uniform (deterministic, dt-free). Nothing allocates per frame.
import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
float arHash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float arNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( arHash12( i ), arHash12( i + vec2( 1.0, 0.0 ) ), u.x ), mix( arHash12( i + vec2( 0.0, 1.0 ) ), arHash12( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float arFbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 4; i++ ) { s += a * arNoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

function fogUniforms() {
  return THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
}

// ------------------------------------------------------------------ volumetric beam cones
// Unit cone: apex at the origin, opening along +Z to radius 1 at z = 1. Instance matrix sets the
// direction and scale (endRadius, endRadius, length); instanceColor carries the HDR beam colour.
export function createBeams(count, { fogged = true } = {}) {
  const geo = new THREE.CylinderGeometry(1, 0.02, 1, 28, 10, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uTime: { value: 0 } },
    defines: { BR_FOG_ADDITIVE: '' },
    vertexShader: /* glsl */ `
      varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vSeed;
      #include <fog_pars_vertex>
      void main() {
        vAlong = position.z;
        #ifdef USE_INSTANCING
          mat4 im = instanceMatrix;
        #else
          mat4 im = mat4( 1.0 );
        #endif
        vec4 wp = modelMatrix * im * vec4( position, 1.0 );
        vec4 mvPosition = viewMatrix * wp;
        // cone normal: radial in local XY (tilted slightly forward); transformed into view space
        vec3 ln = normalize( vec3( position.xy, -0.05 * length( position.xy ) ) );
        vN = normalize( ( viewMatrix * modelMatrix * im * vec4( ln, 0.0 ) ).xyz );
        vV = -mvPosition.xyz;
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3( 1.0 );
        #endif
        vSeed = im[3][0] * 0.37 + im[3][2] * 0.71;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vCol; varying float vSeed;
      #include <fog_pars_fragment>
      void main() {
        float facing = abs( dot( normalize( vN ), normalize( vV ) ) );
        float soft = pow( facing, 2.2 );
        // bright near the lens, long soft decay along the beam, gentle start so the apex isn't a hard point
        float along = smoothstep( 0.0, 0.02, vAlong ) * pow( 1.0 - vAlong, 1.6 ) * ( 0.35 + 0.65 * exp( -vAlong * 2.5 ) );
        // slow drifting haze density so beams aren't perfectly uniform
        float haze = 0.8 + 0.2 * sin( vAlong * 23.0 - uTime * 0.9 + vSeed ) * sin( vAlong * 7.0 + uTime * 0.4 + vSeed * 2.0 );
        gl_FragColor = vec4( vCol * soft * along * haze, 1.0 );
        #include <fog_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: fogged,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.name = 'arena.beams';

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
  const _d = new THREE.Vector3();
  return {
    mesh,
    // Set beam i from origin `p` (Vector3) along direction `dir` (Vector3, normalized), with end radius r and length L.
    set(i, p, dir, r, L) {
      _d.copy(dir);
      _q.setFromUnitVectors(_z, _d);
      _s.set(r, r, L);
      _m.compose(p, _q, _s);
      mesh.setMatrixAt(i, _m);
    },
    color(i, hex, intensity) {
      const c = mesh.instanceColor;
      _col.set(hex).multiplyScalar(intensity);
      c.setXYZ(i, _col.r, _col.g, _col.b);
      c.needsUpdate = true;
    },
    setTime(t) { mat.uniforms.uTime.value = t; },
    commit() { mesh.instanceMatrix.needsUpdate = true; },
  };
}
const _col = new THREE.Color();

// ------------------------------------------------------------------ glow sprites (lamps, beacons, lenses)
// items: [{ pos:[x,y,z], color:hex, intensity, size, blink:[rateHz, phase, duty] }]
export function createGlows(items) {
  const n = items.length;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new Float32Array(n * 3), iCol = new Float32Array(n * 3), iSize = new Float32Array(n), iBlink = new Float32Array(n * 3);
  const c = new THREE.Color();
  items.forEach((it, k) => {
    iPos.set(it.pos, k * 3);
    c.set(it.color).multiplyScalar(it.intensity ?? 4);
    iCol[k * 3] = c.r; iCol[k * 3 + 1] = c.g; iCol[k * 3 + 2] = c.b;
    iSize[k] = it.size ?? 0.5;
    const b = it.blink || [0, 0, 1];
    iBlink[k * 3] = b[0]; iBlink[k * 3 + 1] = b[1]; iBlink[k * 3 + 2] = b[2];
  });
  const posAttr = new THREE.InstancedBufferAttribute(iPos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.InstancedBufferAttribute(iCol, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', posAttr);
  geo.setAttribute('iCol', colAttr);
  geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(iSize, 1));
  geo.setAttribute('iBlink', new THREE.InstancedBufferAttribute(iBlink, 3));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uTime: { value: 0 }, uMinAng: { value: 0.0045 } },
    defines: { BR_FOG_ADDITIVE: '' },
    vertexShader: /* glsl */ `
      attribute vec3 iPos; attribute vec3 iCol; attribute float iSize; attribute vec3 iBlink;
      uniform float uTime; uniform float uMinAng;
      varying vec2 vUv; varying vec3 vCol;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4( iPos, 1.0 );
        float dist = max( 0.001, -mvPosition.z );
        float size = max( iSize, dist * uMinAng );
        float b = 1.0;
        if ( iBlink.x > 0.0 ) {
          float ph = fract( uTime * iBlink.x + iBlink.y );
          b = smoothstep( 0.0, 0.04, ph ) * ( 1.0 - smoothstep( iBlink.z, iBlink.z + 0.06, ph ) );
        }
        // pull the sprite toward the camera so lamp housings don't clip it
        mvPosition.xyz += normalize( -mvPosition.xyz ) * min( size * 0.6, dist * 0.5 );
        mvPosition.xy += position.xy * size;
        vUv = position.xy;
        vCol = iCol * b * mix( 1.0, iSize / size, 0.55 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vCol;
      #include <fog_pars_fragment>
      void main() {
        float r2 = dot( vUv, vUv );
        if ( r2 > 1.0 ) discard;
        float core = exp( -r2 * 18.0 );
        float halo = exp( -sqrt( r2 ) * 4.0 ) * 0.22 * ( 1.0 - r2 );
        gl_FragColor = vec4( vCol * ( core + halo ), 1.0 );
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  mesh.name = 'arena.glows';
  return {
    mesh,
    setPos(i, x, y, z) { posAttr.setXYZ(i, x, y, z); posAttr.needsUpdate = true; },
    setColor(i, r, g, b) { colAttr.setXYZ(i, r, g, b); colAttr.needsUpdate = true; },
    setTime(t) { mat.uniforms.uTime.value = t; },
  };
}

// ------------------------------------------------------------------ flames (braziers + pyro jets)
// items: [{ pos:[x,y,z], w, h, seed, jet: -1 | 0..3 }]. Jets are scaled by uJet[jet] (0..1 envelope).
export function createFlames(items) {
  const n = items.length;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new Float32Array(n * 3), iSize = new Float32Array(n * 2), iSeed = new Float32Array(n), iJet = new Float32Array(n);
  items.forEach((it, k) => { iPos.set(it.pos, k * 3); iSize[k * 2] = it.w; iSize[k * 2 + 1] = it.h; iSeed[k] = it.seed; iJet[k] = it.jet ?? -1; });
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(iSize, 2));
  geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(iSeed, 1));
  geo.setAttribute('iJet', new THREE.InstancedBufferAttribute(iJet, 1));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uTime: { value: 0 }, uJet: { value: new THREE.Vector4() }, uGain: { value: 1 } },
    defines: { BR_FOG_ADDITIVE: '' },
    vertexShader: /* glsl */ `
      attribute vec3 iPos; attribute vec2 iSize; attribute float iSeed; attribute float iJet;
      uniform vec4 uJet;
      varying vec2 vUv; varying float vSeed; varying float vEnv; varying float vJet;
      #include <fog_pars_vertex>
      void main() {
        float env = 1.0;
        if ( iJet > -0.5 ) {
          env = iJet < 0.5 ? uJet.x : iJet < 1.5 ? uJet.y : iJet < 2.5 ? uJet.z : uJet.w;
        }
        vec4 base = modelViewMatrix * vec4( iPos, 1.0 );
        vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        vec3 V = normalize( -base.xyz );
        vec3 R = normalize( cross( upV, V ) );
        float w = iSize.x * mix( 0.5, 1.0, env );
        float h = iSize.y * env;
        vec4 mvPosition = vec4( base.xyz + R * position.x * w + upV * position.y * h, 1.0 );
        vUv = vec2( position.x, position.y );
        vSeed = iSeed; vEnv = env; vJet = iJet;
        gl_Position = env < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uGain;
      varying vec2 vUv; varying float vSeed; varying float vEnv; varying float vJet;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main() {
        float y = vUv.y, x = vUv.x;
        bool jet = vJet > -0.5;
        float speed = jet ? 7.5 : 2.4;
        vec2 q = vec2( x * 3.0 + vSeed * 7.0, y * ( jet ? 3.4 : 2.2 ) - uTime * speed + vSeed * 3.0 );
        float n = arFbm( q );
        float n2 = arNoise( vec2( x * 7.0 - vSeed, y * 6.0 - uTime * speed * 1.6 ) );
        float heat;
        if ( jet ) {
          // pyro jet: narrow hot nozzle column that widens and billows into turbulent puffs at the top
          float wob = ( n - 0.5 ) * 0.45 * y * y;
          float width = ( mix( 0.13, 0.3, y ) + 0.2 * smoothstep( 0.5, 0.92, y ) ) * ( 0.75 + 0.5 * n );
          float d = abs( x + wob ) / max( 0.001, width );
          float body = 1.0 - smoothstep( 0.2, 1.0, d );
          heat = body * ( 1.1 - y * 0.45 ) + ( n2 - 0.5 ) * 0.55 * y;
          heat *= smoothstep( 0.0, 0.03, y ) * ( 1.0 - smoothstep( 0.7, 1.0, y + ( n - 0.5 ) * 0.5 ) );
          // the envelope fades the top first (fuel cut) so the column collapses downward
          heat *= mix( 1.0, smoothstep( 1.0, 0.4, y ), 1.0 - vEnv );
        } else {
          // brazier: teardrop silhouette, wobbling with noise; widest near the bottom
          float wob = ( n - 0.5 ) * 0.35 * y;
          float width = 0.5 * pow( max( 0.0, 1.0 - y ), 0.75 ) * ( 0.65 + 0.5 * smoothstep( 0.0, 0.18, y ) );
          float d = abs( x + wob ) / max( 0.001, width );
          float body = 1.0 - smoothstep( 0.35, 1.0, d );
          heat = body * ( 1.15 - y * 1.05 ) + ( n2 - 0.5 ) * 0.5 * y;
          heat *= smoothstep( 0.0, 0.06, y ) * ( 1.0 - smoothstep( 0.72, 1.0, y + ( n - 0.5 ) * 0.4 ) );
        }
        heat = clamp( heat, 0.0, 1.0 );
        // black-body-ish ramp: smoky deep red -> orange -> yellow; only the brazier core goes near-white
        vec3 col = mix( vec3( 0.35, 0.03, 0.0 ), vec3( 1.0, 0.3, 0.03 ), smoothstep( 0.05, 0.4, heat ) );
        col = mix( col, vec3( 1.0, 0.62, 0.16 ), smoothstep( 0.4, 0.78, heat ) );
        col = mix( col, jet ? vec3( 1.0, 0.8, 0.42 ) : vec3( 1.0, 0.92, 0.75 ), smoothstep( 0.82, 1.0, heat ) );
        float I = heat * heat * ( jet ? 4.2 : 5.0 ) * uGain;
        gl_FragColor = vec4( col * I, 1.0 );
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  mesh.name = 'arena.flames';
  return {
    mesh,
    setTime(t) { mat.uniforms.uTime.value = t; },
    setJets(a, b, c, d) { mat.uniforms.uJet.value.set(a, b, c, d); },
  };
}

// ------------------------------------------------------------------ steam puffs from rooftop vents
// vents: [{ pos:[x,y,z], size, rate }]; `puffs` instances per vent, each cycling its own lifetime.
export function createSteam(vents, puffs = 7) {
  const n = vents.length * puffs;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new Float32Array(n * 3), iPar = new Float32Array(n * 4);
  let k = 0;
  vents.forEach((v, vi) => {
    for (let p = 0; p < puffs; p++, k++) {
      iPos.set(v.pos, k * 3);
      iPar[k * 4] = p / puffs + vi * 0.137; // phase
      iPar[k * 4 + 1] = v.size;
      iPar[k * 4 + 2] = v.rate;
      iPar[k * 4 + 3] = vi * 3.1 + p * 1.7; // seed
    }
  });
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  geo.setAttribute('iPar', new THREE.InstancedBufferAttribute(iPar, 4));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...fogUniforms(), uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1.2, 0, 0.6) }, uLit: { value: new THREE.Color(0.20, 0.10, 0.09) } },
    vertexShader: /* glsl */ `
      attribute vec3 iPos; attribute vec4 iPar;
      uniform float uTime; uniform vec3 uWind;
      varying vec2 vUv; varying float vAge; varying float vSeed; varying float vH;
      #include <fog_pars_vertex>
      void main() {
        float age = fract( uTime * iPar.z + iPar.x );
        vec3 p = iPos + vec3( 0.0, age * 5.5, 0.0 ) + uWind * age * age * 3.0;
        p.x += sin( iPar.w + age * 4.0 ) * 0.25 * age;
        float size = iPar.y * ( 0.35 + age * 1.9 );
        vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
        mvPosition.xy += position.xy * size;
        vUv = position.xy; vAge = age; vSeed = iPar.w; vH = age;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uLit;
      varying vec2 vUv; varying float vAge; varying float vSeed; varying float vH;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main() {
        float r = length( vUv );
        float n = arFbm( vUv * 1.6 + vec2( vSeed, vSeed * 0.7 + vAge * 1.5 ) );
        float a = smoothstep( 1.0, 0.2, r + ( n - 0.5 ) * 0.6 );
        a *= smoothstep( 0.0, 0.12, vAge ) * pow( 1.0 - vAge, 1.6 ) * 0.42;
        // lit from below by the deck lights / braziers: warmer at the bottom of each puff
        vec3 col = uLit * ( 0.8 + 0.5 * n ) + vec3( 0.12, 0.035, 0.01 ) * ( 1.0 - vH );
        gl_FragColor = vec4( col, a );
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.name = 'arena.steam';
  return { mesh, setTime(t) { mat.uniforms.uTime.value = t; }, uniforms: mat.uniforms };
}
