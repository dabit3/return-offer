import * as T from 'three'
import type { Actor } from './actors'
import { Assignment, frameShot, stageClock } from './assignment'
import type { Crew, Objective } from './assignment'
import { alignment } from './dialogue'
import { bearing, clamp, distance, offset, smoothstep } from './math'
import { lab, researchFloor, sockets } from './research-floor'
import { label } from './scenery'

const title = 'Alignment Problem'
const decision = ['Deploy', 'Roll back']
const deadline = 29

function spot(x: number, z: number) {
  return { x: lab.x + x, z: lab.z + z }
}

export class Release extends Assignment {
  private lab: ReturnType<typeof researchFloor>
  private blake: Actor
  private casey: Actor
  private badge: T.Mesh<T.BoxGeometry, T.MeshBasicMaterial>
  private phase: 'brief' | 'find' | 'sync' | 'result' | 'choose' | 'aftermath' = 'brief'
  private online = 0
  private remaining = deadline
  private missed = false
  private fired = false

  constructor(crew: Crew) {
    super(crew, {
      id: 'alignment', name: title, area: 'SoMa', type: 'story', ...spot(1.95, 5), yaw: 0,
      payout: 48000, promotion: 'Head of AI', alternative: 'Head of AI safety', result: 'PXL-5 live',
      brief: 'Ship Parallax’s new model at the all-hands. The CEO has a special request.',
    }, 'priya', alignment, 'incident', ['relay', 'decline', 'fans', 'click', 'gate', 'ding'])
    this.lab = researchFloor(crew.assets)
    this.blake = this.character('blake')
    this.casey = this.character('casey')
    const badge = label(0.108, 0.139, 224, (c, w, h) => {
      c.fillStyle = '#f4f4ee'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#111926'
      c.fillRect(0, 0, w, 65)
      c.font = 'bold 42px Inter'
      c.fillStyle = '#70ffe0'
      c.fillText('Parallax', 13, 47)
      c.fillStyle = '#111926'
      c.font = '800 76px "Barlow Condensed"'
      c.fillText('BLAKE', 18, 155)
      c.font = '500 39px "IBM Plex Mono"'
      c.fillText('CEO', 21, 201)
    })
    this.badge = new T.Mesh(new T.BoxGeometry(0.11, 0.038, 0.011), new T.MeshBasicMaterial())
    this.badge.position.set(0, -0.054, 0.002)
    badge.add(this.badge)
    const chest = this.blake.model.getObjectByName('Spine02')!
    const scale = 1 / chest.getWorldScale(new T.Vector3()).y
    badge.position.set(-0.085, 0.217, 0.19).multiplyScalar(scale)
    badge.scale.setScalar(scale)
    badge.rotation.y = -0.21
    chest.add(badge)
    this.set.add(this.lab.room, this.blake.root, this.casey.root)
  }

  override get spawn() {
    return { ...spot(0.1, 6.6), yaw: 0 }
  }

  protected begin() {
    const { runner, city } = this.crew
    this.phase = 'brief'
    this.remaining = deadline
    this.online = 0
    this.missed = this.fired = false
    this.badge.material.color.set('#54ffb2')
    this.blake.place(city, spot(1.62, -6.27), Math.PI + 0.36)
    this.casey.place(city, spot(-2.32, 6.08), Math.PI * 0.52)
    this.contact.place(city, spot(2.32, 6.12), -Math.PI * 0.54)
    for (const person of [this.blake, this.casey, this.contact]) {
      person.terrain = undefined
      person.position.y = lab.y
      this.block(person.position, 0.34)
    }
    runner.terrain = undefined
    runner.position.y = lab.y
    for (const p of sockets) this.block(spot(p.x, p.z), 0.44)
    for (const side of [-1, 1]) this.block(spot(side * 4.03, 0), 0.65, 10.8)
    this.block(spot(0, -8.63), 4.1, 0.27)
    this.block(spot(0, 8.8), 4.1, 0.3)
    this.say(1, 2)
    this.board(0)
  }

