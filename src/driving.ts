import * as T from 'three'
import { modelNames, Vehicle } from './actors'
import type { Assets, Car } from './assets'
import type { City } from './city'
import { Cockpit } from './cockpit'
import { clearance, type Collision } from './collision'
import type { Controls } from './controls'
import { localStreet } from './directions'
import { angleDelta, bearing, clamp, damp, distance, mix, offset, smoothstep, turn } from './math'
import { Motorist } from './motorist'
import { seats } from './seats'
import type { Runner } from './runner'
import type { Sound } from './sound'
import { roadPose } from './streets'

interface Handling {
  acceleration: number
  limit: number
  steering: number
}

const chassis: Record<Car, Handling> = {
  coupe: { acceleration: 9.8, limit: 46, steering: 0.62 },
  sedan: { acceleration: 7.2, limit: 39, steering: 0.56 },
  car: { acceleration: 9.3, limit: 40, steering: 0.59 },
  hatch: { acceleration: 6.7, limit: 34, steering: 0.68 },
  wagon: { acceleration: 7.4, limit: 36, steering: 0.53 },
  van: { acceleration: 5.3, limit: 31, steering: 0.49 },
  pickup: { acceleration: 7.1, limit: 35, steering: 0.48 },
  bus: { acceleration: 4, limit: 27, steering: 0.45 },
}

export function approach(value: number, target: number, amount: number) {
  return value + clamp(target - value, -amount, amount)
}

export function throttle(speed: number, input: number, emergency: boolean, road: boolean, grade: number, stats: Handling, dt: number) {
  if (emergency) return approach(speed, 0, 18 * dt)
  if (input * speed < -0.01) return approach(speed, 0, 14.7 * dt)
  const limit = input < 0 ? 9.3 : road ? stats.limit : 13
  const force = input * stats.acceleration * (road ? 1 : 0.6)
  const drag = 0.013 * speed + Math.sign(speed) * (road ? 0.36 : 1.5)
  const slope = clamp(grade, -0.48, 0.48) * 6.1
  if (Math.abs(input) < 0.04) return approach(speed, 0, dt * Math.max(0.35, 1.55 + (slope + drag) * Math.sign(speed)))
  const target = limit * input
  if (Math.abs(speed) > Math.abs(target)) return approach(speed, target, dt * (road ? 1.8 : 5))
  const falloff = 1 - 0.84 * (speed / limit) ** 2
  const change = Math.max(0.35, Math.sign(input) * (force * falloff - drag - slope)) * dt
  return approach(speed, target, change)
}

export function lane(width: number) {
  return clamp(width * 0.46, 1.35, 2.23)
}

export class Driving {
  readonly cockpit: Cockpit
  readonly rider: Motorist
  private city: City
  private collision: Collision
  private runner: Runner
  private sound: Sound
  private personal: Vehicle
  private steer = 0
  private manual = 0
  private motion = 0
  private exit = false
  private jolt = 0
  private horn = 0
  private rpm = 0
  private lastShift = 0
  private reverseTime = 0
  private cameraLift = 0
  private cabinFocus = 0
  gear = 1
  active?: Vehicle

  constructor(scene: T.Scene, assets: Assets, city: City, collision: Collision, runner: Runner, sound: Sound) {
    this.city = city
    this.collision = collision
    this.runner = runner
    this.sound = sound
    this.cockpit = new Cockpit(scene, assets)
    this.rider = new Motorist(assets, 'miles')
    this.personal = new Vehicle(assets, 'coupe', true)
    this.personal.root.visible = false
    scene.add(this.personal.root)
  }

  private summon() {
    const runner = this.runner
    const nearest = this.city.closestStreet(runner.position, localStreet, 130)
    if (!nearest) return
    const { street, s } = nearest
    const side = lane(street.halfWidth)
    const toward = Math.cos(street.sample(s).yaw - runner.yawView) >= 0 || street.oneWay ? 1 : -1
    const car = this.personal
    for (const shift of [0, 5, -5, 10, -10, 16, -16, 22, -22, 34, -34]) {
      if (s + shift < 0 || s + shift > street.length) continue
      for (const sign of [toward, -toward]) {
        const p = roadPose(street, s + shift, sign * side)
        const yaw = p.yaw + (!street.oneWay && sign < 0 ? Math.PI : 0)
        if (!this.collision.fits(car, p, yaw)) continue
        car.place(this.city, p, yaw)
        car.root.visible = true
        this.collision.objects.add(car)
        return car
      }
    }
  }

