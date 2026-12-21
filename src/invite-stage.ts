import * as T from 'three'
import { frameShot } from './assignment'
import type { Assets } from './assets'
import type { City } from './city'
import { cartX, type InviteLaunch, lanes, tray } from './invite-launch'
import { clamp, mix, offset } from './math'
import { label, Scenery } from './scenery'
import { parkPoint, parkYaw } from './south-park'

const origin = parkPoint(-8.4, .2)
const gold = 0xffbf36, mint = 0x20ff81, navy = 0x122033
const height = 1.15
const white = new T.Color(0xffffff)
const flat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })

function runway(assets: Assets) {
  const root = new T.Group()
  const top = new T.BoxGeometry(10.8, .3, 11.4)
  const uv = top.attributes.uv, { position } = top.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 4.4, (position.getZ(i) + position.getY(i)) / 3.2)
  const planks = new T.Mesh(top, new T.MeshStandardMaterial({ map: assets.textures.boardwalk, roughness: .86, color: 0xf2ddc2 }))
  planks.position.set(0, -.16, -4.45)
  planks.castShadow = planks.receiveShadow = true

  const deck = new Scenery()
  const timber = 0x6a4a31, cream = 0xf4e6c8, steel = 0x8d979b
  for (const side of [-1, 1]) {
    deck.box([side * 5.42, -.08, -4.45], [.2, .5, 11.64], timber)
    deck.box([0, -.08, -4.45 + side * 5.76], [11.04, .5, .2], timber)
    for (let i = 0; i < 5; i++) deck.box([side * 5.12, -.44, .9 - i * 2.68], [.3, .58, .3], timber)
  }
  for (const { range } of lanes) {
    // The carts run on rails, with sleepers let into the boards.
    for (let i = -10; i <= 10; i++) deck.box([i * .5, .002, -range], [.13, .022, 1.02], 0x4a3425)
    for (const side of [-1, 1]) {
      deck.box([0, .035, -range + side * .34], [10.3, .06, .055], steel)
      deck.box([0, .004, -range + side * 1.07], [10.3, .014, .05], cream)
      deck.box([side * 5.16, .13, -range], [.12, .26, .9], gold)
    }
  }
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    deck.beam([side * .42, .012, -1.35 - i * .24], [0, .012, -1.55 - i * .24], .07, cream, .014)
  }
  deck.cylinder([0, .1, 0], 1.02, .2, timber)
  deck.cylinder([0, .29, 0], .9, .2, 0x3d4c4a)
  deck.cylinder([0, .4, 0], .84, .05, gold)

  // Bunting hangs clear of the lanes, outside the cart buffers.
  const flags = [0xe85c4a, gold, 0x3aa9a0, cream]
  for (const side of [-1, 1]) {
    const x = side * 5.42
    for (let i = 0; i < 4; i++) {
      const z = 1.1 - i * 3.72
      deck.cylinder([x, .72, z], .045, 1.5, cream)
      deck.sphere([x, 1.5, z], [.085, .085, .085], gold)
      if (i === 3) continue
      const sag = (t: number) => 1.42 - 1.2 * t * (1 - t)
      for (let j = 0; j < 9; j++) {
        const t = j / 9, y = sag(t), next = (j + 1) / 9
        deck.beam([x, y, z - 3.72 * t], [x, sag(next), z - 3.72 * next], .025, cream, .025)
        if (!j) continue
        deck.box([x, y - .1, z - 3.72 * t], [.02, .2, .2], flags[(i + j) % 4], 0, Math.PI / 4)
      }
    }
    deck.box([side * 4.75, .18, .78], [.95, .4, .62], timber)
  }
  const mesh = deck.buildMerged()
  mesh.castShadow = mesh.receiveShadow = true
  root.add(planks, mesh)
  for (const side of [-1, 1]) for (const [i, name] of (['lavenders', 'bush'] as const).entries()) {
    const plant = assets.object(name, .58)
    plant.position.set(side * (4.52 + i * .46), .34, .78)
    plant.rotation.y = side * (1 + i)
    root.add(plant)
  }
  return root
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
    const { dent } = run
    const age = dent?.result === 'hit' && index === run.landed - 1 ? run.time - dent.time : Infinity
    const bounce = age < 1.2 ? Math.exp(-5.5 * age) * Math.cos(21 * age) : 0
    root.position.x = cartX(lane, run.time)
    root.position.y = Math.max(0, -bounce) * .12
    root.scale.set(1 + .08 * bounce, 1 - .16 * bounce, 1 + .08 * bounce)
    load.position.y = height + .12 + (age < 1.2 ? Math.abs(Math.sin(12 * age)) * Math.exp(-4.5 * age) * .7 : 0)
    pointer.visible = active && lane.swing !== 0
    pointer.scale.x = lane.swing * Math.cos(lane.speed * run.time) > 0 ? 1 : -1
    load.visible = index < run.landed
    slot.visible = !load.visible
    slot.material.emissive.set(active ? mint : 0x879bae)
    rim.material.color.set(active ? mint : load.visible ? 0x23a39a : 0x697a90)
    if (age < .3) rim.material.color.lerp(white, 1 - age / .3)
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

