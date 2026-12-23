import * as T from 'three'
import { contact } from './actors'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import type { Street } from './city'
import type { Obstacle } from './collision'
import { Courier } from './courier'
import { courier, sidecar } from './dialogue'
import { bearing, clamp, distance, offset, smoothstep, turn } from './math'
import { reachArm } from './reach'
import { roadPose } from './streets'

type Phase = 'brief' | 'chase' | 'locked' | 'call' | 'lunch'
type Sensor = 'clear' | 'warning' | 'scanning' | 'escape'
const limit = 155
const failures = {
  slow: 'The cart outran you. Sprint between scans.',
  spotted: 'The scan caught you moving. Freeze on red.',
}
const durations = { clear: 3.05, warning: 0.91, scanning: 1.16, escape: 2.76 }

export class Delivery extends Assignment {
  private road: Street
  private robot: Courier
  private barrier!: Obstacle
  private phase: Phase = 'brief'
  private sensor: Sensor = 'clear'
  private countdown = 0
  private slip: 'slow' | 'spotted' | 'missed' = 'slow'
  private at = 0
  private hand = this.contact.model.getObjectByName('RightHand')!
  private collect = reachArm(this.contact.model, 'Right')
  private handle = new T.Vector3()
  private elbow = new T.Vector3()
  private wrist = new T.Vector3()

  constructor(crew: Crew) {
    const road = crew.city.streets.get('13064000')!
    super(crew, {
      id: 'burrito', name: 'Contactless', area: 'Valencia St', type: 'gig', ...roadPose(road, 23, 2.98),
      payout: 24, result: 'Lunch recovered', brief: 'Intercept Kyle’s burrito before it reaches the airport.',
    }, 'kyle', [...sidecar, ...courier], 'mission', ['sweep', 'paperbag', 'trill', 'motor', 'decline', 'ding', 'brakes'])
    this.road = road
    this.closedStreet = road.id
    this.robot = new Courier(crew.assets)
    const truck = crew.assets.object('foodtruck', 5.84)
    const spot = roadPose(road, 22.8, 6.02)
    truck.position.set(spot.x, crew.city.ground(spot), spot.z)
    truck.rotation.y = Math.PI - spot.yaw
    truck.add(contact(4.3, 8.6, 0.82))
    this.set.add(truck, this.robot.root)
  }

  protected begin() {
    const { runner } = this.crew
    this.phase = 'brief'
    this.at = 28
    this.sensor = 'clear'
    this.countdown = 2.35
    this.slip = 'slow'
    this.robot.root.add(this.robot.bag)
    this.robot.bag.position.set(-0.054, 0.883, 0)
    this.robot.bag.rotation.set(0, -Math.PI / 2, 0)
    this.robot.signal('airport')
    this.barrier = this.block(this.job, 0.395, 0.54)
    this.block(roadPose(this.road, 22.8, 6.02), 1.65, 2.95, this.job.yaw)
    this.advance(0, 0)
    runner.focusAhead = 0.5
    this.say(1, 3)
  }

  private get inReach() {
    return distance(this.crew.runner.position, this.robot.root.position) <= 3.1
  }

  protected override get interactive() {
    return this.phase === 'chase' || (this.phase === 'locked' && !this.crew.sound.speaking)
  }

  protected get task(): Objective {
    const title = this.job.name
    const { sound, controls } = this.crew
    if (this.phase === 'brief') return { title, goal: 'Find out what happened to lunch.' }
    if (this.phase === 'locked') return {
      title, goal: 'Verify the recipient.', prompt: sound.speaking ? undefined : 'Call burrito',
    }
    if (this.phase === 'call') return { title, goal: 'Waiting for the burrito to pick up…' }
    if (this.phase === 'lunch') return { title, goal: 'Give Kyle his lunch.' }
    const detected = this.sensor === 'escape'
    const scanning = this.sensor === 'warning' || this.sensor === 'scanning'
    const sprint = controls.touch ? 'Push the stick all the way to sprint.' : 'Sprint with Shift. Freeze on red.'
    const near = this.inReach
    const goal = near ? 'You caught it. Stop the cart!' : detected ? 'It saw you! Keep running.' : scanning ? 'Release movement until the scan ends.' : sprint
    const cue = near ? { text: 'STOP THE CART' } : scanning ? { text: 'FREEZE', warning: true } : { text: detected ? 'SPOTTED   /   RUN' : 'SPRINT' }
    return {
      title, goal, cue, destination: this.robot.root.position, direct: true, lift: 1.77,
      progress: clamp(1 - (this.at - 38) / (limit - 38), 0, 1),
      prompt: near ? 'Intercept delivery' : undefined,
    }
  }

