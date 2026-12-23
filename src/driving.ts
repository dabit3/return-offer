import * as T from 'three'
import { modelNames, Vehicle } from './actors'
import type { Assets, Car } from './assets'
import type { City } from './city'
import { Cockpit } from './cockpit'
import { clearance, touches, type Collision } from './collision'
import type { Controls } from './controls'
import { localStreet } from './directions'
import { brakeLightsOn, driftIntensity } from './driving-effects'
import type { StuntCrest } from './locations'
import { angleDelta, bearing, clamp, damp, distance, mix, offset, smoothstep, turn, type Point } from './math'
import { Motorist } from './motorist'
import { seats } from './seats'
import type { Runner } from './runner'
import type { Sound } from './sound'
import { roadPose } from './streets'
import { crossedCrest, StuntFlight, type JumpTelemetry } from './stunt-jumps'
import { valetSpot } from './valet'
import { cornering, lane, steeringLock, throttle, type Handling } from './vehicle-motion'

export interface Impact extends Point {
  y: number
  strength: number
  scrape: boolean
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

export class Driving {
  readonly cockpit: Cockpit
  readonly rider: Motorist
  private city: City
  collision: Collision
  private runner: Runner
  private sound: Sound
  private personal: Vehicle
  private steer = 0
  private acceleration = 0
  private manual = 0
  private motion = 0
  private exit = false
  private jolt = 0
  private slide = 0
  private yawRate = 0
  private shaking = 0
  private scraping = 0
  impact?: Impact
  private horn = 0
  honked = false
  bumped = false
  impactSpeed = 0
  slip = 0
  tireSlip = 0
  tireSpeed = 0
  touchedDown = false
  private rpm = 0
  private load = 0
  private lastShift = 0
  private reverseTime = 0
  private cameraLift = 0
  private compression = 0
  private roll = 0
  private cabinFocus = 0
  private stuntFlight?: StuntFlight
  stuntLanding?: JumpTelemetry
  gear = 1
  active?: Vehicle

  get stuntTelemetry() { return this.stuntFlight?.telemetry }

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

