export default async function run({ game, view, city, runner, controls, roadPose, distance, bearing, offset, level, list, saveFrame, log }) {
  view.resize(+level)
  const fights = game.streetFights
  const seen = []
  const update = fights.update.bind(fights)
  fights.update = (...args) => { const e = update(...args); if (e.length) seen.push(...e.map(x => game.time.toFixed(1) + ':' + x)); return e }
  const shot = async name => { view.render(); return saveFrame(name, view.gl.domElement.toDataURL().split(',')[1]) }
  const step = async (n, each) => { for (let i = 0; i < n; i++) { each?.(i); game.simulate(1 / 30); controls.endFrame(); await new Promise(requestAnimationFrame) } }
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code }))
  const road = [...city.streets.values()].find(s => s.name === 'Eddy St' && s.area.includes('Tenderloin') && s.length > 80)
  const start = roadPose(road, road.length * 0.5, road.halfWidth + 1)
  const go = async (p, yaw, name) => {
    fights.clear()
    await game.travel({ x: p.x, z: p.z, yaw, pitch: -0.12, id: 'tl', type: 'place', name })
    runner.firstPerson = false
    await step(20)
  }
  await go(start, start.yaw, 'Eddy')
  await step(10)
  const slots = fights.slots.filter(s => s.actor.root.visible)
  log('visible sleepers', slots.length, slots.map(s => [s.spot.hostile, s.spot.bedding, distance(s.spot, runner.position).toFixed(1)]))
  await shot('sleepers-overview')
  const calm = slots.find(s => !s.spot.hostile && s.spot.bedding !== 'tent') ?? slots.find(s => !s.spot.hostile)
  if (calm) {
    const p = offset(calm.spot, calm.spot.yaw, 4.5, -calm.spot.wall * 2.4)
    await go(p, bearing(p, calm.spot) + 0.4, 'calm')
    await shot('sleeper-close')
  }
  const cases = list === 'all' ? ['fight', 'lose', 'run'] : list.split(',')
  for (const mode of cases) {
    fights.clear()
    const target = fights.slots.find(s => s.actor.root.visible && s.spot?.hostile && s.spot.state !== 'out')
    if (!target) { log('no hostile sleeper for', mode); continue }
    const spot = target.spot
    spot.state = 'asleep'
    spot.cooldown = 0
    const p = offset(spot, spot.yaw, 7, -spot.wall * (mode === 'run' ? 3.2 : 1.2))
    await go(p, bearing(p, spot), mode)
    seen.length = 0
    controls.padForward = 0.5
    await step(90, () => { if (fights.fight) controls.padForward = 0 })
    controls.padForward = 0
    await shot(mode + '-wake')
    if (mode === 'fight') {
      await step(40)
      await shot(mode + '-close')
      for (let k = 0; k < 6 && fights.fight && fights.fighting; k++) {
        runner.yaw = bearing(runner.position, fights.fight.slot.actor.position)
        key('KeyE', true); await step(1); key('KeyE', false); await step(4)
        if (k === 0) await shot(mode + '-punch')
        await step(10)
      }
      await step(100)
      await shot(mode + '-after')
    } else if (mode === 'lose') {
      await step(150, i => i === 60 && shot('lose-mid'))
      await shot('lose-down')
      await step(90)
      await shot('lose-up')
    } else {
      const away = bearing(fights.fight?.slot.actor.position ?? spot, runner.position)
      controls.padSprint = true
      controls.padForward = 1
      const gaps = []
      let swerve = 0
      await step(160, i => {
        if (i > 10 && i % 10 === 0 && runner.speed < 3) swerve = swerve > 0 ? -0.9 : 0.9
        runner.yawView = away + swerve
        if (i % 15 === 0 && fights.fight) gaps.push(distance(runner.position, fights.fight.slot.actor.position).toFixed(1) + '/' + runner.speed.toFixed(1) + '/' + fights.fight.phase + '@' + runner.position.x.toFixed(0) + ',' + (runner.position.z ?? runner.position.y).toFixed(0))
      })
      log('run gaps', gaps.join(' '))
      controls.padSprint = false
      controls.padForward = 0
      await shot('run-away')
    }
    log(mode, 'events', seen.join(' '), 'hits', fights.hits, 'downed', fights.downed, 'phase', fights.fight?.phase, 'spot', spot.state)
  }
}