function outline() {
  const frame = new Scenery()
  const { width, depth } = tray
  for (const side of [-1, 1]) {
    frame.box([0, 0, side * depth / 2], [width + .09, .05, .09], mint)
    frame.box([side * width / 2, 0, 0], [.09, .05, depth], mint)
  }
  return frame.buildMerged([], flat)
}

function shout(text: string) {
  const sign = label(3, .62, 512, (ctx, w, h) => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'italic 800 84px "Barlow Condensed", sans-serif'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 20
    ctx.strokeStyle = '#0a151d'
    ctx.strokeText(text, w / 2, h / 2)
    ctx.fillStyle = '#fff6d8'
    ctx.fillText(text, w / 2, h / 2)
  })
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.set(0xffffff)
  sign.material.depthTest = false
  sign.renderOrder = 5
  sign.receiveShadow = false
  // Face the fixed launch camera.
  sign.rotation.x = -.86
  return sign
}

const pieces = 54
function confetti() {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(.13, .02, .2), new T.MeshBasicMaterial({ toneMapped: false }), pieces)
  const colors = [gold, mint, 0xff6f59, 0xfff6d8, 0x55b9ff]
  for (let i = 0; i < pieces; i++) mesh.setColorAt(i, new T.Color(colors[i % colors.length]))
  mesh.frustumCulled = false
  return mesh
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
  private spent = this.mail.clone()
  private outline = outline()
  private shock = new T.Mesh(new T.RingGeometry(.86, 1, 48),
    new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthWrite: false }))
  private confetti = confetti()
  private piece = new T.Object3D()
  private landed = shout('DELIVERED!')
  private perfect = shout('DEAD CENTER!')
  private kick = 0

  constructor(assets: Assets, city: City) {
    this.root.position.set(origin.x, city.ground(origin) + .54, origin.z)
    this.root.rotation.y = -parkYaw
    this.carts = lanes.map((_, i) => serverCart(assets, i, this.mail))
    this.ring.rotation.x = this.shock.rotation.x = -Math.PI / 2
    this.dots.frustumCulled = false
    this.root.add(runway(assets), this.spent, this.outline, this.shock, this.confetti, this.landed, this.perfect, this.head, this.mail, this.mark, this.ring, this.dots,
      ...this.tickets, ...this.carts.map(cart => cart.root))
  }

  camera(cam: T.PerspectiveCamera) {
    const fov = 2 * Math.atan(Math.max(.37, .47 / cam.aspect)) * 180 / Math.PI
    const y = this.root.position.y + this.kick
    return frameShot(cam, offset(origin, parkYaw, -6), y + 11.8, offset(origin, parkYaw, 3.3), y + 1, fov)
  }

  update(run: InviteLaunch) {
    this.root.visible = true
    for (const cart of this.carts) cart.update(run)
    const { aim: { x, range }, flight, dent } = run
    const age = dent ? run.time - dent.time : Infinity
    const hit = dent?.result === 'hit'
    const recoil = flight === undefined ? 0 : .34 * Math.exp(-8 * flight * run.duration)
    this.kick = age < .5 ? (hit ? -.13 : -.07) * Math.exp(-9 * age) * Math.cos(38 * age) : 0
    this.head.rotation.y = -Math.atan2(x, range)
    this.head.position.set(-Math.sin(-this.head.rotation.y) * recoil, 0, Math.cos(this.head.rotation.y) * recoil)
    this.ring.position.set(x, height + .04, -range)
    this.ring.visible = this.dots.visible = !run.complete && !run.failed
    this.ring.material.color.set(run.step === 'pull' || run.step === 'ease' ? gold : mint)
    this.ring.scale.setScalar(run.step === 'launch' && flight === undefined ? 1.12 + .1 * Math.sin(run.time * 9) : 1)
    // The next batch pops onto the rails after the last one settles.
    const reload = flight === undefined ? clamp((age - .22) / .18, 0, 1) : 1
    this.mail.visible = this.ring.visible && reload > 0
    this.mail.scale.setScalar(Math.max(.01, reload))
    this.outline.visible = this.ring.visible && run.preview
    if (this.outline.visible) this.outline.position.set(run.landing, height + .03, -lanes[run.landed].range)
    const draw = .07 * range / Math.hypot(x, range)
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
    this.mark.visible = !!dent && !hit
    this.spent.visible = dent?.result === 'miss'
    if (dent) this.mark.position.set(dent.x, .03, -dent.range)
    if (dent && this.spent.visible) {
      const hop = Math.exp(-4 * age) * Math.abs(Math.sin(10 * age)) * .7
      this.spent.position.set(dent.x, .2 + hop, -dent.range)
      this.spent.rotation.set(.16, this.head.rotation.y + .7 + 2 * Math.exp(-6 * age), -.12)
    }
    this.celebrate(run, age)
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

  private celebrate({ dent, landed, time, complete }: InviteLaunch, age: number) {
    const hit = dent?.result === 'hit'
    const { shock, landed: delivered, perfect } = this
    shock.visible = !!dent && age < .5
    if (dent && shock.visible) {
      const t = age / .5
      shock.position.set(dent.x, hit ? height + .1 : .08, -dent.range)
      shock.scale.setScalar(mix(.4, hit ? 2.5 : 1.1, 1 - (1 - t) ** 3))
      shock.material.color.set(hit ? mint : 0xffc9a0)
      shock.material.opacity = .9 * (1 - t)
    }
    const cart = hit ? this.carts[landed - 1].root.position : undefined
    delivered.visible = !!cart && age < 1 && !dent?.perfect
    perfect.visible = !!cart && age < 1 && !!dent?.perfect
    if (cart) for (const sign of [delivered, perfect]) {
      const pop = 1 - Math.exp(-14 * age) * Math.cos(20 * age)
      sign.position.set(cart.x, height + .85 + .5 * age, cart.z - .4)
      sign.scale.setScalar(Math.max(.01, pop * Math.min(1, (1 - age) * 6)))
    }
    this.confetti.visible = !!cart && age < 1.7
    if (!dent || !this.confetti.visible) return
    for (let i = 0; i < pieces; i++) {
      // The last delivery sets off all three carts.
      const source = complete ? this.carts[i % this.carts.length].root.position : { x: dent.x, z: -dent.range }
      const angle = i * 2.4, speed = .7 + (i * .618 % 1) * 2.2
      const rise = 3.7 + (i * .414 % 1) * 2.8
      const drag = (1 - Math.exp(-1.8 * age)) / 1.8
      this.piece.position.set(source.x + Math.cos(angle) * speed * drag,
        Math.max(.06, height + rise * age - 5.4 * age * age), source.z + Math.sin(angle) * speed * drag)
      this.piece.rotation.set(time * 7 + i, i, time * 5 + i * 2)
      this.piece.scale.setScalar(Math.min(1, (1.7 - age) * 3))
      this.piece.updateMatrix()
      this.confetti.setMatrixAt(i, this.piece.matrix)
    }
    this.confetti.instanceMatrix.needsUpdate = true
  }
}
