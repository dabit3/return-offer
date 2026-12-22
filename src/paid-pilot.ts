import type * as T from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Job } from './career'
import { angleDelta, bearing, clamp, distance, mix, offset, type Point } from './math'
import { DispatchSlip, PilotRoute } from './pilot-route'
import { parkPoint, parkYaw, southPark } from './south-park'
import { spoken } from './voice'

export const paidPilotJob: Job = {
  id: 'paidpilot', name: 'Paid Pilot', area: 'South Park', type: 'story',
  ...parkPoint(48, 0), yaw: parkYaw, payout: 0, result: '$500 paid pilot signed',
  brief: 'Run a dispatch slip between two walking meetings before the same order ships twice.',
}

const dialogue = [
  spoken('Carmen', 'Five hundred bucks for the pilot. That’s more than my chef makes in a shift, so don’t tell him. Get Kim’s signature before my order ships twice.'),
  spoken('Kim', 'Keep up and I’ll sign. I gave up chairs in March. I have a newsletter about it.'),
  spoken('Kim', 'Signed! Beat that robot back to Carmen!'),
  spoken('Carmen', 'So I paid five hundred dollars, and you ran it over here yourself. Your automation sounds out of breath.'),
  spoken('Carmen', 'You sent two robots. Great. You automated the mistake.'),
]

const pace = 1.65
const signingDistance = 4
const signingGap = 1.1
const minStrideRatio = 0.55
const downhill = parkYaw + Math.PI
const along = (p: Point) => (p.x - southPark.x) * Math.sin(parkYaw) - (p.z - southPark.z) * Math.cos(parkYaw)
type Phase = 'pickup' | 'intercept' | 'signed' | 'return' | 'invoice'

export class PaidPilot extends Assignment {
  private kim = this.character('kim')
  private phase: Phase = 'pickup'
  private kimX = 0
  private direction = -1
  private matching = false
  private pauseHint?: string
  private greeted = false
  private signed = 0
  private meters = 0
  private checkpoint?: { position: Point, elapsed: number, kimX: number, direction: number }
  private deadline = 0
  private route: PilotRoute
  private slip = new DispatchSlip()

  constructor(crew: Crew) {
    super(crew, paidPilotJob, 'carmen', dialogue, 'launch', ['click', 'ding', 'decline'])
    this.route = new PilotRoute(crew, (['casey', 'dev', 'blake', 'juno', 'kyle'] as const)
      .map(name => this.character(name)), this.character('max'))
    this.set.add(this.kim.root, this.route.root)
  }

  override get spawn() { return { ...parkPoint(53, 0), yaw: downhill } }
  override get result() { return '$500 invoice   ·   Fully automated   ·   Miles ran ' + Math.round(this.meters) + ' m' }

  protected begin() {
    this.phase = 'pickup'
    this.meters = this.signed = 0
    this.matching = this.greeted = false
    this.pauseHint = undefined
    this.checkpoint = undefined
    this.kimX = 14
    this.direction = -1
    this.meetings(0)
    this.slip.sign(0)
    this.slip.give(this.contact)
    for (const person of this.route.queue) this.block(person.position, 0.32)
    this.route.reset()
    this.say(1)
  }

  override leave() {
    this.slip.remove()
    super.leave()
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    if (!this.set.visible) return
    this.kim.animate(dt, this.crew.sound, this.matching && !this.pauseHint ? this.slip.tip : undefined)
    this.route.animate(dt, this.elapsed)
    if (this.status === 'failed') this.route.parade(along(this.contact.position), this.clock)
  }

  private get carmenX() {
    return 36 + Math.abs(12 - (this.elapsed * 1.48) % 24)
  }

  private meetings(dt: number) {
    const { city } = this.crew
    const uphill = (this.elapsed * 1.48) % 24 >= 12
    this.contact.place(city, parkPoint(this.carmenX, 0.95), uphill ? parkYaw : downhill)
    this.contact.locomotion(1.48)
    this.kimX += this.direction * pace * dt
    if (this.kimX <= 4.5) this.direction = 1
    if (this.kimX >= 15.5) this.direction = -1
    this.kim.place(city, parkPoint(this.kimX, 1), this.direction > 0 ? parkYaw : downhill)
    this.kim.locomotion(pace)
  }

  private get nearKim() { return distance(this.crew.runner.position, this.kim.position) < 2.45 }

