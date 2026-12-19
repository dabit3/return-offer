export default async function run({
  game,
  view,
  city,
  runner,
  world,
  roadPose,
  log,
  list,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  view.resize(+level)
  runner.root.visible = false
  const road = game.opening.road
  const R = (s, d, y) => {
    const p = roadPose(road, s, d)
    return [p.x, city.ground(p) + y, p.z]
  }
  log('length', road.length)
  const views = {
    start: [32.2, 2.29, 1.69, 78, 1.99, 2.36, 54],
    join: [5.37, 3.44, 1.68, 29, 5.02, 2.19, 60],
    branch: [64, 2.19, 1.73, 76, -7.7, 3.12, 61],
    hut: [37, 5, 1.48, 3, 10.22, 3.76, 60],
    worn: [67, 6.45, 1.29, 74, 8.45, 0.85, 58],
    bolt: [65.83, 7.43, 1.325, 65.2, 8.46, 0.82, 59],
    deck: [43, 6.48, 1.57, 46, 18.51, -0.21, 61],
    post: [101, -4, 1.484, 103, -6, 0.61, 55],
    run: [99, 2.82, 1.855, 154, 2.16, 3.15, 55],
    lookout: [137, 6.29, 1.61, 205, 9, 3.7, 57],
    strip: [189, 4.62, 1.42, 241, 9, 3.88, 57],
    bluff: [212, 7.23, 1.661, 245, -17, 1.7, 67],
    slope: [243, -1.72, 1.598, 241, -15.1, 1.12, 67],
    bay: [96, 34, 6.87, 108, 6.3, 2.56, 57],
    inland: [188, 44, 21, 180, -6, 5, 61],
    chase: [296, 2, 1.66, 407, 4, 7, 53],
    rocks: [359, 22, 2.77, 345, 6.8, 2.2, 62],
    outer: [355, 4.75, 1.484, 365, 10, 1.21, 56],
    bend: [422, 3.38, 1.61, 490, 7, 3.8, 57],
    last: [466, 6.41, 1.69, 556, 4, 6.2, 68],
    weed: [179, -4.31, 1.31, 180, -7.32, 0.442, 65],
  }
  for (const key of list === 'all' ? Object.keys(views) : list.split(',')) {
    const [s, d, m, e, f, n, v] = views[key]
    const p = roadPose(road, s, d)
    camera.position.set(...R(s, d, m))
    camera.lookAt(...R(e, f, n))
    camera.fov = v
    camera.updateProjectionMatrix()
    await world.prepare(p)
    world.update(p, 9.21)
    view.render()
    await saveFrame(key, gl.domElement.toDataURL().split(',')[1])
    log('view', key, gl.getContext().getError(), view.gl.info.render.triangles)
  }
}