  override leave() {
    super.leave()
    const { runner, city } = this.crew
    runner.terrain = city
    runner.position.y = city.ground(runner.position)
  }

  private board(index: number) {
    this.lab.boards.forEach((board, i) => { board.visible = i === index })
  }

  private get target() {
    const p = sockets[Math.min(this.online, sockets.length - 1)]
    return spot(p.x, p.z)
  }

  private get close() {
    return distance(this.target, this.crew.runner.position) < 1.97
  }

  private get timing() {
    const center = [0.51, 0.72, 0.37][this.online]
    return { center, cursor: 0.5 - 0.5 * Math.cos(this.clock * (2.39 + 0.34 * this.online)), tolerance: 0.14 }
  }

  protected override get interactive() {
    return this.phase === 'find' || this.phase === 'sync' || this.phase === 'choose'
  }

  protected get task(): Objective {
    const task: Objective = { title, goal: 'Brief the release team.' }
    if (this.phase === 'brief') task.prompt = this.introPrompt
    if (this.phase === 'find' || this.phase === 'sync') {
      task.progress = this.online / sockets.length
      task.seconds = this.remaining
      task.goal = 'Connect ' + sockets[this.online].name.toLowerCase() + '   ·   ' + (this.online + 1) + ' / 3'
      if (this.phase === 'find') {
        task.destination = this.target
        task.lift = lab.y - this.crew.city.ground(this.target) + 2.18
        task.direct = true
        if (this.close) task.prompt = 'Connect relay'
      } else {
        task.goal = this.missed ? 'Packet loss. Retry in the green zone.' : 'Sync in the green zone.'
        task.timing = this.timing
        task.prompt = 'Sync'
      }
    } else if (this.phase === 'result') task.goal = 'Review the model output.'
    else if (this.phase === 'choose') {
      task.goal = 'Remove the CEO from payroll?'
      task.prompt = 'Confirm decision'
      task.choices = { items: decision, selected: this.selected }
    } else if (this.phase === 'aftermath') task.goal = 'Check the deployment.'
    return task
  }

  private approach() {
    const { runner } = this.crew
    const { x, z } = runner.position
    const remaining = stageClock(this.remaining, deadline, 1 - this.online / sockets.length)
    this.saveStage('Retry relay ' + (this.online + 1), () => {
      this.remaining = remaining
      runner.travel({ x, z }, runner.yaw)
      this.aim()
    })
    this.aim()
  }

  private aim() {
    const { runner } = this.crew
    this.phase = 'find'
    this.clock = 0
    this.missed = false
    runner.yawView = bearing(runner.position, this.target)
    runner.lastLook = 2
  }