  override get objective(): Objective | undefined {
    if (this.status !== 'failed') return super.objective
    return { title: this.job.name, goal: 'Return the signed slip to Carmen.', prompt: 'Retry return leg' }
  }

  protected override get interactive() {
    return this.phase === 'pickup' || this.phase === 'intercept' || this.phase === 'return'
  }

  protected get task(): Objective {
    const title = this.job.name
    const carmen = this.contact.position
    switch (this.phase) {
      case 'pickup': return {
        title, goal: 'Catch Carmen for the dispatch slip.', detail: 'Carmen first, then Kim. They won’t stop walking.',
        destination: carmen, direct: true,
        prompt: distance(this.crew.runner.position, carmen) < 2.3 ? 'Take dispatch slip' : undefined,
      }
      case 'intercept': {
        const near = this.nearKim
        const hint = this.pauseHint
        return {
          title, goal: near ? 'Walk forward alongside Kim.' : 'Catch Kim on her walking meeting.',
          detail: this.matching || this.signed ? 'Signature  ·  ' + Math.floor(this.signed * 100) + '%' : 'Dispatch #204  ·  Needs a signature',
          prompt: near ? this.matching ? 'Keep holding' : 'Hold to match stride' : undefined,
          cue: hint ? { text: hint, warning: true } : this.matching ? { text: 'SIGNING  /  KEEP WALKING' } : undefined,
          progress: this.signed, destination: this.kim.position, direct: true,
        }
      }
      case 'signed': return {
        title, goal: 'Beat the second dispatch to Carmen.', detail: 'Time the gap or go left. Spill costs 2 seconds.',
        cue: { text: 'SIGNED  /  #204' }, destination: carmen, direct: true,
      }
      case 'return': return {
        title, goal: 'Sprint to Carmen before #204 ships twice.',
        cue: this.route.cue, seconds: this.deadline - this.clock, destination: carmen, direct: true,
      }
      case 'invoice': return {
        title: 'Invoice #204', invoiceTotal: '$500', goal: 'Fully automated',
        detail: 'Miles ran ' + Math.round(this.meters) + ' m',
      }
    }
  }

  private strideHint(gap: number) {
    const { controls, runner } = this.crew
    if (runner.lift) return 'LAND BESIDE KIM'
    if (controls.forward <= 0) return 'PAUSED  /  MOVE FORWARD'
    const heading = runner.yawView + Math.atan2(controls.side, controls.forward)
    const turn = angleDelta(heading, this.direction > 0 ? parkYaw : downhill)
    if (Math.cos(turn) < minStrideRatio) return turn < 0 ? 'TURN LEFT WITH KIM' : 'TURN RIGHT WITH KIM'
    if (controls.forward < minStrideRatio) return 'PUSH FURTHER FORWARD'
    if (gap > signingGap) return 'CATCH UP TO KIM'
    if (gap < -signingGap) return 'LET KIM CATCH UP'
    return 'KEEP WALKING TO MATCH PACE'
  }

  private intercept(dt: number) {
    const { controls, runner, sound } = this.crew
    if (!this.greeted && distance(runner.position, this.kim.position) < 8) {
      this.greeted = true
      this.say(2)
    }
    const action = controls.down('KeyE', 'Enter')
    const holding = this.nearKim && action
    if (holding && !this.matching) {
      // Turn onto the longer stretch of the path so there is room to sign.
      this.direction = this.kimX > 10 ? -1 : 1
      runner.yawView = this.direction > 0 ? parkYaw : downhill
      this.slip.give(this.kim)
      sound.play('click')
    } else if (!holding && this.matching) {
      this.slip.give(runner)
    }
    this.matching = holding
    const before = along(runner.position)
    const gap = (this.kimX - before) * this.direction
    runner.look(dt, controls)
    // Match Kim instead of walking or sprinting, but still require movement input.
    runner.move(dt, controls, undefined, 1, holding ? clamp(pace + gap * 1.7, 0.6, 4) : undefined)
    const stride = (along(runner.position) - before) * this.direction
    this.pauseHint = undefined
    if (!holding || !this.nearKim || controls.forward <= 0 || runner.lift || Math.abs(gap) > signingGap ||
      stride < pace * dt * minStrideRatio || stride > pace * dt * 1.55) {
      if (!this.nearKim && (this.signed || action && this.greeted)) this.pauseHint = 'GET CLOSER TO KIM'
      else if (holding) this.pauseHint = this.strideHint(gap)
      if (holding) this.slip.liftPen()
      return
    }
    this.signed = Math.min(1, this.signed + stride / signingDistance)
    this.slip.sign(this.signed)
    if (this.signed < 1) return
    this.matching = false
    this.slip.give(runner)
    this.phase = 'signed'
    this.clock = 0
    runner.yawView = parkYaw
    runner.pitch = -0.25
    sound.play('ding')
    // The sprint starts in 1.5 seconds, so its cue cannot wait behind earlier lines.
    sound.clear()
    this.say(3)
  }