  nearest(parked: Vehicle[]) {
    let candidate: Vehicle | undefined
    let best = 4.2
    for (const car of [this.personal, ...parked]) {
      if (!car.root.visible) continue
      const d = distance(this.runner.position, car)
      if (d < best) {
        best = d
        candidate = car
      }
    }
    return candidate
  }

  toggle(parked: Vehicle[]) {
    if (this.active) {
      this.exit = true
      if (Math.abs(this.active.speed) > 2) return 'Pulling over'
      this.disembark(this.active)
      return
    }
    const car = this.nearest(parked) ?? this.summon()
    if (!car) return 'Find a clear stretch of street to call a car'
    this.enter(car)
    return modelNames[car.kind] + '   /   W S  drive    A D  steer    B  view    F  exit'
  }

  enter(car: Vehicle) {
    this.active = car
    this.exit = false
    this.manual = this.reverseTime = this.steer = this.rpm = this.jolt = this.cameraLift = this.cabinFocus = 0
    this.gear = 1
    this.motion = car.yaw
    this.runner.root.visible = false
    this.runner.travel(car, car.yaw)
    this.runner.pitch = this.runner.firstPerson ? -0.112 : -0.21
    car.personalize()
    car.detail(true)
    this.sound.play('door', 0.55)
    this.sound.play(car.kind === 'car' ? 'unlock' : 'ignition', 0.46)
  }

  private disembark(car: Vehicle) {
    const p = offset(car, car.yaw, 0, -car.radius - 0.64)
    const q = offset(car, car.yaw, 0, car.radius + 0.64)
    const out = this.collision.blocked(p) && !this.collision.blocked(q) ? q : this.collision.safePoint(p)
    this.stop()
    this.runner.travel(out, car.yaw)
    this.sound.play('door', 0.6)
  }

  private stop() {
    const car = this.active
    if (car) {
      car.speed = 0
      car.brake(false)
      car.roll(0)
      car.body.rotation.set(0, 0, 0)
    }
    for (const track of ['engine', 'motor', 'wind', 'skid']) this.sound.loop(track, 0)
    this.active = undefined
    this.exit = false
    this.runner.root.visible = true
  }

  clear() {
    this.stop()
    this.collision.objects.delete(this.personal)
    this.personal.root.visible = false
  }

  private advance(car: Vehicle, dt: number, handbrake: boolean) {
    const yawRate = car.speed / (car.halfLength * 1.22) * Math.tan(this.steer) * (handbrake ? 1.58 : 1)
    const heading = car.yaw + clamp(yawRate, -1.96, 1.96) * dt
    this.motion = turn(this.motion, heading, handbrake && Math.abs(car.speed) > 6 ? 2.3 : 11, dt)
    const step = car.speed * dt
    const target = offset(car, this.motion, step)
    if (this.collision.fits(car, target, heading)) {
      car.place(this.city, target, heading)
      car.roll(step, this.steer)
      return
    }

    // Slide along a wall when the nose only just clips it.
    for (const sign of [-1, 1]) {
      const escape = offset(car, heading, step * 0.63, Math.abs(step) * sign * 0.67)
      const yaw = heading + Math.sign(step) * sign * dt * 0.78
      if (!this.collision.fits(car, escape, yaw)) continue
      car.place(this.city, escape, yaw)
      car.speed *= Math.exp(-dt * 3.3)
      this.motion = yaw
      car.roll(step * 0.66, this.steer)
      return
    }
    if (Math.abs(car.speed) > 2.3 && this.jolt < 0.08) {
      this.jolt = clamp(Math.abs(car.speed) / 19, 0.18, 1)
      this.sound.play('bump', this.jolt * 0.85)
    }
    car.speed = -Math.sign(car.speed) * Math.min(Math.abs(car.speed) * 0.14, 2.6)
    this.motion = car.yaw
  }

