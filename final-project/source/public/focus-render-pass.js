// The garden is already in readBuffer. Reuse that image as the glass
// background while drawing flowers into a separate buffer with fresh depth.
// This preserves refraction without letting a nearby leaf cover the flower.
export function createFlowerFocusPass(scene, camera, RenderPass) {
  const pass = new RenderPass(scene, camera);
  pass.enabled = false;
  pass.needsSwap = true;
  pass.clear = true;
  const render = pass.render.bind(pass);
  pass.render = (renderer, writeBuffer, readBuffer, ...rest) => {
    const background = scene.background;
    const autoClear = renderer.autoClear;
    const fog = scene.fog;
    const near = fog?.near, far = fog?.far;
    scene.background = readBuffer.texture;
    if(fog){fog.near=80;fog.far=120;}
    try {
      render(renderer, writeBuffer, writeBuffer, ...rest);
    } finally {
      scene.background = background;
      renderer.autoClear = autoClear;
      if(fog){fog.near=near;fog.far=far;}
    }
  };
  return pass;
}
