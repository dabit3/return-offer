export default async function run({ game, view, career, log, list, level, saveFrame }) {
  const gl = view.gl.getContext()
  const renderer = gl.getExtension('WEBGL_debug_renderer_info')
  log('renderer', renderer && gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL))
  const ids = list === 'all' ? ['initial', 'california'] : list.split(',')
  for (const id of ids) {
    if (id !== 'initial') await game.travel(career.places.find(place => place.id === id))
    if (level === 'dusk') {
      const { roadside, blocks, buildings } = game.world
      const p = game.runner.position
      roadside.update(p, blocks, buildings.walls)
      const sampledAt = roadside.position.clone()
      view.setDusk(true)
      view.updateDusk(3.2)
      roadside.update({ x: p.x + 1, z: p.z }, blocks, buildings.walls)
      if (!roadside.position.equals(sampledAt)) throw Error('Dusk refreshed the road reflection before the movement threshold')
      log('road reflection cache survived dusk')
    }
    const draw = () => {
      game.simulate(1 / 60)
      gl.finish()
    }
    for (let n = 0; n < 36; n++) draw()
    const samples = []
    for (let n = 0; n < 90; n++) {
      const start = performance.now()
      draw()
      samples.push(performance.now() - start)
    }
    const mean = samples.reduce((sum, ms) => sum + ms, 0) / samples.length
    samples.sort((a, b) => a - b)
    log(id, { meanMs: +mean.toFixed(2), equivalentFps: +(1000 / mean).toFixed(1), p95Ms: +samples[85].toFixed(2), gl: gl.getError() })
    if (level === 'dusk') {
      if (id === 'california') {
        const press = code => {
          window.dispatchEvent(new KeyboardEvent('keydown', { code }))
          window.dispatchEvent(new KeyboardEvent('keyup', { code }))
          draw()
          game.controls.endFrame()
        }
        press('KeyE')
        const car = game.railway.aboard
        if (!car || car.line.electric) throw Error('Cable car did not board')
        press('KeyH')
        if (!game.railway.bellRecent || car.requested) throw Error('Bell must not request a stop')
        press('Space')
        if (!car.requested) throw Error('Space did not request a stop')
        press('Space')
        if (car.requested) throw Error('Space did not cancel the request')
        log('cable car interaction passed')
      }
      const canvas = document.createElement('canvas')
      canvas.width = gl.canvas.width
      canvas.height = gl.canvas.height
      game.simulate(1 / 60)
      const c = canvas.getContext('2d')
      c.drawImage(gl.canvas, 0, 0)
      c.drawImage(document.querySelector('#hud'), 0, 0, canvas.width, canvas.height)
      await saveFrame(id, canvas.toDataURL().split(',')[1])
      if (id === 'california') {
        document.defaultView.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))
        document.defaultView.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }))
        draw()
        game.controls.endFrame()
        if (game.railway.aboard) throw Error('Could not step off the cable car')
      }
    }
  }
}
