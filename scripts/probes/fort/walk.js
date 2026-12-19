export default async function run({
  game,
  view,
  city,
  collision,
  runner,
  traffic,
  career,
  distance,
  bearing,
  offset,
  coords,
  log,
  list,
}) {
  const { Directions } = await import('/src/directions.ts')
  const { touches } = await import('/src/collision.ts')
  const { camera } = view
  const path = new Directions(city)
  const location = career.places.find((p) => p.id === 'fort')
  const fort = city.sites.find((s) => s.fort)
  const base = 2.76,
    H = 4.03
  const a = -Math.atan2(2, 3)
  const local = (p) => [
    (p.x - fort.x) * Math.cos(a) + (p.z - fort.z) * Math.sin(a),
    (p.z - fort.z) * Math.cos(a) - (p.x - fort.x) * Math.sin(a),
  ]
  const at = ([u, v]) => offset(fort, a, -v, u)
  const round = (n) => +n.toFixed(3)
  const describe = (p) => [
    local(p).map(round),
    round(p.y ?? city.ground(p)),
    round(city.terrainHeight(p.x, p.z)),
  ]
  const room = collision.interiors.find((p) => p.x === fort.x)
  traffic.clear()
  traffic.update(location, location.yaw, 0, 1, false)
  log(
    'parked',
    traffic.parked.filter((c) => c.root.visible).map((c) => [c.kind, coords(c)]),
  )
  const report = (p) =>
    room.walls
      .map((b, i) =>
        touches(p, b, 0.335) && p.y >= b.bottom - 0.025 && p.y <= b.top + 0.025 ? fort.fort.solids[i] : null,
      )
      .filter(Boolean)
  const approach = city.streets.get('fort-path'),
    drive = city.streets.get('19507000')
  const promenade = [
    ...Array.from({ length: 6 }, (_, i) => local(drive.sample(drive.length - 105 + 21 * i))),
    ...approach.points.slice(1, -1).map(local),
  ]
  log(
    'route',
    path.find(game.opening.drop, location, false).map((l) => l.street.id),
  )
  log('arrival', describe(location), location.yaw, collision.blocked(location))
  log(
    'to fort',
    promenade.map((v) => v.map(round)),
  )
  const speeds = { walk: 1.46, jog: 4.32, sprint: 7.92 }
  const hz = list === 'all' ? [12, 15, 24, 30, 60, 120] : [30]
  const modes = list === 'all' ? Object.keys(speeds) : ['sprint']
  const failures = []
  let trips = 0,
    cameras = 0,
    contacts = 0,
    saves = 0
  const routes = [
    ['drive', 0, 0, promenade],
    [
      'gate',
      0,
      0,
      [
        [7.4, 16],
        [7.4, -22],
      ],
    ],
    [
      'parade',
      0,
      0,
      [
        [7.4, -10],
        [7.4, -17],
        [12.8, -17],
        [12.8, -14.25],
      ],
    ],
    [
      'casemate',
      0,
      0,
      [
        [7.4, -22],
        [3.575, -31],
        [3.575, -36.21],
      ],
    ],
    [
      'balcony',
      1,
      1,
      [
        [23.69, -14.25],
        [23.69, -11.98],
        [13.61, -11.98],
        [13.61, -14.25],
      ],
    ],
    [
      'upper',
      2,
      2,
      [
        [23.69, -14.25],
        [23.69, -11.98],
        [13.61, -11.98],
        [13.61, -14.25],
      ],
    ],
    [
      'walkway',
      2,
      2,
      [
        [13.61, -11.98],
        [-15.66, -11.98],
      ],
    ],
    [
      'walkway2',
      1,
      1,
      [
        [13.61, -11.98],
        [-15.66, -11.98],
      ],
    ],
    [
      'lights',
      3,
      3,
      [
        [23.69, -14.25],
        [23.69, -8.77],
        [-21, -6.8],
        [-28, -6.92],
        [-13, -34.32],
        [-11, -39.51],
        [4.5, -39.51],
      ],
    ],
    [
      'bastion',
      3,
      3,
      [
        [23.69, -14.25],
        [23.69, -9],
        [32, -9],
        [36.7, -16.85],
        [43, -25],
        [55, -25],
      ],
    ],
    [
      'bayside',
      0,
      0,
      [
        [7.4, 16],
        [30, 15.6],
        [36, 12.9],
        [47, -12],
        [58, -16],
        [61, -21],
        [61, -31],
        [57.18, -35],
        [46.8, -35.6],
        [41, -46.32],
        [35, -49],
        [10, -49],
      ],
    ],
    [
      'west',
      0,
      0,
      [
        [7.4, 16],
        [-12, 10],
        [-26, 6.5],
        [-36, 3],
        [-41, -5],
        [-22, -39],
        [-26, -47],
        [-24, -54],
        [-15, -59],
        [-10, -57],
        [-6, -49],
        [10, -49],
      ],
    ],
    ...[0, 1, 2].map((i) => [
      'flight' + i,
      i,
      i + 1,
      [
        [13.61, -14.25],
        [23.69, -14.25],
      ],
    ]),
  ]
  const wait = (mode, d) => ({
    forward: d,
    side: 0,
    pressed: () => false,
    down: () => mode === 'walk',
    sprint: mode === 'sprint',
  })
  for (const rate of hz)
    for (const mode of modes) {
      const dt = 1 / rate,
        speed = speeds[mode],
        reach = Math.max(0.058, 0.46 * speed * dt)
      for (const [label, start, end, points] of routes)
        for (const reverse of [false, true]) {
          const src = reverse ? end : start,
            dst = reverse ? start : end
          const chain = points.map(at)
          if (reverse) chain.reverse()
          runner.travel(chain[0], bearing(chain[0], chain[1]), base + src * H)
          let worst = 0,
            span = 0,
            stop = false
          for (let j = 1; j < chain.length; j++) {
            const b = chain[j]
            for (let i = 0; i < (distance(runner.position, b) / speed + 2.1 + 160) * rate; i++) {
              const delta = distance(runner.position, b)
              if (delta < reach) break
              runner.yawView = bearing(runner.position, b)
              const old = runner.position.clone()
              runner.move(dt, wait(mode, Math.min(1, (delta * 6.7) / speed + (reach * 0.5) / speed)))
              const moved = distance(old, runner.position)
              const dy = Math.abs(old.y - runner.position.y)
              worst = Math.max(worst, dy)
              if (dy > moved * 0.8 + 0.038 || !isFinite(dy)) {
                failures.push([
                  'drop',
                  label,
                  reverse,
                  rate,
                  mode,
                  j,
                  describe(old),
                  describe(runner.position),
                ])
                stop = true
                break
              }
              if (moved < 0.001) span += dt
              else span = 0
              if (span > 0.21 || i > rate * (distance(chain[j - 1], b) / speed + 1.5)) {
                failures.push([
                  'blocked',
                  label,
                  reverse,
                  rate,
                  mode,
                  j,
                  describe(runner.position),
                  report(runner.position),
                ])
                stop = true
                break
              }
              if (i % Math.ceil(rate / 9) === 0) {
                runner.camera(camera, dt)
                cameras++
                if (
                  collision.cameraBlocked(camera.position, camera.position.y - city.ground(camera.position))
                )
                  contacts++
                const p = runner.position
                const q = collision.safePoint(p, 0.3, p.y)
                saves++
                if (Math.abs(city.ground(q, p.y) - p.y) > 0.22 || distance(q, p) > 0.01) {
                  failures.push([
                    'resume',
                    label,
                    reverse,
                    rate,
                    mode,
                    j,
                    describe(p),
                    describe(q),
                    report(p),
                  ])
                  stop = true
                  break
                }
              }
            }
            if (stop) break
          }
          if (
            !stop &&
            Math.abs(
              runner.position.y - (label === 'drive' && reverse ? city.ground(chain.at(-1)) : base + dst * H),
            ) > 0.55
          )
            failures.push(['elevation', label, reverse, rate, mode, describe(runner.position)])
          trips++
        }
    }
  log('trips', trips, 'cameras', cameras, 'contacts', contacts, 'saves', saves, 'failures', failures.length)
  const shown = new Set()
  for (const f of failures) {
    const key = [f[0], f[1], f[2], f[5]].join(',')
    if (shown.has(key)) continue
    shown.add(key)
    log(...f)
  }
  if (failures.length || contacts) throw Error('Fort Point walking route failed')
}
