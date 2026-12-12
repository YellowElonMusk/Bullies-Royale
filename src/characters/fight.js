// STUB — replaced by the Animation builder. Contract: createFightDirector(ctx, fighters) -> { update(dt,t), getFocus() }
export function createFightDirector(ctx, fighters) {
  const { THREE, layout } = ctx;
  const center = new THREE.Vector3(0, layout.MAT_Y + 1, 0);
  fighters.forEach((f, i) => {
    const x = (f.team === 'USA' ? -1.2 : 1.2), z = f.slot ? 1.6 : -1.6;
    f.root.position.set(x, layout.MAT_Y, z);
    f.root.rotation.y = f.team === 'USA' ? Math.PI / 2 : -Math.PI / 2;
  });
  return { update() {}, getFocus() { return { center, radius: 3, intensity: 0.5 }; } };
}
