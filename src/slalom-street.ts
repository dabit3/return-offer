import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import { offset } from './math'
import { label, ModelBatch, Scenery } from './scenery'
import type { slalomCourse } from './scooter-slalom'

export const slalomStreet: Site = { name: 'Valencia Slalom', x: 2518, z: 130, range: 105, models: [] }

export function buildSlalomStreet(root: T.Group, assets: Assets, city: City, collision: Collision,
  { start, gates, obstacles }: ReturnType<typeof slalomCourse>) {
  const furniture = new Scenery(), paint = new Scenery(), models = new ModelBatch()
  const mint = '#58ffc1', violet = '#17283c'
  const guests: Actor[] = []
  for (const [i, gate] of [start, ...gates].entries()) {
    const end = i === gates.length
    const y = city.ground(gate)
    for (const side of [-1, 1]) {
      const p = offset(gate, gate.yaw, 0, side * (i === 0 || end ? 0.73 : 0.53))
      const base = city.ground(p)
      furniture.cylinder([p.x, base + 0.21, p.z], 0.062, 0.42, violet)
      paint.cylinder([p.x, base + 0.36, p.z], 0.068, 0.071, mint)
    }
    for (const side of [-1, 1]) {
      const p = offset(gate, gate.yaw, side * 0.13)
      paint.box([p.x, y + 0.045, p.z], [i === 0 || end ? 1.46 : 1.05, 0.012, 0.079], mint, -gate.yaw)
    }
    if (i !== 0 && !end) continue
    const board = label(end ? 1.3 : 1.88, 0.39, 384, (c, w, h) => {
      c.fillStyle = violet
      c.fillRect(0, 0, w, h)
      c.fillStyle = mint
      c.fillRect(0, h - 5, w, 5)
      c.font = 'bold 29px sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(end ? 'FINISH' : 'E-SCOOTER SLALOM', w / 2, h / 2, w - 22)
    })
    // Place the start board just beyond the interaction zone to face arriving runners.
    const p = offset(gate, gate.yaw, i === 0 ? 2.2 : 0.3)
    for (const side of [-1, 1]) {
      const leg = offset(p, gate.yaw, 0, side * (end ? 0.64 : 0.9))
      furniture.cylinder([leg.x, y + 1.3, leg.z], 0.04, 2.6, violet)
    }
    board.position.set(p.x, y + 2.45, p.z)
    board.rotation.y = -gate.yaw
    root.add(board)
  }
  for (const obstacle of obstacles) {
    const { yaw, kind, x, z } = obstacle
    const y = city.ground(obstacle)
    if (kind === 'scooter') {
      models.add('scooter', [x, y, z], 1, -yaw)
      collision.objects.add({ x, z, yaw, radius: 0.25, halfLength: 0.65, height: 1.15 })
    } else if (kind === 'board') {
      models.add('chalk', [x, y, z], 1, -yaw)
      collision.objects.add({ x, z, yaw, radius: 0.34, halfLength: 0.34, height: 1 })
    } else {
      const sign = offset(obstacle, yaw, 2)
      furniture.box([sign.x, city.ground(sign) + 0.53, sign.z], [0.66, 1.06, 0.36], '#266447', -yaw)
      const face = label(0.61, 0.7, 256, (c, w, h) => {
        c.fillStyle = '#163c2d'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#c5ffab'
        c.font = 'bold 44px sans-serif'
        c.textAlign = 'center'
        c.fillText('MATCHA', w / 2, h * 0.39)
        c.font = 'bold 32px monospace'
        c.fillText('QUEUE', w / 2, h * 0.65)
      })
      const front = offset(sign, yaw, -0.188)
      face.position.set(front.x, city.ground(sign) + 0.63, front.z)
      face.rotation.y = -yaw
      root.add(face)
      collision.objects.add({ ...sign, yaw, radius: 0.34, halfLength: 0.2, height: 1.06 })
      for (const [i, name] of (['mei', 'carmen', 'lou'] as const).entries()) {
        const p = offset(obstacle, yaw, 0.7 - i * 0.92)
        const guest = new Actor(assets, name)
        guest.place(city, p, yaw)
        if (i === 1) guest.text(assets)
        else guest.pose('idle', 0, 0.96, i * 0.35)
        guests.push(guest)
        collision.objects.add({ ...p, yaw, radius: 0.25, halfLength: 0.25, height: 1.7 })
        root.add(guest.root)
      }
    }
  }
  root.add(furniture.build(), paint.build(new T.MeshBasicMaterial({ toneMapped: false }), false), models.build(assets))
  let last = 0
  return (time: number) => {
    const dt = Math.min(time - last, 0.08)
    last = time
    for (const guest of guests) guest.animate(dt)
  }
}
