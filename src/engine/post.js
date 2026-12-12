// STUB — replaced by the Atmosphere builder (owns the final look). Contract: createPost(ctx) -> { render(dt,t), setSize(w,h,dpr) }
export function createPost(ctx) {
  const { renderer, scene, camera } = ctx;
  return { render() { renderer.render(scene, camera); }, setSize() {} };
}
