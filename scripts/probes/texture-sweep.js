export default async function run({
  game,
  view,
  assets,
  city,
  runner,
  traffic,
  world,
  distance,
  offset,
  log,
  list,
  level,
  saveFrame,
}) {
  const { camera, gl } = view
  const { playerModels } = await import('/src/assets.ts')
  for (const name of playerModels) {
    const m = assets.models[name].scene
    const node = m.getObjectByName('portrait') || m
    const body = []
    node.traverse((child) => {
      if (!child.isSkinnedMesh) return
      child.geometry.computeBoundingBox()
      body.push([
        child.material.name,
        ...[child.geometry.boundingBox.min, child.geometry.boundingBox.max].map((v) =>
          v.toArray().map((x) => +x.toFixed(3)),
        ),
      ])
    })
    log(name, body)
  }
  view.resize(+level)
  for (const [area, x, z] of [
    ['mission', 2729, 84],
    ['hyde', 2660, -4717],
    ['market', 4632, -3328],
    ['alamo', 1292, -1881],
  ]) {
    if (list !== 'all' && !list.split(',').includes(area)) continue
    await game.travel({ id: 'surface', type: 'place', name: area, x, z, yaw: 0 })
    runner.root.visible = false
    traffic.clear()
    const found = new Set()
    const marks = []
    for (const block of world.blocks.values()) {
      block.roads?.traverse((b) => {
        const attrs = b.geometry?.attributes
        if (!attrs?.stamp) return
        const { stamp, position } = attrs
        for (let i = 0; i < stamp.count; i += 2) {
          const tile = stamp.getZ(i)
          if (tile < 0 || stamp.getY(i) !== 0) continue
          let end = i
          while (end < stamp.count && stamp.getY(end) < 1) end += 2
          const p = {
            x: (position.getX(i) + position.getX(end + 1)) / 2,
            z: (position.getZ(i) + position.getZ(end + 1)) / 2,
          }
          const yaw = Math.atan2(position.getX(end) - position.getX(i), position.getZ(i) - position.getZ(end))
          if (!Number.isFinite(p.x) || !Number.isFinite(yaw)) throw Error('bad decal')
          marks.push({ tile, p, yaw, d: distance(p, { x, z }) })
        }
      })
    }
    marks.sort((a, b) => a.d - b.d)
    for (const { tile, p, yaw, d } of marks) {
      if (d > 78 || found.has(tile)) continue
      found.add(tile)
      log(area, tile, p, yaw, city.ground(p))
      const angle = yaw + 0.168
      const pos = offset(p, angle, tile < 3 ? -1.12 : -2.22)
      camera.position.set(pos.x, city.ground(pos) + 1.27, pos.z)
      camera.lookAt(p.x, city.ground(p), p.z)
      camera.fov = tile < 3 ? 41 : 51
      camera.updateProjectionMatrix()
      view.render()
      await saveFrame(area + '-' + tile, gl.domElement.toDataURL().split(',')[1])
    }
    log(area, marks.length)
    if (area === 'hyde') {
      const p = { x: 2660.78, z: -4746.05 }
      const pos = offset(p, 0.012, -2.22)
      camera.position.set(pos.x, city.ground(pos) + 1.27, pos.z)
      camera.lookAt(p.x, city.ground(p), p.z)
      camera.fov = 51
      camera.updateProjectionMatrix()
      view.render()
      await saveFrame('rail', gl.domElement.toDataURL().split(',')[1])
    }
  }
  log('GL', gl.getContext().getError())
}
