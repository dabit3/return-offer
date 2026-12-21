export default async function run({ city, distance, roadPose, coords, log }) {
  const index = new Set(),
    blocked = [],
    inRoad = [],
    pad = []
  let checked = 0,
    legs = 0,
    steep = 0,
    shorts = 0,
    highest = 0,
    maxLip = 0,
    maxRamp = 0
  const focus = new Set([
    'Mission St',
    'Folsom St',
    'Haight St',
    'Grant Ave',
    'Castro St',
    '18th St',
    'Shotwell St',
    'Lombard St',
    'Valencia St',
    'Green St',
    'California St',
    'Hyde St',
    'Montgomery St',
  ])
  const record = (list, road, s, p) => list.push([road.name, road.id, +s.toFixed(1), coords(p)])
  for (const road of city.streets.values()) {
    if (!road.curb) continue
    const { first, last } = road.curb
    index.add(road.name)
    checked++
    for (const sign of [-1, 1]) {
      const locate = (s, d) => roadPose(road, s, sign * (road.halfWidth + d))
      for (const s of [road.crosswalk(0), road.crosswalk(1)]) {
        const p = locate(s, 0.32)
        const h = city.ground(p) - city.terrainHeight(p.x, p.z)
        maxRamp = Math.max(maxRamp, h)
        if (h > 0.018) record(pad, road, s, p)
      }
      for (let s = first + 1.65; s < last - 1.65; s += 6.3) {
        const p = locate(s, 0.17)
        const lift = city.ground(p) - city.terrainHeight(p.x, p.z)
        maxLip = Math.max(lift, maxLip)
        if (Math.abs(lift - 0.118) > 0.0001) shorts++
        const near = city.closestStreet(p, (r) => r !== road && r.grade !== 7, 16)
        if (near && near.distance < near.street.halfWidth - 0.2)
          inRoad.push([road.name, road.id, near.street.name, near.street.id, s, coords(p)])
        if (!focus.has(road.name)) continue
        let start = locate(s, -0.42)
        const end = locate(s, 0.62)
        const dx = end.x - start.x,
          dz = end.z - start.z
        const grade = Math.abs(city.terrainHeight(start.x, start.z) - city.terrainHeight(end.x, end.z)) / 1.04
        if (grade > 0.35) {
          steep++
          continue
        }
        for (const n of [8, 21, 47, 92]) {
          let from = start
          for (let k = 1; k <= n; k++) {
            const to = { x: start.x + (dx * k) / n, z: start.z + (dz * k) / n }
            const rise = city.ground(to) - city.ground(from)
            highest = Math.max(highest, rise)
            if (rise > 1.1 * distance(to, from) + 0.009) record(blocked, road, s, to)
            from = to
          }
          legs++
        }
      }
    }
  }
  log('geometry', {
    checked,
    streets: index.size,
    legs,
    steep,
    shorts,
    highest,
    maxLip,
    maxRamp,
    blocked: blocked.length,
    conflicts: inRoad.length,
    pads: pad.length,
  })
  log('others', Array.from(new Set(inRoad.map((r) => r[2]))))
  for (const [cat, items] of [
    ['blocked', blocked],
    ['conflicts', inRoad],
    ['pads', pad],
  ]) {
    log(cat, items.slice(0, 5))
    log('focus ' + cat, items.filter((r) => focus.has(r[0])).slice(0, 13))
  }
}
