import type * as T from 'three'
import { Assignment, frameShot } from './assignment'
import type { Crew, Objective } from './assignment'
import { chair } from './dialogue'
import { clamp, damp, mix, offset, smoothstep } from './math'
import { finishLine, MovingDay, rows } from './moving-day'

type Phase = 'brief' | 'grid' | 'race' | 'ramp' | 'remote'

const path = [0, ...rows, finishLine]
const lanes = [1.74, ...rows.map((_, i) => i % 2 ? -3.3 : 3.3), 0]

// Gabe weaves around the office furniture and straightens up for the ramp.
function rivalLane(at: number) {
  for (let i = 1; i < path.length; i++) {
    if (at < path[i]) return mix(lanes[i - 1], lanes[i], smoothstep(path[i - 1] + 2, path[i] - 2, at))
  }
  return 0
}

export class ChairRace extends Assignment {
  private course: MovingDay
  private phase: Phase = 'brief'
  private at = 0
  private rival = 0
  private rivalSide = 1.74
  private speed = 0
  private side = 0
  private steering = 0
  private hit = -10
  private printer = false

  constructor(crew: Crew) {
    const course = new MovingDay(crew.city, crew.assets)
    super(crew, {
      id: 'chairs', name: 'Exit Velocity', area: 'Carolina St · Potrero Hill', type: 'gig', ...course.start,
      payout: 649, result: 'Home office stipend', brief: 'Race Gabe down Carolina Street and into the moving truck.',
    }, 'gabe', chair, 'chase', ['officewheels', 'wind', 'buzzer', 'spills', 'ding'])
    this.course = course
    this.closedStreet = course.street
    this.set.add(course.root)
  }

  protected begin() {
    this.phase = 'brief'
    this.at = this.rival = this.speed = this.steering = 0
    this.side = -1.74
    this.rivalSide = 1.74
    this.hit = -10
    this.printer = false
    this.course.reset()
    this.block(this.course.truck.position, 1.39, 3.85, this.course.start.yaw)
    this.block(this.course.point(finishLine + 2), 1.28, 2, this.course.start.yaw)
    this.crew.runner.pose('crossed', 0)
    this.contact.pose('seated', 0)
    this.lineUp()
    this.say(1, 3)
  }

  private lineUp() {
    const { seats } = this.course
    const swivel = this.phase === 'brief' ? 0.44 : 0
    this.course.seat(this.crew.runner, seats[0], 0, this.side, swivel)
    this.course.seat(this.contact, seats[1], 0, 1.74, -swivel)
  }

  protected override get interactive() {
    return this.phase === 'grid' || this.phase === 'race'
  }

  protected get task(): Objective {
    const title = this.job.name
    const steer = this.crew.controls.touch ? 'Steer with the left stick.' : 'Steer with A/D or ← →.'
    if (this.phase === 'brief') return { title, goal: 'Beat Gabe to the moving truck.', prompt: 'Skip briefing' }
    if (this.phase === 'grid') return { title, goal: steer + ' Dodge the office gear.', prompt: 'Push off' }
    if (this.phase === 'remote' || this.phase === 'ramp') return { title, goal: 'Collect your home office stipend.' }
    const hit = this.clock - this.hit < 0.84
    const position = this.at >= this.rival ? '1ST' : '2ND'
    const speed = Math.round(this.speed * 2.237)
    const finish = this.at > 162
    return {
      title, goal: finish ? 'Line up with the center of the ramp.' : steer + ' Beat Gabe to the ramp.',
      progress: this.at / finishLine, tracking: { ...this.course.point(this.at, this.side), yaw: this.course.start.yaw },
      cue: { text: hit ? 'PERFORMANCE REVIEW' : position + '    /    ' + speed + ' MPH', warning: hit },
      destination: finish ? this.course.truck.position : undefined, direct: true, lift: 4.1,
    }
  }

