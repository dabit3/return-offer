import type * as T from 'three'
import type { Actor } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { companies } from './career'
import type { Progress } from './career'
import type { Street } from './city'
import { DevinSession } from './devin'
import { found } from './dialogue'
import { bearing, clamp, damp, distance, offset, smoothstep } from './math'
import { MeetingAgent } from './meeting-agent'
import { hurdles, office } from './office'
import { missionParking, roadPose } from './streets'

const title = 'Stealth Mode'
// Each timed stage has its own meter. A slow walk never eats into the drive.
const meter = 30
const start = 70
const finish = 139

type Phase = 'quit' | 'brief' | 'name' | 'tour' | 'collect' | 'attach' | 'boot' | 'code' |
  'ready' | 'pilot' | 'call' | 'unmute' | 'response' | 'customer'

export class Startup extends Assignment {
  private street: Street
  private phase: Phase = 'quit'
  private hq: ReturnType<typeof office>
  private agent: MeetingAgent
  private priya: Actor
  private remaining = meter
  private at = start
  private side = 5.7
  private speed = 0
  private steering = 0
  private stunned = 0
  private hits = 0
  private nextHurdle = 0
  private blameRobotaxi = false
  private session = new DevinSession('meetings / definitely-miles.ts', [
    'I’m in your work account. We should discuss your DMs.',
    'How do I pretend to be you at standup?',
  ], [
    {
      prompt: 'Talk like I just got back from Burning Man.',
      summary: 'Done. Every blocker is now a gift from the playa.',
      patch: ['await ego.dissolve({ at: "sunrise" })', 'return blockers.map(toLifeLesson)'],
    },
    {
      prompt: 'Say my robotaxi is holding me hostage.',
      summary: 'Done. Nobody in San Francisco will question this.',
      patch: ['await robotaxi.circle("Dolores Park")', 'return "Send help. And oat milk."'],
    },
  ])

  constructor(crew: Crew) {
    const { assets, city } = crew
    const street = city.streets.get(missionParking.street)!
    super(crew, {
      id: 'found', name: title, type: 'story', area: 'Mission District', ...roadPose(street, 53.32, street.halfWidth + 0.42),
      payout: 0, promotion: 'Startup founder', result: 'First paying customer',
      keywords: 'vibe coding with Devin SyncHole standup',
      brief: 'Quit Parallax, build a meeting agent with Devin and land your first customer.',
    }, 'casey', found, 'valley', ['meter', 'gate', 'ding', 'relay', 'motor', 'click', 'decline'])
    this.street = street
    this.closedStreet = street.id
    this.hq = office(assets, city, street)
    this.agent = new MeetingAgent(assets)
    this.priya = this.character('priya')
    this.set.add(this.hq.root, this.agent.root, this.priya.root)
  }

  private point(at: number, side: number) {
    return roadPose(this.street, at, side)
  }

  override get spawn() {
    return this.point(50.91, this.street.halfWidth + 2.16)
  }

  protected begin(progress: Progress) {
    this.phase = 'quit'
    this.session.reset()
    this.blameRobotaxi = false
    this.selected = Math.max(0, companies.indexOf(progress.company ?? ''))
    this.brand(companies.length)
    this.hq.unit.visible = true
    this.agent.computer.visible = false
    this.agent.update(0, false)
    this.parkAgent()
    this.priya.place(this.crew.city, this.point(finish + 2, 4.1), this.job.yaw! + Math.PI)
    this.priya.pose('idle')
    this.block(this.job, 0.34)
    for (const item of this.hq.obstacles) this.block(item, item.radius, item.halfLength, item.yaw)
    this.block(this.agent.root.position, 0.37)
  }

  private parkAgent() {
    this.at = start
    this.side = 5.7
    this.speed = this.steering = this.stunned = this.hits = this.nextHurdle = 0
    this.agent.place(this.crew.city, this.point(this.at, this.side), this.job.yaw! + Math.PI)
  }

  private brand(index: number) {
    this.hq.signs.forEach((sign, i) => { sign.visible = i === index })
  }

  private change(phase: Phase) {
    this.clock = 0
    this.phase = phase
  }

  private get target() {
    return this.phase === 'collect' ? this.hq.unit.position : this.agent.root.position
  }

