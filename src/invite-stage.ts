import * as T from 'three'
import { frameShot } from './assignment'
import type { Assets } from './assets'
import type { City } from './city'
import { cartX, type InviteLaunch, lanes, tray } from './invite-launch'
import { mix, offset } from './math'
import { label, Scenery } from './scenery'
import { parkPoint, parkYaw } from './south-park'

const origin = parkPoint(-8.4, .2)
const gold = 0xffbf36, mint = 0x20ff81, navy = 0x122033
const height = 1.15
const flat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })

function runway() {
  const deck = new Scenery()
  deck.box([0, -.32, -4.45], [10.8, .62, 11.4], 0x172739)
  for (const side of [-1, 1]) {
    deck.box([side * 5.3, .02, -4.45], [.08, .07, 11.4], gold)
    for (let i = 0; i < 6; i++) deck.box([side * (4.98 - i * .23), .02, .91], [.11, .04, .44], gold, .45)
  }
  for (const { range } of lanes) {
    deck.box([0, 0, -range], [10.4, .02, 2.18], 0x294357)
    for (const side of [-1, 1]) deck.box([0, .018, -range + side * 1.07], [10.4, .01, .027], 0x94b4c5)
    for (let i = -8; i <= 8; i++) deck.box([i * .58, .018, -range], [.27, .012, .052], 0x89a2b4)
  }
  deck.cylinder([0, .19, 0], .9, .4, navy)
  deck.cylinder([0, .4, 0], .84, .05, gold)
  const mesh = deck.buildMerged()
  mesh.receiveShadow = true
  return mesh
}

function envelope() {
  const mail = new Scenery()
  mail.box([0, 0, 0], [.84, .15, .57], 0xfff8df)
  mail.box([0, .09, 0], [.88, .05, .6], gold)
  for (const side of [-1, 1]) mail.beam([side * .426, .118, -.28], [0, .118, .07], .04, navy, .012)
  mail.cylinder([0, .13, .07], .072, .02, 0xe54535)
  return mail.buildMerged([], flat)
}

function serverCart(assets: Assets, index: number, mail: T.Mesh) {
  const root = new T.Group()
  const body = assets.object('cart', 1.24)
  const { width, depth } = tray
  const rim = new T.Mesh(new T.BoxGeometry(width, .22, depth), new T.MeshBasicMaterial({ toneMapped: false }))
  rim.position.y = height - .13
  const slot = label(width - .22, depth - .22, 256, (ctx, w, h) => {
    ctx.fillStyle = '#101f2d'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 136px sans-serif'
    ctx.fillText('0' + (index + 1), w / 2, h / 2)
  })
  slot.material.emissiveMap = slot.material.map
  slot.rotation.x = -Math.PI / 2
  slot.position.y = height
  const load = mail.clone()
  load.position.y = height + .12
  load.rotation.y = .13
  const arrow = new Scenery()
  for (const side of [-1, 1]) arrow.beam([1.03, height, side * .28], [1.31, height, 0], .1, mint)
  const pointer = arrow.buildMerged([], flat)
  root.position.z = -lanes[index].range
  root.add(body, rim, slot, load, pointer)
  return { root, update(run: InviteLaunch) {
    const active = run.landed === index
    const lane = lanes[index]
    root.position.x = cartX(lane, run.time)
    pointer.visible = active
    pointer.scale.x = lane.swing * Math.cos(lane.speed * run.time) > 0 ? 1 : -1
    load.visible = index < run.landed
    slot.visible = !load.visible
    slot.material.emissive.set(active ? mint : 0x879bae)
    rim.material.color.set(active ? mint : load.visible ? 0x30475b : 0x697a90)
  } }
}

function launcher() {
  const rig = new Scenery()
  rig.cylinder([0, .49, 0], .78, .14, 0x566c7c)
  rig.box([0, .72, 0], [1.12, .34, 1.39], navy)
  for (const side of [-1, 1]) {
    const x = .57 * side
    rig.box([x, .89, 0], [.17, .22, 1.58], 0xf2ede1)
    rig.cylinder([x, 1.08, -.63], .119, .42, gold)
    rig.cylinder([x, 1.3, -.63], .098, .055, navy)
  }
  return rig.buildMerged()
}

