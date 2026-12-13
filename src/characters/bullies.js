// Bullies Royale — the four main-menu bullies (owned by the Character builder).
//
// Contract: createBully(id, ctx) -> { rig, root, meta, sockets:{handL,handR,head,chest,waist},
//                                     setExpression(name), showProp(name, visible), update(dt, t) }
// Each bully = one rig (rig.js, untouched contract) + ~6-8 SkinnedMeshes (one per material family) sharing a
// single THREE.Skeleton. Bodies, garments, hair and faces are procedural lofts (see ./models/*). Facial
// expressions are morph targets (smug | shout | hurt | laugh, + blink), eased in update().
//
// Debug URL flags (default off):
//   ?pose=test|raise|squat|punch|kick|guard  hold a static test pose (checks skin deformation)
//   ?expr=smug|shout|hurt|laugh|neutral      force an expression on every bully
//   ?charlight=1                             add a neutral 3-point light rig + room env (judging materials while
//                                            the arena/atmosphere modules are stubs)
//   ?stage=1[&yaw=deg]                       line the four bullies up on the mat (x = +2.4 .. -2.4, z = 0) facing -Z
//                                            (towards a camera at -Z), rest pose unless ?pose= is given; yaw turns them
//   ?hidemat=hair,satin                      hide material families (inspection of what sits underneath)
import * as THREE from 'three';
import { createRig, buildMannequin, resetPose } from './rig.js';
import { ROSTER } from '../data/roster.js';
import { loadFonts } from './models/textures.js';
import { makeCharacterContext, finish, makeMaterials } from './models/assemble.js';
import { MORPHS } from './models/head.js';
import { buildQB } from './models/qb.js';
import { buildJock } from './models/jock.js';
import { buildBosozoku } from './models/bosozoku.js';
import { buildYakuza } from './models/yakuza.js';

const BUILDERS = { qb: buildQB, jock: buildJock, bosozoku: buildBosozoku, yakuza: buildYakuza };
const EXPRESSIONS = ['neutral', 'smug', 'shout', 'hurt', 'laugh'];

let fontsReady = null;
let debugLightsAdded = false;

