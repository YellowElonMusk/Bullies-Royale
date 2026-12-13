// Bullies Royale — the lighting rig over the ring: four box-truss towers + top grid, eight moving heads with
// visible beams, the jumbotron, the ONLY shadow-casting light (warm-white key spot with a tight frustum),
// magenta + cyan rim spots, and corner pyro (flame jets every ~9 s, deterministic from t) with a flash light.
import * as THREE from 'three';
import { addTruss, rodBetween } from './geo.js';
import { addScreen } from './screens.js';
import { SCREEN_RECT } from './textures.js';

export const RIG = {
  leg: 9.6, // truss towers at (+-leg, +-leg)
  topAbove: 13.6, // top chord height above the deck
  truss: 0.42,
};

const PYRO_PERIOD = 9.0;
const PYRO_OFFSET = 3.2; // first burst at t = 3.2 s (also lands inside the approach shot at 21.2 s)

// Pyro envelope for jet j at time t: 0..1. Deterministic pattern per cycle (all / chase / diagonal pairs).
export function pyroEnvelope(t, j) {
  const tt = t - PYRO_OFFSET;
  if (tt < 0) return 0;
  const cycle = Math.floor(tt / PYRO_PERIOD);
  const pattern = (cycle * 2654435761 >>> 0) % 3;
  const delays = pattern === 0 ? [0, 0, 0, 0] : pattern === 1 ? [0, 0.22, 0.44, 0.66] : [0, 0.45, 0, 0.45];
  const tau = tt - cycle * PYRO_PERIOD - delays[j];
  if (tau <= 0 || tau > 1.7) return 0;
  const rise = Math.min(1, tau / 0.12);
  const fall = 1 - smooth(0.85, 1.6, tau);
  const flick = 0.88 + 0.12 * Math.sin(tau * 47 + j * 1.3);
  return rise * rise * fall * flick;
}
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

