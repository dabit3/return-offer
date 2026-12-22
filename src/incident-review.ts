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
const briefing = spoken('Priya', 'Support has fifty copies of the same ticket. At least the team ships consistently. Let’s get customers back online.')
const restored = spoken('Priya', 'Customers are back. Leave the incident timeline up. The next hire should know what actually happened.')

export class IncidentReview extends Assignment {
  private rollback = new Rollback()
  private briefing = true
  private desk!: IncidentDesk
  private grab!: ReturnType<typeof gripBar>
  private focus = new T.Vector3()

  constructor(crew: Crew) {
    super(crew, {
      id: 'incidentreview', name: 'Everything Is Fine', area: 'Crissy Field', type: 'story',
      ...hut, payout: 0, result: 'Beta service restored',
      brief: 'Cut the ticket feed at the Warming Hut or risk a faster live rollback.',
    }, 'priya', [briefing, restored], 'incident', ['motor', 'looseleaf', 'page', 'breaker', 'relay', 'decline', 'ding'])
  }

  override get spawn() { return { ...lane(0), yaw: hut.yaw } }

  override get result() {
    const r = this.rollback
    return this.job.result + '  ·  ' + (r.stopped ? 'Feed stopped' : 'Live rollback') + ' in ' + r.time.toFixed(1) + ' s'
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
    const routes = '← Stop the feed   •   Roll back live →'
    if (this.briefing) return {
      title, goal: 'Tickets are burying the switch.', detail: routes, prompt: this.introPrompt, actionOnly: true,
    }
    const task = { title, seconds: r.left, actionOnly: true }
    const detail = r.stopped ? 'Feed stopped  ·  No more jams' : r.printing ? 'Printing! Wait for a gap.'
      : 'Next burst in ' + r.untilBurst.toFixed(1) + ' s'
    if (r.jammed) return { ...task, goal: 'Jammed! Let go and try again.', detail: 'Stop the feed on the left to play safe.' }
    if (r.gripping && !r.clearRun) return { ...task, goal: 'Let go before the switch jams!', detail }
    if (r.gripping && !r.pile) return {
      ...task, goal: 'Drag the switch to LAST GOOD.', detail, progress: r.pull, prompt: 'Keep holding and move left',
    }
    if (r.atSwitch) return {
      ...task,
      goal: r.gripping ? 'Clearing the switch…' : r.clearRun ? 'Grab the switch and pull left.' : 'Wait for a fresh gap or go left.',
      detail, prompt: !r.clearRun ? undefined : r.pile ? 'Hold to clear tickets' : 'Hold and pull left',
    }
    if (r.stopped) return { ...task, goal: 'Move right to the rollback switch →', detail }
    if (r.atBrake) return {
      ...task, goal: 'Stop the printer to prevent jams.',
      detail: r.brake ? 'Braking  ·  ' + Math.floor(r.brake * 100) + '%' : 'Or go right for a faster rollback.',
      progress: r.brake, prompt: 'Hold to stop feed',
    }
    return { ...task, goal: routes, detail: this.crew.controls.touch ? 'Drag your left thumb to move.' : 'Move left or right along the rail.' }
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
    const follow = mix(0.44, r.x - 0.18, narrow)
    const x = mix(mix(follow, 2.55, intro), 0, close)
    const range = 6.95 - intro * 4.05 - close * 2.85 * clamp((cam.aspect - 0.5) * 2, 0, 1)
    const eye = offset(rig, hut.yaw, -range, x + 0.84)
    const focus = offset(rig, hut.yaw, -0.2, x)
    const y = this.set.position.y
    return frameShot(cam, eye, y + 2.66 - intro * 0.85, focus, y + 1.32 + 0.17 * intro + 0.65 * close,
      38 + 24 * narrow - 9 * close)
  }
}
