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
  const u0 = -5633.6,
    v0 = -2045.7,
    cos = Math.cos(Math.PI / 8),
    sin = Math.sin(Math.PI / 8)
  const spot = (u, v) => ({ x: u0 + u * cos + v * sin, z: v0 - u * sin + v * cos })
  const local = (p) => [
    +((p.x - u0) * cos - (p.z - v0) * sin).toFixed(3),
    +((p.z - v0) * cos + (p.x - u0) * sin).toFixed(3),
  ]
  const at = (x, z, y) => {
    const p = spot(x, z)
    return [p.x, y || city.ground(p) + 1.667, p.z]
  }
  const site = career.places.find((l) => l.id === 'cliff')
  await game.travel(site)
  const { camera, gl } = view
  view.resize(+level)
  log('arrival', local(runner.position), runner.position.y, runner.yaw)
  const { touches } = await import('/src/collision.ts')
  const report = (p) => collision.interiors.flatMap((x) => x.walls).filter((o) => touches(p, o, 0.31))
  const mark = (...p) => local({ x: p[0], z: p[1] })
  const sites = [
    [-5644.6, -2187.3],
    [-5640, -2187.3],
    [-5629, -2180],
    [-5644.6, -2276],
  ]
  log(
    'stations',
    sites.map((a) => mark(...a)),
  )
  const stair = [
    [-10, 13.23],
    [10.94, 13.23],
    [14.1, 13],
  ]
  const path = [
    [23.5, -44.1],
    [23.5, -78.4],
    [23.5, -80.3],
    [28.8, -84],
    [34, -88],
    [37.2, -95],
    [37.8, -102],
    [41.5, -109],
    [48.6, -116.9],
    [50, -120],
    [49, -126],
    [45, -131],
    mark(...sites[1]),
    mark(...sites[0]),
    mark(...sites[3]),
  ]
  const routes = {
    front: [
      [29, 10.53],
      [19, 8.8],
      [13.84, 8.25],
      [10.08, -2.4],
      [8.3, -3.5],
    ],
    spawn: [
      [23, 10],
      [8.3, -3.5],
    ],
    uphill: stair,
    obscura: [
      ...stair.slice().reverse(),
      [-14.85, 14],
      [-15.53, 11.61],
      [-16, 7],
      [-19, 6],
      [-21.25, -9],
      [-20, -35],
      [-17, -43],
      [-9, -43],
      [11, -43],
      [16, -42],
    ],
    north: [
      [16, -42],
      [14, -42.76],
      [-8, -42.88],
      [-19, -42.88],
      [-19, -18],
      [-19, 6.5],
      [-15.55, 8.3],
      [-15.54, 11.74],
      [-11, 13.35],
      [10.88, 13.35],
    ],
    road: [
      [28, -36],
      [22, -36],
      [18, -32],
      [13, -27],
      [11, -22],
      [11, -10],
      [11, -1],
      [11.7, 12],
    ],
    baths: path,
    return: [...path].reverse(),
  }
  if (list === 'all' || list.includes('test')) {
    for (const [pace, speed] of Object.entries({ jog: 4.32, walk: 1.46, sprint: 7.92 }))
      for (const f of [60, 30, 24, 120, 15])
        for (const [name, legs] of Object.entries(routes)) {
          let total = 0,
            max = 0,
            err = ''
          const ctrl = {
            forward: 1,
            side: 0,
            sprint: pace === 'sprint',
            down: () => pace === 'walk',
            pressed: () => false,
          }
          runner.travel(spot(...legs[0]), bearing(spot(...legs[0]), spot(...legs[1])))
          for (const leg of legs.slice(1)) {
            const target = spot(...leg)
            const n = (distance(runner.position, target) * f) / speed + 44
            for (let i = 0; i < n; i++) {
              if (distance(runner.position, target) < Math.max(0.08, (speed * 0.85) / f)) break
              runner.yawView = bearing(runner.position, target)
              const q = runner.position.clone()
              runner.move(1 / f, ctrl)
              if (i % 7 === 0) runner.animate(7 / f)
              max = Math.max(max, Math.abs(runner.position.y - q.y))
              total += distance(q, runner.position)
            }
            if (distance(runner.position, target) > Math.max(0.13, (speed * 0.85) / f)) {
              const p = runner.position
              const next = offset(p, bearing(p, target), 0.12)
              err = [
                'stuck',
                local(p),
                'world',
                coords(p),
                'y',
                city.ground(p),
                'target',
                leg,
                'next y',
                city.ground(next),
                'obstacles',
                report(next),
                'blocked',
                collision.blocked(next, 0.3),
              ]
              break
            }
          }
          log('route', name, f, pace, +total.toFixed(1), +max.toFixed(3), err || 'ok')
          if (err) throw Error('Cliff House walking route failed')
        }
    for (const [u, v] of [
      [-19, 14],
      [-21, 14],
      [0, 0],
      [7, 3],
      [8.55, 5.13],
      [15.274, 6.99],
      [21.99, -49],
      [-23.95, -34],
      [0, 15.98],
      [-6, 19.32],
    ])
      log('obstacle', [u, v], collision.blocked(spot(u, v)))
  }
  if (list === 'test') return
  runner.root.visible = false
  const views = {
    street: [23, 10, 0, 7, -3.5, 28.16, 53],
    sign: [17, -14, 0, 7, -4, 30.95, 44],
    palms: [11, -16, 0, 9, 3, 27.21, 57],
    glass: [15, -36, 0, 5, -24, 27, 58],
    entry: [11.74, -3.7, 0, 7, -3.3, 26.78, 60],
    bar: [10, -5.44, 0, 7, -6.88, 26.45, 64],
    lobby: [10.36, -3.53, 0, 7, -3.26, 26.46, 60],
    curve: [10.44, -33.1, 0, 7, -29.78, 26.65, 63],
    gift: [12, -25, 0, 7, -22.5, 26.83, 55],
    dine: [-19.1, -22.1, 0, -14, -23.75, 21.64, 58],
    host: [-19.46, -6.3, 0, -14, -10.4, 21.8, 57],
    south: [13.1, 13.24, 0, -19.4, 14, 20.44, 50],
    midway: [0.91, 13, 0, -12.1, 14, 21.69, 52],
    camera: [-8, 14, 0, -19, 14, 21.95, 41],
    close: [-12.58, 14.26, 0, -19, 14, 21.7, 56],
    west: [-22, 6, 0, -15.5, -28, 23.7, 54],
    stair: [-11, 15.88, 0, 4, 12.1, 23.99, 57],
    shore: [-44, 25, 34, -4, -6, 23, 45],
    low: [-57, -42, 6, -15, -19, 20, 46],
    north: [19.5, -44, 0, -7, -45, 22.1, 52],
    down: [23.6, -44.7, 0, 23.22, -75, 14.1, 56],
    glance: [23.64, -65, 0, 5, -39, 23.2, 67],
    trail: [31, -86, 0, 45, -114, 5.3, 54],
    looking: [38, -104, 0, 12, -44, 22, 44],
    road: [26, -28, 0, 6, -6, 28, 49],
    over: [-5, -1, 122, -5, -11, 20, 48],
  }
  for (const name of list === 'all' ? Object.keys(views) : list.split(',')) {
    if (!views[name]) continue
    const [u, v, y, tu, tv, ty, fov] = views[name]
    const focus = spot(u, v)
    camera.position.set(...at(u, v, y))
    camera.lookAt(...at(tu, tv, ty))
    camera.fov = fov
    camera.updateProjectionMatrix()
    world.update(focus, 6.64)
    view.render()
    await saveFrame(name, gl.domElement.toDataURL().split(',')[1])
    log('view', name, at(u, v, y), gl.getContext().getError(), view.windows.plane.toArray())
  }
}
