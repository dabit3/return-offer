import * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Progress } from './career'
import { IncidentDesk } from './incident-desk'
import { bearing, clamp, mix, offset, smoothstep, turn } from './math'
import { gripBar } from './reach'
import { Rollback } from './rollback'
import { spoken } from './voice'

const hut = { x: -1806, z: -5362, yaw: -1.66 }
const rig = offset(hut, hut.yaw, 0, -3.58)
const lane = (x: number) => offset(rig, hut.yaw, -1.04, x - 0.35)
const briefing = spoken('Priya', 'Support has fifty tickets. Forty-nine say we’re down. One says he likes it better this way. Get them back online.')
const restored = spoken('Priya', 'We’re back. We don’t blame people for outages here. So nobody say Dev’s name.')

export class IncidentReview extends Assignment {
  private rollback = new Rollback()
  private briefing = true
  private desk!: IncidentDesk
  private grab!: ReturnType<typeof gripBar>
  private focus = new T.Vector3()

  constructor(crew: Crew) {
    super(crew, {
      id: 'incidentreview', name: 'Everything Is Fine', area: 'Crissy Field', type: 'story',
      ...hut, payout: 0, result: 'Service restored',
      brief: 'Get support back online. Stop the ticket feed first, or roll back now and risk a jam.',
    }, 'priya', [briefing, restored], 'incident', ['motor', 'looseleaf', 'page', 'breaker', 'relay', 'decline', 'ding'])
  }

  override get spawn() { return { ...lane(0), yaw: hut.yaw } }

  override get result() {
    const r = this.rollback
    return this.job.result + '  ·  ' + (r.stopped ? 'Feed stopped' : 'Live rollback') + '  ·  This\u00a0try\u00a0' + r.time.toFixed(1) + '\u00a0s'
  }

  protected begin(progress: Progress) {
    const { city, runner } = this.crew
    this.briefing = true
    this.rollback = new Rollback()
    this.set.position.set(rig.x, city.ground(rig), rig.z)
    this.set.rotation.y = -hut.yaw
    this.desk ??= new IncidentDesk(this.set)
    this.desk.reset(progress.company ?? 'Your startup')
    this.grab ??= gripBar(runner.model, 'Right', new T.Vector3())
    this.block(rig, 2.95, 0.47, hut.yaw)
    this.contact.place(city, offset(hut, hut.yaw, -0.85), hut.yaw - 1.7)
    this.block(this.contact.position, 0.36)
    this.saveStage('Retry rollback', () => {
      this.rollback = new Rollback()
      this.desk.reset(progress.company ?? 'Your startup')
      runner.travel(this.spawn, hut.yaw)
    })
    this.say(1)
    this.crew.sound.play('looseleaf', 0.43, 1.2)
  }

  protected override get interactive() {
    return !this.briefing && !this.rollback.recovered
  }

  protected get task(): Objective {
    const title = this.job.name
    const r = this.rollback
    if (r.recovered) return { title, goal: '', dialogue: true }
    const plan = { goal: '← Stop the feed first, then roll back.', detail: 'Or roll back now: faster, but it can jam.' }
    if (this.briefing) return { title, ...plan, prompt: this.introPrompt, actionOnly: true }
    const task = { title, seconds: r.left, actionOnly: true }
    const pull = 'Hold and move left'
    const goal = r.gripping ? 'Keep holding and move left.' : 'Hold the switch while you move left.'
    if (r.stopped) return r.atSwitch || r.gripping ? {
      ...task, goal, detail: 'Feed stopped  ·  No more jams', progress: r.pull, prompt: pull,
    } : { ...task, goal: 'Move right to the rollback switch →', detail: 'Feed stopped  ·  No more jams' }
    if (r.jammed) return { ...task, goal: 'Jammed! Let go and try again.', detail: 'Or go left and stop the feed.' }
    if (r.gripping || r.atSwitch) return {
      ...task, goal: r.clearRun ? goal : r.gripping ? 'Too late. Let go!' : 'Wait for the next gap.',
      detail: r.clearRun ? 'Enough time before the burst. Go!' : r.printing ? 'Printing! Hands off.' : 'Not enough time before the burst.',
      progress: r.pull, prompt: r.clearRun ? pull : undefined,
    }
    if (r.atBrake) return {
      ...task, goal: 'Keep holding until the feed stops.', detail: 'Bursts can’t hurt you here.',
      progress: r.brake, prompt: 'Hold to stop feed',
    }
    return { ...task, ...plan }
  }

