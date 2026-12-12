// Bullies Royale — the art-deco supertall (street level -> ROOF_Y): setback massing, piers with deco light
// strips, procedural window shader with crown floodlighting, ziggurat parapet, demon gargoyles, the
// "BULLIES ROYALE" neon on the crown's -Z face, searchlights, aviation lights and the mast/spire.
//
// Families: facade (1 call), stone/bronze trim + gargoyles (shared kit.trim), steel (kit.metal),
// emissive strips (kit.glow), neon sign (1 call). Searchlight beams live in the shared beam instancer.
import * as THREE from 'three';
import { Batch, notchedPlan, prism, rodBetween, barBetween } from './geo.js';
import { makeSignTexture } from './textures.js';

// Setback tiers, bottom -> top. Plans are notched squares (art-deco stepped corners); the main shaft is a
// deep single notch (cruciform plan like the 1930s towers). wash = crown floodlight strength (0 none),
// lit = fraction of lit windows, flood 0 = hell-red, 1 = amber. strips = deco light strips on piers.
function tiers(T, ROOF_Y) {
  const podium = T.baseFootprint / 2 - 0.7; // keep piers/cornices inside z >= -45 (drone corridor rule)
  const deck = T.deckSize / 2;
  return [
    { y0: 0, y1: 26, h: podium, n: 2, nd: 3, wash: 0.35, lit: 0.55, flood: 1, strips: 0, pier: 6.4 },
    { y0: 26, y1: 62, h: 41.5, n: 2, nd: 3, wash: 0.0, lit: 0.28, flood: 1, strips: 0, pier: 6.4 },
    { y0: 62, y1: 88, h: 38.5, n: 2, nd: 3, wash: 0.3, lit: 0.26, flood: 1, strips: 0, pier: 6.4 },
    { y0: 88, y1: 220, h: 35, n: 1, nd: 8, wash: 0.3, lit: 0.22, flood: 1, strips: 1, pier: 6.4 },
    { y0: 220, y1: 242, h: 31, n: 1, nd: 6, wash: 1.0, lit: 0.2, flood: 0, strips: 2, pier: 3.2 },
    { y0: 242, y1: 262, h: 28, n: 2, nd: 2.5, wash: 1.15, lit: 0.14, flood: 0, strips: 2, pier: 3.2 },
    { y0: 262, y1: 286, h: 25.5, n: 2, nd: 1.5, wash: 1.15, lit: 0.08, flood: 0, strips: 2, pier: 3.2, sign: true },
    { y0: 286, y1: ROOF_Y - 0.15, h: deck, n: 0, nd: 0, wash: 0.95, lit: 0.0, flood: 0, strips: 2, pier: 3.2 },
  ];
}

// ---------------------------------------------------------------- shared shader patch
// Adds (a) crown floodlight wash rising from each tier's setback ledge and, for the facade, (b) the
// procedural window grid (lit / unlit glass, spandrels) with distance filtering so it never shimmers.
const FLOOD_RED = new THREE.Color(1.0, 0.04, 0.022).multiplyScalar(3.6);
const FLOOD_AMBER = new THREE.Color(1.0, 0.38, 0.1).multiplyScalar(1.8);

