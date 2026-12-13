// Bullies Royale — camera director (Cinematography). Contract:
//   createCameraDirector(ctx) -> { phase, update(dt, t), skipToRing(), getShot() }
//
// Three phases on one continuous move — the camera NEVER shakes (no noise, no impact jolts; only splines, eased
// blends and critically damped springs):
//   'drone'    0 → TIMELINE.droneEnd          baked drone flythrough of the avenue   (camera/cinematic.js)
//   'approach' → TIMELINE.approachEnd         facade climb, crest, swoop to ringside  (camera/cinematic.js)
//   'ringside' forever                        follow-cam with blended shot changes    (camera/ringside.js)
// The last 2 s of the approach blend position/look/lens/framing into the *live* ringside rig, so the hand-off lands
// exactly on the rig's pose with matching (zero) velocity.
//
// Events: emits 'phase' {phase} on every change (first emit on the first update, after every module has loaded);
// listens to 'skip' (time-warp the rest of the intro into ~1.5 s along the same collision-free path) and
// 'focusFighter' {id|null} (favour that fighter in the ringside framing).
// URL: ?cam=drone|approach|ring starts in that phase at t = 0. ?campos= (debug camera) leaves the lens untouched.
// ?hud=0 / ?noui=1 (no menu): centred framing.
//
// Framing: during ringside the menu covers the left ~35–40 % of a landscape screen (plus a top bar and a "now
// fighting" plate bottom-right), so the action is composed at (0.67, 0.44) of the screen with a lens shift
// (camera.setViewOffset: an off-axis projection — no perspective tilt, verticals stay vertical).
// Lens FOV is designed for the iPhone 15 Pro landscape aspect (852x393) and widened Hor+ for narrower screens;
// portrait gets a centred, wider framing (the UI shows a rotate prompt there).
import { clamp, lerp, smoother, springVec, warpHermite } from './curves.js';
import { bakeCinematic, CH } from './cinematic.js';
import { createRingsideRig } from './ringside.js';

const DESIGN_ASPECT = 852 / 393;
const BLEND_IN = 2.0; // seconds of the approach spent blending into the live ringside rig
const SKIP_DUR = 1.5; // seconds for the skip time-warp
const SHIFT_X = 0.34; // NDC x of the look target in landscape (0.34 -> 67 % across: right-third line)
const SHIFT_Y = 0.12; // NDC y of the look target (0.12 -> 44 % from the top: clear of the top bar and bottom plates)