  protected play(dt: number) {
    const { runner, sound, controls } = this.crew
    const r = this.rollback
    this.contact.yaw = turn(this.contact.yaw, bearing(this.contact.position, runner.position), 6, dt)
    this.contact.pose(sound.speaking ? 'talk' : 'idle')
    if (this.briefing) {
      this.face(dt, this.contact.position, 'listen')
      if (this.skipIntro() || !sound.speaking) this.briefing = false
    } else if (r.recovered) {
      this.face(dt, this.contact.position, 'idle')
      if (!sound.speaking) this.finish()
      return
    } else {
      const from = r.x
      const printing = r.printing
      const event = r.step(dt, controls.steering, controls.down('KeyE', 'Enter'))
      if (!printing && r.printing) sound.play('looseleaf', 0.58, 1.7)
      if (event === 'jam') {
        this.mistake()
        sound.play('decline')
      }
      if (event === 'sweep') sound.play('page')
      if (event === 'grip') sound.play('relay', 0.5)
      if (event === 'stopped') sound.play('breaker')
      if (event === 'recovered') {
        sound.play('ding')
        this.say(2)
        this.clock = 0
      }
      if (event === 'timeout') {
        runner.rightGrip = undefined
        sound.loop('motor', 0)
        return this.fail('The outage spread. Stop the feed or pull left between bursts.')
      }
      this.move(dt, r.x - from)
    }
    sound.loop('motor', this.briefing || r.printing ? 0.21 : 0, 1.6)
    this.desk.update(r, this.elapsed, this.briefing)
  }

  private move(dt: number, dx: number) {
    const { runner } = this.crew
    const r = this.rollback
    const hand = r.recovered ? undefined : r.gripping ? this.desk.handle
      : r.brake && !r.stopped ? this.desk.brake : undefined
    const target = lane(r.x)
    const speed = Math.min(3.1, Math.abs(dx) / Math.max(0.001, dt))
    runner.position.x = target.x
    runner.position.z = target.z
    runner.freeze(hut.yaw + Math.sign(dx) * (hand ? 0.42 : Math.PI / 2), dt)
    runner.speed = speed
    runner.locomotion(speed)
    runner.rightGrip = hand ? () => this.grab(hand) : undefined
    if (hand) runner.attention = hand.getWorldPosition(this.focus)
  }

  override leave() {
    this.crew.runner.rightGrip = undefined
    super.leave()
  }

  override camera(cam: T.PerspectiveCamera) {
    const r = this.rollback
    const intro = this.briefing ? 1 - smoothstep(1.1, 3.8, this.clock) : 0
    const close = r.recovered ? smoothstep(0, 1.45, this.clock) : 0
    const narrow = clamp(1.6 - cam.aspect, 0, 1)
    const follow = mix(0.44, r.x * 0.32, narrow)
    const x = mix(mix(follow, 2.55, intro), 0, close)
    const range = 6.95 + 1.5 * narrow * (1 - close) - intro * 4.05 - close * 2.85 * clamp((cam.aspect - 0.5) * 2, 0, 1)
    const eye = offset(rig, hut.yaw, -range, x + 0.84)
    const focus = offset(rig, hut.yaw, -0.2, x)
    const y = this.set.position.y
    return frameShot(cam, eye, y + 2.66 - intro * 0.85, focus, y + 1.32 + 0.17 * intro + 0.65 * close,
      38 + 24 * narrow - 9 * close)
  }
}
