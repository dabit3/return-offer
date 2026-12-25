import * as T from 'three'
import { type Actor, Vehicle } from './actors'
import { Assignment, type Crew, frameShot, type Objective } from './assignment'
import type { Job } from './career'
import { type City, roadPose } from './city'
import { angleDelta, bearing, distance, offset, type Point, smoothstep } from './math'
import { label } from './scenery'
import { spoken } from './voice'

const twentiethStreet = '1061000'
const stall = 6
const pace = 1.6
const centerStop = 159
// Beyond this angle the camera no longer swings to the marker by itself.
const offCourse = .72
// A turn cue stays up until the marker is a little further in, for at least a moment, and
// keeps its side while the marker is almost straight behind, so it never flickers.
const onCourse = .6
const behind = Math.PI - .2
const shortest = .4
// Seconds the next name stays up once the player faces them, however late they turn.
const readable = 1.5
// Metres a player can drift from the marker with it out of view before the turn cue returns.
const strayed = 1.5

export function acquiHireJob(city: City): Job {
  const start = roadPose(city.streets.get(twentiethStreet)!, centerStop, 46)
  return {
    id: 'acquihirerumor', name: 'Acqui-Hire Rumor', area: 'Dolores Park', type: 'story',
    ...start, yaw: start.yaw - Math.PI / 2, payout: 0, result: 'Core team retained',
    brief: `Catch Dev, Toni and Kim, shortest timer first. Each save delays the next Parallax shuttle by ${stall}s. The marker tracks who leaves soonest.`,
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
  seconds: number
  stop: ReturnType<typeof roadPose>
  actor: Actor
  van: Vehicle
  marker: ReturnType<typeof countdown>
  remaining: number
  hold: number
  saved: boolean
}

export class AcquiHireRumor extends Assignment {
  private readonly team: Pickup[]
  private phase: 'intro' | 'chase' | 'miss' | 'outro' = 'intro'
  private message = ''
  private slow = 1
  private looked = false
  private turned = false
  private faced = 0
  private closest = Infinity
  private turning?: 'LEFT' | 'RIGHT'
  private turningFor = 0
  private leg?: { from: string, side: 'LEFT' | 'RIGHT', at: Point }

  constructor(crew: Crew) {
    super(crew, acquiHireJob(crew.city), 'kim', [
      spoken('Kim', 'Did you sell us to Parallax? There’s a shuttle for each of us, and mine has kombucha. If it’s a rumor, catch us before we board. We’ll stall the other drivers.'),
      spoken('Kim', 'All three of us said no. Then their recruiter asked if we’re hiring. Get to Civic Center. The keynote starts in ten minutes.'),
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
      { name: 'Toni', actor: this.character('toni'), at: centerStop - 22, seconds: 14 },
      { name: 'Kim', actor: this.contact, at: centerStop + 22, seconds: 17 },
    ].map(({ name, actor, at, seconds }) => {
      const van = new Vehicle(crew.assets, 'van', false, 0xff592c)
      van.root.add(sign.clone())
      const stop = roadPose(road, at, 2.8)
      const marker = countdown()
      this.set.add(van.root, marker.tag)
      if (actor !== this.contact) this.set.add(actor.root)
      return { name, seconds, stop, actor, van, marker, remaining: seconds, hold: 0, saved: false }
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
    this.faced = 0
    this.closest = Infinity
    this.turning = undefined
    for (const p of this.team) {
      p.remaining = p.seconds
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
    const point = offset(stop, stop.yaw, 0, 2 + pace * (remaining - hold))
    actor.place(this.crew.city, point, bearing(point, stop))
  }

  private get next() {
    return this.team.filter(p => !p.saved).sort((a, b) => a.remaining - b.remaining)[0]
  }

  protected override get interactive() {
    return this.phase === 'chase'
  }

  protected get task(): Objective {
    const title = this.job.name
    if (this.phase !== 'chase') {
      return { title, goal: this.job.brief, dialogue: true, prompt: this.phase === 'intro' ? this.introPrompt : undefined }
    }
    const next = this.next
    const saved = this.team.filter(p => p.saved).length
    const { recap } = this
    const name = next.name.toUpperCase()
    const side = this.turnSide(next)
    const cue = side ? `TURN ${side} TO ${name}: ${this.turnInput(side).toUpperCase()}`
      : this.announce ? `CATCH ${name} NEXT` : this.slow > .4 ? this.sprintHint : undefined
    return {
      title, goal: recap || 'Run to whoever leaves next',
      detail: `${saved} / 3 safe   ·   ${next.name} leaves next`,
      // The name tag keeps its size on screen, so the marker needs more clearance from afar.
      destination: next.actor.position, lift: this.tagHeight(next) + .6 + .02 * this.away(next), direct: true,
      seconds: next.remaining, progress: saved / this.team.length,
      cue: cue ? { text: cue } : undefined,
    }
  }

  private get recap() {
    return this.clock < 2.2 && this.message
  }

  private get announce() {
    return this.recap || this.leg && this.faced < readable
  }

  private turnSide(next: Pickup) {
    if (!this.offCourse(next)) return this.turningFor < shortest ? this.turning : undefined
    if (this.turning || this.announce || !this.turned || this.away(next) > this.closest + strayed) return this.side(next)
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

  private offCourse(p: Pickup) {
    return this.heading(p) > (this.turning ? onCourse : offCourse)
  }

  // The same test as the HUD's edge arrow, except straight behind, where either way works.
  private side(p: Pickup) {
    if (this.turning && this.heading(p) > behind) return this.turning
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
    this.faced = 0
    this.closest = Infinity
    this.turning = undefined
    const delayed = this.next
    if (delayed) {
      delayed.hold += stall
      delayed.remaining += stall
      const { position } = this.crew.runner
      this.leg = { from: p.name, side: this.side(this.next), at: { x: position.x, z: position.z } }
      this.message = `${p.name} stayed  ·  ${delayed.name} +${stall}s`
    } else {
      this.phase = 'outro'
      this.contact.pose('talk')
      this.say(2)
    }
  }

  private retryTip(missed: Pickup) {
    const saved = this.team.find(p => p.saved)
    const wandered = this.offCourse(missed) || !!this.leg && this.away(missed) > distance(this.leg.at, missed.actor.position) + 1
    if (wandered) {
      // A retry starts over already facing the first marker, so only later turns have a side.
      if (!this.leg) return `Keep the ${missed.name} marker in front of you. To turn, ${this.turnInput()}.`
      const { from, side } = this.leg
      return `After ${from}, turn ${side.toLowerCase()} to face ${missed.name}: ${this.turnInput(side)}.`
    }
    if (!saved) return 'Sprint toward the shortest timer.'
    const other = this.team.find(p => !p.saved && p !== missed)
    if (!other) return 'Sprint to the last marker.'
    return `After ${saved.name}, try ${missed.name} before ${other.name}.`
  }

  private chase(dt: number) {
    for (const p of this.team) {
      if (p.saved) continue
      p.remaining = Math.max(0, p.remaining - dt)
      p.hold = Math.max(0, p.hold - dt)
      this.positionWalker(p)
      if (p.hold) p.actor.pose('idle')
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
    if ((controls.lookX || controls.turn) && this.offCourse(urgent)) this.looked = true
    this.walk(dt, urgent.actor.position)
    if (this.looked && !this.offCourse(urgent)) this.turned = true
    if (this.leg && !this.offCourse(urgent)) this.faced += dt
    const caught = this.team.find(p => !p.saved && this.away(p) < 2.6)
    if (caught) this.save(caught)
    if (this.next) this.trackTurn(this.next, dt)
  }

  private trackTurn(next: Pickup, dt: number) {
    const gap = this.away(next)
    this.closest = this.offCourse(next) ? Math.min(this.closest, gap) : gap
    const turning = this.turnSide(next)
    this.turningFor = turning && this.turning ? this.turningFor + dt : 0
    this.turning = turning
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
    const soonest = this.next
    for (const p of this.team) {
      const { actor, marker, saved, name, remaining, hold } = p
      if (actor !== this.contact) actor.animate(dt)
      marker.tag.visible = (this.phase === 'chase' && (!saved || this.clock < 2.2 && name === this.leg?.from)) || this.overview
      marker.tag.renderOrder = saved ? 0 : p === soonest ? 2 : 1
      if (!marker.tag.visible) continue
      marker.tag.position.copy(actor.position)
      marker.tag.position.y += this.tagHeight(p)
      const status = saved ? 'SAFE' : Math.ceil(remaining) + 's'
      marker.update(name.toUpperCase() + '  ' + status, saved || hold ? '#99ffda' : remaining < 5 ? '#ff805e' : '#ffdc68')
    }
  }

  private get overview() {
    return (this.phase === 'intro' && this.clock >= 3) ||
      (this.phase === 'outro' && this.clock < 3 && this.status === 'running')
  }

  override camera(cam: T.PerspectiveCamera) {
    const { city } = this.crew
    if (this.overview) {
      const eye = offset(this.job, this.spawn.yaw, -20, 2 * Math.sin(this.clock * .5))
      const focus = this.team[0].actor.position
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