export async function createBully(id, ctx) {
  const meta = ROSTER[id] || { id, name: id, height: 1.85, build: 'athletic', colors: { primary: 0x888888, skin: 0xe0b090, hair: 0x222222, accent: 0xffffff, secondary: 0xffffff } };
  const rig = createRig({ height: meta.height, build: meta.build, name: id });
  if (!fontsReady) fontsReady = loadFonts();
  await fontsReady;

  let model = null;
  try {
    model = buildModel(id, rig, ctx, meta);
  } catch (err) {
    console.warn(`[bullies] model '${id}' failed, using mannequin`, err);
    // remove any half-attached meshes, fall back to the debug mannequin so the scene still works
    for (const c of [...rig.root.children]) if (c.isSkinnedMesh) rig.root.remove(c);
    buildMannequin(rig, { color: meta.colors?.primary ?? 0x888888 });
  }

  // ---- sockets (attachment / aim points for grabs and props)
  const k = rig.dims.height / 1.9;
  const sock = (joint, x, y, z, name) => { const o = new THREE.Object3D(); o.name = `${id}:socket:${name}`; o.position.set(x, y, z); rig.joints[joint].add(o); return o; };
  const sockets = {
    handL: sock('handL', -0.012 * k, -0.06 * k, 0.012 * k, 'handL'),
    handR: sock('handR', 0.012 * k, -0.06 * k, 0.012 * k, 'handR'),
    head: sock('head', 0, 0.09 * k, 0.03 * k, 'head'),
    chest: sock('chest', 0, 0.06 * k, 0.15 * k, 'chest'),
    waist: sock('hips', 0, 0.02 * k, 0, 'waist'),
  };

  // ---- props (built lazily, attached to sockets, hidden by default)
  const props = {};
  if (model?.props) {
    for (const [name, make] of Object.entries(model.props)) {
      const m = make(THREE, k);
      m.visible = false;
      if (name === 'football') { m.position.set(0.0, -0.01 * k, 0.03 * k); m.rotation.set(0.15, 0, 0); sockets.handR.add(m); }
      else sockets.handR.add(m);
      props[name] = m;
    }
  }

  // ---- expressions (morph targets on skin + eye meshes)
  const morphMeshes = model?.morphMeshes || [];
  const glowMat = model?.glowMat || null;
  const target = new Float32Array(MORPHS.length);
  const current = new Float32Array(MORPHS.length);
  let expression = 'neutral';
  const params = ctx.params || {};
  const forced = EXPRESSIONS.includes(params.expr) ? params.expr : null;
  function setExpression(name) {
    if (forced) name = forced;
    if (!EXPRESSIONS.includes(name)) name = 'neutral';
    expression = name;
    for (let i = 0; i < MORPHS.length - 1; i++) target[i] = MORPHS[i] === name ? 1 : 0; // last morph = blink (procedural)
  }
  function applyMorphs() {
    for (const m of morphMeshes) {
      const inf = m.morphTargetInfluences;
      for (let i = 0; i < inf.length && i < current.length; i++) inf[i] = current[i];
    }
  }
  setExpression(model?.defaultExpr || 'neutral');
  current.set(target);
  applyMorphs();

  function showProp(name, visible = true) { if (props[name]) props[name].visible = !!visible; }

  // deterministic per-character blink offset
  const blinkOff = { qb: 0.13, jock: 0.47, bosozoku: 0.71, yakuza: 0.29 }[id] ?? 0.5;
  const blinkPeriod = { qb: 3.7, jock: 4.3, bosozoku: 3.1, yakuza: 5.2 }[id] ?? 4;

  // ---- debug test pose / lineup stage (both default off)
  const testPose = params.pose ? makeTestPose(params.pose, id) : null;
  const stageX = params.stage ? ({ qb: 2.4, jock: 0.8, bosozoku: -0.8, yakuza: -2.4 }[id] ?? 0) : null;
  const stageYaw = Math.PI + ((Number(params.yaw) || 0) * Math.PI) / 180;
  const debugApply = (testPose || params.stage) ? () => {
    if (params.stage) {
      resetPose(rig);
      rig.root.position.set(stageX, ctx.layout.MAT_Y, 0);
      rig.root.rotation.set(0, stageYaw, 0);
    }
    if (testPose) applyEulerPose(rig, testPose);
  } : null;

  const bully = {
    rig, root: rig.root, meta, sockets, props,
    get expression() { return expression; },
    setExpression, showProp,
    update(dt, t) {
      // ease morphs toward the target expression (critically damped-ish, dt-driven; dt=0 -> no change)
      const a = dt > 0 ? 1 - Math.exp(-dt * 14) : 0;
      for (let i = 0; i < MORPHS.length - 1; i++) current[i] += (target[i] - current[i]) * a;
      // blink: short, periodic, deterministic from t
      const ph = ((t / blinkPeriod + blinkOff) % 1 + 1) % 1;
      const bl = ph < 0.05 ? Math.sin((ph / 0.05) * Math.PI) : 0;
      const lidAlready = Math.max(current[1] * 0.0, current[3] * 0.4, current[2] * 0.6); // hurt/laugh already squint
      current[MORPHS.length - 1] = bl * (1 - lidAlready);
      applyMorphs();
      if (glowMat) {
        // ember: slow breathing glow + a deterministic 'drag' every ~6 s
        const drag = Math.max(0, Math.sin(t * 1.05 + blinkOff * 4));
        glowMat.color.setScalar(1.15 + 0.25 * Math.sin(t * 5.1) + 0.12 * Math.sin(t * 13.7 + 0.7) + 1.1 * drag ** 8);
      }
      if (debugApply) {
        if (ctx.fight) { if (!ctx.fight.__brPoseWrapped) wrapFightForTestPoses(ctx); } else debugApply();
      }
    },
    __applyTestPose: debugApply,
  };

  if (params.charlight && !debugLightsAdded) { debugLightsAdded = true; addDebugLights(ctx); }
  return bully;
}

function buildModel(id, rig, ctx, meta) {
  const build = BUILDERS[id];
  if (!build) throw new Error('no builder for ' + id);
  const C = makeCharacterContext(rig, ctx, meta, build.layout || null);
  const res = build(C);
  const tex = C.atlas.texture(Math.min(4, ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 4));
  const materials = makeMaterials(tex, { quality: C.quality, hairColor: meta.colors.hair, ...(res.materialOpts || {}) });
  const fin = finish(C, materials);
  // optional emissive bits (cigarette ember): own unlit material, same skeleton, flickered in update()
  if (res.glow && res.glow.parts.length) {
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false, map: null });
    glowMat.name = 'bully-glow';
    const gm = res.glow.build({ material: glowMat, skeleton: fin.skeleton, castShadow: false, receiveShadow: false });
    if (gm) { rig.root.add(gm); fin.meshes.push(gm); fin.glowMat = glowMat; }
  }
  // debug: ?chardbg=normal shows shading normals (geometry inspection only)
  if (ctx.params?.chardbg === 'normal') for (const m of fin.meshes) m.material = new THREE.MeshNormalMaterial();
  if (ctx.params?.chardbg === 'nonm') for (const m of fin.meshes) { m.material.normalMap = null; m.material.needsUpdate = true; }
  if (ctx.params?.chardbg === 'nosheen') for (const m of fin.meshes) { m.material.sheen = 0; m.material.needsUpdate = true; }
  if (ctx.params?.chardbg === 'nomap') for (const m of fin.meshes) { m.material.map = null; m.material.needsUpdate = true; }
  if (ctx.params?.chardbg === 'noenv') for (const m of fin.meshes) { m.material.envMapIntensity = 0; m.material.needsUpdate = true; }
  if (ctx.params?.chardbg === 'flat') for (const m of fin.meshes) { m.material.map = null; m.material.normalMap = null; m.material.sheen = 0; m.material.needsUpdate = true; }
  // debug: ?hidemat=hair,knit hides material families (inspection only)
  const hm = ctx.params?.hidemat;
  if (hm) for (const m of fin.meshes) if (String(hm).split(',').some((k) => m.material.name === 'bully-' + k)) m.visible = false;
  return { ...fin, props: res.props || {}, defaultExpr: res.defaultExpr, info: res.info };
}

