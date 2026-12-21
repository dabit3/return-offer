// npm run probe -- skylight all 1440 1 5181
// Repeat on the base checkout with PROBE_SCRIPT pointing at this file.
export default async function run({ game, view, city, world, offset, runner, log, list, level, saveFrame }) {
  const { fortPointAt } = await import('/src/fort-point.ts')
  const { camera, gl } = view
  const gpu = gl.getContext()
  const pixel = new Uint8Array(4)
  const cases = {
    arch: { start: fortPointAt(7.4, 5), yaw: -Math.atan2(2, 3), metres: 25 },
    hill: { start: { x: 2585, z: -4437 }, yaw: -1.73, metres: 38 },
    night: { start: { x: 3911, z: -3607 }, yaw: 1.39, metres: 32, mood: 'neon-dusk' },
    bay: { start: { x: -1986, z: -5443 }, yaw: -.43, metres: 0, mood: 'karl-fog' },
  }
  game.roam()
  runner.root.visible = false
  view.resize(+level)
  camera.fov = 60
  camera.updateProjectionMatrix()
  const save = name => saveFrame(name, gl.domElement.toDataURL().split(',')[1])
  for (const name of list === 'all' ? Object.keys(cases) : list.split(',')) {
    const { start, yaw, metres, mood = 'golden-hour' } = cases[name]
    view.weather.set(mood)
    view.updateDusk(4)
    await world.prepare(start)
    const times = []
    let calls = 0
    for (let i = -24; i < 120; i++) {
      const t = Math.max(0, i) / 120
      const p = offset(start, yaw, metres * t)
      camera.position.set(p.x, city.ground(p, 3) + 1.72, p.z)
      camera.rotation.set(-.05, -yaw + .2 * Math.sin(t * Math.PI * 2), 0, 'YXZ')
      world.update(p, 3 + 4 * t)
      // Fence every frame. This measures the renderer plus a one-pixel
      // readback, not the refresh rate of the browser or the simulation.
      const before = performance.now()
      view.render()
      gpu.readPixels(0, 0, 1, 1, gpu.RGBA, gpu.UNSIGNED_BYTE, pixel)
      if (i < 0) continue
      times.push(performance.now() - before)
      calls += gl.info.render.calls
      if (i === 60) await save(name)
    }
    if (view.contextLost || gpu.getError() !== gpu.NO_ERROR) throw Error('WebGL error in ' + name)
    times.sort((a, b) => a - b)
    const percentile = q => +times[Math.floor(q * times.length)].toFixed(1)
    log(name, { p50Ms: percentile(.5), p95Ms: percentile(.95), calls: Math.round(calls / times.length) })
    if (name === 'arch' && view.uniforms.bounceGain) {
      // Hold time, iris, direct lighting and shadows fixed. Do this outside
      // the timed frames so the same benchmark also runs on the base build.
      const p = fortPointAt(7.4, -3.1)
      camera.position.set(p.x, city.ground(p, 3) + 1.6, p.z)
      camera.rotation.set(-.06, -yaw - .19, 0, 'YXZ')
      world.update(p, 8)
      view.render()
      for (const gain of [0, 1]) {
        view.uniforms.bounceGain.value = gain
        view.render()
        await save(gain ? 'bounce-on' : 'bounce-off')
      }
    }
  }
}