  private dispatch() {
    this.clock = 0
    this.phase = 'return'
    const { x, z } = this.crew.runner.position
    this.deadline = distance(this.crew.runner.position, this.contact.position) / 6 + 1.6
    this.route.start()
    this.checkpoint ??= { position: { x, z }, elapsed: this.elapsed, kimX: this.kimX, direction: this.direction }
    this.crew.sound.play('bell')
  }

  override retryCheckpoint() {
    if (this.status !== 'failed' || !this.checkpoint) return false
    const { runner, sound } = this.crew
    this.status = 'running'
    this.failure = ''
    this.elapsed = this.checkpoint.elapsed
    this.kimX = this.checkpoint.kimX
    this.direction = this.checkpoint.direction
    this.meetings(0)
    runner.travel(this.checkpoint.position, parkYaw)
    runner.pitch = -0.25
    runner.pose('idle')
    sound.clear()
    this.dispatch()
    return true
  }

  protected play(dt: number) {
    const { runner, sound } = this.crew
    if (this.phase === 'invoice') {
      this.face(dt, this.contact.position, 'idle')
      if (!sound.speaking && this.clock >= 3) this.finish()
      return
    }
    this.meetings(dt)
    if (this.phase === 'signed') {
      this.face(dt, this.contact.position, 'idle')
      if (this.clock > 1.5) this.dispatch()
      return
    }
    const { x, z } = runner.position
    if (this.phase === 'intercept') this.intercept(dt)
    else this.walk(dt, this.phase === 'return' ? parkPoint(this.carmenX, 0) : undefined)
    this.meters += distance({ x, z }, runner.position)
    const atCarmen = distance(runner.position, this.contact.position) < 2.3
    if (this.phase === 'pickup' && atCarmen && (this.use || this.crew.controls.down('KeyE', 'Enter'))) {
      this.phase = 'intercept'
      this.slip.give(runner)
      sound.play('take')
    } else if (this.phase === 'return') {
      if (this.route.cross(this.clock, runner.position)) {
        this.deadline -= 2
        if (this.clock < this.deadline) this.mistake()
        sound.play('decline')
      }
      this.route.drive(mix(20, this.carmenX, Math.min(1, this.clock / this.deadline)))
      if (this.clock >= this.deadline) {
        this.fail('Two robots shipped #204. Kim’s signature is safe.', 5)
      } else if (atCarmen) {
        this.phase = 'invoice'
        this.clock = 0
        this.contact.yaw = bearing(this.contact.position, runner.position)
        this.contact.pose('talk')
        this.slip.give(this.contact)
        sound.play('ding')
        this.say(4)
      }
    }
  }

  override camera(camera: T.PerspectiveCamera) {
    if (this.status === 'failed') return this.route.failureShot(camera)
    const { runner } = this.crew
    if (this.matching && this.nearKim && !runner.firstPerson) {
      const focus = offset(this.kim.position, parkYaw, 0, -0.38)
      const eye = offset(focus, parkYaw, this.direction * 2.23, 1.15)
      return frameShot(camera, eye, this.kim.position.y + 1.85, focus, this.kim.position.y + 1.14,
        41 * clamp(1.2 / camera.aspect, 1, 1.8))
    }
    if (this.phase !== 'invoice') return false
    const focus = offset(runner.position, bearing(runner.position, this.contact.position),
      distance(runner.position, this.contact.position) / 2)
    const eye = offset(focus, bearing(runner.position, this.contact.position), -0.6, -3.2)
    return frameShot(camera, eye, runner.position.y + 1.5, focus, runner.position.y + 1.15,
      43 * clamp(1.2 / camera.aspect, 1, 1.8))
  }
}
