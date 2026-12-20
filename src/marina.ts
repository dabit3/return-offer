import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { distance, randomSource, smoothstep } from './math'
import type { Point } from './math'
import { label, placeBatch, Scenery } from './scenery'
import { seaLionRaft } from './pier-sea-lions'
import { wharf } from './wharf'

export const boardwalk = { x: 3443, z: -5423 }

function headMotion(mesh: T.Mesh) {
  const geometry = mesh.geometry.clone()
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const position = geometry.attributes.position
  const lift = new Float32Array(position.count * 3)
  const height = max.y - min.y
  for (let i = 0; i < position.count; i++) {
    const head = smoothstep(.47, .9, (position.getY(i) - min.y) / height)
    lift[i * 3] = .065 * height * head
    lift[i * 3 + 1] = .21 * height * head
  }
  geometry.morphAttributes.position = [new T.Float32BufferAttribute(lift, 3)]
  geometry.morphTargetsRelative = true
  return geometry
}

function pontoon() {
  const deck = new Scenery()
  const wood = ['#968073', '#998777', '#826d60', '#9e8c76']
  deck.box([0, 0.06, 0], [4.8, 0.34, 3.2], '#332d2b')
  for (let i = 0; i < 20; i++) {
    deck.box([0, 0.3, -1.52 + i * 0.16], [4.84, 0.14, 0.155], wood[(i * i + 2 * i + Math.floor(i / 3)) % 4])
  }
  for (const end of [-1, 1]) {
    deck.box([0, 0.215, 1.62 * end], [4.89, 0.25, 0.085], '#745b43')
    for (const x of [-1.5, 0, 1.5]) deck.box([x, .098, 1.68 * end], [.34, .21, .16], '#393b3d')
    for (const side of [-1, 1]) {
      deck.cylinder([2.26 * side, 0.41, end * 1.44], 0.08, 0.15, '#575656')
      deck.box([2.26 * side, 0.48, end * 1.44], [0.23, 0.039, 0.08], '#948982')
    }
  }
  return deck.build()
}

function pierSign() {
  return label(2.85, 1.45, 1024, (c, w, h) => {
    c.fillStyle = '#153c55'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#fde6bc'
    c.lineWidth = 7
    c.strokeRect(15, 15, w - 30, h - 30)
    c.fillStyle = '#fff6dc'
    c.font = 'italic 800 200px "Barlow Condensed"'
    c.fillText('PIER', 61, 197)
    c.fillStyle = '#f6b451'
    c.font = 'italic 800 255px "Barlow Condensed"'
    c.fillText('39', 445, 212)
    c.beginPath()
    c.arc(845, 132, 85, 0, Math.PI * 2)
    c.stroke()
    c.font = '700 90px "Barlow Condensed"'
    c.fillText('K', 818, 163)
    c.fillStyle = '#fff6dc'
    c.font = '700 82px "Barlow Condensed"'
    c.fillText('SEA LION VIEWING AREA', 65, 325)
    c.font = '500 36px "IBM Plex Mono"'
    c.fillText('PLEASE DO NOT FEED OR PITCH THE SEA LIONS', 65, 436)
  })
}

// The K-Dock floats follow the water surface. The promenade follows the surveyed shore.
export class Marina {
  readonly root = new T.Group()
  readonly lion: T.Group
  readonly investor: T.Group
  private floats: T.Group[] = []
  private seals: T.Mesh[] = []
  private birds: T.Group[] = []
  private promenade: ReturnType<typeof wharf>