  private advance(dt: number, speed: number) {
    const { city, sound, runner } = this.crew
    this.at += speed * dt
    const side = 1.92 + Math.sin(this.at / 6) * 0.57
    const p = roadPose(this.road, this.at, side)
    const yaw = p.yaw + Math.atan(0.095 * Math.cos(this.at / 6))
    const rise = city.ground(offset(p, yaw, 0.5)) - city.ground(offset(p, yaw, -0.5))
    const body = this.robot.root
    body.position.set(p.x, city.ground(p), p.z)
    body.rotation.set(Math.atan(rise), -yaw, 0.011 * Math.sin(this.at * 3), 'YXZ')
    Object.assign(this.barrier, { x: p.x, z: p.z, yaw })
    const sweep = this.sensor === 'warning' ? 0 : 1 - this.countdown / durations.scanning
    this.robot.animate(this.elapsed, speed, sweep)
    const volume = 0.33 / (1 + distance(runner.position, p) * 0.06)
    sound.loop('motor', speed > 0 ? volume : 0, 1.25 + speed * 0.065)
  }

  private scan(dt: number) {
    const { runner, sound } = this.crew
    this.countdown -= dt
    if (this.sensor === 'scanning' && runner.speed > 0.65) {
      this.sensor = 'escape'
      if (!this.inReach) this.slip = 'spotted'
      this.robot.signal('escape')
      sound.play('decline')
      sound.say(courier[1])
    } else if (this.countdown > 0) return
    else if (this.sensor === 'clear') {
      this.sensor = 'warning'
      this.robot.signal('warning')
      sound.play('sweep')
    } else if (this.sensor === 'warning') {
      this.sensor = 'scanning'
      this.robot.signal('scanning')
    } else {
      this.sensor = 'clear'
      this.robot.signal('airport')
      sound.play('ding', 0.43)
    }
    this.countdown = durations[this.sensor]
  }

  private follow(dt: number) {
    const { city, runner, sound } = this.crew
    const kyle = this.contact
    const end = this.phase === 'chase' ? runner.position : this.robot.root.position
    const close = this.phase === 'lunch'
    const goal = close ? offset(end, this.job.yaw!, -0.2, 0.72) : offset(end, this.job.yaw!, -0.74, 1.45)
    const span = distance(kyle.position, goal)
    if (span > 0.13) {
      const yaw = bearing(kyle.position, goal)
      const speed = Math.min(7.5, span * 4)
      kyle.place(city, offset(kyle.position, yaw, speed * dt), turn(kyle.yaw, yaw, 9, dt))
      kyle.locomotion(speed)
    } else {
      kyle.yaw = turn(kyle.yaw, bearing(kyle.position, runner.position), 9, dt)
      kyle.pose(sound.line?.speaker === 'Kyle' ? 'explain' : 'idle')
    }
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (this.phase !== 'lunch' || this.status === 'ready') return
    const time = this.status === 'done' ? 12 : this.clock
    if (time < 2.76) return
    const bag = this.robot.bag
    if (bag.parent === this.robot.root) {
      this.set.attach(bag)
      this.handle.copy(bag.position)
      this.handle.y += 0.394
      this.elbow.set(0.2, -1, 0.67).transformDirection(this.contact.model.matrixWorld)
    }
    const take = smoothstep(2.76, 3.35, time)
    const lower = smoothstep(3.6, 4.4, time)
    this.hand.getWorldPosition(this.wrist).lerp(this.handle, take * (1 - lower))
    this.collect(this.wrist, this.elbow)
    if (time < 3.35) return
    this.hand.getWorldPosition(bag.position)
    bag.position.y -= 0.394
  }

  private intercept() {
    const { runner, sound } = this.crew
    this.phase = 'locked'
    this.clock = 0
    const curb = offset(this.robot.root.position, this.job.yaw!, -0.98, -0.98)
    runner.travel(curb, bearing(curb, this.robot.root.position))
    runner.focusAhead = 0
    this.robot.signal('locked')
    sound.loop('motor', 0)
    sound.play('brakes', 0.28, 1.37)
    sound.clear()
    sound.say(courier[2])
  }

