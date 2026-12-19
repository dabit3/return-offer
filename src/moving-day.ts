import * as T from 'three'
import { contact } from './actors'
import type { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import { bearing, clamp, offset, randomSource } from './math'
import { label, ModelBatch, Scenery } from './scenery'

export const finishLine = 205
export const rows = [30, 63, 97, 132, 167]
const truckCenter = finishLine + 7.8
const deck = 0.952
const rampTop = 3.29
const rampBottom = truckCenter - finishLine
const cargo = { copier: 1.25, packing: 0.72, dispenser: 1.44 }
type Cargo = keyof typeof cargo

interface Obstruction {
  prop: T.Group
  type: Cargo
  at: number
  side: number
  angle: number
  hit?: number
}

function swivelChair(assets: Assets, name: string, color: string) {
  const chair = new T.Group()
  const mesh = assets.object('chair', 1.1, true)
  mesh.rotation.y = Math.PI / 2
  const sticker = label(0.36, 0.13, 384, (c, w, h) => {
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#131d24'
    c.textAlign = 'center'
    c.font = '500 28px "IBM Plex Mono"'
    c.fillText('PROPERTY OF', w / 2, 38)
    c.font = 'italic 800 76px "Barlow Condensed"'
    c.fillText(name, w / 2, h - 20, w - 32)
  })
  sticker.position.set(0, 0.914, 0.322)
  sticker.rotation.x = 0.32
  chair.add(mesh, sticker, contact(1.1, 1.18, 0.72))
  return chair
}

function movingTruck(assets: Assets) {
  const truck = new T.Group()
  const van = assets.object('hauler', 7.68)
  van.rotation.y = -Math.PI / 2
  const ramp = new Scenery()
  ramp.beam([0, deck - 0.03, rampTop], [0, -0.03, rampBottom], 2.6, '#83888b', 0.08)
  for (const side of [-1, 1]) {
    const x = side * 1.24
    ramp.beam([x, deck + 0.05, rampTop], [x, 0.05, rampBottom], 0.12, '#ffb600', 0.1)
  }
  for (let i = 1; i < 20; i++) {
    ramp.box([0, deck * (1 - i / 20) + 0.014, rampTop + (rampBottom - rampTop) * i / 20],
      [2.38, 0.017, 0.042], '#d8d2b9')
  }
  const banner = label(2.42, 0.32, 768, (c, w, h) => {
    c.fillStyle = '#ffbb2a'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#141e31'
    c.font = 'italic 800 82px "Barlow Condensed"'
    c.textAlign = 'center'
    c.fillText('CLOUD MIGRATION', w / 2, h - 21)
  })
  banner.position.set(0, 2.9, 3.5)
  truck.add(van, banner, ramp.build(), contact(4.8, 10.4, 0.88))
  return truck
}

function paperwork() {
  const sheet = label(0.22, 0.28, 128, (c, w, h) => {
    c.fillStyle = '#fff9ed'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#b12616'
    c.font = '700 17px Inter'
    c.fillText('CONFIDENTIAL', 8, 25, w - 16)
    c.fillStyle = '#4a4c51'
    for (let i = 0; i < 13; i++) c.fillRect(10, 39 + 8 * i, i % 4 === 3 ? 62 : w - 20, 3)
  })
  sheet.material.side = T.DoubleSide
  return new T.InstancedMesh(sheet.geometry, sheet.material, 42)
}

export class MovingDay {
  readonly root = new T.Group()
  readonly street: string
  readonly start: { x: number, z: number, yaw: number }
  readonly seats: T.Group[]
  readonly truck: T.Group
  private city: City
  private clutter: Obstruction[] = []
  private pages = paperwork()
  private page = new T.Object3D()
  private impact?: Obstruction

  constructor(city: City, assets: Assets) {
    this.city = city
    // The surveyed segment of Carolina St runs uphill, opposite the race.
    const street = city.streets.get('3712000')!
    this.street = street.id
    const yaw = bearing(street.points.at(-1)!, street.points[0])
    this.start = { ...street.sample(street.length - 17), yaw }
    this.seats = [swivelChair(assets, 'INTERN', '#ffba32'), swivelChair(assets, 'MANAGER', '#bff3eb')]
    this.truck = movingTruck(assets)
    const center = this.point(truckCenter)
    this.truck.position.set(center.x, city.ground(center), center.z)
    this.truck.rotation.set(this.pitch(truckCenter, 0, 3.6), -yaw, 0, 'YXZ')
    this.root.add(...this.seats, this.truck, this.pages)
    this.pages.frustumCulled = false
    const cones = new ModelBatch()
    for (const side of [-1, 1]) {
      for (let at = -3; at < finishLine; at += 8) {
        const p = this.point(at, side * 5.18)
        cones.add('cone', [p.x, city.ground(p), p.z], 0.63, -yaw, 1, this.pitch(at, side * 5.18))
      }
    }
    this.root.add(cones.build(assets))
    const random = randomSource(277)
    for (const [i, at] of rows.entries()) {
      const sign = i % 2 ? 1 : -1
      const types: Cargo[] = ['packing', i % 2 ? 'dispenser' : 'copier', 'packing', 'dispenser', 'packing']
      for (const [j, type] of types.entries()) {
        const prop = assets.object(type, cargo[type], true)
        prop.add(contact(1.17, 1.05, 0.74))
        const angle = -Math.PI / 2 + (random() - 0.5) * 0.91
        const side = [0.48, 1.59, 2.51, 3.37, 4.26][j]
        this.clutter.push({ type, prop, at: at + random() * 0.62, side: sign * side, angle })
        this.root.add(prop)
      }
    }
  }

  point(at: number, side = 0) {
    return offset(this.start, this.start.yaw, at, side)
  }

  pitch(at: number, side: number, span = 0.53) {
    const rise = this.city.ground(this.point(at + span, side)) - this.city.ground(this.point(at - span, side))
    return Math.atan2(rise, span * 2)
  }

  reset() {
    this.impact = undefined
    this.pages.visible = false
    for (const item of this.clutter) {
      item.hit = undefined
      const p = this.point(item.at, item.side)
      item.prop.position.set(p.x, this.city.ground(p), p.z)
      item.prop.rotation.set(this.pitch(item.at, item.side), -this.start.yaw, 0, 'YXZ')
      item.prop.rotateY(item.angle)
    }
  }

  seat(actor: Actor, seat: T.Group, at: number, side: number, turn: number, lean = 0) {
    const p = this.point(at, side)
    const slope = this.pitch(at, side)
    seat.position.set(p.x, this.city.ground(p) + 0.01, p.z)
    seat.rotation.set(slope, -this.start.yaw, 0, 'YXZ')
    if (at >= finishLine && Math.abs(side) <= 1.31) {
      // Keep the casters on the local floor of the truck as the street drops away.
      const back = truckCenter - at
      const grade = clamp((rampBottom - back) / (rampBottom - rampTop), 0, 1)
      seat.position.set(side, deck * grade + 0.01, back).applyQuaternion(this.truck.quaternion).add(this.truck.position)
      seat.quaternion.copy(this.truck.quaternion)
      if (back > rampTop) seat.rotateX(Math.atan2(deck, rampBottom - rampTop))
    }
    seat.rotateY(-turn)
    actor.terrain = undefined
    actor.position.copy(seat.position)
    actor.root.rotation.copy(seat.rotation)
    actor.yaw = -seat.rotation.y
    actor.root.rotation.z -= lean
  }

  collide(from: number, to: number, side: number, time: number) {
    for (const item of this.clutter) {
      if (item.hit !== undefined || item.at < from + 0.56 || item.at >= to + 0.56) continue
      if (Math.abs(item.side - side) > 0.79) continue
      this.impact = item
      let struck = item.type
      for (const other of this.clutter) {
        if (Math.abs(item.at - other.at) >= 1 || Math.abs(item.side - other.side) >= 1.1) continue
        other.hit = time
        if (other.type === 'copier') struck = 'copier'
      }
      return struck
    }
  }

  scatter(time: number) {
    if (!this.impact) return
    for (const item of this.clutter) {
      if (item.hit === undefined) continue
      const t = time - item.hit
      if (t > 1.45) continue
      const direction = Math.sign(item.side)
      const travel = Math.min(1, t)
      const p = this.point(item.at + 6.5 * travel, item.side + direction * 2.5 * travel)
      item.prop.position.set(p.x, this.city.ground(p) + 4 * travel * (1 - travel) + 0.36 * travel, p.z)
      item.prop.rotation.set(1.47 * travel, item.angle + 4 * travel, direction * travel)
    }
    const t = time - this.impact.hit!
    this.pages.visible = t < 2.6
    if (!this.pages.visible) return
    const center = this.point(this.impact.at, this.impact.side)
    const y = this.city.ground(center)
    for (let i = 0; i < this.pages.count; i++) {
      const p = offset(center, this.start.yaw, t * (i % 8 + 2.9), Math.sin(i * 5) * (0.3 + 4 * t))
      this.page.position.set(p.x, Math.max(this.city.ground(p), y + 0.95 + t * (3 + i % 5 - t * 4.8)), p.z)
      this.page.rotation.set(i + 11 * t, i * 4 + 5 * t, 7 * t)
      this.page.updateMatrix()
      this.pages.setMatrixAt(i, this.page.matrix)
    }
    this.pages.instanceMatrix.needsUpdate = true
  }
}
