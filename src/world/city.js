// STUB — replaced by the City builder. Contract: createCity(ctx) -> { update(dt,t) }
export function createCity(ctx) {
  const { THREE, scene, layout } = ctx;
  const rng = layout.makeRng(7);
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  const m = new THREE.MeshStandardMaterial({ color: 0x221418, emissive: 0x220406 });
  const n = 400, inst = new THREE.InstancedMesh(g, m, n), o = new THREE.Object3D();
  let k = 0;
  while (k < n) {
    const r = 120 + rng() * 2200, a = rng() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < layout.AVENUE.halfWidth + 20 && z < 0) continue;
    const h = 40 + rng() * (r < layout.CITY.nearRadius ? 200 : 420);
    o.position.set(x, 0, z); o.scale.set(30 + rng() * 40, h, 30 + rng() * 40); o.updateMatrix();
    inst.setMatrixAt(k++, o.matrix);
  }
  scene.add(inst);
  return { update() {} };
}
