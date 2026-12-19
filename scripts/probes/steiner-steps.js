export default async function run({
  game,
  view,
  city,
  collision,
  runner,
  career,
  world,
  distance,
  bearing,
  offset,
  coords,
  log,
  list,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  const st = career.places.find((l) => l.id === 'steiner')
  const proj = (u, v) => ({
    x: 1519 + Math.sin(0.158) * u - Math.cos(0.158) * v,
    z: -1806 + Math.cos(0.158) * u + Math.sin(0.158) * v,
  })
  const local = (p) => [
    +(Math.sin(0.158) * (p.x - 1519) + Math.cos(0.158) * (p.z + 1806)).toFixed(4),
    +(Math.sin(0.158) * (p.z + 1806) - Math.cos(0.158) * (p.x - 1519)).toFixed(4),
  ]
  const centers = [-25.748, -11.995, -9.105, -2.085, 4.935, 11.955, 18.975]
  const top = [62.8776, 63.8679, 64.1286, 64.7772, 65.4387, 66.1205, 66.7682]
  const snapshots = centers.map((x) => city.ground(proj(x, 6.71)))
  log('prior to travel', snapshots)
  await game.travel(st)
  const movements = { walk: 1.46, jog: 4.32, sprint: 7.92 }
  let failures = [],
    count = 0
  const check = (ok, ...detail) => {
    if (!ok) failures.push(detail)
  }
  const { touches } = await import('/src/collision.ts')
  const blockers = (p) => collision.interiors.flatMap((x) => x.walls).filter((o) => touches(p, o, 0.31))
  for (const [index, x] of centers.entries()) {
    const number = 722 - index * 2
    const door = proj(x, 5.83),
      foot = proj(x, 11.19)
    log(
      'stairs',
      number,
      'front',
      city.ground(door),
      city.ground(foot),
      'start',
      coords(foot),
      collision.blocked(foot),
      'yaw',
      bearing(foot, door),
    )
    check(
      Math.abs(city.ground(door) - top[index]) < 0.01 && Math.abs(snapshots[index] - top[index]) < 0.01,
      'floor',
      number,
    )
    check(!collision.blocked(door, 0.32) && collision.blocked(proj(x, 5.32), 0.3), 'door', number)
    check(distance(door, collision.safePoint(door)) < 0.01, 'return', number)
    for (const u of [-1.07, 1.07])
      for (let v = 5.21; v < 10.31; v += 0.17)
        check(collision.blocked(proj(x + u, v), 0.31), 'bannister', number, u, v)
    for (const [pace, speed] of Object.entries(movements))
      for (const hz of [15, 24, 30, 60, 120])
        for (const downhill of [true, false]) {
          const dt = 1 / hz,
            ctrl = {
              forward: 1,
              side: 0,
              sprint: pace === 'sprint',
              down: () => pace === 'walk',
              pressed: () => false,
            }
          const [start, end] = downhill ? [door, foot] : [foot, door]
          runner.travel(start, bearing(start, end))
          const limit = (distance(start, end) * hz) / speed + hz
          const threshold = Math.max(0.062, (speed / hz) * 0.83)
          let maxRise = 0
          for (let i = 0; i < limit; i++) {
            if (distance(runner.position, end) < threshold) break
            const prev = runner.position.clone()
            runner.move(dt, ctrl)
            runner.animate(dt)
            maxRise = Math.max(maxRise, Math.abs(runner.position.y - prev.y))
            runner.camera(camera, dt)
            if (!Number.isFinite(camera.position.y)) throw Error('eye')
          }
          check(
            distance(runner.position, end) < threshold,
            'route',
            number,
            pace,
            hz,
            downhill,
            local(runner.position),
            blockers(offset(runner.position, runner.yaw, 0.13)),
          )
          check(maxRise < (0.84 * speed) / hz + 0.012, 'rise', number, pace, hz, maxRise)
          count++
        }
  }
  for (let x = -28; x < 58; x += 0.11) {
    const p = proj(x, 10.942)
    check(!collision.blocked(p, 0.3), 'sidewalk', x, blockers(p))
  }
  log('trips', count, 'failures', failures.length, failures.slice(0, 6))
  if (list === 'test') {
    if (failures.length) throw Error('bad route')
    return
  }
  runner.root.visible = false
  view.resize(+level)
  const views = [
    ['mantle', -9.105, 6.76, 1.667, -9.105, 5.13, 65.8, 60],
    ['threshold', 4.935, 8.37, 1.64, 4.935, 5.36, 66.74, 61],
    ['stair', -2.085, 11.59, 1.7, -2.085, 7.21, 65.74, 68],
    ['grip', 11.955, 8.47, 1.68, 13.82, 7.3, 67.92, 62],
    ['livingRoom', -9.105, 7.22, 1.64, -7, 7.81, 65.757, 48],
    ['glass', 4.981, 7.86, 1.68, 6.054, 7.369, 66.956, 49],
    ['door', 11.955, 7.34, 1.653, 11.94, 5.32, 67.702, 65],
    ['fixed', -12, 7.01, 1.63, -11.97, 5.151, 65.669, 65],
    ['entrance', 38.76, 13.6, 1.71, 38.8, 9.633, 68.4, 55],
    ['escape', 31, 28, 1.7, 41, 9.81, 75.26, 57],
    ['back', 15, -19, 1.74, 11, -9.6, 66.62, 63],
    ['park', -3, 57.4, 1.667, -3, 8, 68.78, 33],
    ['square', 8, 62.31, 1.694, -2.36, 5.8, 69.61, 31],
    ['city', -5, 85, 1.655, -5, 6, 70.369, 23],
    ['sky', 30, 102, 1.67, -2, 5, 71.12, 21.32],
    ['reveal', 26, 28, 1.64, 1.8, 6.88, 68.94, 39],
  ]
  for (const [name, u, v, y, tu, tv, h, fov] of views) {
    if (list !== 'all' && !list.split(',').includes(name)) continue
    const p = proj(u, v),
      t = proj(tu, tv)
    camera.position.set(p.x, city.ground(p) + y, p.z)
    camera.lookAt(t.x, h, t.z)
    camera.fov = fov
    camera.updateProjectionMatrix()
    world.update(p, game.time)
    for (let i = 0; i < 3; i++) view.render()
    const ctx = gl.getContext()
    if (ctx.getError()) throw Error('gl error ' + name)
    log('view', name, coords(p), city.ground(p))
    await saveFrame(name, gl.domElement.toDataURL().split(',')[1])
  }
}