  private get close() {
    return distance(this.target, this.crew.runner.position) < 2.12
  }

  private get stillTalking() {
    return this.crew.sound.line?.audio === 'found18'
  }

  private get unmuteTime() {
    return 7 - this.clock
  }

  protected override get interactive() {
    return ['quit', 'name', 'collect', 'attach', 'code', 'ready', 'pilot', 'unmute'].includes(this.phase)
  }

  protected get task(): Objective {
    const dialogue = this.phase === 'brief' || this.phase === 'call' || this.phase === 'response'
    const task: Objective = { title, goal: 'Meet Casey on Mission Street.', dialogue }
    switch (this.phase) {
      case 'quit':
        task.goal = 'Leave the AI lab to start a company.'
        task.prompt = 'Resign from Parallax'
        break
      case 'brief':
        task.prompt = this.introPrompt
        if (this.stillTalking) task.cue = { text: '28 MINUTES LATER' }
        break
      case 'name':
        task.goal = 'Name the company.'
        task.choices = { items: companies, selected: this.selected }
        task.prompt = 'File incorporation papers'
        break
      case 'tour':
        task.goal = this.venture.company + ', Inc.   ·   Tour the office.'
        task.prompt = this.introPrompt
        break
      case 'collect':
      case 'attach': {
        const collect = this.phase === 'collect'
        task.goal = collect ? 'Collect the production laptop.' : 'Carry the laptop to the robot.'
        task.destination = this.target
        task.direct = true
        task.lift = 1.26
        task.seconds = this.remaining
        if (this.close) task.prompt = collect ? 'Take laptop' : 'Connect to robot'
        break
      }
      case 'boot': task.goal = 'Connect your work account.'; break
      case 'code': return this.session.objective
      case 'ready':
        task.goal = 'Get the agent to Priya’s standup.'
        task.prompt = 'Start field test'
        break
      case 'pilot':
        task.goal = this.stunned > 0 ? 'Collision! Rebooting…' : this.crew.controls.touch || this.crew.controls.gamepad
          ? 'Drive with the left stick. Dodge scooters.' : 'WASD or arrows to drive. Dodge scooters.'
        task.seconds = this.remaining
        task.progress = (this.at - start) / (finish - start)
        task.tracking = this.point(this.at, this.side)
        task.destination = this.point(finish, 3.8)
        task.direct = true
        break
      case 'call': task.goal = 'Listen for a question.'; break
      case 'unmute':
        task.goal = 'Respond before Priya hangs up.'
        task.prompt = 'Unmute agent'
        task.seconds = this.unmuteTime
        break
      case 'response': task.goal = 'Pass for a human engineer.'; break
      case 'customer': task.goal = this.venture.company + '   ·   $30 monthly revenue'; break
    }
    return task
  }

  private walkTo(phase: 'collect' | 'attach') {
    const { runner } = this.crew
    const { x, z } = runner.position
    this.saveStage(phase === 'collect' ? 'Retry laptop pickup' : 'Retry installation', () => {
      runner.travel({ x, z }, runner.yaw)
      this.approach(phase)
    })
    this.approach(phase)
  }

  private approach(phase: 'collect' | 'attach') {
    this.change(phase)
    this.remaining = meter
    const { runner } = this.crew
    const p = phase === 'collect' ? this.hq.unit.position : this.agent.root.position
    runner.yawView = bearing(runner.position, p)
    runner.lastLook = 2
  }

  private assemble(dt: number) {
    const { runner, sound } = this.crew
    this.walk(dt, this.target)
    if (!this.close || !this.use) return
    if (this.phase === 'collect') {
      sound.play('take')
      this.hq.unit.visible = false
      runner.carry(true)
      this.walkTo('attach')
    } else {
      runner.carry(false)
      this.agent.computer.visible = true
      sound.play('relay')
      this.change('boot')
      this.say(10)
    }
  }

  private startDrive() {
    this.parkAgent()
    this.remaining = meter
    this.crew.runner.pose('text')
    this.crew.sound.play('ignition', 0.37, 1.34)
    this.change('pilot')
  }