  private connect(dt: number) {
    const { sound } = this.crew
    this.remaining -= dt
    if (this.remaining <= 0) {
      sound.loop('fans', 0)
      return this.fail('All-hands started without the model.')
    }
    if (this.phase === 'find') {
      this.walk(dt, this.target)
      if (this.close && this.use) {
        this.phase = 'sync'
        this.clock = 0
        sound.play('click')
      }
      return
    }
    this.face(dt, this.target, 'tap')
    if (!this.use) return
    const { cursor, center, tolerance } = this.timing
    if (Math.abs(cursor - center) > tolerance) {
      this.mistake()
      this.missed = true
      sound.play('decline')
      this.remaining -= 1
      return
    }
    sound.play('relay', 0.71)
    this.online++
    if (this.online < sockets.length) return this.approach()
    this.phase = 'result'
    this.clock = 0
    this.say(3, 6)
    this.board(1)
    sound.play('gate', 0.55)
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    const voice = sound.line?.speaker
    const cue = sound.line?.audio
    this.contact.pose(voice === 'Priya' ? 'talk' : 'idle')
    this.casey.pose(voice === 'Casey' ? 'talk' : 'idle')
    this.casey.animate(dt, sound, voice === 'Blake' ? this.blake.position : runner.position)
    this.blake.pose(this.fired ? 'panic' : voice === 'Blake' ? 'explain' : 'listen')
    this.blake.animate(dt, sound, runner.position)
    for (const [i, { lamp }] of this.lab.terminals.entries()) {
      if (i === this.online) lamp.material.color.setRGB(2, 0.49 + 0.27 * Math.sin(this.elapsed * 11), 0.04)
      else lamp.material.color.set(i < this.online ? 0x3effc1 : 0x43495a)
    }
    sound.loop('fans', this.phase === 'find' || this.phase === 'sync' ? 0.24 : 0.13)
    if (this.phase === 'brief') {
      this.face(dt, voice === 'Casey' ? this.casey.position : this.contact.position, 'listen')
      if (this.skipIntro() || !sound.speaking) this.approach()
    } else if (this.phase === 'find' || this.phase === 'sync') {
      this.connect(dt)
    } else {
      this.face(dt, this.blake.position, voice === 'Miles' ? 'shrug' : 'hip')
      if (this.phase === 'result') {
        if (cue === 'alignment05') this.board(2)
        if (!sound.speaking) this.phase = 'choose'
      } else if (this.phase === 'choose' && this.select(decision.length)) {
        this.alternate = this.selected === 1
        this.phase = 'aftermath'
        this.clock = 0
        sound.play('click')
        if (this.alternate) this.say(12, 15)
        else this.say(7, 11)
        this.board(this.alternate ? 4 : 3)
      } else if (this.phase === 'aftermath') {
        if (!this.alternate && this.clock > 2.7 && !this.fired) {
          this.fired = true
          this.badge.material.color.setRGB(4.2, 0.01, 0.004)
          sound.play('decline', 0.58)
        }
        if (!sound.speaking) {
          sound.loop('fans', 0)
          this.finish()
        }
      }
    }
    runner.position.y = lab.y + runner.lift
  }

  override camera(cam: T.PerspectiveCamera) {
    const { runner, sound } = this.crew
    const pos = runner.position
    const speaker = sound.line?.speaker
    if (this.phase === 'brief') {
      const eye = spot(-0.75 + smoothstep(0, 7, this.clock) * 1.4, 9.87)
      return frameShot(cam, eye, lab.y + 2.12, spot(0, 4), lab.y + 1.27, 57)
    }
    if (this.phase === 'find' || this.phase === 'sync' || this.status === 'failed') {
      const eye = offset(pos, runner.yawView, -3.3)
      eye.x = clamp(eye.x, lab.x - 3.15, lab.x + 3.15)
      eye.z = clamp(eye.z, lab.z - 8.37, lab.z + 10.51)
      const focus = offset(pos, runner.yawView, 0.96)
      return frameShot(cam, eye, lab.y + 2.3 + runner.lift * 0.5, focus, lab.y + 1.27, 58)
    }
    if (speaker === 'Blake') {
      const eye = spot(0.58, -4.34)
      return frameShot(cam, eye, lab.y + 1.46, this.blake.position, lab.y + 1.28, 41)
    }
    if (speaker === 'Priya') {
      return frameShot(cam, spot(0.2, 6.98), lab.y + 1.42, this.contact.position, lab.y + 1.3, 39)
    }
    if (speaker === 'Miles') {
      const eye = offset(pos, bearing(pos, this.blake.position), 2.53, -0.53)
      eye.x = clamp(eye.x, lab.x - 3, lab.x + 3)
      eye.z = Math.max(lab.z - 8.2, eye.z)
      return frameShot(cam, eye, lab.y + 1.5, pos, lab.y + 1.32, 37)
    }
    return frameShot(cam, spot(0.17, -2.05), lab.y + 1.89, spot(0, -8.6), lab.y + 1.96, 41)
  }
}
