import type { PerspectiveCamera } from 'three'
import { Vehicle } from './actors'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import { DevinSession } from './devin'
import { attendance } from './dialogue'
import { checkpoint, driveway, entrance } from './driveway'
import { bearing, clamp, distance, offset, smoothstep } from './math'

const title = 'Return to Office'
const windowSeconds = 19
const stop = -3.78
const spacing = 6.14
const delays = [0.83, 1.32, 0.59, 1.03]
type Phase = 'brief' | 'code' | 'read' | 'open' | 'meeting'

export class Attendance extends Assignment {
  private gate: ReturnType<typeof entrance>
  private booth: ReturnType<typeof checkpoint>
  private phase: Phase = 'brief'
  private cars: { vehicle: Vehicle, at: number }[]
  private admitted = 0
  private wifi = false
  private verified = false
  private remaining = windowSeconds
  private session = new DevinSession('workplace / attendance.ts', [
    'I found two data sources for attendance.',
    'What counts as a day in the office?',
  ], [
    {
      prompt: 'Count badges at the parking gate.',
      summary: 'Each employee counts once per day.',
      patch: ['const scans = await gate.entries(today)', 'return unique(scans, "employeeId").length'],
    },
    {
      prompt: 'Count devices on the office Wi-Fi.',
      summary: 'Phones and laptops connect separately.',
      patch: ['const log = await wifi.clients(today)', 'return unique(log, "deviceId").length'],
    },
  ])

  constructor(crew: Crew) {
    const gate = entrance(crew.city)
    super(crew, {
      id: 'attendance', type: 'gig', name: title, area: 'SoMa', yaw: gate.yaw,
      ...offset(gate, gate.yaw, -1.18, -3.52),
      keywords: 'Natoma St vibe coding with Devin RTO parking',
      payout: 0, result: 'Attendance submitted',
      brief: 'Use Devin to record office attendance. Get all four cars through the gate by nine.',
    }, 'priya', attendance, 'mission', ['click', 'relay', 'ding', 'decline', 'gate', 'engine'])
    this.gate = gate
    this.closedStreet = '9507000'
    this.booth = checkpoint(gate, crew.city, crew.assets)
    this.closedDriveway = this.booth.crossing
    crew.scene.add(this.booth.root)
    for (const body of this.booth.obstacles) crew.collision.objects.add(body)
    crew.collision.objects.add(this.booth.barrier)
    this.cars = (['sedan', 'hatch', 'car', 'wagon'] as const).map(kind => {
      const vehicle = new Vehicle(crew.assets, kind, true)
      this.set.add(vehicle.root)
      return { vehicle, at: 0 }
    })
    this.reader(false)
  }

  override get spawn() {
    const point = offset(this.gate, this.gate.yaw, -3.63, -3.29)
    return { ...point, yaw: bearing(point, this.job) }
  }

  override show(available: boolean, dt: number) {
    super.show(available, dt)
    this.booth.root.visible = distance(this.crew.runner.position, this.gate) < 210
  }

  protected begin() {
    this.phase = this.failedBefore ? 'code' : 'brief'
    this.session.reset()
    this.wifi = false
    this.remaining = windowSeconds
    this.admitted = 0
    this.booth.arm.rotation.z = 0
    this.crew.collision.objects.delete(this.booth.barrier)
    this.reader(false)
    for (const [i, car] of this.cars.entries()) {
      car.at = stop - i * spacing
      car.vehicle.speed = 0
      car.vehicle.brake(true)
      car.vehicle.place(this.crew.city, driveway(this.gate, car.at), this.gate.yaw)
    }
    if (this.phase === 'brief') this.say(1, 4)
  }

  private reader(green: boolean) {
    this.verified = green
    const color = this.booth.led.material.color
    if (green) color.setRGB(0.09, 3.6, 0.54)
    else color.setRGB(3.7, 0.08, 0.03)
  }

  private get attendance() {
    return this.admitted * (this.wifi ? 2 : 1)
  }

  override get result() {
    const source = this.wifi ? 'devices' : 'badges'
    return 'Reported attendance   ' + (100 * this.attendance / this.cars.length) + '%   ·   ' + this.attendance + ' ' + source
  }

  protected override get interactive() {
    return this.phase === 'code' || ((this.phase === 'read' || this.phase === 'open') && this.admitted < this.cars.length)
  }

  protected get task(): Objective {
    if (this.phase === 'code') return this.session.objective
    if (this.phase === 'brief' || this.phase === 'meeting') {
      return { title, goal: 'Meet Priya on Natoma Street.', dialogue: true }
    }
    const reading = this.phase === 'read'
    const source = this.wifi ? 'Wi-Fi devices' : 'Badges'
    return {
      title, goal: source + '   ' + this.attendance + '      ·      Cars   ' + this.admitted + ' / ' + this.cars.length,
      seconds: this.admitted === this.cars.length ? undefined : this.remaining,
      progress: this.admitted / this.cars.length,
      cue: reading && this.verified ? { text: 'VERIFIED' } : undefined,
      prompt: reading ? 'Raise gate on green' : undefined,
    }
  }

  private change(phase: Phase) {
    this.phase = phase
    this.clock = 0
  }