  constructor(assets: Assets, city: City, collision: Collision) {
    const random = randomSource(8034)
    const deck = pontoon()
    const rail = new Scenery()
    const { root } = this
    this.promenade = wharf(assets, city, collision)
    root.add(this.promenade.root)
    const sign = pierSign()
    const add = (x: number, z: number, yaw: number) => {
      const float = deck.clone()
      float.position.set(x, 0, z)
      float.rotation.y = yaw
      this.floats.push(float)
      root.add(float)
      return float
    }
    const animal = (float: T.Group, vest: boolean, size: number, x: number, z: number, yaw: number) => {
      const animal = assets.object(vest ? 'vc' : 'lion', size, true)
      animal.position.set(x, 0.37, z)
      animal.rotation.y = -Math.PI / 2 + yaw
      float.add(animal)
      return animal
    }
    this.lion = animal(add(3434, -5439.4, 0.04), false, 1.36, 0, 0, 0.28)
    this.investor = animal(add(3455, -5433.8, -0.07), true, 1.45, 0, 0, 0.18)
    let animated: T.BufferGeometry | undefined
    for (const [x, z] of [[3431, -5445], [3438, -5447], [seaLionRaft.x, seaLionRaft.z], [3463, -5439], [3468, -5434]]) {
      const float = add(x, z, random() * 0.24 - 0.12)
      for (const side of [-1, 1]) {
        const seal = animal(float, false, 0.78 + random() * 0.52, side * 1.03, random() - 0.5, random() * 6.28)
        seal.scale.y = side === 1 ? .61 : .93
        seal.scale.x = side === 1 ? 1.14 : 1
        seal.traverse(node => {
          if (!(node instanceof T.Mesh)) return
          node.geometry = animated ??= headMotion(node)
          node.updateMorphTargets()
          this.seals.push(node)
        })
      }
    }
    const dock = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const px = x + 2.25 * i
        const p = { x: px, z }
        const y = city.ground(p)
        rail.cylinder([px, y - 0.42, z], 0.102, 3.09, '#6c5344')
        rail.cylinder([px, y + 1.13, z], 0.116, 0.09, '#353e45')
        if (i === 0) continue
        const prev = city.ground({ x: px - 2.25, z })
        rail.beam([px, y + 1, z], [px - 2.25, prev + 1, z], 0.12, '#7c6350', 0.11)
        for (const level of [0.29, 0.53, 0.76]) {
          rail.tube([px, y + level, z], [px - 2.25, prev + level, z], 0.013, '#a8a7a3')
        }
        collision.objects.add({ x: px - 1.125, z, yaw: 0, radius: 1.13, halfLength: 0.12 })
      }
    }
    dock(3417, -5429.9, 9)
    dock(3435, -5424.8, 18)
    const sx = 3422, sz = -5426
    const base = city.ground({ x: sx, z: sz })
    sign.position.set(sx, base + 1.98, sz)
    root.add(sign)
    for (const side of [-1, 1]) {
      rail.box([sx + side, base + 1.29, sz - 0.12], [0.14, 2.58, 0.17], '#6e5042')
    }
    collision.objects.add({ x: sx, z: sz, radius: 1.4, halfLength: 0.17, yaw: 0 })
    for (const [i, x] of [3413, 3428, 3439, 3444, 3462, 3467, 3475].entries()) {
      const z = x < 3440 ? -5449 : -5442
      const color = i < 3 ? '#c64f37' : '#347c72'
      rail.cylinder([x, 1.16, z], 0.21, 5, '#58483f')
      rail.cylinder([x, 3.43, z], 0.217, 0.6, color)
      rail.cylinder([x, 3.78, z], 0.228, 0.15, '#e7dec4')
      for (const y of [0.66, 1.11, 2.65, 2.79]) rail.cylinder([x, y, z], 0.23, 0.08, '#4c4441')
    }
    for (const [x, z, color] of [[3420, -5446, '#c64f37'], [3453, -5443.6, '#347c72'], [3471, -5441.7, '#347c72']] as const) {
      rail.cylinder([x, -0.67, z], 0.58, 0.41, color)
      rail.cylinder([x, -0.42, z], 0.47, 0.12, '#e7dec4')
      rail.cylinder([x, -0.13, z], 0.17, 0.49, color)
      rail.cylinder([x, 0.15, z], 0.29, 0.1, '#524d46')
      rail.cylinder([x, 0.29, z], 0.12, 0.18, '#ffd396')
      rail.cylinder([x, 0.42, z], 0.19, 0.08, color)
    }
    root.add(rail.build())
    const trawlers: T.Matrix4[] = [], yachts: T.Matrix4[] = [], buoys: T.Matrix4[] = []
    const placement = new T.Object3D()
    const place = (batch: T.Matrix4[], x: number, y: number, z: number, size: number, yaw = 0) => {
      placement.position.set(x, y, z)
      placement.scale.setScalar(size)
      placement.rotation.y = yaw
      placement.updateMatrix()
      batch.push(placement.matrix.clone())
    }
    for (const [x, z, yaw] of [[3414, -5459, 0.8], [3465, -5468, -0.86], [3444, -5456, 0.28], [3401, -5474, 1.38]]) {
      place(trawlers, x, -0.79, z, 10 + 3.7 * random(), yaw)
    }
    for (let i = 0; i < 5; i++) {
      const size = 9.8 + random() * 4.2
      place(yachts, 3428 + 9.5 * i, -0.82, -5478 - random() * 5, size, Math.PI - 0.24 - random() * 0.46)
    }
    for (let i = 0; i < 4; i++) {
      place(buoys, 3413 + 14 * i, -0.22, -5453 + random() * 3, 1.46)
    }
    placeBatch(root, assets.object('trawler', 1), trawlers, true)
    placeBatch(root, assets.object('yacht', 1), yachts, true)
    placeBatch(root, assets.object('buoy', 1, true), buoys, true)
    for (let i = 0; i < 9; i++) {
      const gull = assets.object('gull', 1.14 + random() * 0.36)
      root.add(gull)
      this.birds.push(gull)
    }
  }

  update(p: Point, time: number) {
    this.root.visible = distance(p, boardwalk) < 940
    if (!this.root.visible) return
    this.promenade.root.visible = distance(p, boardwalk) < 265
    if (this.promenade.root.visible) this.promenade.update(time)
    for (const [i, group] of this.floats.entries()) {
      group.position.y = Math.sin(time * 1.15 + i * 1.7) * 0.08
      group.rotation.x = 0.026 * Math.cos(time * 1.39 + i)
      group.rotation.z = 0.032 * Math.sin(time + i)
    }
    if (distance(p, seaLionRaft) < 85) {
      for (const [i, seal] of this.seals.entries()) {
        const cycle = time * (1.5 + i * .09) + i * 1.67
        seal.morphTargetInfluences![0] = i % 2 === 0 ? .24 * Math.sin(cycle) - .18 : .49 * Math.sin(cycle) ** 3
      }
    }
    for (const [i, gull] of this.birds.entries()) {
      const theta = time * (0.29 + 0.03 * (i % 3)) + i * 2.7
      const radius = 14 + i * 2
      gull.position.set(3444 + Math.sin(theta) * radius, 4.1 + i * 1.1 + Math.sin(theta * 2.3), -5466 + Math.cos(theta) * radius)
      gull.rotation.set(0.24, theta, Math.sin(theta * 3) * 0.12, 'YXZ')
    }
  }
}
