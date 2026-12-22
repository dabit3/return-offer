import * as T from 'three'
import { type Actor, Vehicle } from './actors'
import { Assignment, type Crew, frameShot, type Objective } from './assignment'
import type { Job } from './career'
import { type City, roadPose } from './city'
import { angleDelta, bearing, distance, offset, smoothstep, turn } from './math'
import { label } from './scenery'
import { spoken } from './voice'

const twentiethStreet = '1061000'
const stall = 5
const pace = 1.6
// Nobody starts walking to the curb earlier than this many seconds before leaving.
const walkOut = 13
const centerStop = 159
// Beyond this angle the camera no longer swings to the marker by itself.
const offCourse = .72

export function acquiHireJob(city: City): Job {
  const start = roadPose(city.streets.get(twentiethStreet)!, centerStop, 46)
  return {
    id: 'acquihirerumor', name: 'Acqui-Hire Rumor', area: 'Dolores Park', type: 'story',
    ...start, yaw: start.yaw - Math.PI / 2, payout: 0, result: 'Core team retained',
    brief: 'Catch Dev, Toni and Kim before they board. After Dev, pick your route: the safer one, or the faster one that scores more.',
  }
}

function countdown() {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 88
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const tag = new T.Sprite(new T.SpriteMaterial({
    map, sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false,
  }))
  tag.scale.set(.155, .043, 1)
  let previous = ''
  function update(text: string, color: string) {
    if (text + color === previous) return
    previous = text + color
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#101b21'
    ctx.fillRect(0, 0, 320, 88)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 10, 88)
    ctx.font = '800 58px "Barlow Condensed"'
    ctx.textAlign = 'center'
    ctx.fillText(text, 164, 64, 284)
    map.needsUpdate = true
  }
  return { tag, update }
}

interface Pickup {
  name: string
  at: number
  seconds: number
  stop: ReturnType<typeof roadPose>
  actor: Actor
  van: Vehicle
  marker: ReturnType<typeof countdown>
  remaining: number
  boarding: boolean
  hold: number
  saved: boolean
}

export class AcquiHireRumor extends Assignment {
  private readonly team: Pickup[]
  private phase: 'intro' | 'chase' | 'choose' | 'swing' | 'miss' | 'outro' = 'intro'
  private message = ''
  private slow = 1
  private looked = false
  private turned = false
  private route: Pickup[] = []
  private leg?: { from: string, length: number }

  constructor(crew: Crew) {
    super(crew, acquiHireJob(crew.city), 'kim', [
      spoken('Kim', 'Did you sell to Parallax? They sent a shuttle for each of us! If it’s a rumor, catch us before we board. We can stall the other drivers.'),
      spoken('Kim', 'All three turned down Parallax and sent their recruiter straight to voicemail. Get to Civic Center — the flagship keynote goes live in ten minutes.'),
    ], 'chase', ['ding', 'door'])
    this.closedStreet = twentiethStreet
    const road = crew.city.streets.get(twentiethStreet)!
    const sign = label(2.8, .62, 512, (ctx, w, h) => {
      ctx.fillStyle = '#151c29'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#a7fdec'
      ctx.font = 'italic 800 93px "Barlow Condensed"'
      ctx.fillText('PARALLAX', 42, 90, w - 84)
    })
    sign.rotation.y = Math.PI / 2
    sign.position.set(1.01, 1.31, .65)
    this.team = [
      { name: 'Dev', actor: this.character('dev'), at: centerStop, seconds: 12 },
      { name: 'Toni', actor: this.character('toni'), at: centerStop - 68, seconds: 14 },
      { name: 'Kim', actor: this.contact, at: centerStop + 20, seconds: 25 },
    ].map(({ name, actor, at, seconds }) => {
      const van = new Vehicle(crew.assets, 'van', false, 0xff592c)
      van.root.add(sign.clone())
      const stop = roadPose(road, at, 2.8)
      const marker = countdown()
      this.set.add(van.root, marker.tag)
      if (actor !== this.contact) this.set.add(actor.root)
      return { name, at, seconds, stop, actor, van, marker, remaining: seconds, boarding: false, hold: 0, saved: false }
    })
  }