  private wheels(volume: number) {
    const { sound } = this.crew
    sound.loop('officewheels', 0.54 * volume, 0.74 + this.speed * 0.052)
    sound.loop('wind', 0.019 * this.speed * volume, 0.72 + this.speed * 0.034)
  }

  private race(dt: number) {
    const { runner, controls, sound } = this.crew
    const { seats } = this.course
    this.steering = damp(this.steering, controls.steering * 5.6, 8.4, dt)
    this.side = clamp(this.side + this.steering * dt, -4.42, 4.42)
    const slope = this.course.pitch(this.at, this.side, 1.35)
    const gravity = -9.81 * Math.sin(slope)
    this.speed = Math.max(3.5, this.speed + (gravity - 0.2 - 0.0034 * this.speed ** 2) * dt)
    const next = this.at + this.speed * dt
    const collision = this.course.collide(this.at, next, this.side, this.clock)
    if (collision && this.clock - this.hit > 0.65) {
      this.speed *= 0.64
      this.hit = this.clock
      sound.play('spills')
      if (collision === 'copier' && !this.printer) {
        this.say(8, 9)
        this.printer = true
      }
    }
    this.course.scatter(this.clock)
    // Compare the finish times even if both racers cross in the same frame.
    const time = this.clock - Math.max(0, next - finishLine) / this.speed
    this.at = Math.min(finishLine, next)
    this.rival = 5.8 * time + 0.265 * time ** 2
    // Give the other chair room to pass, including a close finish on the ramp.
    const lane = rivalLane(this.rival)
    const gap = Math.abs(this.rival - this.at)
    if (gap < 1.8 && Math.abs(lane - this.side) < 1.08) {
      const direction = this.rivalSide < this.side ? -1 : 1
      const clearance = (1 - smoothstep(0.94, 1.8, gap)) * 1.08
      this.rivalSide = clamp(this.side + direction * Math.max(clearance, direction * (lane - this.side)), -4.48, 4.48)
    } else this.rivalSide = lane
    const recovery = this.clock - this.hit
    const spin = smoothstep(0, 0.84, recovery) * Math.PI * 2
    const turn = Math.atan2(this.steering, this.speed) * 0.78
    runner.pose(recovery < 1.18 ? 'dodge' : 'panic')
    this.contact.pose('yell')
    this.course.seat(runner, seats[0], this.at, this.side, turn + spin, 0.028 * this.steering)
    this.course.seat(this.contact, seats[1], this.rival, this.rivalSide, Math.atan(rivalLane(this.rival + 1) - lane))
    this.wheels(1)
    if (this.rival >= finishLine || this.at >= finishLine) {
      this.wheels(0)
      if (this.rival >= finishLine) {
        this.fail('Gabe got the good chair. Dodge the equipment.', 10)
      } else if (Math.abs(this.side) > 1.31) {
        this.fail('Missed the ramp. Aim for the yellow rails.', 5)
      } else {
        this.phase = 'ramp'
        this.clock = 0
        sound.play('whoosh')
        return
      }
      runner.pose('panic', 0)
    }
  }

  private coast() {
    const { runner, sound } = this.crew
    const { seats } = this.course
    const progress = 1 - Math.max(0, 1 - this.clock / 1.6) ** 2
    const swivel = smoothstep(0.7, 1.65, this.clock) * Math.PI
    this.course.seat(runner, seats[0], finishLine + 5.7 * progress, this.side * (1 - progress), swivel)
    const remaining = (1 - smoothstep(0, 1.6, this.clock)) * (finishLine - this.rival)
    const lane = mix(this.rivalSide, 2.42, smoothstep(0, 1.36, this.clock))
    this.course.seat(this.contact, seats[1], finishLine - remaining, lane, -0.63)
    if (this.clock < 1.6) return
    this.phase = 'remote'
    this.clock = 0
    sound.clear()
    sound.play('ding')
    this.say(4)
    this.say(6, 7)
    this.contact.pose('seated')
    runner.pose('crossed')
  }

