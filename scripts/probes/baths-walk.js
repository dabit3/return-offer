export default async function run({ game, city, collision, runner, distance, bearing, offset, coords, log }) {
  const spot = (x, z) => ({ x, z })
  let failures = 0
  const routes = [
    ['approach', [-5590, -2284], [-5610, -2279], [-5626, -2278], [-5632, -2276], [-5644.6, -2276]],
    ['outer', [-5644.6, -2276], [-5644.6, -2187.3], [-5640, -2187.3], [-5629, -2180]],
    ['inner', [-5644.6, -2276], [-5623.8, -2276], [-5623.8, -2264.02], [-5644.6, -2264.02], [-5644.6, -2276]],
    ['stair', [-5624.1, -2264.09], [-5615.9, -2264.09]],
    [
      'ocean',
      [-5648.6, -2185],
      [-5648.6, -2277],
      [-5651.34, -2287],
      [-5659, -2284],
      [-5660, -2252],
      [-5659, -2205],
    ],
    ['dirt', [-5603, -2272], [-5595, -2250], [-5591, -2219], [-5612, -2191], [-5624, -2184], [-5641, -2185]],
    ['beach', [-5535, -1123], [-5555, -1123], [-5554, -1160]],
  ]
  for (const [name, ...legs] of routes) {
    const pt = spot(...legs[0])
    await game.travel({ id: name, name, type: 'place', ...pt, yaw: 0 })
    runner.travel(pt, 0)
    let metres = 0,
      worst = 0
    const f = 60
    const controls = { forward: 1, side: 0, sprint: false, down: () => false, pressed: () => false }
    for (const pair of legs.slice(1)) {
      const dest = spot(...pair)
      const n = (distance(runner.position, dest) * f) / 4.32 + 32
      for (let i = 0; i < n; i++) {
        if (distance(runner.position, dest) < 0.08) break
        runner.yawView = bearing(runner.position, dest)
        const q = runner.position.clone()
        runner.move(1 / f, controls)
        if (i % 7 === 0) runner.animate(7 / f)
        worst = Math.max(worst, Math.abs(runner.position.y - q.y))
        metres += distance(q, runner.position)
      }
      if (distance(runner.position, dest) > 0.11) {
        failures++
        const p = runner.position
        const ahead = offset(p, bearing(p, dest), 0.09)
        const { touches } = await import('/src/collision.ts')
        log(
          name,
          'stuck',
          coords(p),
          pair,
          'y',
          city.ground(p),
          'ahead',
          city.ground(ahead),
          'blocked',
          collision.blocked(ahead, 0.3),
          'water',
          city.waterLevel(ahead),
          collision.interiors.flatMap((x) => x.walls).filter((o) => touches(ahead, o, 0.3)),
        )
        break
      }
    }
    log(name, 'metres', metres.toFixed(1), 'max rise', worst.toFixed(3), coords(runner.position))
  }
  for (const [x, z] of [
    [-5634, -2270],
    [-5624, -2243],
    [-5616, -2272.38],
    [-5651.4, -2246],
    [-5678, -2204],
  ]) {
    log('obstruction', x, z, collision.blocked({ x, z }))
    if (!collision.blocked({ x, z })) failures++
  }
  log('failures', failures)
}