  paint(color?: number) { this.personal.paint(color, 0.94) }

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
        return this.placePersonal(p, yaw)
      }
    }
  }

  summonValet(closedStreet: string | undefined, hasStreetUser: (p: Point, radius: number) => boolean) {
    if (this.active) return
    const car = this.personal
    const spot = valetSpot(this.city, this.runner.position, car,
      p => this.collision.fits(car, p, p.yaw) && !hasStreetUser(p, car.halfLength + 0.6), closedStreet)
    if (spot) return this.placePersonal(spot, spot.yaw)
  }

  // Puts a wedged car back in the nearest clear lane, or failing that the
  // nearest spot it fits.
  recover(closedStreet: string | undefined, hasStreetUser: (p: Point, radius: number) => boolean) {
    const car = this.active
    if (!car) return false
    const lane = valetSpot(this.city, car, car,
      p => this.collision.fits(car, p, p.yaw) && !hasStreetUser(p, car.halfLength + 0.6), closedStreet)
    const spot = lane ?? this.collision.freeVehiclePosition(car)
    if (!spot) return false
    const yaw = lane?.yaw ?? car.yaw
    if (this.stuntFlight) this.finishStunt(car)
    car.place(this.city, spot, yaw)
    car.speed = this.steer = this.acceleration = 0
    this.motion = yaw
    this.runner.travel(car, yaw)
    return true
  }

  private placePersonal(p: Point, yaw: number) {
    const car = this.personal
    car.place(this.city, p, yaw)
    car.root.visible = true
    this.collision.objects.add(car)
    return car
  }

  // Every scored timed run starts in the same car at the same spot.
  stage(p: Point & { yaw: number }) {
    this.enter(this.placePersonal(p, p.yaw))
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
    return modelNames[car.kind] + '   /   WASD or arrows    SPACE  brake, turn to slide    B  view    F  exit'
  }

  enter(car: Vehicle) {
    this.active = car
    this.exit = false
    this.manual = this.reverseTime = this.steer = this.rpm = this.jolt = this.cameraLift = this.cabinFocus = 0
    this.acceleration = this.slide = this.yawRate = this.scraping = 0
    this.compression = this.roll = 0
    this.gear = 1
    this.motion = car.yaw
    this.runner.root.visible = false
    this.runner.travel(car, car.yaw)
    this.runner.pitch = this.runner.firstPerson ? -0.112 : -0.21
    car.still()
    car.personalize()
    car.detail(true)
    this.sound.play('door', 0.55)
    this.sound.play(car.kind === 'car' ? 'unlock' : 'ignition', 0.46)
  }

  disembark(car: Vehicle) {
    const { radius, halfLength } = car
    const out = this.stepOut(car, 0, -radius) ?? this.stepOut(car, 0, radius)
      ?? this.stepOut(car, -halfLength, 0) ?? this.stepOut(car, halfLength, 0)
      ?? this.collision.safePoint(offset(car, car.yaw, 0, -radius - 0.64))
    this.stop()
    this.runner.travel(out, car.yaw)
    this.sound.play('door', 0.6)
  }

  // A spot beside this edge of the car, unless a railing or wall runs between them.
  private stepOut(car: Vehicle, forward: number, side: number) {
    const reach = 1 + .64 / Math.hypot(forward, side)
    const out = offset(car, car.yaw, forward * reach, side * reach)
    if (this.collision.blocked(out)) return
    for (let t = 0; t < 1; t += .125) {
      const scale = mix(1, reach, t)
      if (this.collision.blocked(offset(car, car.yaw, forward * scale, side * scale), .1, car)) return
    }
    return out
  }

  private stop() {
    const car = this.active
    if (car) {
      if (this.stuntFlight) this.finishStunt(car)
      car.speed = 0
      car.brake(false)
      car.roll(0)
      car.body.rotation.set(0, 0, 0)
    }
    this.stuntFlight = undefined
    this.stuntLanding = undefined
    this.tireSlip = this.tireSpeed = 0
    this.touchedDown = false
    this.impact = undefined
    for (const track of ['drivingEngine', 'motor', 'inverter', 'wind', 'tireScreech', 'roadTires']) this.sound.loop(track, 0)
    this.active = undefined
    this.exit = false
    this.runner.root.visible = true
  }

  clear() {
    this.stop()
    this.collision.objects.delete(this.personal)
    this.personal.root.visible = false
  }

  private finishStunt(car: Vehicle, clean?: JumpTelemetry) {
    if (!this.collision.fits(car, car, car.yaw)) {
      const free = this.collision.freeVehiclePosition(car)
      if (free) car.place(this.city, free, car.yaw)
      this.bumped = true
      this.motion = car.yaw
      car.speed = 0
    } else car.place(this.city, car, car.yaw)
    this.stuntFlight = undefined
    this.stuntLanding = this.bumped ? undefined : clean
  }

  private advance(car: Vehicle, dt: number, paved: boolean) {
    const { yawRate, grip } = cornering(car.speed, car.halfLength * 1.22, this.steer, this.acceleration, paved, this.slide)
    const heading = car.yaw + yawRate * dt
    this.motion = turn(this.motion, heading, grip, dt)
    const step = car.speed * dt
    const target = offset(car, this.motion, step)
    const pose = this.stuntFlight?.airborne ? this.stuntFlight.poseAt(dt) : undefined
    const airborneY = pose && pose.y - car.halfLength * Math.abs(Math.sin(pose.pitch))
    if (this.collision.fits(car, target, heading, airborneY)) {
      car.place(this.city, target, heading)
      car.roll(step, this.steer)
      return
    }

    if (step) {
      this.bumped = true
      this.impactSpeed = Math.max(this.impactSpeed, Math.abs(car.speed))
    }
    // Traffic can still end up overlapping the car and block every direction.
    if (step && !this.collision.fits(car, car, car.yaw)) {
      const free = this.collision.freeVehiclePosition(car)
      if (free && distance(free, car) < 2) {
        car.place(this.city, free, car.yaw)
        car.speed = 0
        this.motion = car.yaw
        return
      }
    }
    const speed = car.speed
    // Slide along a wall when the nose only just clips it.
    for (const sign of [-1, 1]) {
      const escape = offset(car, heading, step * 0.63, Math.abs(step) * sign * 0.67)
      const yaw = heading + Math.sign(step) * sign * dt * 0.78
      if (!this.collision.fits(car, escape, yaw, airborneY)) continue
      car.place(this.city, escape, yaw)
      car.speed *= Math.exp(-dt * 3.3)
      this.motion = yaw
      car.roll(step * 0.66, this.steer)
      if (Math.abs(speed) > 4) {
        const side = offset(car, yaw, Math.sign(step) * car.halfLength * .7, -sign * Math.sign(step) * car.radius)
        const strength = clamp(Math.abs(speed) / 60, .1, .5)
        this.impact = { ...side, y: car.root.position.y + .5, strength, scrape: this.scraping > 0 }
        if (this.scraping <= 0) {
          this.jolt = Math.max(this.jolt, strength * .6)
          this.sound.play('bump', strength * .7)
          const direction = Math.sign(step)
          this.struck(car, target, heading)?.knock(car, heading + (direction < 0 ? Math.PI : 0) - sign * direction * .8, Math.abs(speed) * .15)
          car.speed *= .94
        }
        this.scraping = .3
      }
      return
    }
    const direction = Math.sign(speed)
    const nose = offset(car, heading, direction * car.halfLength)
    const struck = this.struck(car, target, heading)
    // Closing speed: rear-ending moving traffic is softer than hitting a wall.
    const along = struck ? struck.speed * Math.cos(struck.yaw - heading) : 0
    const hit = Math.max(0, (speed - along) * direction)
    if (hit > 2.3 && this.jolt < 0.08) {
      this.jolt = clamp(hit / 19, 0.18, 1)
      this.sound.play('bump', this.jolt * 0.85)
      this.impact = { ...nose, y: car.root.position.y + .55, strength: this.jolt, scrape: false }
      struck?.knock(car, heading + (direction < 0 ? Math.PI : 0), hit)
      if (this.jolt > .55) this.sound.play('crash', this.jolt * .55, .94 + .12 * Math.random())
    }
    if (hit < 1.5) car.speed = direction * clamp(along * direction, 0, Math.abs(speed))
    else if (struck?.loose) car.speed = along + direction * hit * .18
    else car.speed = -direction * Math.min(hit * 0.14, 2.6)
    this.motion = car.yaw
  }

  private struck(car: Vehicle, target: Point, heading: number) {
    const reach = car.halfLength - car.radius
    for (const body of this.collision.objects) {
      if (body === car || !(body instanceof Vehicle)) continue
      for (const along of [reach, 0, -reach]) {
        if (touches(offset(target, heading, along), body, car.radius + .06)) return body
      }
    }
  }

  update(dt: number, controls: Controls, crests?: readonly StuntCrest[]) {
    this.honked = false
    this.bumped = false
    this.impactSpeed = 0
    this.stuntLanding = undefined
    this.touchedDown = false
    this.impact = undefined
    const car = this.active
    if (!car) return
    if (!crests && this.stuntFlight) this.finishStunt(car)
    this.runner.look(dt, controls)
    const stats = chassis[car.kind]
    this.jolt = damp(this.jolt, 0, 6.7, dt)
    this.scraping -= dt
    this.horn -= dt
    if (controls.pressed('KeyH') && this.horn <= 0) {
      this.horn = 0.45
      this.honked = true
      this.sound.play('horn', 0.64, car.kind === 'hatch' ? 1.14 : 1.02)
    }
    const road = this.city.closestStreet(car, localStreet, 20)
    const paved = !!road && road.distance < road.street.halfWidth + 1.12
    const brake = controls.down('Space') || this.exit
    const forward = this.exit ? 0 : controls.forward
    const side = this.exit ? 0 : controls.steering
    const v = Math.abs(car.speed)
    const maxSteer = steeringLock(v, car.halfLength * 1.22, stats.steering)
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
    this.steer = damp(this.steer, angle, side ? 8 : 10.6, dt)
    // Space with the wheel turned locks the rear axle into a handbrake turn.
    // Held straight, it stays the strongest brake.
    const lock = brake && !this.exit && car.speed > 6 ? smoothstep(.3, .75, Math.abs(side)) : 0
    this.slide = damp(this.slide, lock, lock > this.slide ? 14 : 3.8, dt)
    const initialSpeed = car.speed
    const yaw = car.yaw
    const nearby = crests?.find(crest => Math.abs(car.x - crest.x) < 10 && Math.abs(car.z - crest.z) < 10)
    const steps = Math.max(1, Math.ceil((v + 1) * dt / 0.36))
    for (let i = 0; i < steps; i++) {
      const step = dt / steps
      const speed = car.speed
      if (!this.stuntFlight?.airborne) car.speed = throttle(speed, forward, brake, paved, car.root.rotation.x, stats, step, Math.min(this.slide, lock))
      if (step > 0) this.acceleration = damp(this.acceleration, (car.speed - speed) / step, 9, step)
      const from = nearby && !this.stuntFlight && !this.bumped && car.speed >= 13
        ? { x: car.x, y: car.root.position.y, z: car.z, yaw: car.yaw } : undefined
      this.advance(car, step, paved)
      if (from && nearby && !this.bumped) {
        const crest = crossedCrest([nearby], from, { x: car.x, z: car.z, y: car.root.position.y, yaw: car.yaw }, car.speed)
        if (crest) this.stuntFlight = new StuntFlight(crest, from, car.speed)
      }
      if (this.stuntFlight) {
        const airborne = this.stuntFlight.airborne
        const result = this.stuntFlight.advance(car.root.position, step, this.bumped)
        if (result.y !== undefined) car.airborne(result.y, result.pitch!)
        else if (result.finished || (airborne && !this.collision.fits(car, car, car.yaw))) this.finishStunt(car, result.clean)
        else if (airborne) this.touchedDown = true
      }
    }
    if (this.bumped) this.stuntLanding = undefined
    this.runner.position.copy(car.root.position)
    this.runner.yaw = car.yaw
    if (this.runner.firstPerson) this.runner.yawView += angleDelta(yaw, car.yaw)
    this.slip = Math.abs(angleDelta(this.motion, car.yaw))
    const yawRate = dt > 0 ? angleDelta(yaw, car.yaw) / dt : 0
    this.yawRate = damp(this.yawRate, yawRate, 7, dt)
    const lateral = yawRate * car.speed
    this.tireSpeed = Math.max(v, Math.abs(car.speed))
    this.tireSlip = driftIntensity(this.tireSpeed, this.slip, yawRate, brake || forward * initialSpeed < -.25,
      !!this.stuntFlight?.airborne)
    car.brake(brakeLightsOn(brake, forward, initialSpeed, car.speed, dt), true)
    car.body.rotation.z = damp(car.body.rotation.z, clamp(lateral * 0.006, -0.082, 0.082), 6, dt)
    car.body.rotation.x = damp(car.body.rotation.x, clamp(this.acceleration * 0.0037, -0.062, 0.048), 8, dt)
    this.updateSound(car, dt, forward, paved)
    if (this.exit && Math.abs(car.speed) < 0.42) this.disembark(car)
  }

  private updateSound(car: Vehicle, dt: number, forward: number, paved: boolean) {
    const v = Math.abs(car.speed)
    this.lastShift += dt
    const electric = car.kind === 'car'
    const next = Math.min(6, Math.max(1, Math.floor((v - 2.5) / 7) + 1))
    if (next !== this.gear && (this.lastShift > 0.4 || this.jolt > .3)) {
      if (!electric && next > this.gear) this.sound.play('shift', 0.22)
      this.gear = next
      this.lastShift = 0
    }
    const revs = electric ? 0.65 + v * 0.048 : 0.64 + 0.128 * (v - (next - 1) * 5.85)
    this.rpm = damp(this.rpm, clamp(revs, 0.55, 2), 6, dt)
    // The throttle lifts for a moment while the gearbox shifts.
    const shifting = !electric && this.gear > 1 && this.lastShift < .17
    this.load = damp(this.load, shifting ? .12 : Math.abs(forward), 9, dt)
    if (electric) {
      this.sound.loop('motor', .07 + this.load * .1, this.rpm)
      this.sound.loop('inverter', Math.min(.15, v * .009) * (.45 + .55 * this.load), .6 + v * .032)
    } else {
      this.sound.loop('drivingEngine', .15 + this.load * .2, this.rpm)
      this.sound.brighten('drivingEngine', 500 + this.rpm * 700 + this.load * 3400)
    }
    this.sound.loop('wind', Math.min(0.29, 0.009 * v), 0.8 + 0.024 * v)
    this.sound.loop('roadTires', Math.min(0.23, v * (paved ? 0.011 : 0.016)), 0.65 + v * 0.033)
  }

  camera(camera: T.PerspectiveCamera, dt: number, car: Vehicle) {
    const runner = this.runner
    const passenger = car !== this.active
    const steer = passenger ? car.steering : this.steer
    const shock = passenger ? 0 : this.jolt
    if (runner.firstPerson) {
      this.compression = this.roll = 0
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
      // Look through the corner, and along the path of travel in a slide.
      const lead = passenger || reverse ? 0 : clamp(this.yawRate * .3, -.24, .24) * rate +
        clamp(angleDelta(car.yaw, this.motion), -.6, .6) * .4
      const follow = car.yaw + (reverse ? Math.PI : lead)
      runner.yawView = turn(runner.yawView, follow, reverse ? 4 : 5.6, dt)
      // Follow the road over a crest, not the pitch of an airborne car.
      const reach = 7 + rate * 13
      const ground = this.city.ground(offset(car, follow, reach), car.root.position.y)
      const slope = clamp(Math.atan2(ground - car.root.position.y, reach), -.42, .42)
      const chassis = car.root.rotation.x * (reverse ? -1 : 1)
      const grade = mix(chassis, slope, this.stuntFlight?.airborne ? .91 : .65 * rate)
      runner.pitch = damp(runner.pitch, -.196 + .063 * rate + .68 * grade, 4.4, dt)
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
    // The mount trails under acceleration and compresses briefly on
    // touchdown. Apply both offsets before collision checks.
    if (!passenger && this.touchedDown) this.compression = 1
    this.compression = damp(this.compression, 0, 8.2, dt)
    const load = clamp(car.body.rotation.x * 8, -.31, .31) * rate
    const surge = shock * shock * .75
    const chase = 7.62 + Math.max(-1.76, runner.zoom) + car.halfLength - 2 + rate * .81 + load - surge
    const alignment = Math.abs(Math.cos(yaw - car.yaw))
    const radius = mix(chase, 3.42 + alignment * (car.halfLength - 1.1), focus) * clamp(1.2 / camera.aspect, 1, 1.58)
    const ahead = (1.12 + rate * 0.92) * (1 - close * (1 - alignment * alignment))
    const anchor = offset(car, yaw, ahead)
    const [seatX, seatY, seatZ] = seats[car.kind].hips
    const occupant = offset(car, car.yaw, .09 - seatZ, passenger ? -seatX : seatX)
    anchor.x = mix(anchor.x, occupant.x, focus)
    anchor.z = mix(anchor.z, occupant.z, focus)
    const mount = (car.kind === 'van' ? 1.96 : 1.41) - close * .47 - .14 * this.compression
    const y = car.root.position.y + mix(mount, seatY + .546, focus)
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
    this.shaking += dt
    const jolt = shock * shock * Math.sin(this.shaking * 71) * .021
    const rattle = shock * shock * Math.sin(this.shaking * 53 + 1) * .017
    this.roll = damp(this.roll, steer * rate * .05 + car.body.rotation.z * .22, 6, dt)
    camera.rotation.set(Math.atan2(y - height, end * Math.cos(pitch)) + jolt, -yaw, this.roll + rattle, 'YXZ')
    const zoom = (21 * close + 23 * focus) * Math.min(1, end / radius)
    camera.fov = damp(camera.fov, 56 + 9 * rate + 3 * load - zoom, 5.8, dt)
    camera.updateProjectionMatrix()
  }
}
