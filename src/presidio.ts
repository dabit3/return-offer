import * as T from 'three'
import type { Assets } from './assets'
import { marineSpeedSigns, roadPose, type City } from './city'
import { marineRail } from './collision'
import { offset, randomSource } from './math'
import { Grove } from './groves'
import { Scenery, ModelBatch, label, placeBatch } from './scenery'

export function presidio(city: City, assets: Assets, leaves: T.Material) {
  const group = new T.Group()
  const wood = new Scenery()
  const grove = new Grove()
  const sedges = new ModelBatch()
  const road = city.streets.get('19507000')!
  const rng = randomSource(3374)
  type Prop = 'rock' | 'bench' | 'bush' | 'lamp'
  const objects: Record<Prop, T.Matrix4[]> = { rock: [], bench: [], bush: [], lamp: [] }
  const t = new T.Object3D()
  function put(model: Prop, x: number, y: number, z: number, yaw: number, size: number, lean = 0) {
    t.position.set(x, y, z)
    t.scale.setScalar(size)
    t.rotation.set(lean, yaw, 0, 'YXZ')
    t.updateMatrix()
    objects[model].push(t.matrix.clone())
  }

  // Leave the turnaround open where Marine Drive reaches the fort's apron.
  for (let s = 12; s < road.length - 71; s += 2.8) {
    const p = roadPose(road, s, marineRail)
    const q = roadPose(road, s + 2.8, marineRail)
    const y = 3.2
    wood.beam([p.x, y - 0.41, p.z], [q.x, y - 0.41, q.z], 0.59, 0x8d877a, 1.17)
    wood.box([p.x, y + 0.52, p.z], [0.19, 1.04, 0.195], 0x5b5142, -p.yaw)
    for (const level of [0.48, 0.97]) {
      wood.beam([p.x, y + level, p.z], [q.x, y + level, q.z], 0.105, 0x776653, 0.126)
    }
    if (s < 44) continue
    for (let j = 0; j < 4; j++) {
      const gravel = roadPose(road, s + rng() * 3, 10 + rng() * 7.5)
      const size = 1.3 + rng() * 2.3
      put('rock', gravel.x, city.ground(gravel) - size * 0.27, gravel.z, rng() * 6.28, size, rng() * 0.4 - 0.2)
    }
  }
  for (let s = 6; s < road.length - 71; s += 3.5) {
    const p = roadPose(road, s, -5.68)
    const q = roadPose(road, s + 3.5, -5.68)
    const y = city.ground(p)
    wood.box([p.x, y + 0.39, p.z], [0.16, 0.81, 0.16], 0x76604a, -p.yaw)
    for (const level of [0.37, 0.68]) {
      wood.beam([p.x, y + level, p.z], [q.x, city.ground(q) + level, q.z], 0.085, 0x876d51, 0.125)
    }
    if (s > 265 && rng() < 0.36) continue
    const b = roadPose(road, s + rng() * 4, -7.5 - 6 * rng())
    if (s < 240 && rng() < 0.38) put('bush', b.x, city.ground(b) - 0.04, b.z, 6.28 * rng(), 0.9 + rng() * 1.9)
    for (let j = 0; j < 24; j++) {
      const grass = roadPose(road, s + rng() * 4.1, -5.63 - Math.pow(rng(), 1.45) * 18)
      const type = rng() > 0.59 ? 8 : rng() > 0.34 ? 7 : 6
      const extent = type === 6 ? 0.62 + rng() * 1.16 : 0.25 + rng() * 0.73
      if (j < 2) {
        sedges.add('sedge', [grass.x, city.ground(grass) - 0.065, grass.z], 0.24 + 0.39 * extent, s * 2.1)
      }
      grove.add(grass.x, city.ground(grass) - 0.075, grass.z, extent, type, rng() * 6.3, 0.78 + rng() * 0.3, 2)
    }
  }
  for (let s = 21; s < road.length - 82; s += 37) {
    const p = roadPose(road, s, -4.96)
    put('lamp', p.x, city.ground(p), p.z, -p.yaw, 4.8)
    const bench = roadPose(road, s + 12, 6.75)
    put('bench', bench.x, city.ground(bench), bench.z, Math.PI / 2 - p.yaw, 1.36)
  }
  for (const s of [33, 84, 124, 188, 206, 236, 298]) {
    const p = roadPose(road, s, -9.4 - rng() * 2)
    const size = 9.2 + rng() * 5
    grove.tree(city, { ...p, kind: 0, height: size }, true)
  }
  const sign = label(2.35, 1.18, 768, (c, w, h) => {
    c.fillStyle = '#3f3827'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = c.fillStyle = '#faf2da'
    c.lineWidth = 6
    c.strokeRect(10, 10, w - 20, h - 20)
    c.font = '600 54px Inter'
    c.fillText('PRESIDIO', 51, 90)
    c.fillRect(52, 122, w - 110, 4)
    c.font = '500 59px Inter'
    c.fillText('Fort Point', 52, 218)
    c.fillText('Golden Gate', 52, 303)
    c.font = 'bold 94px sans-serif'
    c.fillText('↑', w - 142, 222)
    c.fillText('↑', w - 142, 309)
  })
  const post = roadPose(road, 64, -5.04)
  sign.position.set(post.x, city.ground(post) + 2.36, post.z)
  sign.rotation.y = -post.yaw - 0.12
  group.add(sign)
  for (const side of [-1, 1]) {
    const p = offset(post, post.yaw + 0.12, 0.084, side * 0.76)
    wood.box([p.x, city.ground(p) + 1.45, p.z], [0.105, 2.9, 0.105], 0x594634, -post.yaw)
  }
  for (const p of marineSpeedSigns(road)) {
    const ground = city.ground(p)
    const faceHeight = .72
    wood.cylinder([p.x, ground + 1.18, p.z], 0.045, 2.38, 0x69665e)
    const speed = label(0.56, faceHeight, 224, (c, w, h) => {
      c.fillStyle = '#eeeee7'
      c.fillRect(0, 0, w, h)
      c.strokeStyle = c.fillStyle = '#242821'
      c.strokeRect(6, 6, w - 12, h - 12)
      c.font = 'bold 42px sans-serif'
      c.textAlign = 'center'
      c.fillText('SPEED', w / 2, 63)
      c.fillText('LIMIT', w / 2, 110)
      c.font = 'bold 146px sans-serif'
      c.fillText('15', w / 2, 254)
    })
    const face = offset(p, p.yaw, -0.061)
    speed.position.set(face.x, ground + p.height - faceHeight / 2, face.z)
    speed.rotation.y = -p.yaw + 0.09
    group.add(speed)
  }

  for (const type of ['rock', 'lamp', 'bench', 'bush'] as const) {
    placeBatch(group, assets.object(type, 1, type === 'lamp'), objects[type], type !== 'rock')
  }

  group.add(wood.build(), grove.build(assets, leaves, true), sedges.build(assets))
  return group
}
