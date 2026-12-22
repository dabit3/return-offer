import type { PerspectiveCamera } from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job } from './career'
import type { Obstacle } from './collision'
import { firstHireLines } from './dialogue'
import { approach, bearing, clamp, type Point } from './math'
import { conferenceRoom, meetingBot, doorway, plaza, plazaYaw } from './conference-room'

export const firstHire: Job = {
  id: 'firsthire', name: 'Headcount of One', area: 'Ferry Plaza', type: 'story',
  ...plaza(-3, 2.55), yaw: plazaYaw, payout: 0, result: 'First engineer hired',
  brief: 'Herd the meeting bots into the conference room so Kim can finish her rollback.',
}

const limit = 45
const starts = [3.5, 1.3, 4.8]
const interview = plaza(-6, 1.6)

function local(point: Point) {
  const origin = plaza(0)
  const x = point.x - origin.x
  const z = point.z - origin.z
  return {
    forward: x * Math.sin(plazaYaw) - z * Math.cos(plazaYaw),
    side: x * Math.cos(plazaYaw) + z * Math.sin(plazaYaw),
  }
}

interface Bot {
  forward: number
  side: number
  pushed: boolean
  body: Obstacle
}

export class FirstHire extends Assignment {
  private phase: 'intro' | 'herd' | 'quiet' | 'offer' = 'intro'
  private room
  private carts
  private bots: Bot[] = []
  private muted = 0

  constructor(crew: Crew) {
    super(crew, firstHire, 'kim', firstHireLines, 'valley', ['relay', 'ding', 'gate'])
    this.room = conferenceRoom(crew.city)
    this.carts = starts.map(() => meetingBot(crew.assets))
    this.set.add(this.room.root, ...this.carts.map(cart => cart.root))
  }

  override get spawn() { return { ...plaza(-3.5), yaw: plazaYaw } }

  protected begin() {
    this.phase = 'intro'
    this.contact.yaw = bearing(this.job, interview)
    this.block(this.job, 0.36)
    this.block(plaza(-2.6, 3.56), 0.56, 0.27, plazaYaw)
    this.block(plaza(doorway + 1.45), 4.1, 1.45, plazaYaw)
    this.block(plaza(-4.6), 4.1, 0.06, plazaYaw)
    for (const side of [-4, 4]) this.block(plaza(1.7, side), 0.06, 6.4, plazaYaw)
    this.bots = starts.map(() => ({
      forward: 0, side: 0, pushed: false, body: this.block(plaza(0), 0.36, 0.34, plazaYaw),
    }))
    this.lineUp()
    this.saveStage('Retry stand-up', () => {
      this.crew.runner.travel(this.spawn, plazaYaw)
      this.lineUp()
      this.room.update(0)
    })
    this.room.update('intro')
    this.say(1)
  }

  private lineUp() {
    this.muted = 0
    for (const [i, bot] of this.bots.entries()) {
      Object.assign(bot, { forward: starts[i], side: (i - 1) * 2.55, pushed: false })
      Object.assign(bot.body, plaza(bot.forward, bot.side))
      this.carts[i].update(this.crew.city, bot.body, 0, false, false)
    }
  }

  protected override get interactive() {
    return this.phase === 'herd'
  }

  protected get task(): Objective {
    const title = this.job.name
    if (this.phase === 'intro') return { title, goal: this.job.brief, dialogue: true, prompt: this.introPrompt }
    if (this.phase === 'offer') return { title, goal: 'Rollback complete · June signed', dialogue: true }
    return {
      title, goal: this.phase === 'quiet' ? 'All quiet. Kim is rolling back.' : 'Walk behind the bots to herd them in.',
      detail: this.muted + ' / 3 muted' + (this.phase === 'quiet' ? '' : '  ·  Rollback paused'),
      seconds: this.phase === 'herd' ? limit - this.clock : undefined, progress: this.muted / this.bots.length,
    }
  }

  private herd(dt: number) {
    const { runner, sound, city } = this.crew
    const player = local(runner.position)
    for (const [i, bot] of this.bots.entries()) {
      const lane = i - 1
      const gap = bot.forward - player.forward
      const across = bot.side - player.side
      const inside = bot.forward >= doorway
      const push = !inside && gap > 0 && gap < 2.1 && Math.abs(across) < 1.3
      if (inside) {
        bot.forward = approach(bot.forward, doorway + 1.25, dt * 2.8)
        bot.side = approach(bot.side, lane * 1.92, dt * 3)
      } else if (push) {
        if (!bot.pushed) sound.play('relay', 0.36, 1 + lane * 0.12)
        // The closer Miles gets, the faster they retreat. Funnel into separate seats at the door.
        bot.forward += dt * Math.min(8.6, (2.1 - gap) * 8)
        bot.side = approach(bot.side, lane * 2.15 + across * 0.4, dt * 1.5)
        if (bot.forward >= doorway) {
          this.muted++
          this.room.update(this.muted, i)
          sound.play('gate', 0.8, 0.9 + 0.18 * this.muted)
        }
      } else if (Math.hypot(gap, across) > 0.95) {
        // Unattended bots drift back to Kim, but never out of reach.
        bot.forward = approach(bot.forward, 0.45 * lane, dt * (0.69 + lane * 0.13))
        bot.side = approach(bot.side, lane * 2.5 + 0.65 * Math.sin(this.clock * 1.45 + i * 2), dt * 0.98)
      }
      bot.pushed = push
      Object.assign(bot.body, plaza(bot.forward, bot.side))
      this.carts[i].update(city, bot.body, this.elapsed + i, push, bot.forward >= doorway)
    }
  }

  protected play(dt: number) {
    const { runner, controls, sound } = this.crew
    if (this.phase === 'intro' || this.phase === 'offer') this.contact.attention = interview
    if (this.phase === 'intro') {
      this.face(dt, this.job, 'idle')
      this.carts.forEach((cart, i) => cart.update(this.crew.city, this.bots[i].body, this.elapsed + i, false, false))
      if (!this.skipIntro() && sound.speaking) return
      this.contact.pose('text')
      this.phase = 'herd'
      this.room.update(0)
      this.clock = 0
    } else if (this.phase === 'herd') {
      runner.yawView = plazaYaw
      runner.move(dt, controls)
      this.herd(dt)
      if (this.muted === this.bots.length) {
        this.phase = 'quiet'
        this.clock = 0
      } else if (this.clock >= limit) this.fail('The stand-up ran over. Kim missed the rollback.')
    } else if (this.phase === 'quiet') {
      runner.freeze(plazaYaw, dt)
      runner.pose('idle')
      this.herd(dt)
      if (this.clock < 1.25) return
      this.room.update('restored')
      this.contact.pose('talk')
      sound.play('ding')
      this.phase = 'offer'
      this.say(2)
    } else if (!sound.speaking) this.finish()
  }

  override camera(camera: PerspectiveCamera) {
    const y = this.crew.city.ground(this.job)
    const fit = (width: number) => Math.atan(width / camera.aspect) * 360 / Math.PI
    if (this.phase === 'intro' || this.phase === 'offer') {
      const focus = camera.aspect < 1.55 ? 3 : 2.27
      return frameShot(camera, interview, y + 1.68, plaza(-2.9, focus), y + 1.35, Math.max(40, fit(0.36)))
    }
    const { forward, side } = local(this.crew.runner.position)
    const ahead = clamp(forward, -3.5, 6) * 0.27
    return frameShot(camera, plaza(-9 + ahead, side * 0.24), y + 8.1,
      plaza(2.25 + ahead, side * 0.24), y + 0.45, Math.max(55, fit(0.5)))
  }
}
