export default async function run({
  game,
  view,
  city,
  runner,
  sound,
  world,
  distance,
  offset,
  log,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  view.resize(+level)
  const tracks = world.terrain.tracks
  const { swash } = world.sky
  const start = { id: 'sole', x: -5559.14, z: -1113.6, yaw: 0.05, name: 'Ocean Beach', type: 'place' }
  await game.travel(start)
  const plays = []
  const kick = sound.step.bind(sound)
  sound.step = (effect, speed) => {
    const side = Math.floor(runner.stridePhase)
    const toe = runner.toes[side].getWorldPosition(tracks.toe)
    const mark = offset(toe, runner.yaw + (side ? 0.135 : -0.135), -0.048)
    plays.push({
      effect,
      side,
      speed,
      time: world.time.value,
      toe: [...coords(toe), +toe.y.toFixed(3)],
      height: +city.ground(mark).toFixed(4),
      sea: +swash(mark, world.time.value).toFixed(4),
    })
    kick(effect, speed)
  }
  const run = async (key, f, t, walk, sprint, capture = false) => {
    const { yaw } = key
    runner.travel(key, yaw)
    runner.root.visible = true
    runner.pose('idle', 0)
    runner.animate(1 / f)
    tracks.prints.length = plays.length = 0
    const control = { forward: 1, side: 0, sprint, down: () => walk, pressed: () => false }
    world.update(runner.position, t)
    let hit = 0,
      before = 0,
      skips = 0
    for (let i = 1; i <= f * 5; i++) {
      runner.move(1 / f, control)
      runner.animate(1 / f)
      const time = t + i / f
      const prior = plays.length > 1 ? plays.at(-2) : null
      if (plays.length > before) {
        if (prior && prior.side === plays.at(-1).side) skips++
        if (plays.at(-1).effect === 'splash') hit++
      }
      before = plays.length
      world.update(runner.position, time)
      if (capture && before) {
        const a = plays.at(-1)
        if (a.effect === 'splash' && hit <= 4 && [3, 6, 10].includes(Math.round((time - a.time) * f))) {
          const m = offset({ x: a.toe[0], z: a.toe[1] }, yaw, 0.08)
          const close = hit % 2 === 0
          const pos = offset(m, yaw, close ? 0.91 : 3.07, close ? 1.12 : 2.1)
          camera.position.set(pos.x, city.ground(m) + (close ? 0.61 : 1.07), pos.z)
          camera.lookAt(m.x, city.ground(m) + (close ? 0.19 : 0.85), m.z)
          camera.fov = close ? 32 : 45
          camera.updateProjectionMatrix()
          view.render()
          await saveFrame('spray-' + hit + '-' + i, gl.domElement.toDataURL().split(',')[1])
        }
      }
    }
    const gravel = plays.filter((a) => a.effect === 'gravel').length
    log(
      walk ? 'walk' : sprint ? 'run' : 'jog',
      f,
      t,
      'steps',
      plays.length,
      'splash',
      hit,
      'gravel',
      gravel,
      'skipped',
      skips,
      'travel',
      distance(runner.position, key).toFixed(2),
      'gl',
      gl.getContext().getError(),
    )
    if (capture || gravel)
      log(
        'steps',
        plays.filter((a) => capture || a.effect === 'gravel'),
      )
  }
  for (const f of [24, 30, 60, 90, 120]) {
    for (const [walk, sprint] of [
      [true, false],
      [false, false],
      [false, true],
    ])
      await run(start, f, 3, walk, sprint, f === 60 && !sprint && !walk)
  }
  for (const s of [
    start,
    { ...start, z: -1112, x: -5558.7, yaw: 0.13 },
    { ...start, z: -1115, x: -5558.74, yaw: 0.036 },
  ]) {
    log('search', s)
    for (const t of [0, 1, 2, 4, 5, 6, 7]) await run(s, 60, t, false, false)
  }
  log('done', gl.getContext().getError())
}