export function patchTowerMaterial(mat, { windows }) {
  const uniforms = {
    uFloodA: { value: FLOOD_RED },
    uFloodB: { value: FLOOD_AMBER },
    uWinGain: { value: 1.0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aTier;
        varying vec4 brTier; varying vec3 brWPos; varying vec3 brWNrm;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        brTier = aTier;
        brWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        brWNrm = normalize( mat3( modelMatrix ) * objectNormal );`);
    let fs = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 brTier; varying vec3 brWPos; varying vec3 brWNrm;
        uniform vec3 uFloodA; uniform vec3 uFloodB; uniform float uWinGain;
        float brH( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }`);
    if (windows) {
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 brEmit = vec3( 0.0 );
        float brGlass = 0.0;
        {
          vec3 n = normalize( brWNrm );
          float wall = 1.0 - smoothstep( 0.3, 0.6, abs( n.y ) );
          bool xFace = abs( n.x ) > abs( n.z );
          float u = xFace ? brWPos.z * sign( n.x ) : -brWPos.x * sign( n.z );
          float faceId = xFace ? ( n.x > 0.0 ? 0.0 : 1.0 ) : ( n.z > 0.0 ? 2.0 : 3.0 );
          vec2 cell = vec2( u / 1.6, brWPos.y / 3.8 );
          vec2 ci = floor( cell ), cf = fract( cell );
          vec2 fw = max( fwidth( cell ), vec2( 1e-4 ) );
          float far = smoothstep( 0.16, 0.45, max( fw.x, fw.y ) );
          float gx = smoothstep( 0.2 - fw.x, 0.2 + fw.x, cf.x ) * ( 1.0 - smoothstep( 0.8 - fw.x, 0.8 + fw.x, cf.x ) );
          float gy = smoothstep( 0.18 - fw.y, 0.18 + fw.y, cf.y ) * ( 1.0 - smoothstep( 0.84 - fw.y, 0.84 + fw.y, cf.y ) );
          float glass = gx * gy;
          float spandrel = gx * ( 1.0 - gy );
          // lit probability: per tier, varied per floor and in loose vertical "tenant" clusters
          float floorV = brH( vec2( ci.y, faceId * 3.1 ) );
          float clusterV = brH( vec2( floor( ci.x / 5.0 ), floor( ci.y / 3.0 ) + faceId * 17.0 ) );
          float litP = brTier.z * ( 0.45 + 0.8 * floorV ) * ( 0.5 + clusterV );
          float h = brH( ci + faceId * 37.0 );
          float lit = step( h, litP );
          float tint = brH( ci + 11.0 );
          vec3 warm = mix( vec3( 1.0, 0.42, 0.13 ), vec3( 1.0, 0.8, 0.52 ), tint * tint );
          float rare = brH( ci + 5.0 );
          warm = rare > 0.995 ? vec3( 1.0, 0.16, 0.45 ) : rare > 0.99 ? vec3( 0.2, 0.75, 1.0 ) : rare > 0.975 ? vec3( 1.0, 0.25, 0.05 ) : warm;
          float inten = lit * ( 0.25 + 0.95 * pow( brH( ci + 3.0 ), 1.5 ) );
          vec3 emit = warm * inten * glass * ( 0.7 + 0.3 * cf.y );
          vec3 avgEmit = vec3( 1.0, 0.6, 0.32 ) * clamp( brTier.z, 0.0, 1.0 ) * 0.62 * 0.66 * 0.55;
          emit = mix( emit, avgEmit, far );
          glass = mix( glass, 0.4, far );
          spandrel = mix( spandrel, 0.2, far );
          brGlass = glass * wall;
          brEmit = emit * wall * uWinGain;
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.42, spandrel * wall );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.018, 0.02, 0.028 ), brGlass );
        }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, 0.12, brGlass );`);
    } else {
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 brEmit = vec3( 0.0 );`);
    }
    fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float brh = max( 0.0, brWPos.y - brTier.x );
          vec3 floodC = brTier.w < 0.5 ? uFloodA : uFloodB;
          float wallF = 1.0 - smoothstep( 0.4, 0.7, abs( normalize( brWNrm ).y ) );
          float fl = brTier.y * ( exp( -brh / 6.5 ) + 0.22 * exp( -brh / 26.0 ) ) * wallF;
          totalEmissiveRadiance += diffuseColor.rgb * floodC * fl + brEmit;
        }`);
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => (windows ? 'br-arena-facade' : 'br-arena-trim');
  return uniforms;
}

// ---------------------------------------------------------------- gargoyle (local space, faces +Z)
function gargoyleParts() {
  const P = [];
  const sph = (r, pos, sc, col = 'body') => { const g = new THREE.SphereGeometry(r, 12, 9); g.scale(...sc); g.translate(...pos); P.push([g, col]); };
  const rod = (a, b, r, col = 'body', seg = 7) => P.push([rodBetween(a, b, r, seg, true), col]);
  const cone = (r, h, pos, rot, col = 'body') => { const g = new THREE.ConeGeometry(r, h, 7); g.rotateX(rot[0]); g.rotateZ(rot[2] || 0); g.translate(...pos); P.push([g, col]); };
  // stepped deco plinth
  { const g = new THREE.BoxGeometry(2.4, 0.45, 2.4); g.translate(0, 0.22, 0); P.push([g, 'stone']); }
  { const g = new THREE.BoxGeometry(2.0, 0.3, 2.0); g.translate(0, 0.6, 0); P.push([g, 'stone']); }
  const y0 = 0.75;
  // haunches + feet
  sph(0.58, [0.62, y0 + 0.5, -0.15], [1, 0.85, 1.3]);
  sph(0.58, [-0.62, y0 + 0.5, -0.15], [1, 0.85, 1.3]);
  // torso leaning forward
  { const g = new THREE.SphereGeometry(0.82, 14, 10); g.scale(1.0, 1.3, 0.85); g.rotateX(0.45); g.translate(0, y0 + 1.35, 0.15); P.push([g, 'body']); }
  sph(0.5, [0.62, y0 + 1.9, 0.45], [1, 0.9, 1]);
  sph(0.5, [-0.62, y0 + 1.9, 0.45], [1, 0.9, 1]);
  // arms down to the ledge, claws over the edge
  for (const s of [-1, 1]) {
    rod([s * 0.7, y0 + 1.85, 0.5], [s * 0.62, y0 + 0.95, 0.95], 0.2);
    rod([s * 0.62, y0 + 0.95, 0.95], [s * 0.55, y0 + 0.15, 1.05], 0.17);
    for (let k = -1; k <= 1; k++) cone(0.07, 0.32, [s * 0.55 + k * 0.12, y0 + 0.02, 1.25], [Math.PI / 2 + 0.6, 0, 0]);
  }
  // head, snout, brow
  sph(0.5, [0, y0 + 2.35, 0.85], [1.05, 0.9, 1.05]);
  { const g = new THREE.BoxGeometry(0.55, 0.36, 0.55); g.translate(0, y0 + 2.2, 1.28); P.push([g, 'body']); }
  { const g = new THREE.BoxGeometry(0.8, 0.14, 0.3); g.rotateX(-0.25); g.translate(0, y0 + 2.55, 1.18); P.push([g, 'body']); }
  // fangs
  for (const s of [-1, 1]) cone(0.05, 0.22, [s * 0.16, y0 + 1.98, 1.5], [Math.PI, 0, 0], 'bone');
  // big curling horns (3 segments, tapering) + pointed ears
  for (const s of [-1, 1]) {
    const a = [s * 0.32, y0 + 2.62, 0.8], b = [s * 0.72, y0 + 3.05, 0.65], c = [s * 0.95, y0 + 3.55, 0.35], d = [s * 0.82, y0 + 4.0, -0.05];
    rod(a, b, 0.16, 'horn'); rod(b, c, 0.12, 'horn'); rod(c, d, 0.08, 'horn');
    { const g = new THREE.ConeGeometry(0.08, 0.35, 6); g.rotateX(-0.7); g.translate(s * 0.78, y0 + 4.15, -0.15); P.push([g, 'horn']); }
    cone(0.12, 0.45, [s * 0.5, y0 + 2.55, 0.62], [-0.3, 0, -s * 1.1]);
  }
  // folded bat wings on the back
  const wing = new THREE.Shape();
  wing.moveTo(0, 0); wing.lineTo(0.7, 0.5); wing.lineTo(1.5, 1.6); wing.lineTo(1.75, 2.6); wing.lineTo(1.25, 2.05);
  wing.lineTo(1.0, 2.35); wing.lineTo(0.72, 1.75); wing.lineTo(0.42, 1.95); wing.lineTo(0.25, 1.2); wing.lineTo(0, 0.9);
  for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(wing, { depth: 0.1, bevelEnabled: false });
    g.scale(s, 1, 1);
    g.rotateY(s * 0.55);
    g.rotateX(-0.35);
    g.translate(s * 0.35, y0 + 1.6, -0.45);
    P.push([g, 'body']);
  }
  // tail curling around the plinth
  rod([0, y0 + 0.6, -0.7], [0.5, y0 + 0.2, -1.05], 0.13); rod([0.5, y0 + 0.2, -1.05], [0.95, y0 + 0.05, -0.6], 0.09);
  cone(0.12, 0.3, [1.05, y0 + 0.05, -0.45], [Math.PI / 2, 0, 0]);
  return { parts: P, eyes: [[-0.2, y0 + 2.42, 1.3], [0.2, y0 + 2.42, 1.3]] };
}

export function buildTower(ctx, kit, rng) {
  const { scene, layout } = ctx;
  const { ROOF_Y, TOWER, PALETTE } = layout;
  const T = tiers(TOWER, ROOF_Y);
  const facade = new Batch({ aTier: 4 });
  const { trim, metal, glow, glows, beams } = kit;
  const stone = 0x6c645c, stoneDark = 0x48413c, bronze = 0x2a201b;
  const gold = new THREE.Color(PALETTE.gold);

  // ---- tier bodies, cornices, piers, strips, setback floodlights
  T.forEach((tr, ti) => {
    const outline = notchedPlan(tr.h, tr.h, tr.n, tr.nd);
    const tier = [tr.y0, tr.wash, tr.lit, tr.flood];
    facade.add(prism(outline, tr.y0, tr.y1, true), stone, 1, { aTier: tier });
    // cornice band at the top of the tier (slightly proud), darker stone, and a base band
    if (ti < T.length - 1) {
      const co = notchedPlan(tr.h + 0.45, tr.h + 0.45, tr.n, tr.nd);
      trim.add(prism(co, tr.y1 - 0.9, tr.y1 + 0.15, true), stoneDark, 1, { aTier: [tr.y0, tr.wash * 0.5, 0, tr.flood] });
    }
    // piers: along every straight edge at fixed world spacing + a heavier pier on each outline corner
    const H = tr.y1 - tr.y0 - (ti < T.length - 1 ? 0.9 : 0);
    const yMid = tr.y0 + H / 2;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const ux = dx / len, uz = dz / len;
      // outward normal: outline is CCW in (x,z) as built by notchedPlan when viewed with +z down... test against centre
      let nx = uz, nz = -ux;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      const along = Math.abs(ux) > 0.5 ? 'x' : 'z';
      const c0 = along === 'x' ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]);
      const c1 = along === 'x' ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
      const fixed = along === 'x' ? a[1] : a[0];
      const sp = tr.pier;
      for (let k = Math.ceil((c0 + 0.6) / sp); k * sp <= c1 - 0.6; k++) {
        const c = k * sp;
        const major = Math.abs(c) < 0.01 || Math.round(c / sp) % 2 === 0;
        const depth = major ? 0.55 : 0.35, w = major ? 0.7 : 0.45;
        const px = along === 'x' ? c : fixed + nx * depth / 2;
        const pz = along === 'x' ? fixed + nz * depth / 2 : c;
        const g = new THREE.BoxGeometry(along === 'x' ? w : depth, H, along === 'x' ? depth : w);
        g.translate(px, yMid, pz);
        trim.add(g, stone, 1, { aTier: [tr.y0, tr.wash * 0.42, 0, tr.flood] });
        // deco light strip on the pier face
        const strip = tr.strips === 2 ? (Math.abs(c / 6.4 - Math.round(c / 6.4)) < 0.01 && Math.round(c / 6.4) % 2 === 0) : tr.strips === 1 ? (Math.abs(c) < 0.01 || Math.abs(Math.abs(c) - 12.8) < 0.01) : false;
        if (strip) {
          const sx = along === 'x' ? c : fixed + nx * (depth + 0.03);
          const sz = along === 'x' ? fixed + nz * (depth + 0.03) : c;
          const gs = new THREE.BoxGeometry(along === 'x' ? 0.12 : 0.05, H - 1.2, along === 'x' ? 0.05 : 0.12);
          gs.translate(sx, yMid, sz);
          glow.add(gs, gold, tr.strips === 2 ? 2.2 : 1.8);
        }
      }
      // corner pier at vertex a (both faces meet) — chunky, with a gold cap
      {
        const g = new THREE.BoxGeometry(1.1, H + 0.6, 1.1);
        g.translate(a[0], tr.y0 + (H + 0.6) / 2, a[1]);
        trim.add(g, stone, 1, { aTier: [tr.y0, tr.wash * 0.5, 0, tr.flood] });
      }
      // setback floodlight fixtures along the ledge (only where the tier above is washed)
      const above = T[ti + 1];
      if (above && above.wash > 0.5) {
        const steps = Math.max(1, Math.round(len / 3.2));
        for (let k = 0; k <= steps; k++) {
          const t0 = k / steps;
          const fx = a[0] + dx * t0 + nx * 0.25, fz = a[1] + dz * t0 + nz * 0.25;
          glow.box(0.5, 0.18, 0.5, fx, tr.y1 + 0.24, fz, 0xff3020, 3.0);
        }
      }
    }
    // horizontal gold line under each crown cornice
    if (tr.strips === 2 && ti < T.length - 1) {
      const co = notchedPlan(tr.h + 0.5, tr.h + 0.5, tr.n, tr.nd);
      glow.add(prism(co, tr.y1 - 1.0, tr.y1 - 0.88, false), gold, 2.2);
    }
  });

  // ---- podium storefront: tall bright glass band and canopy on the -Z entrance
  {
    const ph = T[0].h;
    glow.box(30, 6.5, 0.2, 0, 4.2, -ph - 0.15, 0xffb070, 1.3);
    trim.box(36, 0.8, 5, 0, 8.4, -ph - 2.5, stoneDark);
    glow.box(36, 0.18, 0.1, 0, 8.0, -ph - 5.0, gold, 3.0);
  }

  // ---- deck tier: parapet + ziggurat corner pylons + mid-edge pylons (not on -Z: keep the approach crest clear)
  const D = TOWER.deckSize / 2;
  const parH = 1.15;
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const len = TOWER.deckSize;
    const g = new THREE.BoxGeometry(sx ? 0.55 : len, parH, sx ? len : 0.55);
    g.translate(sx * (D - 0.275), ROOF_Y + parH / 2, sz * (D - 0.275));
    trim.add(g, stone, 1, { aTier: [ROOF_Y - 14, 0.5, 0, 0] });
    const cap = new THREE.BoxGeometry(sx ? 0.75 : len + 0.2, 0.14, sx ? len + 0.2 : 0.75);
    cap.translate(sx * (D - 0.275), ROOF_Y + parH + 0.07, sz * (D - 0.275));
    trim.add(cap, stoneDark);
    // gold rail light along the inner top edge of the parapet
    const gl = new THREE.BoxGeometry(sx ? 0.06 : len - 1, 0.06, sx ? len - 1 : 0.06);
    gl.translate(sx * (D - 0.62), ROOF_Y + parH - 0.12, sz * (D - 0.62));
    glow.add(gl, gold, 1.6);
  }
  const pylon = (x, z, steps, w0, hStep, gargoyle) => {
    let y = ROOF_Y, w = w0;
    for (let s = 0; s < steps; s++) {
      trim.box(w, hStep, w, x, y + hStep / 2, z, stone, 1, 0, { aTier: [ROOF_Y - 14, 0.5, 0, 0] });
      glow.add(prism([[w / 2 + 0.02, w / 2 + 0.02], [-w / 2 - 0.02, w / 2 + 0.02], [-w / 2 - 0.02, -w / 2 - 0.02], [w / 2 + 0.02, -w / 2 - 0.02]].map(([a, b]) => [a + x, b + z]), y + hStep - 0.16, y + hStep - 0.06, false), gold, 2.4);
      y += hStep; w -= 0.75;
    }
    return y;
  };
  const gar = gargoyleParts();
  const _m4 = new THREE.Matrix4();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (D - 1.6), z = sz * (D - 1.6);
    const top = pylon(x, z, 3, 3.2, 1.45, true);
    // gargoyle facing outward along the diagonal
    const s = 1.15;
    _m4.makeRotationY(Math.atan2(sx, sz)).scale(new THREE.Vector3(s, s, s)).setPosition(x, top, z);
    for (const [g0, kind] of gar.parts) {
      const g = g0.clone().applyMatrix4(_m4);
      const col = kind === 'stone' ? stoneDark : kind === 'horn' ? 0x16100e : kind === 'bone' ? 0x8a7e66 : bronze;
      trim.add(g, col, 1, { aTier: [top - 1.5, kind === 'stone' ? 0 : 0.28, 0, 0] });
    }
    for (const e of gar.eyes) {
      const v = new THREE.Vector3(...e).applyMatrix4(_m4);
      glows.push({ pos: v.toArray(), color: 0xff5a10, intensity: 9, size: 0.16 });
    }
    // aviation light on the pylon edge (blinking in sync)
    glows.push({ pos: [x + sx * 1.3, top - 1.2, z + sz * 1.3], color: 0xff1a08, intensity: 14, size: 0.55, blink: [0.5, 0.0, 0.45] });
  }
  for (const g0 of gar.parts) g0[0].dispose();
  for (const sx of [-1, 1]) {
    pylon(sx * (D - 1.0), 0, 2, 2.2, 1.2, false);
    pylon(sx * (D - 1.0), -11, 1, 1.6, 1.3, false);
    pylon(sx * (D - 1.0), 11, 1, 1.6, 1.3, false);
  }
  // aviation lights on the convex corners of two crown tiers (first notch vertex of each quadrant)
  for (const ti of [4, 6]) {
    const tr = T[ti];
    const a = tr.h + 0.5, b = tr.h - tr.n * tr.nd + 0.5;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      glows.push({ pos: [sx * a, tr.y1 + 0.5, sz * b], color: 0xff1a08, intensity: 10, size: 0.7, blink: [0.5, 0.0, 0.45] });
      glows.push({ pos: [sx * b, tr.y1 + 0.5, sz * a], color: 0xff1a08, intensity: 10, size: 0.7, blink: [0.5, 0.0, 0.45] });
    }
  }

  // ---- neon sign on the crown's -Z face (seen by the approaching drone)
  const signTier = T.find((t) => t.sign);
  const signTex = makeSignTexture(ctx.renderer);
  const signW = 34, signH = 17;
  const signZ = -(signTier.h + 1.4);
  const signY = (signTier.y0 + signTier.y1) / 2 + 0.5;
  const signMat = new THREE.MeshBasicMaterial({
    map: signTex, color: new THREE.Color(1, 1, 1).multiplyScalar(3.2), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  });
  signMat.defines = { BR_FOG_ADDITIVE: '' };
  const signGeo = new THREE.PlaneGeometry(signW, signH);
  signGeo.rotateY(Math.PI);
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0, signY, signZ - 0.05);
  sign.name = 'arena.sign';
  sign.renderOrder = 8;
  kit.group.add(sign);
  // dark backing panel + struts so the neon reads as a mounted sign
  trim.box(signW + 1.2, signH + 1.0, 0.3, 0, signY, signZ + 0.35, 0x141012);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) metal.add(barBetween([sx * signW * 0.4, signY + sy * signH * 0.35, signZ + 0.5], [sx * signW * 0.4, signY + sy * signH * 0.35, -signTier.h], 0.25), 0x2a2a30);

  // ---- searchlights on the crown ledge corners (housing on a yoke; beams sweep in update)
  const SL = [];
  const ledgeY = T[6].y1 + 0.2, ledgeX = (T[6].h + T[7].h) / 2 + 0.2;
  for (const [sx, z] of [[1, 9], [1, -9], [-1, 9], [-1, -9]]) {
    const x = sx * ledgeX;
    metal.add(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 10).translate(x, ledgeY + 0.25, z), 0x26262c);
    metal.add(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12).rotateZ(-sx * 0.4).translate(x, ledgeY + 1.0, z), 0x3a3a42);
    SL.push({ pos: new THREE.Vector3(x + sx * 0.3, ledgeY + 1.5, z), az: Math.atan2(sx, z * 0.08), ph: rng() * 10 });
  }
  const slBeam = beams.alloc(SL.length);
  SL.forEach((s, i) => beams.color(slBeam + i, 0xffe0c0, 0.06));

  // ---- the mast / spire behind the ring (+Z)
  const [ox, , oz] = TOWER.spireOffset;
  const sx0 = ox, sz0 = oz;
  let y = ROOF_Y;
  for (const [w, h] of [[7.2, 1.2], [5.8, 1.1], [4.8, 1.0]]) { trim.box(w, h, w, sx0, y + h / 2, sz0, stoneDark, 1, 0, { aTier: [ROOF_Y, 0.0, 0, 0] }); y += h; }
  const latY0 = y, latY1 = ROOF_Y + 36;
  const leg0 = 2.05, leg1 = 1.15;
  const legAt = (f, cx, cz) => [sx0 + cx * (leg0 + (leg1 - leg0) * f), latY0 + (latY1 - latY0) * f, sz0 + cz * (leg0 + (leg1 - leg0) * f)];
  const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (const [cx, cz] of cs) metal.add(rodBetween(legAt(0, cx, cz), legAt(1, cx, cz), 0.2, 8, true), 0x55555e);
  // Lattice bracing starts ~12 m above the deck: from the ringside hero camera the eclipse sits right behind
  // the lower lattice (sun elevation 9 deg, ~28 m away), so only the four slim legs cross the disc there.
  const fOpen = (ROOF_Y + 12.5 - latY0) / (latY1 - latY0);
  const levels = [0, fOpen, fOpen + (1 - fOpen) * 0.25, fOpen + (1 - fOpen) * 0.5, fOpen + (1 - fOpen) * 0.75, 1];
  levels.forEach((f, r) => {
    for (let k = 0; k < 4; k++) {
      const [ax, az] = cs[k], [bx, bz] = cs[(k + 1) % 4];
      metal.add(barBetween(legAt(f, ax, az), legAt(f, bx, bz), r === 0 ? 0.3 : 0.2), 0x4a4a52);
      if (r >= 1 && r < levels.length - 1) {
        // deco chevrons on each face, glowing amber
        const f2 = levels[r + 1], fm = (f + f2) / 2;
        const A = legAt(f, ax, az), Bp = legAt(f, bx, bz);
        const mid = [(A[0] + Bp[0]) / 2, latY0 + (latY1 - latY0) * fm, (A[2] + Bp[2]) / 2];
        glow.add(rodBetween(legAt(f2, ax, az), mid, 0.06, 4), gold, 2.2);
        glow.add(rodBetween(legAt(f2, bx, bz), mid, 0.06, 4), gold, 2.2);
      }
    }
  });
  // red LED core (the mast's signature vertical line)
  const coreY0 = ROOF_Y + 12.5;
  glow.box(0.28, latY1 - coreY0, 0.28, sx0, (coreY0 + latY1) / 2, sz0, 0xff1a0a, 3.5);
  metal.add(new THREE.CylinderGeometry(0.5, 0.7, 0.6, 12).translate(sx0, coreY0, sz0), 0x3a3a42);
  // upper mast: octagonal shaft with fins and collars
  const m0 = latY1, m1 = ROOF_Y + 88;
  metal.add(new THREE.CylinderGeometry(0.95, 1.45, m1 - m0, 8).translate(sx0, (m0 + m1) / 2, sz0), 0x6a6a74);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const g = new THREE.BoxGeometry(0.12, m1 - m0 - 4, 0.6);
    g.translate(0, 0, 1.45);
    g.rotateY(a);
    g.translate(sx0, (m0 + m1) / 2 - 1, sz0);
    metal.add(g, 0x8a8a94);
    if (k % 2 === 0) {
      const s2 = new THREE.BoxGeometry(0.07, m1 - m0 - 6, 0.07);
      s2.translate(0, 0, 1.78);
      s2.rotateY(a);
      s2.translate(sx0, (m0 + m1) / 2 - 1, sz0);
      glow.add(s2, 0xff2010, 3.2);
    }
  }
  for (const [cy, r] of [[m0, 2.2], [m0 + 16, 1.75], [m0 + 33, 1.45], [m1, 1.2]]) {
    metal.add(new THREE.CylinderGeometry(r, r * 1.08, 1.1, 16).translate(sx0, cy, sz0), 0x7a7a84);
    glow.add(new THREE.CylinderGeometry(r * 1.09, r * 1.09, 0.12, 16, 1, true).translate(sx0, cy + 0.2, sz0), gold, 2.6);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      glows.push({ pos: [sx0 + Math.sin(a) * (r + 0.25), cy + 0.7, sz0 + Math.cos(a) * (r + 0.25)], color: 0xff1a08, intensity: 12, size: 0.6, blink: [0.5, 0.0, 0.45] });
    }
  }
  // needle + glowing tip
  const tipY = ROOF_Y + TOWER.spireHeight;
  metal.add(new THREE.CylinderGeometry(0.05, 0.4, tipY - m1, 10).translate(sx0, (m1 + tipY) / 2, sz0), 0x9a9aa4);
  glow.add(new THREE.SphereGeometry(0.35, 12, 8).translate(sx0, tipY, sz0), 0xffe8e0, 8);
  glows.push({ pos: [sx0, tipY, sz0], color: 0xff5040, intensity: 20, size: 3.2 });
  glows.push({ pos: [sx0, tipY - 0.3, sz0], color: 0xff1a08, intensity: 30, size: 1.4, blink: [0.5, 0.0, 0.45] });
  glows.push({ pos: [sx0, m1 + 8, sz0], color: 0xff1a08, intensity: 14, size: 0.8, blink: [0.5, 0.0, 0.45] });

  // ---- build facade mesh
  const facadeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.84, metalness: 0.0 });
  const facadeU = patchTowerMaterial(facadeMat, { windows: true });
  const facadeMesh = new THREE.Mesh(facade.build(), facadeMat);
  facadeMesh.name = 'arena.facade';
  facadeMesh.receiveShadow = false;
  kit.group.add(facadeMesh);

  // ---- per-frame: sweep the searchlights
  const _dir = new THREE.Vector3();
  return {
    facadeU,
    update(dt, t) {
      for (let i = 0; i < SL.length; i++) {
        const s = SL[i];
        const az = s.az + 0.55 * Math.sin(t * 0.06 + s.ph);
        const tilt = 0.32 + 0.16 * Math.sin(t * 0.045 + s.ph * 1.7);
        _dir.set(Math.sin(az) * Math.sin(tilt), Math.cos(tilt), Math.cos(az) * Math.sin(tilt));
        beams.set(slBeam + i, s.pos, _dir, 26, 1400);
      }
    },
  };
}
