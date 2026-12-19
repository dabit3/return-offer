export default async function run({
  game,
  view,
  city,
  collision,
  runner,
  world,
  offset,
  roadPose,
  log,
  list,
  level,
  saveFrame,
}) {
  const reps = {
    hyde: [2660.52554, -4717.5994, -0.1557335, -1],
    montgomery: [4018.073, -4486.77, 2.97956, 1],
    noe: [1895.724, 579.244, 1.497138, 1],
    jones: [3000.232, -4453.647, -0.153741, -1],
    filbert: [2534.9211, -4418.292, -1.7300578, -1],
    china: [3890.67, -3518.9, 0, 1],
    lombard: [2907.69, -4705.4, -1.78, -1],
    union: [3758.4, -3063.5, -1.955, -1],
  }
  for (const [name, id, s, d] of [
    ['taqueria', '9121000', 73, 9.72],
    ['mission', '9121000', 122, -9.7],
    ['castro', '3790000', 46, -6.5],
    ['haight', '6618000', 116, 6.5],
    ['tower', '9087000', 84, 7.6],
    ['financial', '3534000', 53, -9.56],
  ]) {
    const p = roadPose(city.streets.get(id), s, d)
    reps[name] = [p.x, p.z, p.yaw, Math.sign(d)]
  }
  const { camera, gl } = view
  const poses = [
    ['side', 0, 1.57, 0.045, 4.11],
    ['corner', 0, 0.782, 0.014, 2.98],
    ['wide', 7.3, 1.286, 0.19, 8.91],
    ['walk', 0, 0.19, -0.008, 0.044],
  ]
  view.resize(+level)
  for (const [name, [x, z, yaw, side]] of Object.entries(reps)) {
    if (list !== 'all' && !list.split(',').includes(name)) continue
    const r = { x, z, yaw }
    const start = performance.now()
    await game.travel({ id: 'clip', type: 'place', name, ...r })
    runner.travel(r, r.yaw)
    runner.pose('walk', 0)
    runner.animate(0.33)
    const end = performance.now()
    let count = 0,
      boxes = 0,
      faces = 0
    for (const { buildings: b, detail } of world.blocks.values())
      if (b && detail.close) {
        count++
        b.traverse((node) => {
          if (node.isInstancedMesh) boxes += node.count
          else if (node.isMesh) faces += node.geometry.index.count / 3
        })
      }
    log(
      name,
      'load',
      Math.round(end - start),
      'ms, blocks',
      count,
      'instances',
      boxes,
      'faces',
      faces,
      'camera blocked',
      collision.blocked(r, 0.32),
    )
    for (const [label, ds, angle, pitch, back] of poses) {
      runner.root.visible = label !== 'walk'
      const focus = offset(r, yaw, ds)
      const angle2 = yaw + side * angle
      const pos = offset(focus, angle2, -back)
      const target = offset(focus, angle2, 8)
      const height = city.ground(focus) + (label === 'walk' ? 1.62 : 1.13)
      camera.position.set(pos.x, Math.max(city.ground(pos) + 0.59, height - back * pitch), pos.z)
      camera.lookAt(target.x, height + pitch * 8, target.z)
      camera.fov = label === 'walk' ? 61 : 54
      camera.updateProjectionMatrix()
      view.render()
      await saveFrame(name + '-' + label, gl.domElement.toDataURL().split(',')[1])
    }
  }
  log('gl', gl.getContext().getError())
}