  update(dt: number, controls: Controls) {
    const car = this.active
    if (!car) return
    this.runner.look(dt, controls)
    const stats = chassis[car.kind]
    this.jolt = damp(this.jolt, 0, 6.7, dt)
    this.horn -= dt
    if (controls.pressed('KeyH') && this.horn <= 0) {
      this.horn = 0.45
      this.sound.play('horn', 0.64, car.kind === 'hatch' ? 1.4 : 1.02)
    }
    const road = this.city.closestStreet(car, localStreet, 20)
    const paved = !!road && road.distance < road.street.halfWidth + 1.12
    const brake = controls.down('Space') || this.exit
    const forward = this.exit ? 0 : controls.forward
    const side = this.exit ? 0 : controls.side
    const v = Math.abs(car.speed)
    const maxSteer = stats.steering / (1 + v ** 1.45 * 0.036)
    let angle = maxSteer * side
    this.manual = side || brake ? 0.45 : this.manual - dt
    // A small steering correction on gentle bends when the wheel is centered.
    if (road && this.manual <= 0 && car.speed > 5 && road.distance < road.street.halfWidth) {
      const direction = Math.cos(road.street.sample(road.s).yaw - car.yaw) > 0 ? 1 : -1
      const look = clamp(v * 0.57, 6.5, 19)
      const side = road.street.oneWay ? 0 : direction * lane(road.street.halfWidth)
      const aim = roadPose(road.street, road.s + direction * look, side)
      const error = angleDelta(car.yaw, bearing(car, aim))
      if (Math.abs(error) < 0.39 && distance(aim, car) > 0.82 * look) {
        angle = clamp(error * car.halfLength * 2.44 / look, -0.13, 0.13)
      }
    }
    this.steer = damp(this.steer, angle, side ? 6.9 : 10.6, dt)
    car.brake(brake || forward * car.speed < -0.25 || v < 0.25)
    const yaw = car.yaw
    const steps = Math.max(1, Math.ceil((v + 1) * dt / 0.36))
    for (let i = 0; i < steps; i++) {
      car.speed = throttle(car.speed, forward, brake, paved, car.root.rotation.x, stats, dt / steps)
      this.advance(car, dt / steps, brake)
    }
    this.runner.position.copy(car.root.position)
    this.runner.yaw = car.yaw
    if (this.runner.firstPerson) this.runner.yawView += angleDelta(yaw, car.yaw)
    const slip = Math.abs(angleDelta(this.motion, car.yaw))
    car.body.rotation.z = damp(car.body.rotation.z, -this.steer * clamp(v / 14, 0, 1) * 0.155, 6, dt)
    const tilt = brake || forward * car.speed < 0 ? -0.032 : 0.012 * forward
    car.body.rotation.x = damp(car.body.rotation.x, tilt * clamp(v / 4, 0, 1), 8, dt)
    this.updateSound(car, dt, slip, forward, brake)
    if (this.exit && Math.abs(car.speed) < 0.42) this.disembark(car)
  }

  private updateSound(car: Vehicle, dt: number, slip: number, forward: number, brake: boolean) {
    const v = Math.abs(car.speed)
    this.lastShift += dt
    const electric = car.kind === 'car'
    const next = Math.min(6, Math.max(1, Math.floor((v - 2.5) / 7) + 1))
    if (next !== this.gear && this.lastShift > 0.4) {
      if (!electric && next > this.gear) this.sound.play('shift', 0.22)
      this.gear = next
      this.lastShift = 0
    }
    const revs = electric ? 0.65 + v * 0.048 : 0.64 + 0.128 * (v - (next - 1) * 5.85)
    this.rpm = damp(this.rpm, clamp(revs, 0.55, 2), 6, dt)
    this.sound.loop(electric ? 'motor' : 'engine', 0.16 + Math.abs(forward) * 0.19, this.rpm)
    this.sound.loop('wind', Math.min(0.29, 0.009 * v), 0.8 + 0.024 * v)
    const skid = clamp((slip - 0.12) * 3 + (brake ? 0.66 : 0), 0, 1) * clamp((v - 4) / 8, 0, 1)
    this.sound.loop('skid', 0.43 * skid, 1.11 - skid * 0.27)
  }

