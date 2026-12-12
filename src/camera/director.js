// STUB — replaced by the Cinematography builder. Contract: createCameraDirector(ctx) -> { update(dt,t), phase, skipToRing() }
export function createCameraDirector(ctx) {
  const { THREE, camera, layout, params } = ctx;
  const d = { phase: 'ringside', update(dt, t) {
    const a = t * 0.1; camera.position.set(Math.cos(a) * 12, layout.MAT_Y + 3, Math.sin(a) * 12); camera.lookAt(0, layout.MAT_Y + 1, 0);
  }, skipToRing() {} };
  return d;
}