/* ------------------------------------------------------------------ debug helpers */
const _e = new THREE.Euler();
const _hv = new THREE.Vector3();
function applyEulerPose(rig, pose) {
  for (const [j, r] of Object.entries(pose)) {
    if (j === 'hipsOffset') continue;
    const b = rig.joints[j];
    if (b) b.quaternion.setFromEuler(_e.set(r[0], r[1], r[2], 'XYZ'));
  }
  if (pose.hipsOffset) rig.joints.hips.position.copy(rig.rest.hips.position).add(_hv.fromArray(pose.hipsOffset));
}
function wrapFightForTestPoses(ctx) {
  const f = ctx.fight;
  const orig = f.update?.bind(f);
  f.update = (dt, t) => { orig?.(dt, t); for (const b of ctx.fighters) b.__applyTestPose?.(); };
  f.__brPoseWrapped = true;
}
function makeTestPose(name, id) {
  const P = {
    raise: { upperArmL: [0, 0, 2.6], upperArmR: [0, 0, -2.6], foreArmL: [-0.6, 0, 0], foreArmR: [-0.6, 0, 0], head: [-0.25, 0, 0] },
    squat: { hipsOffset: [0, -0.42, 0], thighL: [-1.75, 0, 0.25], thighR: [-1.75, 0, -0.25], shinL: [2.1, 0, 0], shinR: [2.1, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], spine: [0.45, 0, 0], chest: [0.2, 0, 0], upperArmL: [-1.2, 0, 0.3], upperArmR: [-1.2, 0, -0.3], foreArmL: [-1.2, 0, 0], foreArmR: [-1.2, 0, 0], head: [-0.5, 0, 0] },
    punch: { spine: [0.1, -0.35, 0], chest: [0, -0.25, 0], upperArmR: [-1.55, 0.2, -0.1], foreArmR: [-0.1, 0, 0], upperArmL: [-0.9, 0, 0.4], foreArmL: [-2.1, 0, 0], thighL: [-0.5, 0, 0.1], shinL: [0.4, 0, 0], thighR: [0.25, 0, -0.1], shinR: [0.3, 0, 0], head: [0.1, 0.4, 0] },
    kick: { thighL: [-1.7, 0, 0.1], shinL: [0.25, 0, 0], footL: [0.4, 0, 0], thighR: [0.1, 0, 0], spine: [-0.2, 0, 0], upperArmL: [-0.5, 0, 0.9], upperArmR: [-0.4, 0, -1.1], foreArmL: [-1.4, 0, 0], foreArmR: [-1.4, 0, 0] },
    guard: { hipsOffset: [0, -0.06, 0], thighL: [-0.35, 0, 0.12], thighR: [-0.1, 0, -0.12], shinL: [0.45, 0, 0], shinR: [0.25, 0, 0], spine: [0.12, 0, 0], upperArmL: [-0.75, 0, 0.35], upperArmR: [-0.6, 0, -0.35], foreArmL: [-2.0, 0, 0], foreArmR: [-2.1, 0, 0], head: [0.08, 0, 0] },
  };
  if (name === 'test') return P[{ qb: 'raise', jock: 'squat', bosozoku: 'kick', yakuza: 'punch' }[id] || 'guard'];
  return P[name] || P.guard;
}
function addDebugLights(ctx) {
  const { scene, renderer, layout } = ctx;
  const y = layout.MAT_Y;
  const key = new THREE.DirectionalLight(0xfff1e0, 2.4); key.position.set(-3, y + 6, -6); key.target.position.set(0, y + 1, 0);
  const rimM = new THREE.DirectionalLight(0xff2a6d, 2.5); rimM.position.set(5, y + 3, 4); rimM.target.position.set(0, y + 1, 0);
  const rimC = new THREE.DirectionalLight(0x05d9e8, 2.0); rimC.position.set(-5, y + 3, 5); rimC.target.position.set(0, y + 1, 0);
  const hemi = new THREE.HemisphereLight(0x5a1010, 0xff3a10, 0.5);
  scene.add(key, key.target, rimM, rimM.target, rimC, rimC.target, hemi);
  import('three/addons/environments/RoomEnvironment.js').then(({ RoomEnvironment }) => {
    if (scene.environment) return;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
  }).catch(() => {});
}