  protected play(dt: number) {
    const { sound, runner } = this.crew
    if (this.phase === 'brief') {
      runner.pose(sound.line?.speaker === 'Miles' ? 'panic' : 'crossed')
      this.contact.pose(this.clock > 6 ? 'yell' : 'seated')
      if (sound.speaking && !this.use) return
      sound.clear()
      this.phase = 'grid'
      this.lineUp()
    } else if (this.phase === 'grid') {
      if (!this.use && this.crew.controls.forward <= 0) return
      this.phase = 'race'
      this.clock = 0
      this.speed = 3.6
      sound.play('buzzer', 0.68)
    } else if (this.phase === 'race') {
      this.race(dt)
    } else if (this.phase === 'ramp') {
      this.coast()
    } else {
      const speaks = sound.line?.speaker === 'Miles'
      runner.pose(speaks ? 'panic' : 'crossed')
      this.contact.pose(speaks ? 'crossed' : 'seated')
      if (!sound.speaking) {
        this.dismount()
        this.finish()
      }
    }
  }

  private dismount() {
    const { city, runner } = this.crew
    const yaw = this.course.start.yaw
    for (const actor of [runner, this.contact]) actor.root.rotation.set(0, 0, 0)
    const end = this.phase === 'remote'
    runner.travel(end ? this.course.point(finishLine - 1.6, -2) : runner.position, yaw)
    this.contact.place(city, this.course.point(finishLine - 1.65, 2.34), yaw - Math.PI / 2)
    this.contact.pose('crossed')
  }

  override leave() {
    if (this.status !== 'done') this.dismount()
    super.leave()
  }

  override camera(camera: T.PerspectiveCamera) {
    if (this.status === 'done') return false
    const { runner, sound } = this.crew
    const yaw = this.course.start.yaw
    if (this.phase === 'brief') {
      if (this.clock < 2.63) {
        const eye = this.course.point(5.2 - this.clock * 0.46, -0.1)
        return frameShot(camera, eye, runner.position.y + 0.58, this.course.start, runner.position.y + 0.8, 43)
      }
      const miles = sound.line?.speaker === 'Miles'
      const actor = miles ? runner : this.contact
      const p = actor.position
      const eye = offset(p, yaw, 1.52, miles ? 1.2 : -1.2)
      return frameShot(camera, eye, p.y + 1.1, p, p.y + 1.05, 36)
    }
    if (this.phase === 'remote' && sound.line?.speaker === 'Gabe') {
      const gabe = this.contact.position
      const eye = offset(gabe, yaw, 1.38, -1.85)
      return frameShot(camera, eye, gabe.y + 1.04, gabe, gabe.y + 0.92, 40)
    }
    if (this.phase === 'ramp' || this.phase === 'remote') {
      const eye = this.course.point(finishLine - 2.94 + 5.13 * smoothstep(0.28, 1.84, this.clock),
        -1.7 + 1.65 * smoothstep(0, 1.72, this.clock))
      const p = runner.position
      if (this.phase === 'remote') {
        const near = this.course.point(finishLine + 3.02)
        return frameShot(camera, near, p.y + 1.2, p, p.y + 0.94, 40)
      }
      return frameShot(camera, eye, p.y + 1.13, p, p.y + 0.86, 47)
    }
    const speed = this.speed / 18
    const shake = this.phase === 'race' ? 0.075 * (1 - smoothstep(0, 0.5, this.clock - this.hit)) : 0
    const follow = this.phase === 'grid' ? 0 : smoothstep(0, 1.3, this.clock)
    const lateral = this.side * follow
    const eye = this.course.point(this.at - mix(4.67, 3.31 + 0.41 * speed, follow), lateral - this.steering * 0.076)
    const front = this.course.point(this.at + 3.7, lateral * 0.77)
    const y = this.crew.city.ground(eye) + 1.67 + shake * Math.sin(this.clock * 91)
    frameShot(camera, eye, y, front, this.crew.city.ground(front) + 0.79, 51 + speed * 7)
    camera.rotateZ(this.steering * 0.006)
    return true
  }
}
