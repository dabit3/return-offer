export default async function run({ view, city, collision, world, distance, offset, log }) {
  const { towerPose, columns } = await import('/src/tower-bases.ts')
  const { blockId } = await import('/src/city.ts')
  const { neighborhoods } = await import('/src/locations.ts')
  const names = neighborhoods(city)
  const key = (p) => blockId(p.x, p.z)
  const need = (ok, what) => {
    if (!ok) throw Error(what)
  }
  const structures = Array.from(city.towers.values()).flat()
  log(
    'tallest',
    structures
      .sort((a, b) => b.height - a.height)
      .slice(0, 8)
      .map((b) => [...coords(b), b.height, b.code]),
  )
  const count = (point) => {
    let n = 0
    view.scene.traverseVisible((node) => {
      if (node.isGroup && distance(node.position, point) < 0.02 && node.castShadow === false) n++
    })
    return n
  }
  for (const code of [2, 3]) {
    const list = structures.filter((b) => b.code === code)
    need(list.length === 1, 'downtown landmark record')
    const b = list[0]
    const at = towerPose(b)
    const c = Math.cos(at.yaw),
      s = Math.sin(at.yaw)
    const point = (u, v) => ({ x: at.x + c * u + s * v, z: at.z - s * u + c * v })
    const occupied = (q, r = 0.3, h = 0) => collision.building(q, r, h) === b
    const data = []
    let posts = 0,
      gaps = 0
    const bottom = (q, t) => {
      need(occupied(q), 'walk through column ' + JSON.stringify(q))
      data.push(city.ground(q) - city.ground(b) - t)
      posts++
    }
    if (code === 2) {
      for (const [u, , v] of columns) bottom(point(u, v), -2)
      for (let i = 0; i < columns.length; i++) {
        const [x, , z] = columns[i],
          [a, , d] = columns[(i + 1) % columns.length]
        const q = point((x + a) / 2, (z + d) / 2)
        need(!occupied(q), 'blocked gap at ' + JSON.stringify(q))
        gaps++
      }
    } else {
      for (let j = 0; j < 4; j++) {
        const on = (a, d) => [point(a, d), point(d, -a), point(-a, -d), point(-d, a)][j]
        for (let i = 0; i <= 6; i++) {
          const x = (i * 50) / 6 - 25
          bottom(on(x, 24), -1.8)
          if (i === 6) break
          const mid = x + 25 / 6
          for (let z = 19; z < 29; z += 0.25)
            need(!occupied(on(mid, z)), 'blocked arcade ' + j + ',' + i + ',' + z)
          gaps++
        }
      }
    }
    need(Math.min(...data) > 0.01, 'column above ground')
    for (let i = 0; i < b.lobby.length; i += 2) {
      const q = { x: b.lobby[i] / 4, z: b.lobby[i + 1] / 4 }
      need(occupied(q, 0.05), 'pass through glazing ' + i)
    }
    log('contacts', code, {
      posts,
      gaps,
      minEmbed: Math.min(...data),
      maxEmbed: Math.max(...data),
      panes: b.lobby.length / 2,
    })
    for (const range of [0, 308, 352, 1100, 521, 250]) {
      const q = offset(city.blocks.get(key(b)), 0.65, range)
      await world.prepare(q)
      need(count(at) === 1, 'tower duplicate ' + code + ':' + count(at))
      const tile = world.blocks.get(key(b))
      const near = !!tile?.detail.close
      const far = world.skyline.get(key(b)).visible
      need(near !== far, 'shell duplicate ' + code)
      if (near)
        need(
          tile.buildings.children.some((c) => c.castShadow),
          'shadow',
        )
      log('lod', code, range, near, far)
    }
  }
  const pad = { x: -250.75, z: 528.5 }
  need(count(pad) === 1, 'duplicate lattice')
  const area = city
    .nearby(pad, 160)
    .flatMap((b) => b.buildings)
    .filter((b) => distance(b, pad) < 55)
  need(!area.some((b) => b.height > 15), 'duplicated antenna')
  need(area.filter((b) => b.code === 4).length === 3, 'pad solids')
  for (const base of area.filter((b) => b.code === 4)) {
    need(
      collision.blocked(base) && city.ground(base) > 254.2 - 4.8 && city.ground(base) < 254.2 + 2.6,
      'foundation',
    )
  }
  const twin = { x: 292, z: 576 }
  for (let i = 0; i < 200; i++) {
    const q = offset(twin, -0.56 + (1.987 * i) / 199, 19.35)
    need(Math.abs(city.ground(q) - 258.42) < 0.05 && collision.blocked(q), 'parapet ' + i)
  }
  need(collision.blocked(offset(twin, 0.815, 17.87)), 'telescope')
  log('Twin Peaks 200 wall samples, telescope & Sutro Tower passed', count(pad))
  for (const id of ['tower', 'pyramid', 'twin', 'sutro', 'pacific']) {
    const place = names.find((e) => e.id === id)
    log(id, place, city.ground(place), collision.blocked(place))
  }
}