export function buildRig(ctx, kit, rng) {
  const { scene, layout, quality } = ctx;
  const { ROOF_Y, MAT_Y, PALETTE } = layout;
  const { metal, props, glow, glows, beams, screen, flames, group, pools } = kit;
  const L = RIG.leg, TOP = ROOF_Y + RIG.topAbove, ts = RIG.truss;
  const alu = 0xb4b8c0;

  // ---------------------------------------------------------------- truss towers + top grid
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addTruss(metal, [sx * L, ROOF_Y + 0.35, sz * L], [sx * L, TOP + ts / 2, sz * L], ts, alu);
    // base plate, ballast and a speaker stack on the outside of each tower
    metal.box(1.3, 0.12, 1.3, sx * L, ROOF_Y + 0.06, sz * L, 0x3a3a40);
    props.box(1.0, 0.25, 1.0, sx * L, ROOF_Y + 0.24, sz * L, 0x1c1c20);
    for (let k = 0; k < 2; k++) {
      props.box(0.9, 0.7, 0.8, sx * (L + 0.95), ROOF_Y + 0.35 + k * 0.72, sz * L, 0x141416);
      glow.box(0.5, 0.5, 0.02, sx * (L + 0.95), ROOF_Y + 0.35 + k * 0.72, sz * L - sz * 0.41, 0x220808, 1);
    }
  }
  const beamTruss = (a, b) => addTruss(metal, a, b, ts, alu);
  beamTruss([-L, TOP, -L], [L, TOP, -L]);
  beamTruss([-L, TOP, L], [L, TOP, L]);
  beamTruss([-L, TOP, -L], [-L, TOP, L]);
  beamTruss([L, TOP, -L], [L, TOP, L]);
  beamTruss([-L, TOP, -3], [L, TOP, -3]); // key light pipe
  // corner blocks
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) metal.box(ts + 0.12, ts + 0.12, ts + 0.12, sx * L, TOP, sz * L, 0x8a8e96);

  // ---------------------------------------------------------------- jumbotron on the +Z truss, facing -Z
  const jw = 8.4, jh = 4.6;
  const jy = TOP - ts / 2 - 0.35 - jh / 2;
  const jz = L - 0.35;
  addScreen(screen, jw, jh, [0, jy, jz - 0.02], Math.PI, SCREEN_RECT.main, 0);
  metal.box(jw + 0.35, jh + 0.35, 0.3, 0, jy, jz + 0.16, 0x1a1a1e);
  glow.add(new THREE.BoxGeometry(jw + 0.4, 0.06, 0.04).translate(0, jy - jh / 2 - 0.2, jz - 0.03), PALETTE.neonMagenta, 3);
  glow.add(new THREE.BoxGeometry(jw + 0.4, 0.06, 0.04).translate(0, jy + jh / 2 + 0.2, jz - 0.03), PALETTE.neonCyan, 3);
  for (const sx of [-1, 1]) metal.add(rodBetween([sx * jw * 0.35, jy + jh / 2, jz + 0.1], [sx * jw * 0.35, TOP - ts / 2, L], 0.03, 6), 0x888890);
  // back of the screen (seen from the spire side): a smaller ticker
  addScreen(screen, jw, 0.9, [0, jy + jh / 2 - 0.6, jz + 0.33], 0, SCREEN_RECT.ticker, 1, 0.05, 3);

  // ---------------------------------------------------------------- key spot (the only shadow caster)
  const keyPos = new THREE.Vector3(0, TOP - 0.75, -3);
  const key = new THREE.SpotLight(0xfff0e4, 700, 34, 0.52, 0.62, 2);
  key.name = 'arena.key';
  key.position.copy(keyPos);
  key.target.position.set(0, MAT_Y, 0.5);
  key.castShadow = !!quality.shadows;
  if (key.castShadow) {
    key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    key.shadow.camera.near = 6;
    key.shadow.camera.far = 22;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.focus = 0.95;
  }
  group.add(key, key.target);
  // fixture body
  metal.add(new THREE.CylinderGeometry(0.42, 0.34, 0.9, 16).rotateX(0.25).translate(keyPos.x, keyPos.y + 0.15, keyPos.z), 0x1a1a1e);
  glows.push({ pos: [keyPos.x, keyPos.y - 0.32, keyPos.z + 0.1], color: 0xfff0dc, intensity: 22, size: 0.75 });
  const keyBeam = beams.alloc(1);
  beams.color(keyBeam, 0xffe2c4, 0.11);

  // ---------------------------------------------------------------- rim accents (no shadows)
  const accents = [];
  const mkAccent = (color, x, z, intensity) => {
    // mounted low on the truss tower's inner face: grazing light = strong coloured rims on 1.8 m fighters
    const y = MAT_Y + 4.4, ix = x - Math.sign(x) * 0.45, iz = z - Math.sign(z) * 0.45;
    const s = new THREE.SpotLight(color, intensity, 40, 0.4, 0.6, 2);
    s.position.set(ix, y, iz);
    s.target.position.set(-x * 0.06, MAT_Y + 1.0, -z * 0.08);
    s.castShadow = false;
    group.add(s, s.target);
    const dir = new THREE.Vector3().subVectors(s.target.position, s.position).normalize();
    const body = new THREE.CylinderGeometry(0.26, 0.2, 0.55, 12);
    body.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir));
    metal.add(body.translate(ix, y, iz), 0x1a1a1e);
    metal.add(rodBetween([x, y, z], [ix, y, iz], 0.04, 6), 0x2a2a30);
    glows.push({ pos: [ix + dir.x * 0.3, y + dir.y * 0.3, iz + dir.z * 0.3], color, intensity: 7, size: 0.32 });
    accents.push(s);
    return s;
  };
  mkAccent(PALETTE.neonMagenta, L, L, 800);
  // the cool rim is a blue-violet, not the neon cyan: cyan x blond hair / cream cloth read green (OBSERVATIONS),
  // blue keeps the warm/cool split and lands on skin and blond as a neutral cool edge
  mkAccent(0x5b86ff, -L, L, 640);

  // ---------------------------------------------------------------- moving heads (instanced bodies + beams + lens glows)
  const heads = [
    [-4.5, -L], [4.5, -L], [-6.8, L], [6.8, L], [-L, -4.5], [-L, 4.5], [L, -4.5], [L, 4.5],
  ].map(([x, z], i) => ({ pos: new THREE.Vector3(x, TOP - ts / 2 - 0.75, z), i, ph: i * 1.7 + rng() * 0.5 }));
  const headGeo = new THREE.CylinderGeometry(0.26, 0.2, 0.62, 14);
  headGeo.rotateX(Math.PI / 2); // forward = +Z
  const lens = new THREE.CircleGeometry(0.2, 14).translate(0, 0, 0.312);
  const headParts = [headGeo, lens];
  const merged = mergeSimple(headParts);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x18181c, metalness: 0.6, roughness: 0.4 });
  const headMesh = new THREE.InstancedMesh(merged, headMat, heads.length);
  headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  headMesh.frustumCulled = false;
  headMesh.name = 'arena.movingHeads';
  group.add(headMesh);
  // yokes hang from the truss (static)
  for (const h of heads) {
    metal.add(rodBetween([h.pos.x, TOP - ts / 2, h.pos.z], [h.pos.x, h.pos.y + 0.35, h.pos.z], 0.05, 6), 0x2a2a30);
    metal.box(0.7, 0.08, 0.16, h.pos.x, h.pos.y + 0.35, h.pos.z, 0x2a2a30);
  }
  const headColors = [0xfff2e0, 0xfff2e0, PALETTE.neonMagenta, PALETTE.neonCyan, PALETTE.neonCyan, 0xffb066, PALETTE.neonMagenta, 0xffb066];
  const headBeam = beams.alloc(heads.length);
  const headGlow = heads.map((h, i) => glows.push({ pos: h.pos.toArray(), color: headColors[i], intensity: 18, size: 0.42 }) - 1);
  heads.forEach((h, i) => beams.color(headBeam + i, headColors[i], headColors[i] === 0xfff2e0 ? 0.22 : 0.3));

  // ---------------------------------------------------------------- pyro launchers at the four towers
  const pyroAt = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [sx * (L - 1.15), sz * (L - 1.15)]);
  pyroAt.forEach(([x, z], j) => {
    props.box(0.7, 0.45, 0.7, x, ROOF_Y + 0.225, z, 0x121214);
    metal.add(new THREE.CylinderGeometry(0.16, 0.2, 0.25, 12).translate(x, ROOF_Y + 0.57, z), 0x55555c);
    glow.box(0.5, 0.03, 0.02, x, ROOF_Y + 0.36, z + (z < 0 ? -0.36 : 0.36), 0xff2010, 2.5);
    flames.push({ pos: [x, ROOF_Y + 0.62, z], w: 2.6, h: 7.8, seed: j * 3.7 + 0.3, jet: j });
    flames.push({ pos: [x, ROOF_Y + 0.62, z], w: 1.4, h: 5.6, seed: j * 5.1 + 1.9, jet: j });
    pools.push({ pos: [x, ROOF_Y + 2.8, z], color: 0xff7a2a, intensity: 60, radius: 14, jet: j });
  });
  const pyroLight = new THREE.PointLight(0xff7a2a, 0, 32, 2);
  pyroLight.position.set(0, MAT_Y + 3.5, 0);
  group.add(pyroLight);

  // ---------------------------------------------------------------- per-frame
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
  const _dir = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _p = new THREE.Vector3();
  const _tgt = new THREE.Vector3();
  const env = [0, 0, 0, 0];
  let keyDirSet = false;
  return {
    key, accents, pyroLight,
    pyro: env,
    update(dt, t) {
      // moving heads: slow figure-eight sweeps over the ring, every other head crossing into the sky
      for (let k = 0; k < heads.length; k++) {
        const h = heads[k];
        const sweep = Math.sin(t * 0.23 + h.ph);
        const sky = 0.5 + 0.5 * Math.sin(t * 0.11 + h.ph * 0.7); // 1 = aiming up/out, 0 = on the ring
        _tgt.set(
          Math.sin(t * 0.31 + h.ph) * 4.2 * (1 - sky) + (-h.pos.x) * 0.9 * sky + sweep * 2.0,
          MAT_Y + 0.2 + sky * 30,
          Math.cos(t * 0.27 + h.ph * 1.3) * 4.2 * (1 - sky) + (-h.pos.z) * 0.9 * sky,
        );
        _dir.subVectors(_tgt, h.pos).normalize();
        _q.setFromUnitVectors(_z, _dir);
        _m.compose(h.pos, _q, _one);
        headMesh.setMatrixAt(k, _m);
        beams.set(headBeam + k, _p.copy(h.pos).addScaledVector(_dir, 0.3), _dir, 1.25, 16);
        kit.glowObj && kit.glowObj.setPos(headGlow[k], h.pos.x + _dir.x * 0.36, h.pos.y + _dir.y * 0.36, h.pos.z + _dir.z * 0.36);
      }
      headMesh.instanceMatrix.needsUpdate = true;
      if (!keyDirSet) {
        _dir.subVectors(key.target.position, keyPos).normalize();
        beams.set(keyBeam, _p.copy(keyPos).addScaledVector(_dir, 0.4), _dir, 6.8, 13.5);
        keyDirSet = true;
      }
      // pyro
      let sum = 0;
      for (let j = 0; j < 4; j++) { env[j] = pyroEnvelope(t, j); sum += env[j]; }
      kit.flameObj && kit.flameObj.setJets(env[0], env[1], env[2], env[3]);
      pyroLight.intensity = sum * 32; // up to ~1.5x the key on the mat for a beat, never a white-out
    },
  };
}

// merge a couple of simple geometries (same attribute set, indexed) into one
function mergeSimple(list) {
  let v = 0, idx = 0;
  for (const g of list) { v += g.attributes.position.count; idx += g.index.count; }
  const pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), uv = new Float32Array(v * 2), ind = new Uint16Array(idx);
  let vo = 0, io = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); uv.set(g.attributes.uv.array, vo * 2);
    for (let i = 0; i < g.index.count; i++) ind[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(ind, 1));
  return out;
}
