export default async function run({
  game,
  view,
  city,
  runner,
  career,
  world,
  roadPose,
  coords,
  log,
  list,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  const st = career.places.find((l) => l.id === 'steiner')
  await game.travel(st)
  const road = city.streets.get('12125000')
  log('street', road.length, road.halfWidth, road.sidewalk)
  const proj = (u, v) => ({
    x: 1519 + Math.sin(0.158) * u - Math.cos(0.158) * v,
    z: -1806 + Math.cos(0.158) * u + Math.sin(0.158) * v,
  })
  const local = (p) => [
    +(Math.sin(0.158) * (p.x - 1519) + Math.cos(0.158) * (p.z + 1806)).toFixed(2),
    +(Math.sin(0.158) * (p.z + 1806) - Math.cos(0.158) * (p.x - 1519)).toFixed(2),
  ]
  for (let i = 0; i <= 100; i += 10)
    log(
      'centerline',
      i,
      local(roadPose(road, i, 0)),
      local(roadPose(road, i, road.halfWidth)),
      local(roadPose(road, i, road.halfWidth + road.sidewalk)),
    )
  for (const b of city.nearby(st, 118)) {
    for (const k of ['trees', 'fixtures']) {
      for (const geo of b[k]) {
        const [x, z] = local(geo)
        if (x >= -32 && x < 30 && z >= -13 && z < 24) log(k, x, z, geo.kind, geo.height, geo.name)
      }
    }
  }
  log('photo', local(game.assignments.find((m) => m.job.id === 'theft').job))
  runner.root.visible = false
  view.resize(+level)
  game.time = 18.73
  const positions = [
    ['arrival', 15, 43, 1.72, -2, 9, 68, 54],
    ['postcard', 14, 76, 1.7, -3, 9, 70.9, 30],
    ['front', -2, 44, 1.73, -3, 9, 68.4, 51],
    ['cornice', 23, 24, 1.7, -2, 9, 71, 42],
    ['street', 19, 14, 1.7, 3, 9.5, 66.8, 53],
    ['window', -6, 16, 1.7, -4, 9, 66, 48],
    ['porch', 12.25, 14.4, 1.7, 11, 9.1, 67, 58],
    ['kavanaugh', -27, 22, 1.72, -21, 8.9, 64, 47],
    ['downhill', -27, 16, 1.67, 0, 9.5, 67, 58],
    ['bird', -14, 68, 41, 0, 5, 66, 34],
    ['garden', 6, -29, 3, 2, -6, 68, 46],
  ]
  for (const [name, u, v, y, tu, tv, h, fov] of positions) {
    if (list !== 'all' && !list.split(',').includes(name)) continue
    const p = proj(u, v),
      t = proj(tu, tv)
    camera.position.set(p.x, city.ground(p) + y, p.z)
    camera.lookAt(t.x, h, t.z)
    camera.fov = fov
    camera.updateProjectionMatrix()
    world.update(p, game.time)
    for (let i = 0; i < 4; i++) view.render()
    const ctx = gl.getContext()
    if (ctx.getError()) throw Error('gl error ' + name)
    log(
      'view',
      name,
      coords(p),
      city.ground(p),
      [gl.info.render.calls, gl.info.render.triangles],
      view.windows.plane.toArray(),
    )
    await saveFrame(name, gl.domElement.toDataURL().split(',')[1])
  }
}