  camera(camera: T.PerspectiveCamera, dt: number, car: Vehicle) {
    const runner = this.runner
    const passenger = car !== this.active
    const steer = passenger ? car.steering : this.steer
    const shock = passenger ? 0 : this.jolt
    if (runner.firstPerson) {
      this.cabinFocus = 0
      this.cockpit.camera(camera, car, runner, dt, steer, passenger ? 1 : this.gear,
        passenger ? 0.6 + car.speed * 0.027 : this.rpm, shock, passenger)
      return
    }
    const v = Math.abs(car.speed)
    const rate = clamp(v / 29, 0, 1)
    this.reverseTime = car.speed < -1 ? this.reverseTime + dt : 0
    const reverse = this.reverseTime > 0.45
    if (runner.lastLook > 1 && v > 0.5) {
      const follow = car.yaw + (reverse ? Math.PI : 0)
      runner.yawView = turn(runner.yawView, follow, reverse ? 4 : 5.6, dt)
      runner.pitch = damp(runner.pitch, -0.213 + rate * 0.089 + car.root.rotation.x * (reverse ? -0.66 : 0.66), 4.4, dt)
    }
    const yaw = runner.yawView
    // Zooming in brings the chase camera down to the beltline. Pull
    // the focus back when orbiting so the doors stay centred in view.
    const close = clamp(-runner.zoom / 1.76, 0, 1)
    // The final wheel stops frame the occupant while stopped or moving
    // slowly. Ease out to a road view as the driver accelerates.
    const detail = smoothstep(1.8, 3.56, -runner.zoom) * (1 - smoothstep(2, 11, v))
    this.cabinFocus = damp(this.cabinFocus, detail, 6.8, dt)
    const focus = this.cabinFocus
    const chase = 7.62 + Math.max(-1.76, runner.zoom) + car.halfLength - 2 + rate * .97
    const alignment = Math.abs(Math.cos(yaw - car.yaw))
    const radius = mix(chase, 3.42 + alignment * (car.halfLength - 1.1), focus) * clamp(1.2 / camera.aspect, 1, 1.58)
    const ahead = (1.12 + rate * 0.92) * (1 - close * (1 - alignment * alignment))
    const anchor = offset(car, yaw, ahead)
    const [seatX, seatY, seatZ] = seats[car.kind].hips
    const occupant = offset(car, car.yaw, .09 - seatZ, passenger ? -seatX : seatX)
    anchor.x = mix(anchor.x, occupant.x, focus)
    anchor.z = mix(anchor.z, occupant.z, focus)
    const y = car.root.position.y + mix((car.kind === 'van' ? 1.96 : 1.41) - close * .47, seatY + .546, focus)
    const pitch = clamp(runner.pitch, -0.97, 0.29)
    let end = radius
    let lift = 0
    const margin = 1.36 + rate * 2.4
    for (let s = 0.68; s < radius + 0.35; s += 0.35) {
      const p = offset(anchor, yaw, -s * Math.cos(pitch))
      const height = y - s * Math.sin(pitch) - this.city.ground(p)
      if (this.collision.building(p, 0.27, height)) { end = Math.max(1, s - 0.3); break }
      // Rise over passing traffic, even while the player is orbiting.
      // Pulling in here could put the camera inside our own vehicle.
      for (const body of this.collision.objects) {
        if (body === car || !body.height || height > body.height + .32) continue
        const gap = clearance(p, body, margin)
        if (gap >= margin) continue
        const rise = (body.height + .32 - height) * (1 - smoothstep(.38, margin, gap))
        lift = Math.max(lift, rise / Math.max(s, 2.6))
      }
    }
    this.cameraLift = Math.max(lift, damp(this.cameraLift, lift, 4.6, dt))
    const eye = offset(anchor, yaw, -end * Math.cos(pitch))
    const height = Math.max(y + end * (this.cameraLift - Math.sin(pitch)), this.city.ground(eye) + 0.47, y + (radius - end) * 0.68)
    camera.position.set(eye.x, height, eye.z)
    const jolt = shock * Math.sin(113 * shock) * 0.014
    camera.rotation.set(Math.atan2(y - height, end * Math.cos(pitch)) + jolt, -yaw, steer * rate * 0.082 + jolt, 'YXZ')
    const zoom = (21 * close + 23 * focus) * Math.min(1, end / radius)
    camera.fov = damp(camera.fov, 56 + 12 * rate - zoom, 5.8, dt)
    camera.updateProjectionMatrix()
  }
}
