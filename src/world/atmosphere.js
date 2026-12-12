// STUB — replaced by the Atmosphere builder. Contract: createAtmosphere(ctx) -> { update(dt,t) }
export function createAtmosphere(ctx) {
  const { THREE, scene, layout } = ctx;
  scene.fog = new THREE.FogExp2(layout.PALETTE.fog, 0.00045);
  scene.add(new THREE.HemisphereLight(0xff6040, 0x200008, 1.2));
  return { update() {} };
}
