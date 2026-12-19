export default async function run({
  game,
  view,
  collision,
  runner,
  controls,
  world,
  offset,
  coords,
  log,
  list,
  saveFrame,
}) {
  const m = game.assignments.find((a) => a.job.id === 'thermal')
  await game.travel(m.job)
  const { camera, gl } = view
  const wrist = runner.model.getObjectByName('RightHand')
  const palm = wrist.userData.palm
  const center = runner.position
    .clone()
    .set(-3.1, 8.37, 0)
    .multiplyScalar(palm.size)
    .add(runner.position.clone().fromArray(palm.origin))
  let n = 0
  const fail = []
  for (const fps of list === 'shots' ? [60] : [12, 19, 30, 60, 120]) {
    const dt = 1 / fps
    for (let j = 0; j < 3; j++) {
      const { rack, handle } = m.stations[j]
      for (let dir = 0; dir < (list === 'shots' ? 1 : 24); dir++) {
        const from = offset(rack.position, m.job.yaw + (dir * Math.PI) / 12, -2.92)
        if (collision.blocked(from, 0.3)) continue
        runner.travel(from, m.job.yaw + (dir * Math.PI) / 12)
        m.phase = 'run'
        m.index = j
        m.cooldown = m.hold = 0
        m.left = 27
        controls.held.add('KeyE')
        let max = 0,
          t = 0,
          contact = 0
        let fi = 0
        while (m.index === j && t < 5) {
          m.step(dt, t)
          runner.animate(dt)
          t += dt
          const hold = m.hold
          if (hold > 0.4 && hold < 0.925) {
            const hand = wrist.localToWorld(center.clone()),
              target = handle.localToWorld(center.clone().set(0.082, 0, 0))
            max = Math.max(max, target.distanceTo(hand))
            contact++
          }
          if (list === 'shots' && hold > 0) {
            if ([4, 16, 24, 29, 34, 39, 44, 49, 54, 59, 65].includes(fi)) {
              world.update(runner.position, t)
              m.camera(camera)
              view.uniforms.focus.value = camera.focus
              view.render()
              await saveFrame('rack' + j + '-' + fi, gl.domElement.toDataURL().split(',')[1])
              log(
                j,
                fi,
                max.toFixed(4),
                'pos',
                coords(rack.worldToLocal(runner.position.clone())),
                'h',
                (runner.position.y - rack.position.y).toFixed(4),
                'error',
                gl.getContext().getError(),
              )
            }
            fi++
          }
        }
        if (m.index === j || max > 0.013 || !contact || runner.rightGrip)
          fail.push([
            j,
            fps,
            dir,
            +max.toFixed(4),
            +t.toFixed(2),
            coords(rack.worldToLocal(runner.position.clone())),
          ])
        controls.held.delete('KeyE')
        n++
      }
    }
  }
  log('attempts', n, 'fail', fail.length, fail.slice(0, 14))
  m.leave()
  if (fail.length) throw Error('breaker approach failures')
}
