export default async function run({
  game,
  view,
  collision,
  runner,
  world,
  bearing,
  offset,
  log,
  list,
  saveFrame,
}) {
  const { opening: m } = game
  const { taxi, gate } = m,
    car = taxi.root
  const { camera, gl } = view
  const wrist = runner.model.getObjectByName('RightHand')
  const { size, origin } = wrist.userData.palm
  const v = (...a) => runner.position.clone().set(...a)
  const palm = v(-2.56, 7.91, 0)
    .multiplyScalar(size)
    .add(v(...origin))
  const edge = v(0.056, 0, 0.127)
  const xyz = (q) =>
    car
      .worldToLocal(q.clone())
      .toArray()
      .map((n) => Math.round(n * 1000))
  const coord = (obj, local) => obj.localToWorld(local.clone())
  const hand = () => wrist.localToWorld(palm.clone())
  const gap = () => hand().distanceTo(coord(runner.computer, edge))
  const corners = [-0.1825, 0.1825].flatMap((x) =>
    [-0.011, 0.011].flatMap((y) => [-0.127, 0.127].map((z) => v(x, y, z))),
  )
  const clearance = () => {
    let result = 1
    for (const c of corners) {
      const { y, z } = taxi.body.worldToLocal(coord(runner.computer, c))
      const floor = z < 2.148 ? 0.8825 : z < 2.2 ? 0.867 : z < 2.273 ? 0.841 : z < 2.34 ? 0.76 : 0
      result = Math.min(result, y - floor)
    }
    return result
  }
  const bone = (n) => runner.model.getObjectByName(n).getWorldPosition(v(0, 0, 0))
  const render = async (label, pos = null, target = null, fov = 38) => {
    if (pos) {
      camera.position.copy(coord(car, v(...pos)))
      camera.lookAt(coord(car, v(...target)))
      camera.fov = fov
      camera.focus = 0
      camera.updateProjectionMatrix()
    } else if (!m.camera(camera)) runner.camera(camera, 1 / 60, false)
    view.uniforms.focus.value = camera.focus
    view.render()
    if (gl.getContext().getError()) throw Error('webgl')
    await saveFrame(label, gl.domElement.toDataURL().split(',')[1])
  }
  const all = list === 'all'
  const failures = []
  let count = 0,
    peak = 0
  for (const rate of all ? [12, 20, 30, 60, 120] : [60]) {
    const dt = 1 / rate
    for (const at of all ? [47, 56, 81, 110, 131, 136] : [136]) {
      for (let dir = 0; dir < (all ? 24 : 1); dir++) {
        m.restart()
        m.taxiAt = at
        m.park()
        const pos = offset(m.trunk, taxi.yaw + (dir * Math.PI) / 12, -(dir % 2 ? 1.48 : 2.34))
        if (collision.blocked(pos, 0.299)) continue
        runner.travel(pos, bearing(pos, taxi))
        runner.pose('idle', 0)
        const step = (use) => {
          m.update(dt, use)
          runner.animate(dt)
        }
        m.start()
        step(true)
        step(true)
        if (m.stage !== 'dance') throw Error('begin dance failed ' + m.stage)
        while (m.stage === 'dance') step(false)
        if (!all) {
          world.update(runner.position, game.time)
          await render('shut', [-1.52, 1.36, 4.58], [0, 1.08, 2.18])
        }
        for (let j = 1; j <= Math.ceil(1.37 * rate); j++) {
          step(false)
          if (!all && [1, 13, 28, 43, 60, 69, 80].includes(j)) await render('raise' + j)
        }
        if (!all) {
          await render('raised', [-1.86, 1.25, 4.87], [0, 1.12, 2.18], 44)
          await render('well', [0, 1.415, 3.17], [0, 1.04, 1.91], 39)
          await render('inside', [0, 1.28, 2.45], [0, 2.022, 2.03], 66)
        }
        step(true)
        if (m.stage !== 'take') throw Error('take failed ' + m.stage)
        const err = []
        if (collision.blocked(runner.position, 0.3)) err.push('feet')
        let max = 0,
          clear = 1
        for (let j = 0; m.stage === 'take'; j++) {
          if (m.clock >= 0.51) max = Math.max(max, gap())
          clear = Math.min(clear, clearance())
          if (!all && [0, 10, 18, 24, 31, 34, 39, 45, 53, 60, 69, 78, 88].includes(j)) {
            log(
              j,
              'gap',
              Math.round(gap() * 1e3),
              'palm',
              xyz(hand()),
              'clearance',
              clearance().toFixed(4),
              'shoulder',
              xyz(bone('RightArm')),
            )
            await render('lift' + j)
            if ([31, 45, 60].includes(j))
              await render('cin' + j, [0.68, 1.33, 2.63], [0.173, 0.96, 2.134], 34)
          }
          step(false)
        }
        peak = Math.max(max, peak)
        if (max > 0.004) err.push(['gap', Math.round(max * 1e3)])
        if (clear < -0.0001) err.push(['clearance', clear])
        for (let j = 0; j < rate * 0.2; j++) step(false)
        runner.travel(pos, bearing(pos, taxi))
        for (let j = 0; j < rate * 1.25; j++) step(false)
        if (gate.opening || gate.device.visible || !runner.computer.visible) err.push('close')
        if (err.length) failures.push([rate, at, dir, err])
        if (!all) await render('closed', [-1.52, 1.36, 4.58], [0, 1.08, 2.18])
        count++
      }
    }
  }
  m.leave()
  m.restart()
  log(
    'trials',
    count,
    'peak gap',
    peak,
    'failures',
    failures.length,
    failures.slice(0, 5),
    'reset',
    gate.opening,
    runner.computer.visible,
    !!runner.rightGrip,
  )
  if (failures.length || gate.opening || runner.computer.visible || runner.rightGrip)
    throw Error('Liftgate pickup or reset failed')
}
