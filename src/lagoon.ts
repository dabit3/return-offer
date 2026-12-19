import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { Grove } from './groves'
import { randomSource } from './math'
import { paintedSurface } from './scenery'

function ripples() {
  const material = paintedSurface(256, 512, (ctx, w) => {
    for (let i = 0; i < 6; i++) {
      ctx.beginPath()
      ctx.ellipse(w / 2, 118 + i * 34, 38 + i * 15, 85 + i * 22, 0, 0.1, Math.PI - 0.1)
      ctx.lineWidth = 6 - i * 0.7
      ctx.strokeStyle = 'rgba(245,249,211,' + (0.66 - i * 0.09) + ')'
      ctx.stroke()
    }
  })
  return new T.MeshBasicMaterial({ map: material.map, transparent: true, depthWrite: false, opacity: 0.43 })
}

export function lagoon(group: T.Group, assets: Assets, city: City, leaves: T.Material) {
  const rng = randomSource(1915)
  const shore = new Grove()
  const level = city.waterLevel({ x: 218, z: -4777 })
  for (let i = 0; i < 30000; i++) {
    const x = 118 + rng() * 150
    const z = -4907 + rng() * 259
    const y = city.height(x, z)
    if (y < level - 0.05 || y > level + 0.42 || !city.waterLevel({ x, z })) continue
    const clump = Math.sin(0.33 * z + x * 0.7) * 0.21
    const size = 0.32 + rng() * 0.48 + clump
    shore.add(x, y - 0.075, z, size, rng() < 0.67 ? 7 : 8, rng() * Math.PI, 0.92, 2)
  }
  group.add(shore.build(assets, leaves, true))

  const wake = ripples()
  const water = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const swimmers = [
    [216, -4774, 19.1, 8.6, 0], [216, -4774, 19.4, 9.3, 0.26],
    [231, -4734, 14.2, 6.3, -0.5], [231, -4734, 14, 6.1, -0.37],
    [210, -4822, 14.8, 16.1, 0.5], [210, -4822, 13, 17.2, 0.78],
    [224, -4788, 15, 6.9, 2], [224, -4788, 14, 6.9, 2.17],
  ].map(([x, z, a, b, phase], i) => {
    const length = i < 2 ? 1.48 : 0.59
    const bird = assets.object(i < 2 ? 'mute-swan' : 'mallard', length)
    const trail = new T.Mesh(water, wake)
    trail.scale.set(length * 1.5, 1, length * 2.6)
    trail.position.set(0, length * 0.129, length * 0.77)
    bird.add(trail)
    bird.position.y = level - length * 0.126
    group.add(bird)
    return (time: number) => {
      const t = time * (i < 2 ? 0.047 : 0.067) + phase
      bird.position.x = x + a * Math.cos(t)
      bird.position.z = z + b * Math.sin(t)
      bird.rotation.y = Math.atan2(a * Math.sin(t), -b * Math.cos(t))
      bird.children[0].rotation.x = 0.042 * Math.sin(time * 2.6 + i)
      trail.scale.x = length * (1.53 + Math.sin(time * 3 + phase) * 0.11)
    }
  })
  return (time: number) => { for (const swim of swimmers) swim(time) }
}
