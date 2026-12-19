export default async function run({ game, view, city, runner, world, offset, roadPose, log, saveFrame }) {
  const terrain = world.terrain
  const lawn = terrain.lawn
  const mission = game.assignments.find((a) => a.job.id === 'theft')
  const gl = view.gl.getContext()
  const check = (v, n) => {
    if (!v) throw Error('lawn ' + n)
  }
  const visited = new Map()
  const tiles = terrain.tiles
  const pixels = new WeakMap()
  const tileData = (img) => {
    if (pixels.has(img)) return pixels.get(img)
    const c = document.createElement('canvas')
    c.width = c.height = 1028
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, 1028, 1028).data
    pixels.set(img, d)
    return d
  }
  let checks = 0,
    verified = 0
  const light = () => {
    let total = 0
    for (const layer of lawn.layers) {
      const { geometry, cells, elevation } = layer
      for (let i = 0; i < geometry.instanceCount; i++) {
        const x = cells.getX(i),
          z = cells.getY(i)
        for (const [dx, dz] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          const u = Math.floor((x + dx) / 1024),
            v = Math.floor((z + dz) / 1024)
          const tile = tiles.get(u + '_' + v)
          check(tile, 'missing')
          const data = tileData(tile.texture.image)
          const k = (1025 - z - dz + v * 1024) * 1028 + 2 + x + dx - u * 1024
          check(
            data[k * 4] < 96 && data[k * 4 + 1] >= 143,
            'pavement ' + [x, z, dx, dz, data[k * 4], data[k * 4 + 1]],
          )
          checks++
        }
        for (const [i0, j0] of [
          [0.05, 0.11],
          [0.41, 0.5],
          [0.73, 0.62],
        ]) {
          const a = elevation.getX(i),
            b = elevation.getY(i),
            c = elevation.getZ(i),
            d = elevation.getW(i)
          const h =
            i0 + j0 < 1 ? a + (b - a) * i0 + (c - a) * j0 : d + (d - c) * (i0 - 1) + (d - b) * (j0 - 1)
          check(Math.abs(city.terrainHeight(x + i0, z + j0) - h) < 0.0001, 'slope')
          verified++
        }
        const id = x + '_' + z + '_' + layer.mesh.id
        const seed = cells.getZ(i) + ' ' + cells.getW(i)
        if (visited.has(id)) check(visited.get(id) === seed, 'jitter')
        visited.set(id, seed)
        total++
      }
    }
    return total
  }
  const road = city.streets.get('12125000')
  const sites = [
    ['park', mission.drop],
    ['lane', roadPose(road, 28, 0)],
    ['path', mission.job],
    ['city', roadPose(city.streets.get('9121000'), 52, 0)],
    ['palace', { x: 238, z: -4767 }],
    ['jfk', { x: -1024, z: -1386 }],
    ['boundary', { x: -2048, z: -1024 }],
  ]
  for (const [name, p] of sites) {
    await terrain.ready(p)
    let counts = 0
    for (let j = -12; j < 13; j++) {
      lawn.update({ x: p.x + j * 0.99, z: p.z + j * 0.31 }, city, tiles)
      counts += light()
    }
    lawn.update(p, city, tiles)
    log(name, 'count', light(), 'sampled', counts)
    if (name === 'park') check(light() > 200, 'no blades')
    if (name === 'city') check(light() === 0, 'urban blades')
    if (name === 'lane' || name === 'city') {
      const l = lawn.layers[0]
      for (let i = 0; i < l.geometry.instanceCount; i++)
        check(Math.hypot(p.x - l.cells.getX(i), p.z - l.cells.getY(i)) > 3, 'street')
    }
  }
  log('checks', checks, 'heights', verified, 'unique', visited.size)
  await game.travel(mission.job)
  const a = mission.drop
  runner.travel(offset(a, mission.approach, -1.06), mission.approach)
  runner.animate(0.016)
  world.update(runner.position, 27)
  const v = view.camera
  const head = offset(a, mission.approach, 0, 1.8)
  v.position.set(head.x, city.ground(head) + 0.26, head.z)
  v.lookAt(a.x, city.ground(a) + 0.4, a.z)
  v.fov = 45
  v.updateProjectionMatrix()
  const ready = view.gl.domElement
  const frame = async (tag) => {
    view.render()
    await saveFrame(tag, ready.toDataURL().split(',')[1])
  }
  const flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  for (const scale of [0.7, 1, 1.26]) {
    view.resize(scale)
    lawn.update(runner.position, city, tiles)
    check(lawn.layers[1].mesh.visible === scale >= 1, 'quality')
    await frame('ground' + scale)
    for (const enabled of [true, false, false, true]) {
      for (const l of lawn.layers) l.mesh.visible = enabled && (l === lawn.layers[0] || scale >= 1)
      for (let i = 0; i < 5; i++) view.render()
      flush()
      const t = performance.now()
      for (let i = 0; i < 36; i++) view.render()
      flush()
      log(
        scale,
        enabled,
        'ms',
        +((performance.now() - t) / 36).toFixed(2),
        'tri',
        view.gl.info.render.triangles,
      )
    }
  }
  world.time.value += 0.75
  await frame('breeze')
  check(gl.getError() === 0, 'gl')
  log('PASSED')
}
