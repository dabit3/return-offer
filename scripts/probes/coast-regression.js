export default async function run({ game, assets, city, collision, career, log }) {
  const island = career.places.find((place) => place.id === 'obscura')
  await game.travel(island)
  const visual = assets.models.sealrocks.scene
  let above = 0,
    free = 0,
    nearest = Infinity,
    deepest = 0
  const T = await import('three')
  const point = new T.Vector3()
  visual.updateMatrixWorld(true)
  visual.traverse((node) => {
    if (!node.geometry) return
    const position = node.geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld)
      point.x -= 5800
      point.z -= 2100
      if (point.y < 0.0) continue
      above++
      const ground = city.ground(point)
      if (!collision.blocked(point)) free++
      nearest = Math.min(nearest, Math.abs(ground - 0.24))
      deepest = Math.min(ground, deepest)
    }
  })
  log('island test', { above, free, nearest, deepest })
  if (!above || free) throw Error('dry ground inside mesh')
}