  private pilot(dt: number) {
    const { controls, sound, city } = this.crew
    this.stunned = Math.max(0, this.stunned - dt)
    this.steering = damp(this.steering, controls.steering, 13, dt)
    this.speed = damp(this.speed, this.stunned ? 0 : Math.max(0, controls.forward) * 9.3, 4.6, dt)
    this.at = Math.min(finish, this.at + this.speed * dt)
    this.side = clamp(this.side + this.steering * dt * 5.6, 0.48, 6.8)
    sound.loop('motor', this.speed * 0.027, 0.85 + this.speed * 0.12)
    const hurdle = hurdles[this.nextHurdle]
    if (hurdle && this.at > hurdle.at - 0.82) {
      this.nextHurdle++
      if (Math.abs(this.side - hurdle.side) < 1.56) {
        sound.play('bump', 0.84)
        this.hits++
        this.stunned = 1.4
        this.remaining -= 3
        this.speed = 0
        this.side = hurdle.side > 3.5 ? hurdle.side - 1.85 : hurdle.side + 1.85
        if (this.hits === 3) {
          sound.loop('motor', 0)
          return this.fail('The agent spent the entire meeting rebooting.', 19)
        }
        this.mistake()
      } else sound.play('gate', 0.54, 1 + this.nextHurdle * 0.09)
    }
    const pose = this.point(this.at, this.side)
    const yaw = this.at === finish ? bearing(pose, this.priya.position) : pose.yaw + this.steering * 0.34
    this.agent.place(city, pose, yaw)
    if (this.at === finish) {
      this.priya.yaw = bearing(this.priya.position, pose)
      sound.loop('motor', 0)
      sound.play('ding')
      this.change('call')
      this.say(11)
    }
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    const phase = this.phase
    const talk = sound.line?.speaker
    this.agent.update(this.elapsed, talk === 'Agent', phase === 'call' || phase === 'unmute')
    this.priya.pose(talk === 'Priya' ? 'talk' : 'idle')
    this.priya.animate(dt, sound, this.agent.root.position)
    this.contact.pose(talk === 'Casey' ? 'explain' : phase === 'brief' ? 'listen' : 'idle')
    if (phase === 'collect' || phase === 'attach' || phase === 'pilot') {
      this.remaining -= dt
      if (this.remaining <= 0) {
        sound.loop('motor', 0)
        return this.fail('Meter expired. The office got towed.', 19)
      }
      if (phase === 'pilot') this.pilot(dt)
      else this.assemble(dt)
      return
    }
    const atOffice = phase === 'quit' || phase === 'brief' || phase === 'name' || phase === 'tour' || phase === 'customer'
    const pose = phase === 'code' ? 'text' : talk === 'Miles' ? 'debate' : 'nod'
    this.face(dt, atOffice ? this.job : this.agent.root.position, pose)
    if (phase === 'quit' && this.use) {
      this.change('brief')
      this.say(1, 6)
      sound.play('click')
    } else if (phase === 'brief' && (this.skipIntro() || !sound.speaking)) {
      this.change('name')
    } else if (phase === 'name') {
      const confirmed = this.select(companies.length)
      this.brand(this.selected)
      if (confirmed) {
        this.venture.company = companies[this.selected]
        this.change('tour')
        sound.play('ding')
        this.say(7, 9)
      }
    } else if (phase === 'tour' && (this.skipIntro() || !sound.speaking)) {
      sound.play('meter', 0.8)
      this.walkTo('collect')
    } else if (phase === 'boot' && !sound.speaking) {
      this.change('code')
    } else if (phase === 'code') {
      const change = this.code(this.session)
      if (change !== undefined) {
        this.blameRobotaxi = change === 1
        sound.play('ding')
        this.change('ready')
      }
    } else if (phase === 'ready' && this.use) {
      this.saveStage('Retry drive', () => this.startDrive())
      this.startDrive()
    } else if (phase === 'call' && !sound.speaking) {
      this.change('unmute')
      this.saveStage('Retry call', () => this.change('unmute'))
    } else if (phase === 'unmute') {
      if (this.unmuteTime <= 0) return this.fail('The agent was on mute for the entire meeting.', 19)
      if (this.use) {
        this.change('response')
        sound.play('click')
        if (this.blameRobotaxi) this.say(14, 15)
        else this.say(12, 13)
      }
    } else if (phase === 'response' && !sound.speaking) {
      this.change('customer')
      runner.travel(this.spawn, bearing(this.spawn, this.job))
      this.say(16, 18)
      sound.play('ding')
    } else if (phase === 'customer' && !sound.speaking) this.finish()
  }