  protected play(dt: number) {
    const { controls, sound, runner } = this.crew
    const bot = this.robot.root.position
    if (this.phase === 'brief') {
      this.face(dt, this.clock < 3 ? this.job : bot, sound.line?.speaker === 'Miles' ? 'talk' : 'idle')
      this.advance(dt, 3.8 * smoothstep(3, 4.1, this.clock))
      if (sound.speaking) return
      this.phase = 'chase'
      this.clock = 0
      runner.yawView = bearing(runner.position, bot)
      runner.pitch = -0.14
      sound.say(courier[0])
    }
    this.follow(dt)
    if (this.phase === 'chase') {
      const near = this.inReach
      this.walk(dt, bot)
      if ((near || this.inReach) && (this.use || controls.down('KeyE'))) return this.intercept()
      if (near || this.inReach) this.slip = 'missed'
      this.scan(dt)
      const speed = this.sensor === 'escape' ? 15.6 : this.sensor === 'scanning' ? 1.7 : 3.6
      this.advance(dt, speed)
      if (this.at >= limit) {
        sound.loop('motor', 0)
        this.fail(this.slip === 'missed'
          ? 'You reached the cart but didn’t stop it. Press ' + controls.actionLabel + ' beside it.' : failures[this.slip], 7)
      }
      return
    }
    this.robot.animate(this.elapsed, 0, 0)
    if (this.phase === 'locked') {
      this.face(dt, bot, this.clock < 1 ? 'pick' : 'text')
      if (!sound.speaking && this.use) {
        this.phase = 'call'
        this.clock = 0
        this.robot.signal('call')
        sound.play('trill')
      }
    } else if (this.phase === 'call') {
      this.face(dt, bot, 'phone')
      if (this.clock > 1.52 && !sound.speaking) {
        if (this.clock < 3.4) sound.say(courier[3])
        else {
          this.phase = 'lunch'
          this.clock = 0
          this.robot.signal('verified')
          sound.play('take')
          sound.say(courier[4])
          this.say(4, 6)
        }
      }
    } else {
      this.face(dt, this.contact.position, sound.line?.speaker === 'Miles' ? 'shrug' : 'idle')
      if (this.clock >= 3.35 && this.clock - dt < 3.35) sound.play('paperbag')
      if (!sound.speaking) this.finish()
    }
  }

  override camera(camera: T.PerspectiveCamera) {
    if (this.status !== 'running' || this.phase === 'chase') return false
    const yaw = this.job.yaw!
    const bot = this.robot.root.position
    const { sound, runner } = this.crew
    if (this.phase === 'brief') {
      if (this.clock < 3.53) {
        const eye = offset(this.job, yaw, -2.63 + this.clock * 0.13, -2.1)
        return frameShot(camera, eye, this.contact.position.y + 1.51, this.job, this.contact.position.y + 1.16, 41)
      }
      const eye = offset(bot, yaw, -1.95 - this.clock * 0.17, -1.86)
      return frameShot(camera, eye, bot.y + 1.12, bot, bot.y + 0.68, 38)
    }
    if (this.phase === 'call' && this.clock < 1.73) {
      const eye = offset(bot, yaw, -0.84 + this.clock * 0.072, 0.28)
      const focus = offset(bot, yaw, 0, 0.062)
      return frameShot(camera, eye, bot.y + 1.25, focus, bot.y + 1.085, 42)
    }
    if (this.phase === 'call' || (this.phase === 'lunch' && sound.line?.speaker === 'Miles')) {
      const eye = offset(runner.position, yaw, 1.69, 0.24)
      return frameShot(camera, eye, runner.position.y + 1.53, runner.position, runner.position.y + 1.41, 36)
    }
    if (this.phase === 'lunch' && sound.line?.speaker === 'Kyle') {
      const kyle = this.contact.position
      const eye = offset(kyle, yaw, -2.28, -1.23)
      return frameShot(camera, eye, kyle.y + 1.36, kyle, kyle.y + 1.18, 39)
    }
    const eye = offset(bot, yaw, -3.98 + 0.44 * smoothstep(0, 4, this.clock), 0.28)
    return frameShot(camera, eye, bot.y + 1.39, bot, bot.y + 0.98, 40)
  }
}