export function createCameraDirector(ctx) {
  const { THREE, camera, layout, params } = ctx;
  const { TIMELINE, MAT_Y, CAMERA } = layout;
  const TD = TIMELINE.droneEnd, TE = TIMELINE.approachEnd;
  const seed = (Number(params.seed) || 1337) >>> 0;
  const sunDir = new THREE.Vector3(0.25, 0.16, 1.0).normalize(); // ART_BIBLE §3 hell-sun direction
  const sunAz = Math.atan2(sunDir.x, sunDir.z);
  const hasMenu = ctx.hud !== undefined ? !!ctx.hud : params.hud !== '0' && !params.noui; // the menu covers the left

  // ---- rigs --------------------------------------------------------------------------------------------------
  const rig = createRingsideRig(ctx, { seed, sunAz });
  // the approach's last control point = where the ringside rig's first shot starts (with a centred fight)
  const startPos = new THREE.Vector3();
  {
    const st = rig._debug;
    st.desired(0);
    startPos.copy(st.desPos);
  }
  const cin = bakeCinematic(layout, {
    endPos: [startPos.x, startPos.y, startPos.z],
    sunDir: [sunDir.x, sunDir.y, sunDir.z],
  });

  // ---- clock -------------------------------------------------------------------------------------------------
  // tc = cinematic clock (0 → TE). Ringside time tau = t - ringT0 (negative while the approach blends into it).
  const mode = params.cam === 'ring' || params.cam === 'ringside' ? 'ring' : params.cam === 'approach' ? 'approach' : 'drone';
  const tcOffset = mode === 'approach' ? TD : 0;
  let ringT0 = mode === 'ring' ? 0 : TE - tcOffset;
  let warp = null; // { t0, tc0, span }
  let lastT = 0, tc = mode === 'ring' ? TE : tcOffset;

  // ---- scratch (allocation-free update) ----------------------------------------------------------------------
  const S = new Float64Array(CH.STRIDE);
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), dir = new THREE.Vector3();
  const wDir = new THREE.Vector3(), wDirV = new THREE.Vector3(), wTarget = new THREE.Vector3(), dev = new THREE.Vector3();
  const pose = { roll: 0, fov: CAMERA.fov, shift: 0 };
  const shot = { phase: 'drone', shot: 'drone', blend: 1, tc: 0, ringTime: 0, warping: false };
  let lastFov = -1, lastSX = NaN, lastSY = NaN, lastAspect = -1;

  const d = {
    phase: mode === 'ring' ? 'ringside' : mode === 'approach' ? 'approach' : 'drone',
    update,
    skipToRing,
    getShot() { return shot; },
  };
  let emitted = null;

  // ---- events ------------------------------------------------------------------------------------------------
  ctx.events?.addEventListener('skip', () => skipToRing());
  ctx.events?.addEventListener('focusFighter', (e) => rig.setFavourite(e?.detail?.id ?? null));

  function skipToRing() {
    if (warp || tc >= TE - BLEND_IN - 0.5) return; // already there (or arriving): nothing to skip
    // Warp the cinematic clock along the same path: leaves at the current speed, arrives at normal speed.
    warp = { t0: lastT, tc0: tc, span: TE - tc };
    ringT0 = lastT + SKIP_DUR;
    wDir.copy(dir); wDirV.set(0, 0, 0); // the warp's look spring starts on the current view
  }

  function cinematicClock(t) {
    if (mode === 'ring') return TE;
    if (warp) {
      const u = t - warp.t0;
      if (u >= SKIP_DUR) return TE;
      return warp.tc0 + warpHermite(Math.max(0, u), SKIP_DUR, warp.span);
    }
    return Math.min(TE, t + tcOffset);
  }

  function setPhase(p) {
    d.phase = p;
    if (emitted !== p) { emitted = p; ctx.emit?.('phase', { phase: p }); }
  }

  // ---- per frame ---------------------------------------------------------------------------------------------
  function update(dt, t) {
    lastT = t;
    tc = cinematicClock(t);
    setPhase(tc < TD ? 'drone' : tc < TE ? 'approach' : 'ringside');
    shot.tc = tc; shot.warping = !!warp && t - warp.t0 < SKIP_DUR;

    // weight of the live ringside rig (0 during the intro, ramps over the last BLEND_IN s of the approach)
    const w = mode === 'ring' ? 1 : smoother((tc - (TE - BLEND_IN)) / BLEND_IN);
    const tau = t - ringT0;
    shot.ringTime = tau;
    if (w > 0) {
      if (!rig.active) rig.reset(tau);
      else rig.update(dt, tau);
    }

    if (w < 1) {
      cin.sample(Math.min(tc, TE), S);
      pos.set(S[CH.PX], S[CH.PX + 1], S[CH.PX + 2]);
      dir.set(S[CH.DX], S[CH.DX + 1], S[CH.DX + 2]);
      let roll = S[CH.ROLL], fov = S[CH.FOV];
      if (shot.warping) {
        // The warp replays the path at up to ~15x: baked glances and the crest tilt would whip. Instead the view
        // locks onto the destination (the ring) through a critically damped spring, banking fades out, and the
        // lens opens a few degrees for speed. Weight 'bump' returns control to the baked look at both ends.
        const x = clamp((t - warp.t0) / SKIP_DUR, 0, 1), bump = Math.sin(Math.PI * x) ** 2;
        wTarget.set(0, MAT_Y + 1.1, 0).sub(pos).normalize();
        springVec(wDir, wDirV, wTarget, 7, dt);
        dir.lerp(wDir, Math.min(1, bump * 1.6)).normalize();
        roll *= 1 - bump;
        fov += 7 * bump;
      }
      look.copy(pos).addScaledVector(dir, 60);
      pose.roll = roll; pose.fov = fov; pose.shift = 0;
      if (w > 0) {
        const r = rig.out;
        // look target blends at the rig's distance so the pan is even
        const dist = r.look.distanceTo(r.pos);
        look.copy(pos).addScaledVector(dir, lerp(60, dist, w));
        // The baked path already ends on the rig's start pose, so only the rig's live deviation from that pose
        // (focus-driven) is blended in: lerping toward the rig itself would re-time the landing (extra ~25 m/s²).
        pos.addScaledVector(dev.subVectors(r.pos, startPos), w);
        look.lerp(r.look, w);
        pose.roll = roll * (1 - w);
        pose.fov = lerp(fov, r.fov, w);
        pose.shift = w;
      }
      shot.shot = tc < TD ? 'drone' : 'approach';
      shot.blend = w;
    } else {
      const r = rig.out;
      pos.copy(r.pos); look.copy(r.look);
      pose.roll = 0; pose.fov = r.fov; pose.shift = 1;
      shot.shot = r.shot; shot.blend = r.blend;
    }
    shot.phase = d.phase;
    apply();
  }

  function apply() {
    if (params.campos) return; // main.js pins a debug camera; leave the lens and projection alone
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    if (pose.roll) camera.rotateZ(pose.roll);
    camera.updateMatrixWorld();

    const aspect = camera.aspect > 0 ? camera.aspect : DESIGN_ASPECT;
    let fov = pose.fov, sx = 0, sy = 0;
    if (aspect >= 1) {
      // Hor+: keep at least the designed horizontal coverage on narrower landscape screens (4:3 tablets, SE)
      if (aspect < DESIGN_ASPECT) fov = Math.min(fov * 1.45, 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * DESIGN_ASPECT / aspect) * 180 / Math.PI);
      // the menu covers the left of a landscape screen: put the action on the right-third line, a little above
      // centre (no menu — ?hud=0 recordings, ?noui=1 — stays centred)
      const k = hasMenu ? pose.shift : 0;
      sx = SHIFT_X * k; sy = SHIFT_Y * k;
    } else {
      // portrait (rotate prompt is up): centred and wider so the ring still fits across
      fov = Math.min(78, 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * 1.6 / aspect) * 180 / Math.PI);
    }
    // (re-applied when anything changed, or when someone else touched the lens — e.g. a debug camera override)
    if (fov !== lastFov || camera.fov !== lastFov || sx !== lastSX || sy !== lastSY || aspect !== lastAspect || !!(camera.view && camera.view.enabled) !== (sx !== 0 || sy !== 0)) {
      camera.fov = fov;
      // lens shift: a full-size view window moved by (-sx, -sy) half-frames puts the optical axis at NDC (sx, sy)
      // (setViewOffset also sets camera.aspect = fullWidth / fullHeight, so the full size must keep the aspect)
      if (sx !== 0 || sy !== 0) camera.setViewOffset(2 * aspect, 2, -sx * aspect, sy, 2 * aspect, 2);
      else if (camera.view && camera.view.enabled) camera.clearViewOffset();
      camera.updateProjectionMatrix();
      lastFov = fov; lastSX = sx; lastSY = sy; lastAspect = aspect;
    }
  }

  return d;
}
