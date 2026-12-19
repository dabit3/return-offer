export default async function run({
  game,
  view,
  assets,
  city,
  runner,
  traffic,
  offset,
  roadPose,
  log,
  list,
  saveFrame,
}) {
  const { Vehicle } = await import('/src/actors.ts')
  const { cars } = await import('/src/assets.ts')
  const { camera, gl, scene } = view
  const street = city.streets.get('9121000')
  const p = roadPose(street, 118, -3.08)
  const areas = [
    ['burritos', street, 122, -9.7],
    ['coffee', city.streets.get('9087000'), 84, 7.6],
    ['market', street, 73, 9.72],
  ]
  for (const [name, r, s, d] of areas) log(name, roadPose(r, s, d))
  await game.travel({ id: 'clip', type: 'place', name: 'Town', ...p })
  runner.root.visible = false
  traffic.clear()
  const shoot = async (key, focus, dist, angle, dy, fov, h = 1) => {
    const pos = offset(focus, p.yaw + angle, dist)
    const y = city.ground(focus)
    camera.position.set(pos.x, y + dy, pos.z)
    camera.lookAt(focus.x, y + h, focus.z)
    camera.fov = fov
    camera.updateProjectionMatrix()
    view.render()
    await saveFrame(key, gl.domElement.toDataURL().split(',')[1])
  }
  for (const kind of cars) {
    if (list !== 'all' && !list.split(',').includes(kind)) continue
    const car = new Vehicle(assets, kind, true)
    car.place(city, p, p.yaw)
    scene.add(car.root)
    car.brake(true)
    const w = car.halfLength / 2.3
    const axles = car.details.children.filter((n) => n.name.startsWith('axle'))
    const wheels = axles.map((v) => [v.name, ...v.position.toArray().map((x) => +x.toFixed(3))])
    log(kind, wheels)
    await shoot(kind + '-side', p, 6.98 * w, -1.57, 1.23 * w, 26, 0.81 * w)
    await shoot(kind + '-front', p, 5.82 * w, -0.67, 1.42 * w, 27, 0.82 * w)
    await shoot(kind + '-rear', p, 6.12 * w, 2.57, 1.57 * w, 26, 0.87 * w)
    await shoot(kind + '-tail', p, car.halfLength + 2.6, Math.PI, 1.14, 31, 0.76)
    await shoot(kind + '-face', p, car.halfLength + 2.92, 0, 1.06, 30, 0.778)
    await shoot(kind + '-glass', p, car.halfLength + 2.6, 2.21, 1.14, 31, 0.76)
    {
      const axle = axles.find((v) => v.name === 'axleFL')
      const wheel = offset(p, p.yaw, -axle.position.z, axle.position.x)
      await shoot(kind + '-tyre', wheel, 1.49, -1.11, 0.52, 37, 0.414)
    }
    car.root.removeFromParent()
  }
  log('gl', gl.getContext().getError())
}
