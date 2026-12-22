import type { PerspectiveCamera } from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job } from './career'
import type { Obstacle } from './collision'
import { firstHireLines } from './dialogue'
import { approach, bearing, clamp, turn, type Point } from './math'
import { conferenceRoom, decoy, meetingBot, doorway, plaza, plazaYaw, type Spot } from './conference-room'

export const firstHire: Job = {
  id: 'firsthire', name: 'Headcount of One', area: 'Ferry Plaza', type: 'story',
  ...plaza(-3, 2.55), yaw: plazaYaw, payout: 0, result: 'First engineer hired',
  brief: 'Herd the meeting bots into the conference room so Kim can finish her rollback.',
}

const limit = 45
const starts = [3.5, 1.3, 4.8]
const post = { forward: 1.9, side: 0 }
const reach = 1.8
// The lane locks after a different wait each try, so Miles has to watch for red instead of counting.
const aimTimes = [1.3, 0.8, 1.7]
// How far off center a charge can end, wide enough to reach Miles at the front corners of the doorway strip.
const mouth = 2.9
// Three charges, each locking sooner and rolling faster. The first two bounce off the door.
const charges = 3
const lockTimes = [0.45, 0.37, 0.32]
const rushes = [12, 14, 16]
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

interface Bot extends Spot {
  pushed: boolean
  body: Obstacle
}

