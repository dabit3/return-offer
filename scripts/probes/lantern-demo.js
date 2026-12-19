export default async function run({ game, view, career, log, list, saveFrame, offset }) {
  const gl = view.gl.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  log('renderer', debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  view.setDusk(true)
  view.updateDusk(3.2)
  const draw = () => {
    game.simulate(1 / 60)
    gl.finish()
  }
  const shot = async name => {
    const canvas = document.createElement('canvas')
    canvas.width = gl.canvas.width
    canvas.height = gl.canvas.height
    const ctx = canvas.getContext('2d')
    draw()
    ctx.drawImage(gl.canvas, 0, 0)
    ctx.drawImage(document.getElementById('hud'), 0, 0)
    await saveFrame(name, canvas.toDataURL().split(',')[1])
  }
  const park = { x: 4937.875, z: -2396.375 }
  const stage = offset(park, Math.PI / 4, -62.5, -0.4)
  for (const [id, place] of [
    ['dragon', career.places.find(place => place.id === 'dragon')],
    ['stealth-demo', { ...stage, id: 'stealth-demo', name: 'Stealth AI Demo Day', type: 'place', yaw: Math.PI * 0.75, pitch: 0.09 }],
  ]) {
    await game.travel(place)
    for (let i = 0; i < 70; i++) draw()
    const passes = []
    for (let pass = 0; pass < 3; pass++) {
      const start = performance.now()
      for (let i = 0; i < 120; i++) draw()
      passes.push(120000 / (performance.now() - start))
    }
    log(id, { fps: passes.map(fps => +fps.toFixed(2)), gl: gl.getError() })
    if (list !== 'evidence') continue
    await shot(id)
    if (id === 'dragon') {
      await game.travel({ id: 'grant-lanterns', name: 'Grant Avenue', type: 'place',
        x: 3891.55, z: -3541.3, yaw: -0.163, pitch: 0.21 })
      for (let i = 0; i < 35; i++) draw()
      await shot('grant-lanterns')
    } else {
      const { state } = career
      const before = JSON.stringify(state)
      if (game.sound.speaking || !game.nearEncounter) throw Error('Expected quiet walk-up encounter')
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }))
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }))
      draw()
      game.controls.endFrame()
      if (!game.sound.speaking) throw Error('Demo Day did not start on E')
      for (let i = 0; i < 225; i++) draw()
      if (JSON.stringify(state) !== before) throw Error('Demo Day changed career state')
      await shot('pitch-roast')
      log('Optional pitch-roast played without changing career state')
    }
  }
}
