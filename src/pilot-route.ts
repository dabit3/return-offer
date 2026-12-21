import * as T from 'three'
import type { Actor } from './actors'
import { frameShot, type Crew } from './assignment'
import { Courier } from './courier'
import { clamp, distance, offset, type Point } from './math'
import { gripBar, supportLaptop } from './reach'
import { label } from './scenery'
import { parkPoint, parkYaw } from './south-park'

function placard(text: string, color: string, width: number) {
  const sign = label(width, width * 0.31, 512, (ctx, w, h) => {
    ctx.fillStyle = '#112125'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 12, h)
    ctx.textAlign = 'center'
    ctx.font = '800 101px "Barlow Condensed"'
    ctx.fillText(text, w / 2, h * 0.73, w - 50)
  })
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(0.72)
  return sign
}

export class DispatchSlip {
  private holder?: Actor
  private board = new T.Group()
  private ink = new T.Group()
  private pen = new T.Mesh(new T.CylinderGeometry(0.007, 0.005, 0.17), new T.MeshStandardMaterial({ color: 0x073551 }))
  private point = new T.Vector3()

  constructor() {
    const back = new T.Mesh(new T.BoxGeometry(0.31, 0.016, 0.42), new T.MeshStandardMaterial({ color: 0xd17a34 }))
    const paper = label(0.28, 0.38, 320, (c, w, h) => {
      c.fillStyle = '#fffbe9'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#15262a'
      c.font = 'bold 44px monospace'
      c.fillText('DISPATCH', 19, 67)
      c.font = 'bold 95px monospace'
      c.fillText('#204', 20, 170)
      for (const y of [208, 233, 258, 385]) c.fillRect(20, y, w - 40, 5)
    })
    paper.rotation.x = -Math.PI / 2
    paper.position.y = 0.01
    const signature = label(0.2, 0.07, 256, (c, w, h) => {
      c.fillStyle = '#087358'
      c.font = 'italic 700 78px serif'
      c.fillText('Kim', 0, h * 0.8, w)
    })
    signature.rotation.x = -Math.PI / 2
    signature.position.x = 0.1
    this.ink.position.set(-0.1, 0.012, 0.096)
    this.ink.add(signature)
    this.pen.rotation.z = -0.33
    this.board.add(back, paper, this.ink, this.pen)
  }

  get tip() { return this.pen.getWorldPosition(this.point) }

  liftPen() {
    this.pen.position.set(0.19, 0.21, 0.096)
  }

  sign(amount: number) {
    this.ink.scale.x = amount
    this.ink.visible = amount > 0
    this.pen.position.set(-0.07 + amount * 0.18, 0.094, 0.096 + Math.sin(amount * 24) * 0.025)
  }

  give(actor: Actor) {
    this.remove()
    this.holder = actor
    actor.root.add(this.board)
    const signing = actor.name === 'kim'
    this.pen.visible = signing
    this.board.position.set(signing ? 0 : 0.25, signing ? 1.14 : 1.03, -0.41)
    this.board.rotation.x = 0.3
    if (signing) {
      const hold = gripBar(actor.model, 'Left', new T.Vector3(-0.12, 0, 0.18))
      const write = gripBar(actor.model, 'Right', new T.Vector3(0, -0.018, 0), true)
      actor.leftGrip = () => hold(this.board)
      actor.rightGrip = () => write(this.pen)
    } else {
      const hold = supportLaptop(actor.model)
      actor.rightGrip = () => hold(this.board)
    }
  }

  remove() {
    this.board.removeFromParent()
    if (this.holder) this.holder.leftGrip = this.holder.rightGrip = undefined
    this.holder = undefined
  }
}

const lineX = 22.5
const queueSpots = [[19.7, 1.22], [21.1, 1.35], [lineX, -1.6], [lineX, -2.72], [lineX, -3.84]]

export class PilotRoute {
  readonly root = new T.Group()
  private bots: Courier[]
  private spill = false
  private open = false
  private signs = new T.Group()
  private sign = placard('COFFEE', '#ffc452', 1.65)

