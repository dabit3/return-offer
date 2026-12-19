export default async function run({ view, city, world, log, level, saveFrame }) {
  const { camera, gl } = view
  view.resize(+level)
  const clock = 18.73
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
  for (const [name, x, z, height, tx, tz, targetHeight] of [
    ['lombard', 2717, -4664, 5.8, 2828, -4691, 1.6],
    ['north-beach', 3511, -4471, 3.7, 3440, -4534, 2.2],
    ['waterfront', 3468, -5432, 3.6, 3435, -5495, 1.1],
  ]) {
    const point = { x, z }, target = { x: tx, z: tz }
    camera.position.set(x, city.ground(point) + height, z)
    camera.lookAt(tx, city.ground(target) + targetHeight, tz)
    await world.prepare(point)
    world.update(point, clock)
    for (let i = 0; i < 20; i++) {
      await nextFrame()
      view.render()
    }
    const start = await nextFrame()
    let end = start
    for (let i = 0; i < 120; i++) {
      view.render()
      end = await nextFrame()
    }
    view.render()
    const ctx = gl.getContext(), info = ctx.getExtension('WEBGL_debug_renderer_info')
    log(name, { fps: +(120000 / (end - start)).toFixed(1), calls: gl.info.render.calls,
      triangles: gl.info.render.triangles, renderer: info && ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) })
    await saveFrame(name, gl.domElement.toDataURL().split(',')[1])
  }
}
