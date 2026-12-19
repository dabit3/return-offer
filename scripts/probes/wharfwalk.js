export default async function run({
  game,
  view,
  city,
  collision,
  runner,
  career,
  distance,
  bearing,
  offset,
  angleDelta,
  coords,
  log,
  list,
}) {
  const { opening: m } = game
  const { touches } = await import('/src/collision.ts')
  const { Directions } = await import('/src/directions.ts')
  const path = new Directions(city)
  const { camera } = view
  const hut = career.places.find((p) => p.id === 'hut')
  const pier = career.places.find((p) => p.id === 'wharf')
  const shop = (u, v) => offset({ x: -1824.25, z: -5365.625 }, -1.9635, -v, u)
  const deck = (u, v) => offset({ x: -1819.3, z: -5385.6 }, 0.481, v, u)
  const blockers = (p) => collision.interiors.flatMap((i) => i.walls).filter((o) => touches(p, o, 0.314))
  const describe = (p) => [coords(p), +city.ground(p).toFixed(4), !!collision.building(p, 0.314), blockers(p)]
  const speeds = { walk: 1.46, jog: 4.32, sprint: 7.92 }
  const hz = list === 'all' ? [12, 15, 24, 30, 60, 120] : [30]
  const modes = list === 'all' ? Object.keys(speeds) : ['sprint']
  const failures = []
  let trips = 0,
    openings = 0
  for (const p of [
    hut,
    pier,
    m.drop,
    m.gabe.position,
    offset(m.drop, m.priya.yaw, 1.95),
    ...m.approach.points,
    shop(0, 14),
    shop(0, -8),
    deck(0, 70),
    deck(49, 111),
  ]) {
    log('point', coords(p), city.ground(p), collision.blocked(p, 0.32))
    if (collision.blocked(p, 0.32)) failures.push(['contact', describe(p)])
  }
  log(
    'gps',
    path.find(runner.position, m.drop, false).map((l) => l.street.id),
    path.find(m.drop, deck(49, 111), false).map((l) => l.street.id),
  )
  for (const rate of hz)
    for (const mode of modes) {
      const ctrl = {
        forward: 1,
        side: 0,
        pressed: () => false,
        down: () => mode === 'walk',
        sprint: mode === 'sprint',
      }
      const dt = 1 / rate,
        speed = speeds[mode],
        reach = Math.max(0.092, 0.83 * speed * dt)
      for (const at of list === 'all' ? [47, 83, 112, 136] : [136]) {
        m.restart()
        m.taxiAt = at
        m.park()
        runner.travel(offset(m.taxi, m.taxi.yaw, -2.91, -0.04), m.taxi.yaw)
        runner.carry(true)
        m.enter('take')
        runner.pose('pick', 0, 0, 0.52)
        while (m.stage === 'take') m.update(dt, false)
        let logat = 0,
          s = 0
        for (let i = 0; i < ((at + 135) / speed) * rate; i++) {
          m.update(dt, false)
          const old = runner.position.clone()
          runner.move(dt, ctrl, m.guide())
          if (distance(old, runner.position) < 0.002) s += dt
          else s = 0
          if (list !== 'all' && i > logat && runner.position.x > -1912) {
            const p = runner.position
            log(
              'plaza',
              ...coords(p),
              p.y.toFixed(2),
              runner.yawView.toFixed(2),
              m.guide() && coords(m.guide()),
              m.guide() && angleDelta(runner.yawView, bearing(p, m.guide())).toFixed(3),
            )
            logat = i + rate * 0.258
          }
          if (m.objective.prompt || s > 0.31) break
        }
        if (!m.objective.prompt)
          failures.push(['return', at, mode, rate, describe(runner.position), m.guide(), runner.yawView])
        else {
          m.update(dt, true)
          if (m.stage !== 'pitch' || collision.blocked(runner.position, 0.315))
            failures.push(['pitch', at, mode, rate])
        }
        openings++
      }
      m.leave()
      for (const [label, a, b] of [
        ['wharf', deck(0, -1), deck(0, 111)],
        ['angler', deck(0, 111), deck(53, 111)],
        ['pier', deck(0, 110), deck(0, -3)],
        ['entrance', shop(0, 19.2), shop(0, -8.5)],
        ['exit', shop(0, -8.5), shop(0, 19.2)],
        ['end', deck(49, 103), deck(49, 119)],
        ['quay', deck(0, 1), shop(5.94, 8.2)],
        ['store', shop(0, 14.9), deck(0, -3.2)],
      ]) {
        runner.travel(a, bearing(a, b))
        let worst = 0,
          cam = 0
        for (let i = 0; i < (distance(a, b) / speed + 0.8) * rate; i++) {
          if (distance(runner.position, b) < reach) break
          const prev = runner.position.clone()
          runner.move(dt, ctrl)
          if (i % Math.ceil(rate / 6) === 0) {
            runner.camera(camera, dt)
            if (!Number.isFinite(camera.position.y)) cam++
          }
          worst = Math.max(worst, Math.abs(runner.position.y - prev.y))
        }
        if (distance(runner.position, b) >= reach || worst > 0.54 * speed * dt + 0.09 || cam)
          failures.push([label, mode, rate, describe(runner.position), worst, cam])
        trips++
      }
    }
  for (const u of [-3.15, 3.15])
    for (let a = 3; a < 99; a += 0.2) if (!collision.blocked(deck(u, a))) failures.push(['guard', u, a])
  log('trips', trips, 'openings', openings, 'fails', failures.length)
  for (const f of failures) log('failure', f)
  if (failures.length) throw Error('Warming Hut or Torpedo Wharf walking route failed')
}
