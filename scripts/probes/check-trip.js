export default async function run({ assets, city, collision, distance, roadPose, coords, log }) {
  for (const [id, sign, s] of [
    ['11833000', -1, 76],
    ['645000', -1, 47],
    ['5689000', 1, 90],
    ['5690000', 1, 33],
    ['5691000', 1, 44],
  ]) {
    const r = city.streets.get(id)
    log(
      id,
      r.name,
      r.oneWay,
      r.length,
      r.halfWidth,
      r.sidewalk,
      coords(roadPose(r, 0)),
      coords(roadPose(r, r.length)),
    )
    if (!['11833000', '5691000'].includes(id)) continue
    const q = roadPose(r, s, sign * (r.halfWidth - 1.25))
    const p = roadPose(r, s, sign * (r.halfWidth + 1.53))
    log('cab', coords(q), 'curb', coords(p), 'blocked', collision.blocked(q, 1), collision.blocked(p, 0.4))
    for (const b of city.nearby(p, 15))
      for (const a of [...b.poles, ...b.fixtures, ...b.corners, ...b.trees])
        if (distance(a, p) < 13) log(a.model || 'prop', coords(a), r.closest(a).s, r.closest(a).distance)
  }
  for (const name of ['miles', 'joy', 'toni', 'carmen', 'kim', 'isaac', 'dev']) {
    log(
      name,
      assets.models[name]?.animations.map((c) => c.name),
    )
  }
}