  protected begin() {
    this.phase = 'intro'
    this.gather(-13)
    for (const { van } of this.team) this.crew.collision.objects.add(van)
    this.saveStage('Retry chase', () => {
      this.crew.runner.travel(this.spawn, this.spawn.yaw)
      this.phase = 'chase'
      this.gather(0)
    })
    this.say(1)
  }

  private gather(vans: number) {
    this.message = ''
    this.slow = 1
    this.looked = this.turned = false
    this.leg = undefined
    this.route = []
    for (const p of this.team) {
      p.remaining = p.seconds
      p.boarding = p.name === 'Dev'
      p.hold = 0
      p.saved = false
      p.actor.root.visible = true
      p.marker.tag.visible = false
      this.positionWalker(p)
      p.actor.pose(p.actor === this.contact ? 'talk' : 'idle')
      this.drive(p, vans)
    }
  }

  override leave() {
    for (const { van } of this.team) this.crew.collision.objects.delete(van)
    super.leave()
  }

  private drive({ van, stop }: Pickup, along: number) {
    const point = offset(stop, stop.yaw, along)
    van.roll(distance(van, point))
    van.place(this.crew.city, point, stop.yaw)
    van.brake(along === 0)
  }

  private positionWalker({ actor, stop, remaining, hold }: Pickup) {
    // The clock and the walk pause together while the driver is on hold.
    const point = offset(stop, stop.yaw, 0, 2 + pace * Math.min(walkOut, remaining - hold))
    actor.place(this.crew.city, point, bearing(point, stop))
  }

  private get next() {
    return this.team.filter(p => !p.saved && p.boarding).sort((a, b) => a.remaining - b.remaining)[0]
  }

  private get target() {
    return this.route.find(p => !p.saved) ?? this.next
  }

  protected override get interactive() {
    return this.phase === 'chase'
  }

  protected get task(): Objective {
    const title = this.job.name
    if (this.phase === 'choose') {
      const { name } = this.team.find(p => p.saved)!
      const { open } = this
      const first = open[this.selected], last = open[1 - this.selected]
      return {
        title, goal: `${this.length(first, last)} m in ${Math.ceil(last.remaining + stall)}s: ${first.name}, then ${last.name}.`,
        detail: `${name} holds ${last.name}’s shuttle ${stall}s`, progress: 1 / this.team.length,
        prompt: `Run to ${first.name} first`,
        choices: { items: open.map(p => `${p.name} first  ·  ${p === this.next ? 'safer' : 'risky, scores more'}`), selected: this.selected },
      }
    }
    if (this.phase === 'swing') {
      return { title, goal: this.message, detail: 'Clocks paused', progress: this.saved.length / this.team.length, cue: { text: `NEXT: ${this.target.name.toUpperCase()}` } }
    }
    if (this.phase !== 'chase') {
      return { title, goal: this.job.brief, dialogue: true, prompt: this.phase === 'intro' ? this.introPrompt : undefined }
    }
    const { next, target } = this
    const saved = this.saved.length
    const recap = this.clock < 2.2 && this.message
    const name = target.name.toUpperCase()
    const away = this.heading(target) > offCourse
    const side = this.side(target)
    const cue = away && (recap || !this.turned) ? `TURN ${side} TO ${name}: ${this.turnInput(side).toUpperCase()}`
      : recap ? `CATCH ${name} NEXT` : this.slow > .4 ? this.sprintHint : undefined
    return {
      title, goal: recap || (saved ? `Run to ${target.name}` : 'Catch Dev before he boards'),
      detail: `${saved} / 3 safe   ·   ${next.name} leaves next`,
      // The name tag keeps its size on screen, so the marker needs more clearance from afar.
      destination: target.actor.position, lift: this.tagHeight(target) + .6 + .02 * this.away(target), direct: true,
      seconds: next.remaining, progress: saved / this.team.length,
      cue: cue ? { text: cue } : undefined,
    }
  }

  // Left to right, as the overhead view shows them.
  private get open() {
    return this.team.filter(p => !p.saved).sort((a, b) => a.at - b.at)
  }

  private get saved() {
    return this.team.filter(p => p.saved)
  }

  private length(first: Pickup, last: Pickup) {
    return Math.round(this.away(first) + distance(first.actor.position, last.actor.position))
  }

  private away({ actor }: Pickup) {
    return distance(this.crew.runner.position, actor.position)
  }

  private tagHeight(p: Pickup) {
    return 2.17 + this.away(p) * .025
  }