  override camera(cam: T.PerspectiveCamera) {
    const phase = this.phase
    if (phase === 'collect' || phase === 'attach') return false
    const { runner, sound } = this.crew
    const bot = this.agent.root.position
    const yaw = this.job.yaw!
    const y = this.hq.unit.position.y - 0.708
    if (phase === 'pilot') {
      const eye = offset(bot, yaw, -4.6)
      return frameShot(cam, eye, bot.y + 2.32, offset(bot, yaw, 3.04), bot.y + 0.7, 54 + this.speed * 0.76)
    }
    if (phase === 'call' || phase === 'unmute' || phase === 'response') {
      if (phase === 'response' && sound.line?.speaker === 'Priya') {
        const at = this.priya.position
        const facing = bearing(at, bot)
        const eye = offset(at, facing, 1.38 + 0.026 * this.clock, -0.54)
        const target = offset(at, facing, 0.04, 0.085)
        return frameShot(cam, eye, at.y + 1.36, target, at.y + 1.43, 30 * clamp(1.16 / cam.aspect, 1, 1.85))
      }
      if (sound.line?.speaker === 'Priya') {
        const eye = offset(bot, bearing(bot, this.priya.position), -1.43, 2.32)
        return frameShot(cam, eye, bot.y + 1.48, this.priya.position, bot.y + 1.31, 39)
      }
      const eye = offset(bot, bearing(bot, this.priya.position), 1.64, 0.55)
      return frameShot(cam, eye, bot.y + 1.28, bot, bot.y + 1.13, 37 * clamp(1.0 / cam.aspect, 1, 1.9))
    }
    if (phase === 'code') return this.session.camera(cam, runner.position, bearing(runner.position, bot))
    if (phase === 'boot' || phase === 'ready') {
      const eye = offset(bot, yaw, -2.67, -2.12)
      return frameShot(cam, eye, bot.y + 1.26, offset(bot, yaw, -0.63, 0.46), bot.y + 1.18, 39)
    }
    if ((phase === 'brief' && !this.stillTalking) || phase === 'customer') {
      // Stay on the sidewalk side of the conversation for both reverse angles.
      const miles = sound.line?.speaker === 'Miles'
      const actor = miles ? runner.position : this.contact.position
      const other = miles ? this.contact.position : runner.position
      const facing = bearing(actor, other)
      const side = miles ? 1 : -1
      const move = smoothstep(0, 11, this.clock)
      const eye = offset(actor, facing, 1.28 - 0.145 * move, side * (0.426 - 0.12 * move))
      const focus = offset(actor, facing, 0.07, -side * Math.min(0.102, cam.aspect * 0.073))
      const height = actor.y + (miles ? 1.5 : 1.406)
      const fov = (miles ? 28 : 30) * clamp(1.08 / cam.aspect, 1, 1.85)
      return frameShot(cam, eye, actor.y + (miles ? 1.56 : 1.58), focus, height, fov)
    }
    if (phase === 'brief') {
      // Side-on from the sidewalk, so Miles is still in shot with the audience he has worn down.
      const facing = bearing(runner.position, this.contact.position)
      const middle = offset(runner.position, facing, distance(runner.position, this.contact.position) / 2)
      const eye = offset(middle, facing, 0.3, 4.1)
      return frameShot(cam, eye, runner.position.y + 1.95, middle, runner.position.y + 0.85, 52 * clamp(1.53 / cam.aspect, 1, 1.77))
    }
    if (phase === 'name' || phase === 'tour' || phase === 'quit') {
      const dolly = smoothstep(0, 6, this.clock)
      const eye = this.point(52.62 + 1.58 * dolly, this.street.halfWidth + 4.49)
      const focus = this.point(54.85 + 0.42 * dolly, this.street.halfWidth - 0.74)
      const fov = (50 + 6 * dolly) * clamp(1.53 / cam.aspect, 1, 1.77)
      return frameShot(cam, eye, y + 1.73 + 1.52 * dolly, focus, y + 1.35, fov)
    }
    return false
  }
}