export class FirstHire extends Assignment {
  private phase: 'intro' | 'herd' | 'quiet' | 'offer' = 'intro'
  private room
  private carts
  private bots: Bot[] = []
  private muted = 0
  private next?: Bot
  // With two muted, the last bot stops running away and charges at Miles.
  private last: 'wait' | 'aim' | 'lock' | 'charge' | 'caught' = 'wait'
  private timer = 0
  private heading = Math.PI
  private target: Spot = { forward: doorway, side: 0 }
  private bumped = false
  private tries = 0
  private beeps = 0
  private beep?: ReturnType<Crew['sound']['play']>
  private closest = Infinity
  private was?: Spot
  private dodges = 0
  private recoil = 0
  private detour?: Spot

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
    this.last = 'wait'
    this.timer = 0
    this.heading = Math.PI
    this.bumped = false
    this.tries = 0
    this.closest = Infinity
    this.was = undefined
    this.dodges = 0
    this.recoil = 0
    this.detour = undefined
    this.next = undefined
    this.room.guide()
    this.room.point()
    this.room.lure()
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
    const finale = this.phase === 'herd' && this.muted === 2
    return {
      title, goal: this.phase === 'quiet' ? 'All quiet. Kim is rolling back.'
        : finale ? 'Last bot charges 3 times. Dodge every charge.' : 'Walk behind the bots to herd them in.',
      feedback: finale && this.bumped ? 'It caught you. Move left or right when the lane turns red.' : undefined,
      cue: finale ? this.warning : this.phase === 'herd' ? this.lead
        : this.phase === 'quiet' && this.closest < 1.5 ? { text: 'CLOSE ONE' } : undefined,
      detail: this.muted + ' / 3 muted' + (finale ? '  ·  ' + this.dodges + ' / ' + charges + ' dodged'
        : this.phase === 'quiet' ? '' : '  ·  Rollback paused'),
      seconds: this.phase === 'herd' ? limit - this.clock : undefined, progress: this.muted / this.bots.length,
    }
  }

  private get lead() {
    const bot = this.next
    if (!bot) return
    const player = local(this.crew.runner.position)
    const behind = bot.forward - player.forward > 0.6 && Math.abs(bot.side - player.side) < reach
    return { text: bot.pushed ? 'KEEP WALKING' : behind ? 'WALK FORWARD' : 'GET BEHIND THE BOT' }
  }

  private get warning() {
    if (this.recoil > 0) return { text: 'DODGED · ' + (charges - this.dodges) + ' MORE' }
    if (this.last === 'wait') return { text: this.standing(local(this.crew.runner.position)) ? 'GET READY' : 'STAND IN THE DOORWAY' }
    if (this.last === 'aim') return { text: 'WAIT FOR RED' }
    return { text: this.last === 'caught' ? 'CAUGHT' : 'STEP ASIDE', warning: true }
  }

  private mute(i: number) {
    this.muted++
    this.room.update(this.muted, i)
    this.crew.sound.play('gate', 0.8, 0.9 + 0.18 * this.muted)
  }

  private standing(player: Spot) {
    return player.forward > decoy.forward && Math.abs(player.side) < decoy.side
  }

  // Small slices with Miles moving too, so a dodge counts the same at any frame rate once the lane is red.
  private race(dt: number, bot: Bot, i: number, player: Spot) {
    const slices = this.last === 'lock' || this.last === 'charge' ? Math.ceil(dt * 60 - 1e-6) : 1
    const from = this.was ?? player
    for (let n = 1; n <= slices && bot.forward < doorway; n++) {
      this.charge(dt / slices, bot, i, {
        forward: from.forward + (player.forward - from.forward) * n / slices,
        side: from.side + (player.side - from.side) * n / slices,
      })
    }
  }

  private charge(dt: number, bot: Bot, i: number, player: Spot) {
    const { sound } = this.crew
    const enter = (state: typeof this.last) => {
      this.last = state
      this.timer = 0
      this.beep?.source.stop()
      this.beep = undefined
    }
    this.timer += dt
    this.recoil -= dt
    const ahead = player.forward - bot.forward
    const across = player.side - bot.side
    const standing = this.standing(player)
    const level = Math.min(this.dodges, charges - 1)
    if (this.last === 'wait' || this.last === 'caught') {
      // After a bounce, roll back around the side away from Miles.
      const goal = this.detour ?? post
      const away = Math.hypot(goal.forward - bot.forward, goal.side - bot.side)
      const step = Math.min(away, dt * (this.detour ? 7 : 5))
      const next = away ? {
        forward: bot.forward + (goal.forward - bot.forward) * step / away,
        side: bot.side + (goal.side - bot.side) * step / away,
      } : goal
      const gap = Math.hypot(ahead, across)
      const clear = Math.hypot(player.forward - next.forward, player.side - next.side)
      if (clear > 0.95 || clear > gap) Object.assign(bot, next)
      if (this.detour && away - step < 0.05) this.detour = undefined
      const left = Math.hypot(post.forward - bot.forward, post.side - bot.side)
      if (this.last === 'caught') {
        if (this.timer > 0.8) enter('wait')
      } else if (standing && left < 0.05 && this.timer > 0.6) {
        enter('aim')
        this.tries++
        this.beeps = 0
        this.beep = sound.play('relay', 0.6, 0.8)
      }
    } else if (this.last === 'aim') {
      // Follow Miles until the lane locks, but always finish inside the doorway.
      const slope = across / Math.max(1, ahead)
      const end = this.dodges < charges - 1 ? doorway - 0.3 : doorway
      this.target = { forward: end, side: clamp(bot.side + (end - bot.forward) * slope, -mouth, mouth) }
      const aim = aimTimes[(this.tries - 1) % aimTimes.length]
      // Beeps come faster as the lock nears. Each cuts off the last, so the horn is never buried.
      while (this.beeps < 6 && this.timer >= aim * Math.sqrt((this.beeps + 1) / 7)) {
        this.beeps++
        this.beep?.source.stop()
        this.beep = sound.play('relay', 0.3, 1 + 0.1 * this.beeps)
      }
      if (!standing) enter('wait')
      else if (this.timer >= aim) {
        enter('lock')
        // Hold longer when Miles stands closer, so he gets as long to react anywhere in the doorway.
        this.timer = -Math.max(0, doorway - 1 - player.forward) / rushes[level]
        sound.play('horn', 0.6, 1.5)
      }
    } else {
      if (this.last === 'lock' && this.timer >= lockTimes[level]) {
        enter('charge')
        this.closest = Infinity
        sound.play('whoosh', 0.7)
      }
      if (this.last === 'charge') {
        const forward = this.target.forward - bot.forward
        const side = this.target.side - bot.side
        const left = Math.hypot(forward, side)
        const step = Math.min(1, dt * rushes[level] / left)
        bot.forward += forward * step
        bot.side += side * step
        if (step === 1 && this.dodges === charges - 1) return this.mute(i)
        if (step === 1) {
          this.dodges++
          this.recoil = 0.8
          this.detour = { forward: 5.2, side: player.side < bot.side ? 3.2 : -3.2 }
          sound.play('bump', 0.7, 0.6)
          return enter('wait')
        }
      }
      const near = Math.hypot(player.forward - bot.forward, player.side - bot.side)
      if (this.last === 'charge') this.closest = Math.min(this.closest, near)
      if (near < 0.85) {
        this.bumped = true
        this.mistake()
        sound.play('bump', 0.8)
        enter('caught')
      }
    }
    const facing = this.last === 'wait' || this.last === 'aim' || this.last === 'caught'
      ? Math.atan2(across, ahead) : Math.atan2(this.target.side - bot.side, this.target.forward - bot.forward)
    this.heading = turn(this.heading, facing, 9, dt)
  }

  private herd(dt: number) {
    const { runner, sound, city } = this.crew
    const player = local(runner.position)
    for (const [i, bot] of this.bots.entries()) {
      const lane = i - 1
      const gap = bot.forward - player.forward
      const across = bot.side - player.side
      const inside = bot.forward >= doorway
      const last = !inside && this.muted === 2
      const push = !inside && !last && gap > 0 && gap < 2.1 && Math.abs(across) < reach
      if (inside) {
        bot.forward = approach(bot.forward, doorway + 1.25, dt * 2.8)
        bot.side = approach(bot.side, lane * 1.92, dt * 3)
      } else if (last) {
        this.race(dt, bot, i, player)
      } else if (push) {
        if (!bot.pushed) sound.play('relay', 0.36, 1 + lane * 0.12)
        // The closer Miles gets, the faster they retreat. Funnel into separate seats at the door, without slipping off to the side.
        bot.forward += dt * Math.min(8.6, (2.1 - gap) * 8)
        const seat = clamp(lane * 2.15 + across * 0.4, player.side - 1.5, player.side + 1.5)
        bot.side = approach(bot.side, seat, dt * 1.5)
        if (bot.forward >= doorway) this.mute(i)
      } else if (Math.hypot(gap, across) > 0.95) {
        // Unattended bots drift back to Kim, but never out of reach.
        bot.forward = approach(bot.forward, 0.45 * lane, dt * (0.69 + lane * 0.13))
        bot.side = approach(bot.side, lane * 2.5 + 0.65 * Math.sin(this.clock * 1.45 + i * 2), dt * 0.98)
      }
      bot.pushed = push
      Object.assign(bot.body, plaza(bot.forward, bot.side))
      this.carts[i].update(city, bot.body, this.elapsed + i, push, bot.forward >= doorway,
        last && bot.forward < doorway ? this.heading : undefined)
    }
    this.was = player
    this.room.point(this.phase === 'herd' ? player : undefined)
    const loose = this.muted < 2 ? this.bots.filter(bot => bot.forward < doorway) : []
    const away = (bot: Bot) => Math.hypot(bot.forward - player.forward, bot.side - player.side)
    // Keep pointing at one bot unless Miles starts pushing another.
    if (!this.next || !loose.includes(this.next) || loose.some(bot => bot.pushed) && !this.next.pushed) {
      this.next = loose.find(bot => bot.pushed) ?? loose.sort((a, b) => away(a) - away(b))[0]
    }
    this.room.guide(this.next && !this.next.pushed ? { forward: this.next.forward - 1.7, side: this.next.side } : undefined)
    const last = this.muted === 2 ? this.bots.find(bot => bot.forward < doorway) : undefined
    this.room.lure(last, this.standing(player),
      this.last === 'wait' || this.last === 'caught' ? undefined : this.target, this.last !== 'aim',
      this.last === 'aim' ? 0.5 + 0.5 * Math.sin(this.timer * (6 + 3.5 * this.timer))
        : this.last === 'wait' ? 0.5 + 0.5 * Math.sin(this.elapsed * 5) : 1)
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
      if (this.last === 'caught') {
        runner.freeze(plazaYaw, dt)
        runner.pose('scratch')
      } else runner.move(dt, controls)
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
