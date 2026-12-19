export default async function run({ game, view, city, roadPose, log, list, level }) {
  const { randomSource } = await import('/src/math.ts')
  view.resize(+level)
  const gl = view.gl.getContext()
  const renderer = gl.getExtension('WEBGL_debug_renderer_info')
  log('WebGL renderer', renderer && gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL))
  const cases = list === 'all'
    ? ['5691000:control', '5691000', '5691000', '5691000:control',
      '19507000:control', '19507000', '19507000', '19507000:control']
    : list.split(',')
  for (const sample of cases) {
    const [id, mode] = sample.split(':')
    const riders = game.streetRiders
    const updateRiders = riders?.update
    const updateBanter = game.updateStreetBanter
    if (mode === 'control' && riders) {
      riders.update = () => {}
      game.updateStreetBanter = () => {}
    }
    const road = city.streets.get(id)
    const s = road.length * 0.5
    const start = roadPose(road, s, road.halfWidth + 0.85)
    game.time = 0
    game.pedestrians.seed = randomSource(6517)
    game.traffic.seed = randomSource(406)
    await game.travel({ id: 'street-life-probe', name: road.name, type: 'place', ...start })
    const timing = []
    let riderFrames = 0
    let last = await new Promise(requestAnimationFrame)
    for (let i = 0; i < 390; i++) {
      const now = await new Promise(requestAnimationFrame)
      const ms = now - last
      last = now
      const at = roadPose(road, s + Math.sin(i / 55) * 9, road.halfWidth + 0.85)
      game.runner.travel(at, at.yaw - 0.45)
      game.simulate(1 / 30)
      if (i >= 90) {
        timing.push(ms)
        if (riders?.nearest(() => 0)) riderFrames++
      }
    }
    timing.sort((a, b) => a - b)
    log(road.name, mode || 'street-life', {
      avgFPS: +(1000 * timing.length / timing.reduce((a, b) => a + b, 0)).toFixed(2),
      p95Ms: +timing[Math.floor(timing.length * 0.95)].toFixed(2),
      riderFrames,
    })
    if (mode === 'control' && riders) {
      riders.update = updateRiders
      game.updateStreetBanter = updateBanter
    }
  }
}
