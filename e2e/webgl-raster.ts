import { test } from '@playwright/test'

// For specs that mount the 3D map; call it once at the top level of the spec.
// #259: the map redraws on every animation frame, and SwiftShader rasterises those frames on the
// CPU. Even unloaded that held the page to ~10 fps and a `focus()` call to ~600 ms; under a loaded
// machine, expects timed out. No spec reads the 3D pixels, so drop the clear and draw calls.
// The WebGL2 context, shaders, scene, camera and the app's own per-frame code all still run.
export function skipWebglRaster() {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype
      for (const draw of [
        'clear',
        'drawArrays',
        'drawArraysInstanced',
        'drawElements',
        'drawElementsInstanced',
        'drawRangeElements',
      ] as const)
        gl[draw] = () => {}
    })
  })
}