  private queue(dt: number) {
    const { sound } = this.crew
    if (this.phase === 'read') {
      if (this.verified && this.use) {
        this.admitted++
        this.change('open')
        sound.play('relay')
        sound.play('gate', 0.52)
      } else if (this.use) {
        this.clock = 0
        sound.play('decline', 0.72)
      } else if (!this.verified && this.clock >= delays[this.admitted] + (this.wifi ? 0.34 : 0)) {
        this.reader(true)
        sound.play('ding', 0.68)
      }
    }
    if (this.admitted < this.cars.length) {
      this.remaining -= dt
      if (this.remaining <= 0) {
        sound.loop('engine', 0)
        return this.fail('9:00 AM   ·   ' + this.admitted + ' of 4 checked in.', 10)
      }
    }
    if (this.phase === 'open') {
      const lift = smoothstep(0, 0.72, this.clock)
      const lower = smoothstep(2.27, 2.94, this.clock)
      this.booth.arm.rotation.z = 1.48 * (lift - lower)
      if (this.clock >= 2.94) {
        this.reader(false)
        if (this.admitted === this.cars.length) {
          this.change('meeting')
          this.say(5, 9)
        } else this.change('read')
      }
    }
  }

  private drive(dt: number) {
    let nearest = Infinity
    for (const [i, car] of this.cars.entries()) {
      const { vehicle, at } = car
      if (i < this.admitted) {
        if (i < this.admitted - 1 || this.clock > 0.46 || this.phase !== 'open') {
          vehicle.speed = Math.min(5.72, vehicle.speed + 4.9 * dt)
          car.at += vehicle.speed * dt
        }
      } else {
        // The waiting cars advance one car length while the barrier is up.
        const gap = this.phase === 'open' ? 1 - smoothstep(0.54, 2.83, this.clock) : 0
        car.at = stop - spacing * (i - this.admitted + gap)
      }
      const delta = car.at - at
      nearest = Math.min(nearest, Math.abs(car.at))
      if (delta === 0) continue
      const p = driveway(this.gate, car.at)
      const steer = (p.yaw - vehicle.yaw) * 2.7 / delta
      vehicle.place(this.crew.city, p, p.yaw)
      vehicle.roll(delta, steer)
      vehicle.brake(delta < 0.55 * dt)
    }
    this.crew.sound.loop('engine', 0.095 * clamp(1 - nearest / 28, 0, 1), this.phase === 'open' ? 1.28 : 0.82)
  }

  protected play(dt: number) {
    const { sound } = this.crew
    const speaker = sound.line?.speaker
    this.contact.pose(speaker === 'Priya' ? 'talk' : 'idle')
    if (this.phase === 'brief' || this.phase === 'meeting') {
      this.face(dt, this.job, speaker === 'Miles' ? 'talk' : 'idle')
      if (!sound.speaking) {
        if (this.phase === 'brief') this.change('code')
        else {
          sound.loop('engine', 0)
          return this.finish()
        }
      }
    } else if (this.phase === 'code') {
      this.face(dt, this.job, 'text')
      const requested = this.code(this.session)
      if (requested !== undefined) {
        this.wifi = requested === 1
        this.change('read')
      }
    } else {
      this.face(dt, this.booth.reader, 'text')
      this.queue(dt)
    }
    if (this.status === 'running') this.drive(dt)
  }

  override camera(cam: PerspectiveCamera) {
    const { runner, sound, city } = this.crew
    const line = sound.line?.audio
    const wide = clamp(1.16 / cam.aspect, 1, 1.95)
    const point = (at: number, side: number) => offset(this.gate, this.gate.yaw, at, side)
    const street = (at: number, side: number, y: number, focus: number, shift: number, height: number, fov: number) => {
      const eye = point(at, side)
      const target = point(focus, shift)
      return frameShot(cam, eye, city.ground(eye) + y, target, city.ground(target) + height, fov * wide)
    }
    if (this.phase === 'code') return this.session.camera(cam, runner.position, this.spawn.yaw)
    if (line === 'attendance02') return street(5.9 - 0.24 * this.clock, 4.67, 3.3, -6.6, -0.3, 1.12, 43)
    if (line === 'attendance03') return street(5.2, -3.7, 2.11, 6, 5, 1.08, 27)
    if (this.phase === 'read' || this.phase === 'open') {
      return street(3.36, 3.18, 2.25, -3.1, -0.61, 1.07, 39)
    }
    if (this.phase === 'meeting' && this.clock < 5.96) {
      return street(3.2 + this.clock * 0.8, -3.91, 3.37, 18 + this.clock, 1.66 + this.clock, 0.89, 36)
    }
    const priya = sound.line?.speaker === 'Priya'
    const target = priya ? this.contact.position : runner.position
    const yaw = bearing(target, priya ? runner.position : this.contact.position)
    const eye = offset(target, yaw, 1.42, priya ? -0.72 : 0.74)
    return frameShot(cam, eye, target.y + 1.53, target, target.y + (priya ? 1.41 : 1.53), 32 * wide)
  }

  override leave() {
    super.leave()
    this.crew.collision.objects.add(this.booth.barrier)
    this.booth.arm.rotation.z = 0
    this.reader(false)
  }
}