function dent() {
  const mark = new Scenery()
  mark.cylinder([0, .03, 0], .39, .01, 0x09101a)
  mark.cylinder([0, .04, 0], .32, .01, 0x88533f)
  mark.cylinder([0, .05, 0], .26, .01, 0x141720)
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    mark.box([.4 * Math.sin(a), .06, .4 * Math.cos(a)], [.04, .01, .24 + .12 * Math.sin(i)], 0xff995c, a)
  }
  return mark.buildMerged([], flat)
}

export class InviteStage {
  readonly root = new T.Group()
  private head = launcher()
  private mail = envelope()
  private mark = dent()
  private ring = new T.Mesh(new T.RingGeometry(.34, .42, 40), new T.MeshBasicMaterial({ color: gold, toneMapped: false }))
  private dots = new T.InstancedMesh(new T.SphereGeometry(.066, 8, 6), this.ring.material, 18)
  private matrix = new T.Matrix4()
  private tickets = Array.from({ length: 10 }, () => this.mail.clone())
  private carts: ReturnType<typeof serverCart>[]

  constructor(assets: Assets, city: City) {
    this.root.position.set(origin.x, city.ground(origin) + .54, origin.z)
    this.root.rotation.y = -parkYaw
    this.carts = lanes.map((_, i) => serverCart(assets, i, this.mail))
    this.ring.rotation.x = -Math.PI / 2
    this.dots.frustumCulled = false
    this.root.add(runway(), this.head, this.mail, this.mark, this.ring, this.dots,
      ...this.tickets, ...this.carts.map(cart => cart.root))
  }

  camera(cam: T.PerspectiveCamera) {
    const fov = 2 * Math.atan(Math.max(.37, .47 / cam.aspect)) * 180 / Math.PI
    const y = this.root.position.y
    return frameShot(cam, offset(origin, parkYaw, -6), y + 11.8, offset(origin, parkYaw, 3.7), y + 1, fov)
  }

  update(run: InviteLaunch) {
    this.root.visible = true
    for (const cart of this.carts) cart.update(run)
    const { aim: { x, range }, flight, dent } = run
    this.head.rotation.y = -Math.atan2(x, range)
    this.ring.position.set(x, height + .04, -range)
    this.ring.visible = this.dots.visible = this.mail.visible = !run.complete && !run.failed
    const draw = .055 * range / Math.hypot(x, range)
    const arc = (t: number) => {
      const u = mix(-draw, 1, t)
      const y = mix(height + .3, this.ring.position.y, t) + 4 * t * (1 - t) * (.54 + range * .16)
      return this.matrix.makeTranslation(x * u, y, -range * u)
    }
    this.dots.count = Math.ceil(Math.hypot(x, range) * 1.65)
    for (let i = 0; i < this.dots.count; i++) this.dots.setMatrixAt(i, arc((i + 1) / (this.dots.count + 1)))
    this.dots.instanceMatrix.needsUpdate = true
    this.mail.position.setFromMatrixPosition(arc(flight ?? 0))
    this.mail.rotation.y = this.head.rotation.y + (flight ?? 0) * Math.PI * 2
    this.mark.visible = !!dent
    if (dent) this.mark.position.set(dent.x, 0, -dent.range)
    const spill = dent?.result === 'overload' && run.time - dent.time < .86
    this.tickets.forEach((ticket, i) => {
      ticket.visible = !!spill
      if (!spill) return
      const t = Math.min(1, (run.time - dent.time) / (.6 + .025 * i))
      const next = this.carts[run.landed].root.position
      ticket.position.set(mix(dent.x, next.x, t) + Math.sin(i * 4) * t,
        height + 6 * t * (1 - t), mix(-dent.range, next.z, t) + .6 * Math.cos(i) * t)
      ticket.rotation.set(t * i, t * 8, i)
      ticket.scale.setScalar(.48 * (1 - t * t))
    })
  }
}
