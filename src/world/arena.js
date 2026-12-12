// STUB — replaced by the Arena builder. Contract: createArena(ctx) -> { update(dt,t) }
export function createArena(ctx) {
  const { THREE, scene, layout } = ctx;
  const { ROOF_Y, RING, TOWER } = layout;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(TOWER.deckSize, ROOF_Y, TOWER.deckSize), new THREE.MeshStandardMaterial({ color: 0x2b2726 }));
  tower.position.y = ROOF_Y / 2; scene.add(tower);
  const w = RING.inner + RING.apron * 2;
  const ring = new THREE.Mesh(new THREE.BoxGeometry(w, RING.platformHeight, w), new THREE.MeshStandardMaterial({ color: 0xb3001b }));
  ring.position.y = ROOF_Y + RING.platformHeight / 2; scene.add(ring);
  const key = new THREE.SpotLight(0xffffff, 400, 60, 0.6, 0.5); key.position.set(0, ROOF_Y + 18, 0); key.target.position.set(0, ROOF_Y, 0);
  scene.add(key, key.target);
  return { update() {} };
}