  constructor(private crew: Crew, readonly queue: Actor[], private customer: Actor) {
    const { assets, city } = crew
    queue.forEach((person, i) => {
      const [x, z] = queueSpots[i]
      person.place(city, parkPoint(x, z), i < 2 ? parkYaw + Math.PI : parkYaw + Math.PI / 2)
      person.pose(i % 2 ? 'idle' : 'talk')
      this.root.add(person.root)
    })
    const cup = new T.Mesh(new T.CylinderGeometry(0.052, 0.038, 0.15), new T.MeshStandardMaterial({ color: 0xffc052 }))
    const lid = new T.Mesh(new T.CylinderGeometry(0.055, 0.056, 0.019), new T.MeshStandardMaterial({ color: 0x372724 }))
    lid.position.y = 0.08
    cup.add(lid)
    cup.position.set(0.28, 1.11, -0.4)
    const hold = gripBar(customer.model, 'Right', new T.Vector3(), true)
    customer.rightGrip = () => hold(cup)
    customer.root.add(cup)
    this.root.add(customer.root, this.signs)
    const left = placard('← LAWN', '#8ee6b9', 1.85)
    for (const [sign, across] of [[left, -4.15], [this.sign, 0.16]] as const) {
      const at = parkPoint(lineX, across)
      sign.position.set(at.x, city.ground(at) + 2.45, at.z)
      sign.rotation.y = -parkYaw
      this.signs.add(sign)
    }
    this.bots = [0, 1].map(() => {
      const bot = new Courier(assets)
      const flag = placard('#204', '#ffce53', 0.92)
      flag.position.y = 1.64
      flag.rotation.y = Math.PI
      bot.root.add(flag)
      bot.signal('pilotDispatch')
      this.root.add(bot.root)
      return bot
    })
  }

  reset() {
    this.signs.visible = false
    this.customer.place(this.crew.city, parkPoint(lineX, 1.14), parkYaw + Math.PI)
    this.customer.pose('idle')
    this.bots[1].root.visible = false
    this.drive(20)
  }

  start() {
    this.spill = false
    this.signs.visible = true
    this.bots[1].root.visible = false
    this.drive(20)
    this.cross(0, this.crew.runner.position)
  }

  animate(dt: number, time: number) {
    for (const person of this.queue) person.animate(dt)
    this.customer.animate(dt)
    for (const bot of this.bots) if (bot.root.visible) bot.animate(time, 3, 0)
  }

  get cue() {
    if (this.spill) return { text: 'LATTE SPILL  /  −2 s', warning: true }
    if (!this.signs.visible) return { text: 'CLEAR  /  CATCH CARMEN' }
    return this.open ? { text: 'COFFEE GAP OPEN' } : { text: 'GAP CLOSED  /  LEFT IS CLEAR', warning: true }
  }

  cross(time: number, player: Point) {
    if (!this.signs.visible) return false
    const phase = time * 2.5
    const z = 0.94 * Math.cos(phase)
    const speed = -2.35 * Math.sin(phase)
    this.customer.place(this.crew.city, parkPoint(lineX, z), parkYaw + Math.sign(speed) * Math.PI / 2)
    this.customer.locomotion(Math.abs(speed))
    this.open = Math.abs(z) > 0.65
    this.sign.material.emissive.set(this.open ? 0x83efba : 0xff8768)
    this.spill = distance(player, this.customer.position) < 0.65
    const line = parkPoint(lineX, 0)
    if (this.spill || player.x - line.x > player.z - line.z) {
      this.signs.visible = false
      this.customer.pose('idle')
    }
    return this.spill
  }

  drive(x: number) {
    for (const [i, bot] of this.bots.entries()) {
      const at = parkPoint(x - i * 1.78, 3.48)
      bot.root.position.set(at.x, this.crew.city.ground(at), at.z)
      bot.root.rotation.y = Math.PI - parkYaw
    }
  }

  parade(x: number, seconds: number) {
    this.bots[1].root.visible = true
    this.drive(x + Math.min(5, seconds * 1.9))
  }

  failureShot(camera: T.PerspectiveCamera) {
    const bot = this.bots[0].root.position
    const eye = offset(bot, parkYaw, -3.7, -2.45)
    const focus = offset(bot, parkYaw, -0.84)
    return frameShot(camera, eye, bot.y + 1.6, focus, bot.y + 1.26, 46 * clamp(1.2 / camera.aspect, 1, 1.6))
  }
}