  private angle({ actor }: Pickup) {
    const { position, yawView } = this.crew.runner
    return angleDelta(yawView, bearing(position, actor.position))
  }

  private heading(p: Pickup) {
    return Math.abs(this.angle(p))
  }

  // The same test as the HUD's edge arrow, so the two always agree.
  private side(p: Pickup) {
    return this.angle(p) < 0 ? 'LEFT' : 'RIGHT'
  }

  private turnInput(side?: 'LEFT' | 'RIGHT') {
    const { touch, gamepad } = this.crew.controls
    if (touch) return 'use right thumb'
    if (gamepad) return 'use right stick'
    return `hold ${side ? side === 'LEFT' ? 'I' : 'O' : 'I / O'} or drag mouse`
  }

  private get sprintHint() {
    const { controls } = this.crew
    return controls.touch ? 'PUSH STICK FULLY TO SPRINT' : 'HOLD ' + controls.label('ShiftLeft').toUpperCase() + ' TO SPRINT'
  }

  private save(p: Pickup) {
    p.saved = true
    p.actor.yaw = bearing(p.actor.position, this.crew.runner.position)
    p.actor.pose(p.actor.name === 'dev' ? 'phone' : 'text')
    this.crew.sound.play('ding')
    this.clock = 0
    const { runner } = this.crew
    const { open } = this
    if (open.length > 1) {
      const at = { x: runner.position.x, z: runner.position.z }
      const yaw = runner.yawView
      const clocks = open.map(o => o.remaining)
      const choose = () => {
        this.phase = 'choose'
        this.message = ''
        this.leg = undefined
        this.route = []
        this.looked = this.turned = false
        for (const [i, o] of open.entries()) {
          Object.assign(o, { remaining: clocks[i], hold: 0, boarding: true, saved: false })
          o.actor.root.visible = true
          this.positionWalker(o)
          this.drive(o, 0)
          o.actor.pose('idle')
        }
        this.selected = open.indexOf(this.next)
      }
      this.saveStage('Choose again', () => {
        runner.travel(at, yaw)
        choose()
      })
      choose()
    } else if (open.length) {
      this.message = `${p.name} stayed  ·  ${open[0].name} is last`
      this.head(p)
    } else {
      this.phase = 'outro'
      this.contact.pose('talk')
      this.say(2)
    }
  }

  // The clocks wait while the camera turns to the next person.
  private head(from: Pickup) {
    this.leg = { from: from.name, length: this.away(this.target) }
    this.phase = 'swing'
    this.clock = 0
  }

  private swing(dt: number) {
    const { runner } = this.crew
    const yaw = bearing(runner.position, this.target.actor.position)
    runner.freeze(yaw, dt)
    runner.pose('idle')
    runner.yawView = turn(runner.yawView, yaw, 6, dt)
    if (this.clock < .8) return
    runner.yawView = yaw
    this.phase = 'chase'
    this.clock = 0
  }

  private choose(dt: number) {
    this.crew.runner.freeze(this.crew.runner.yawView, dt)
    const { open } = this
    if (!this.select(open.length)) return
    const first = open[this.selected], last = open[1 - this.selected]
    const [helper] = this.saved
    last.hold = stall
    last.remaining += stall
    this.route = [first, last]
    this.crew.sound.play('click')
    this.message = `${helper.name} is holding ${last.name}  ·  +${stall}s`
    this.head(helper)
  }

  private retryTip(missed: Pickup) {
    const { target, leg } = this
    if (this.heading(target) > offCourse || leg && this.away(target) > leg.length + 1) {
      return `Keep the ${target.name} marker in front of you. To turn, ${this.turnInput()}.`
    }
    if (!leg) return 'Sprint toward the shortest timer.'
    return missed === this.route[1] && missed.name === 'Toni' ? 'Sprint all the way, or take the safer route: Toni first.' : 'Sprint all the way.'
  }

