export default async function run({ game, view, city, world, distance, offset, coords, log }) {
  const sites = {
    montgomery: [4018.073, -4486.77, 2.97956, 1],
    noe: [1895.724, 579.244, 1.497138, 1],
    hyde: [2660.52554, -4717.5994, -0.1557335, -1],
  }
  for (const [name, [x, z, yaw, sign]] of Object.entries(sites)) {
    const focus = { x, z }
    await game.travel({ ...focus, id: 'clip', type: 'place', name, yaw })
    const ref = offset(focus, yaw, 0, 5 * sign)
    view.render()
    for (const { buildings: b, detail } of world.blocks.values()) {
      if (!b || !detail.close) continue
      for (const node of b.children) {
        if (!node.geometry?.attributes.tile) continue
        const { tile, position, uv } = node.geometry.attributes
        const pos = (i) => ({ x: position.getX(i), z: position.getZ(i) })
        for (let i = 0; i < position.count - 3; i += 1) {
          if (uv.getY(i + 1) !== uv.getY(i) || position.getY(i) === position.getY(i + 2)) continue
          const a = pos(i),
            b = pos(i + 1)
          if (Math.min(distance(a, ref), distance(b, ref)) > 18) continue
          const len = distance(a, b)
          if (len < 3) continue
          const y = position.getY(i),
            top = position.getY(i + 3)
          log(
            name,
            tile.getX(i),
            coords(a),
            coords(b),
            'width',
            +len.toFixed(2),
            'bottom,top',
            +y.toFixed(2),
            +top.toFixed(2),
            'terrain',
            +city.ground(a).toFixed(2),
            +city.ground(b).toFixed(2),
            'uv',
            uv.getX(i).toFixed(2),
            uv.getX(i + 1).toFixed(2),
          )
          i += 3
        }
      }
    }
  }
  log('GL', view.gl.getContext().getError())
}
