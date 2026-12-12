// Bullies Royale — the giant ring: canvas mat with centre logo + flame motif, LED apron skirt, chrome posts,
// turnbuckle pads (USA corner blue, JPN corner red/white, neutral black), 12 ropes that sag slightly and
// vibrate on 'impact' events (two-mode damped spring per rope, evaluated in the vertex shader), steel steps.
//
// Calls: mat 1, apron 1, ropes 1, ring hardware 1 (+ the two shadow-casting ones in the shadow pass).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Batch, rodBetween } from './geo.js';
import { makeMatTexture, makeWeaveTexture, makeApronTextures } from './textures.js';

const ROPE_K = 2 * Math.PI * 2.6; // rope fundamental ~2.6 Hz (big, heavy ring ropes)
const ROPE_DAMP = 2.2; // 1/s

export function buildRing(ctx, kit, rng) {
  const { layout, quality, renderer } = ctx;
  const { RING, MAT_Y, ROOF_Y, PALETTE } = layout;
  const half = RING.inner / 2; // rope line
  const outer = half + RING.apron; // platform edge
  const W = outer * 2;
  const group = kit.group;

  // ---------------------------------------------------------------- mat (top surface)
  const matTex = makeMatTexture(renderer, quality.name === 'low' ? 1024 : 2048, rng, RING);
  const weave = makeWeaveTexture(rng);
  weave.repeat.set(70, 70);
  const matMat = new THREE.MeshStandardMaterial({
    map: matTex, roughness: 0.86, metalness: 0.0,
    bumpMap: weave, bumpScale: 0.6,
  });
  const matGeo = new THREE.PlaneGeometry(W, W);
  // canvas left -> world -X, canvas top -> world +Z, so the logo reads correctly from the -Z approach
  matGeo.rotateX(-Math.PI / 2);
  matGeo.rotateY(Math.PI);
  const mat = new THREE.Mesh(matGeo, matMat);
  mat.position.set(0, MAT_Y, 0);
  mat.receiveShadow = true;
  mat.name = 'arena.mat';
  group.add(mat);

  // ---------------------------------------------------------------- apron skirt (4 sides) + LED chase
  const apronTex = makeApronTextures(renderer, rng);
  const apronMat = new THREE.MeshStandardMaterial({
    map: apronTex.map, emissiveMap: apronTex.emissive, emissive: 0xffffff, emissiveIntensity: 1.0,
    roughness: 0.32, metalness: 0.0,
  });
  const apronU = { uTime: { value: 0 }, uFlash: { value: 0 } };
  apronMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, apronU);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlash;')
      .replace('#include <emissivemap_fragment>', `
        #ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
          // top LED strip (v > 0.9): chasing magenta/amber/cyan segments; wordmark: steady backlight
          float strip = step( 0.89, vEmissiveMapUv.y );
          float u = vEmissiveMapUv.x;
          float seg = fract( u * 12.0 - uTime * 0.6 );
          // cyan run with a magenta head: the cool counterweight to the red/orange world
          vec3 chase = mix( vec3( 0.05, 0.75, 0.95 ), vec3( 1.0, 0.1, 0.4 ), smoothstep( 0.62, 0.8, seg ) );
          chase = mix( chase, vec3( 0.05, 0.75, 0.95 ), smoothstep( 0.88, 1.0, seg ) );
          float pulse = 0.55 + 0.45 * smoothstep( 0.0, 0.25, fract( u * 3.0 + uTime * 0.25 ) );
          vec3 ledC = chase * ( 2.6 * pulse + 4.0 * uFlash );
          vec3 textC = emissiveColor.rgb * ( 1.4 + 1.5 * uFlash );
          totalEmissiveRadiance *= mix( textC, ledC * emissiveColor.r, strip );
        #endif`);
  };
  apronMat.customProgramCacheKey = () => 'br-arena-apron';
  {
    const parts = [];
    for (let s = 0; s < 4; s++) {
      const g = new THREE.PlaneGeometry(W, RING.platformHeight);
      g.translate(0, ROOF_Y + RING.platformHeight / 2, outer);
      g.rotateY(s * Math.PI / 2 + Math.PI); // faces outward on each side
      parts.push(g);
    }
    const B = new Batch();
    parts.forEach((g) => B.add(g));
    const apron = new THREE.Mesh(B.build(), apronMat);
    apron.name = 'arena.apron';
    apron.receiveShadow = true;
    group.add(apron);
  }

  for (let s = 0; s < 4; s++) {
    const nx = [0, 1, 0, -1][s], nz = [-1, 0, 1, 0][s];
    kit.pools.push({ pos: [nx * (outer + 0.35), ROOF_Y + 1.15, nz * (outer + 0.35)], color: s % 2 ? 0xff2a6d : 0x05d9e8, intensity: 6, radius: 8 });
  }

  // ---------------------------------------------------------------- hardware: posts, pads, steps, mat lip
  const hw = new Batch({ aMetal: 1 });
  const METAL = { aMetal: 1 };
  const chrome = 0xdadde4;
  const postR = 0.1, postX = half + 0.24;
  const postTop = MAT_Y + RING.postHeight;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const padColors = {
    '-1,-1': [PALETTE.teamUSA, 0x1846c8, PALETTE.teamUSA], // USA corner (blue)
    '1,1': [PALETTE.teamJPN2, PALETTE.teamJPN, PALETTE.teamJPN2], // JPN corner (red / white / red)
    '1,-1': [0x141216, 0x141216, 0x141216],
    '-1,1': [0x141216, 0x141216, 0x141216],
  };
  const padGeo = new RoundedBoxGeometry(0.36, 0.34, 0.24, 2, 0.07);
  for (const [sx, sz] of corners) {
    const px = sx * postX, pz = sz * postX;
    const post = new THREE.CylinderGeometry(postR, postR * 1.12, postTop - ROOF_Y, 20);
    post.translate(px, (postTop + ROOF_Y) / 2, pz);
    hw.add(post, chrome, 1, METAL);
    hw.add(new THREE.SphereGeometry(postR * 1.25, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(px, postTop, pz), chrome, 1, METAL);
    hw.add(new THREE.CylinderGeometry(postR * 1.6, postR * 1.8, 0.12, 16).translate(px, MAT_Y + 0.06, pz), 0x2a2a30);
    const cols = padColors[`${sx},${sz}`];
    const yaw = Math.atan2(-sx, -sz); // pad faces the ring centre
    RING.ropeHeights.forEach((h, k) => {
      const g = padGeo.clone();
      g.rotateY(yaw);
      const inset = 0.2;
      g.translate(sx * (half + 0.06) - sx * inset * 0.3, MAT_Y + h, sz * (half + 0.06) - sz * inset * 0.3);
      hw.add(g, cols[k]);
      // turnbuckle rod + eye bolt into the post
      hw.add(rodBetween([sx * (half + 0.05), MAT_Y + h, sz * (half + 0.05)], [px, MAT_Y + h, pz], 0.022, 6, true), chrome, 1, METAL);
    });
  }
  padGeo.dispose();
  // mat lip (padded edge of the platform) and a thin black bumper under it
  for (let s = 0; s < 4; s++) {
    const g = new THREE.BoxGeometry(W + 0.08, 0.1, 0.12);
    g.translate(0, MAT_Y - 0.05, outer + 0.02);
    g.rotateY(s * Math.PI / 2);
    hw.add(g, 0x16141a);
  }
  // steel steps at the USA (-X,-Z) and JPN (+X,+Z) corners, against the apron
  const steps = (x, z, rotY) => {
    const n = 3, rise = RING.platformHeight / n, run = 0.42, w = 1.5;
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(w, rise * (i + 1), run);
      g.translate(0, ROOF_Y + rise * (i + 1) / 2, -(n - 1 - i) * run - run / 2);
      g.rotateY(rotY);
      g.translate(x, 0, z);
      hw.add(g, 0x9a9ea6, 1, { aMetal: 0.85 });
      const tread = new THREE.BoxGeometry(w + 0.02, 0.03, run + 0.02);
      tread.translate(0, ROOF_Y + rise * (i + 1) + 0.015, -(n - 1 - i) * run - run / 2);
      tread.rotateY(rotY);
      tread.translate(x, 0, z);
      hw.add(tread, 0x1a1a1e);
    }
  };
  steps(-half + 1.2, -outer, 0);
  steps(half - 1.2, outer, Math.PI);
  const hwMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.0, roughness: 0.42 });
  // aMetal (0..1) turns chrome posts / steel steps metallic; pads stay dielectric vinyl
  hwMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMetal; varying float vMetal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal = aMetal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vMetal;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 1.0, vMetal );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.14, vMetal );');
  };
  hwMat.customProgramCacheKey = () => 'br-arena-hw';
  const hardware = new THREE.Mesh(hw.build(), hwMat);
  hardware.name = 'arena.ringHardware';
  hardware.castShadow = true;
  hardware.receiveShadow = true;
  group.add(hardware);

  // ---------------------------------------------------------------- ropes (12 tubes, one draw call)
  const ropeB = new Batch({ aRope: 1, aDir: 3 });
  const ropes = []; // { a:[x,z], b:[x,z], y, dir:[x,z] }
  const ropeR = 0.05, ends = half - 0.12;
  for (let side = 0; side < 4; side++) {
    // side 0: -Z, 1: +X, 2: +Z, 3: -X
    const nx = [0, 1, 0, -1][side], nz = [-1, 0, 1, 0][side];
    RING.ropeHeights.forEach((h, k) => {
      const i = side * 3 + k;
      const a = nz ? [-ends, nz * half] : [nx * half, -ends];
      const b = nz ? [ends, nz * half] : [nx * half, ends];
      const y = MAT_Y + h;
      const curve = new THREE.LineCurve3(new THREE.Vector3(a[0], y, a[1]), new THREE.Vector3(b[0], y, b[1]));
      const g = new THREE.TubeGeometry(curve, 40, ropeR, 8, false);
      ropeB.add(g, 0xffffff, 1, { aRope: i, aDir: [nx, 0, nz] });
      ropes.push({ a, b, y, nx, nz, len: ends * 2 });
    });
  }
  const ropeU = { uRopeA: { value: Array.from({ length: 12 }, () => new THREE.Vector2()) } };
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc8141c, roughness: 0.55, metalness: 0.0 });
  ropeMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, ropeU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aRope; attribute vec3 aDir; uniform vec2 uRopeA[ 12 ]; varying vec2 vRopeUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float s = uv.x;
          vec2 A = uRopeA[ int( aRope + 0.5 ) ];
          float m1 = sin( 3.14159265 * s ), m2 = sin( 6.2831853 * s );
          transformed += aDir * ( A.x * m1 + A.y * m2 );
          transformed.y += -0.03 * m1 + 0.35 * ( A.x * m1 + A.y * m2 ) * 0.25; // static sag + slight vertical whip
          vRopeUv = uv;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRopeUv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float s = vRopeUv.x;
          // black tape at the turnbuckles and the centre, spiral wrap shading along the rope
          float tape = 1.0 - step( 0.045, s ) * step( s, 0.955 ) * ( 1.0 - step( abs( s - 0.5 ), 0.012 ) );
          float spiral = 0.5 + 0.5 * sin( ( vRopeUv.y + s * 90.0 ) * 6.2831853 );
          diffuseColor.rgb *= mix( 0.93, 1.03, spiral );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.025, 0.022, 0.025 ), tape );
        }`);
  };
  ropeMat.customProgramCacheKey = () => 'br-arena-rope';
  const ropeMesh = new THREE.Mesh(ropeB.build(), ropeMat);
  ropeMesh.name = 'arena.ropes';
  ropeMesh.castShadow = true;
  ropeMesh.frustumCulled = false; // vertex displacement moves it outside the static bounds
  group.add(ropeMesh);

  // ---------------------------------------------------------------- rope dynamics (two modes per rope)
  const state = new Float32Array(12 * 4); // x1, v1, x2, v2
  function impact(pos, strength) {
    const s0 = Math.max(0.2, Math.min(1.5, strength || 0.6));
    for (let i = 0; i < 12; i++) {
      const r = ropes[i];
      // closest point param along the rope and distance from the impact
      const ax = r.a[0], az = r.a[1], bx = r.b[0], bz = r.b[1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      let s = ((pos.x - ax) * dx + (pos.z - az) * dz) / L2;
      s = Math.max(0.02, Math.min(0.98, s));
      const px = ax + dx * s, pz = az + dz * s;
      const d = Math.hypot(pos.x - px, (pos.y - r.y) * 0.7, pos.z - pz);
      if (d > 3.2) continue;
      const k = s0 * Math.exp(-d / 1.1) * 2.4; // initial velocity (m/s): ~0.15 m deflection for a full hit
      state[i * 4 + 1] += k * Math.sin(Math.PI * s);
      state[i * 4 + 3] += k * 0.6 * Math.sin(2 * Math.PI * s);
    }
  }
  function step(dt) {
    if (dt <= 0) return;
    // semi-implicit Euler, sub-stepped so large dt stays stable
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let it = 0; it < n; it++) {
      for (let i = 0; i < 12; i++) {
        const o = i * 4;
        state[o + 1] += (-ROPE_K * ROPE_K * state[o] - 2 * ROPE_DAMP * state[o + 1]) * h;
        state[o] += state[o + 1] * h;
        const k2 = ROPE_K * 2;
        state[o + 3] += (-k2 * k2 * state[o + 2] - 2 * ROPE_DAMP * 1.4 * state[o + 3]) * h;
        state[o + 2] += state[o + 3] * h;
      }
    }
    const A = ropeU.uRopeA.value;
    for (let i = 0; i < 12; i++) A[i].set(Math.max(-0.3, Math.min(0.3, state[i * 4])), Math.max(-0.2, Math.min(0.2, state[i * 4 + 2])));
  }

  // impacts from the fight director: ropes wobble, apron LEDs flash (never the camera)
  let flash = 0;
  ctx.events.addEventListener('impact', (e) => {
    const d = e.detail || {};
    const p = d.position;
    if (!p) return;
    impact(p, d.strength);
    flash = Math.min(1, flash + 0.5 * (d.strength ?? 0.6));
  });

  return {
    ropeMesh, hardware, mat,
    impact,
    get flash() { return flash; },
    update(dt, t) {
      step(dt);
      if (dt > 0) flash *= Math.exp(-dt * 5);
      apronU.uTime.value = t;
      apronU.uFlash.value = flash;
    },
  };
}