  private chase(dt: number) {
    for (const p of this.team) {
      if (p.saved || !p.boarding) continue
      p.remaining = Math.max(0, p.remaining - dt)
      p.hold = Math.max(0, p.hold - dt)
      this.positionWalker(p)
      if (p.remaining - p.hold > walkOut || p.hold) p.actor.pose('idle')
      else p.actor.locomotion(pace)
    }
    const urgent = this.next
    if (!urgent.remaining) {
      this.phase = 'miss'
      this.clock = 0
      urgent.actor.root.visible = false
      this.crew.sound.play('door')
      return
    }
    this.slow = this.crew.controls.sprint ? 0 : this.slow + dt
    const { controls } = this.crew
    if ((controls.lookX || controls.turn) && this.heading(this.target) > offCourse) this.looked = true
    this.walk(dt, this.target.actor.position)
    if (this.looked && this.heading(this.target) < offCourse) this.turned = true
    const caught = this.team.find(p => p.boarding && !p.saved && this.away(p) < 2.6)
    if (caught) this.save(caught)
  }

  protected play(dt: number) {
    const { sound } = this.crew
    if (this.phase === 'intro') {
      if (!sound.speaking || this.skipIntro()) {
        this.phase = 'chase'
        this.clock = 0
      }
      const approach = this.phase === 'intro' ? -13 * (1 - smoothstep(0, 3, this.clock)) : 0
      for (const p of this.team) this.drive(p, approach)
    } else if (this.phase === 'chase') {
      this.chase(dt)
    } else if (this.phase === 'choose') {
      this.choose(dt)
    } else if (this.phase === 'swing') {
      this.swing(dt)
    } else if (this.phase === 'miss') {
      const missed = this.next
      this.drive(missed, 2.5 * this.clock ** 2)
      if (this.clock >= 2) this.fail(`${missed.name} left with Parallax. ${this.retryTip(missed)}`)
    } else {
      this.face(dt, this.contact.position, 'idle')
      if (this.overview) {
        for (const p of this.team) this.drive(p, 1.5 * this.clock ** 2)
      }
      if (!sound.speaking) this.finish()
    }
    const soonest = this.phase === 'chase' || this.phase === 'swing' ? this.target : this.next
    for (const p of this.team) {
      const { actor, marker, saved, name, remaining, hold } = p
      if (actor !== this.contact) actor.animate(dt)
      marker.tag.visible = ((this.phase === 'chase' || this.phase === 'swing') && (!saved || this.clock < 2.2 && name === this.leg?.from)) || this.overview
      marker.tag.renderOrder = saved ? 0 : p === soonest ? 2 : 1
      if (!marker.tag.visible) continue
      marker.tag.position.copy(actor.position)
      marker.tag.position.y += this.tagHeight(p)
      const status = saved ? 'SAFE' : p.boarding ? Math.ceil(remaining) + 's' : 'WAITING'
      marker.update(name.toUpperCase() + '  ' + status, saved || hold ? '#99ffda' : p.boarding && remaining < 5 ? '#ff805e' : '#ffdc68')
    }
  }

  private get overview() {
    return this.phase === 'choose' || (this.phase === 'intro' && this.clock >= 3) ||
      (this.phase === 'outro' && this.clock < 3 && this.status === 'running')
  }

  override camera(cam: T.PerspectiveCamera) {
    const { city } = this.crew
    if (this.overview) {
      const eye = offset(this.job, this.spawn.yaw, -20, 2 * Math.sin(this.clock * .5))
      const focus = this.team[0].actor.position
      if (this.phase === 'choose') {
        const middle = this.team[1].stop, end = this.team[2].stop
        const at = { x: (middle.x + end.x) / 2, z: (middle.z + end.z) / 2 }
        // Far enough back to fit both ends of the street on any screen shape.
        const back = Math.max(84, 150 / cam.aspect)
        const from = offset(at, this.spawn.yaw, -back, 0)
        return frameShot(cam, from, city.ground(at) + .45 * back, at, city.ground(at) - 9, 54)
      }
      return frameShot(cam, eye, city.ground(eye) + 22, focus, focus.y + 1, 54)
    }
    if (this.phase === 'intro' || this.phase === 'miss') {
      const { van, stop } = this.phase === 'miss' ? this.next : this.team[2]
      const eye = offset(stop, stop.yaw, 5, 8)
      return frameShot(cam, eye, city.ground(eye) + 1.65, van, city.ground(van) + 1.2, 43)
    }
    if (this.phase === 'outro' && this.status === 'running') {
      const { position, yaw } = this.contact
      const eye = offset(position, yaw, 2.3 - .5 * smoothstep(3, 9, this.clock), 1.1)
      return frameShot(cam, eye, position.y + 1.55, position, position.y + 1.35, 34)
    }
    return false
  }
}
