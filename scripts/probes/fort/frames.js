export default async function run({
  view,
  city,
  collision,
  runner,
  traffic,
  world,
  offset,
  coords,
  log,
  list,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  view.resize(+level)
  runner.root.visible = false
  const fort = city.sites.find((p) => p.fort)
  const base = 2.76
  const a = Math.atan2(2, 3)
  const at = (u, v) => offset(fort, -a, -v, u)
  traffic.clear()
  traffic.update(at(7.35, 16), -a, 0, 1, false)
  log(
    'parked',
    traffic.parked.filter((c) => c.root.visible).map((c) => [c.kind, coords(c)]),
  )
  const views = {
    lot: [10.12, 54, 35, 12, 14, 3, 68],
    drivein: [32, 29.5, 2.08, 10, 5.6, 4.02, 66],
    visitor: [18.81, 11.18, 2.117, 25, 6.7, 2.052, 61],
    exhibit: [7.21, -3.2, 1.635, 8.94, -3.34, 1.61, 58],
    incline: [7.4, 4.5, 2.099, 7.4, -0.3, 0.37, 62],
    sail: [61.2, -32.2, 2.099, 75, -27, 1.42, 68],
    stairpath: [12.288, -13.054, 1.72, 14.5, -15.42, 1.62, 58],
    harbor: [5, -102, 32, 1, -31, 6, 62],
    bridge: [80, 5, 22, 7, -27, 15, 57],
    approach: [7.4, 16, 2.1, 7.4, -1, 5.62, 59],
    front: [18.7, 19, 2.1, -1.2, -1, 6.12, 57],
    gate: [4.1, 7, 2.1, 7.4, -0.4, 2.34, 53],
    detail: [9.22, 2.64, 2.05, 6.2, -1.5, 1.824, 66],
    keystone: [6.31, 3.7, 1.925, 7.1, -0.14, 3.139, 57],
    tunnel: [7.4, -3.22, 1.678, 7.4, -16, 1.78, 66],
    out: [7.4, -8.22, 1.658, 7.4, 1, 1.65, 62],
    arcade: [7.4, -14.6, 1.659, 3.1, -33, 6.035, 68],
    casemate: [-6.83, -17.775, 1.61, 5, -34, 4.481, 51],
    court: [13.2, -21.8, 1.66, -5, -31, 5.113, 56],
    quarters: [4, -31, 1.676, 6, -10, 4.71, 62],
    join: [24, -28, 1.663, 32, -25, 2.257, 62],
    canton: [3.575, -31, 1.647, 3.575, -40, 1.432, 64],
    gun: [5.08, -35, 1.644, 3.31, -39.8, 1.213, 51],
    gunback: [3.53, -37.33, 1.644, 3.172, -16, 1.836, 60],
    stair: [11, -14.25, 1.66, 22, -14.25, 4.084, 56],
    balcony: [23, -14.804, 5.685, 4, -27.781, 6.781, 62],
    stove: [7.4, -12.22, 5.685, 16, -11.7, 5.56, 55],
    up: [13.072, -14.418, 9.715, 23.12, -14.348, 12.603, 59],
    barracks: [26.8, -13.229, 9.718, -2.03, -13.228, 9.441, 55],
    aerial: [15, -21, 48, 11, -23, 0, 59],
    roof: [22.914, -14.136, 13.725, -6.91, -34, 16.206, 64],
    lights: [0.41, -39, 13.725, -7.75, -34, 16.582, 52],
    parade: [15.104, -34.992, 13.725, 1, -20, 5.93, 61],
    bay: [15.59, -40.633, 13.725, 3, -49, 14.48, 55],
    south: [29.4, -7.24, 13.725, 0, -6.23, 17, 62],
    coast: [43.381, -17.75, 2.107, 54, -16, 2.92, 58],
    east: [47.63, -3.88, 2.085, 37, -18, 5.832, 69],
    west: [-38.2, -29, 2.086, -25, -44, 6.425, 64],
    quay: [15, -57.47, 2.091, -9, -46, 5.59, 67],
  }
  for (const name of list === 'all' ? Object.keys(views) : list.split(',')) {
    if (!views[name]) continue
    const [u, v, y, tu, tv, ty, fov] = views[name]
    const focus = at(u, v),
      target = at(tu, tv)
    camera.position.set(focus.x, y + base, focus.z)
    camera.lookAt(target.x, ty + base, target.z)
    camera.fov = fov
    camera.updateProjectionMatrix()
    await world.prepare(focus)
    world.update(focus, 6.64)
    view.render()
    await saveFrame(name, gl.domElement.toDataURL().split(',')[1])
    const floor = city.ground(focus, y + base - 1.665)
    log(
      name,
      coords(focus),
      floor.toFixed(3),
      city.terrainHeight(focus.x, focus.z).toFixed(3),
      gl.getContext().getError(),
      collision.blocked(focus, 0.302, undefined, false, floor),
    )
  }
}
