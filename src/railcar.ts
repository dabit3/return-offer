import * as T from 'three'
import { contact } from './actors'
import type { Assets } from './assets'
import { Cablecar } from './cablecar'
import type { City, RailLine } from './city'
import { roadPose, signalColor } from './city'
import type { Collision, Obstacle } from './collision'
import { touches } from './collision'
import { approach, bearing, clamp, distance, offset } from './math'
import type { Point } from './math'
import { label, Scenery } from './scenery'
import type { Sound } from './sound'
import { Streetcar } from './streetcar'

function rollSign(line: RailLine) {
  const { electric, towards } = line
  const sign = label(electric ? 1.54 : 1.68, 0.31, 640, (c, w, h) => {
    c.fillStyle = '#181810'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#9a8662'
    c.lineWidth = 7
    c.strokeRect(2, 2, w - 4, h - 4)
    c.fillStyle = '#fff1c1'
    c.font = 'bold 77px "Barlow Condensed"'
    c.textAlign = 'center'
    c.fillText((electric ? 'F   ' : '') + towards.toUpperCase(), w / 2, h * 0.74, w - 32)
  })
  sign.rotation.y = Math.PI
  sign.position.set(0, electric ? 2.78 : 2.82, electric ? -6.15 : -4.11)
  return sign
}

function coach(assets: Assets, line: RailLine) {
  const electric = line.electric
  const root = new T.Group()
  const body = assets.object(electric ? 'pcc' : 'cable', electric ? 13.6 : 8.4)
  const size = new T.Box3().setFromObject(body).getSize(new T.Vector3())
  body.scale.set(1, (electric ? 5.8 : 3.64) / size.y, (electric ? 2.58 : 2.38) / size.z)
  body.rotation.y = Math.PI / 2
  const trim = new Scenery()
  if (electric) {
    const livery = label(5.8, 0.57, 1024, (c, w, h) => {
      c.fillStyle = '#f7ebd2'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#e05a2b'
      c.fillRect(0, h * 0.53, w, h * 0.47)
      c.fillRect(0, 0, w, h * 0.08)
      c.textAlign = 'center'
      c.fillStyle = '#5a3023'
      c.font = 'bold 38px Georgia'
      c.fillText('F  MARKET  &  WHARVES', w / 2, h * 0.45)
      c.fillStyle = '#fff3da'
      c.font = 'bold 24px Georgia'
      c.fillText('SAN FRANCISCO MUNICIPAL RAILWAY', w / 2, h * 0.86)
    })
    for (const side of [-1, 1]) {
      const panel = side < 0 ? livery : livery.clone()
      panel.position.set(1.29 * side, 1.28, 0)
      panel.rotation.y = side * Math.PI / 2
      root.add(panel)
    }
  } else {
    const livery = label(3.56, 0.596, 1024, (c, w, h) => {
      c.fillStyle = '#512923'
      c.fillRect(0, 0, w, h)
      c.lineWidth = 4
      c.strokeStyle = '#cf9650'
      c.strokeRect(5, 5, w - 10, h - 10)
      c.fillStyle = '#ffeeaf'
      c.font = 'bold 59px Georgia'
      c.textAlign = 'center'
      c.fillText(line.name === 'California' ? 'C A L I F O R N I A' : 'P O W E L L   –   H Y D E', w / 2, h * 0.51)
      c.font = '35px Georgia'
      c.fillText('MUNICIPAL  RAILWAY  OF  SAN  FRANCISCO', w / 2, h * 0.824)
    })
    for (const side of [-1, 1]) {
      const panel = livery.clone()
      panel.position.set(1.187 * side, 1.33, 0)
      panel.rotation.y = side * Math.PI / 2
      root.add(panel)
      trim.box([1.24 * side, 0.706, 0], [0.55, 0.092, 7.44], 0x463429)
      trim.box([1.49 * side, 0.737, 0], [0.05, 0.06, 7.4], 0xc9974d)
      for (const z of [-3.33, -2.55, 2.55, 3.33]) {
        trim.cylinder([side * 1.18, 1.9, z], 0.0162, 2.36, 0xc59448)
      }
    }
  }
  const lights = new Scenery()
  if (electric) {
    const destination = rollSign(line)
    destination.position.set(0, 2.834, 6.65)
    destination.rotation.y = 0
    root.add(destination)
    trim.sphere([0, 1.17, -6.55], [0.198, 0.198, 0.13], 0xa58150)
    lights.sphere([0, 1.17, -6.62], [0.158, 0.158, 0.078], 0xf4b469)
    lights.sphere([0, 1.17, -6.67], [0.123, 0.123, 0.043], 0xffedbd)
    for (const side of [-1, 1]) {
      lights.sphere([side * 0.78, 1.078, -6.47], [0.096, 0.103, 0.094], 0xffe3a9)
      trim.sphere([side * 0.73, 1.02, 6.74], [0.119, 0.119, 0.096], 0x9b9383)
      lights.sphere([side * 0.73, 1.02, 6.805], [0.084, 0.084, 0.051], 0xb12c1a)
      lights.sphere([side * 0.73, 1.05, 6.853], [0.039, 0.021, 0.011], 0xff9471)
    }
  } else {
    lights.sphere([0, 1.16, -4.148], [0.133, 0.135, 0.069], 0xffefa2)
    trim.sphere([0, 1.215, 4.124], [0.151, 0.151, 0.084], 0xad8e54)
    lights.sphere([0, 1.215, 4.18], [0.093, 0.093, 0.042], 0x9c2415)
    lights.sphere([-0.01, 1.25, 4.219], [0.041, 0.024, 0.01], 0xff9578)
  }
  root.add(body, lights.build(new T.MeshBasicMaterial(), false), trim.build(), rollSign(line))
  root.add(contact(4.1, electric ? 18.8 : 10.7, 0.89))
  return root
}

export class Railcar implements Obstacle {
  readonly line: RailLine
  readonly root: T.Group
  readonly halfLength: number
  readonly radius: number
  readonly height: number
  private cabin: Streetcar | Cablecar
  private requestedStation?: number
  private limit: number
  private signal = 0
  private station = 0
  private waiting = 0
  private sounded = false
  s = 0
  x = 0
  z = 0
  yaw = 0
  speed = 0
  dwell = 0

  constructor(assets: Assets, line: RailLine) {
    this.line = line
    this.root = coach(assets, line)
    this.cabin = line.electric ? new Streetcar(assets) : new Cablecar(assets)
    this.root.add(this.cabin.root)
    this.root.visible = false
    this.halfLength = line.electric ? 6.8 : 4.2
    this.radius = line.electric ? 1.29 : 1.37
    // Clear the roof. The F car's slender trolley pole continues up to the wire.
    this.height = line.electric ? 3.48 : 3.64
    this.limit = line.electric ? 9.7 : 4.25
  }

  get nextStop() { return this.line.stops[this.station]?.[1] ?? this.line.towards }
  get requested() { return this.requestedStation !== undefined }
  get arrived() { return this.requestedStation !== undefined && this.station > this.requestedStation }

  requestStop(enable: boolean) {
    // When boarding at a platform the car still dwells at the previous stop.
    this.requestedStation = enable ? this.station : undefined
  }

  clang(sound: Sound, gain: number, pan: number, pitch = 1) {
    if (this.cabin instanceof Cablecar) this.cabin.ring()
    sound.play('bell', gain, pitch * (this.line.electric ? 1.16 : .88), false, pan)
  }

  get currentStop() {
    if (this.dwell <= 0) return
    const previous = this.line.stops[this.station - 1]
    if (previous && Math.abs(previous[0] - this.s) < 0.16) return previous[1]
  }
  get terminus() { return this.line.track.length - this.halfLength - 1 }
  get finished() { return this.s >= this.terminus - 0.02 }

  start(city: City, s: number, stopped: boolean) {
    this.s = s
    this.signal = this.line.signals.findIndex(([at]) => at >= s - 0.15)
    this.station = this.line.stops.findIndex(([at]) => at > s + 0.15)
    if (this.station < 0) this.station = this.line.stops.length
    this.speed = stopped ? 0 : this.limit
    this.dwell = stopped ? 15 : 0
    this.requestStop(false)
    this.waiting = 0
    this.sounded = false
    this.place(city)
  }

  private place(city: City) {
    const { track } = this.line
    const p = roadPose(track, this.s)
    const axle = this.halfLength * 0.62
    const front = track.sample(this.s + axle)
    const rear = track.sample(this.s - axle)
    const a = city.ground(front), b = city.ground(rear)
    this.x = p.x
    this.z = p.z
    this.yaw = p.yaw
    this.root.position.set(p.x, (a + b) / 2 + 0.031, p.z)
    this.root.rotation.set(Math.atan2(a - b, axle * 2), -p.yaw, 0, 'YXZ')
  }

  private clearance(collision: Collision, person?: Point) {
    let gap = 32
    if (person) {
      const tip = offset(this, this.yaw, this.halfLength)
      const along = (person.x - tip.x) * Math.sin(this.yaw) - (person.z - tip.z) * Math.cos(this.yaw)
      const ahead = offset(tip, this.yaw, along)
      if (along > -0.55 && distance(person, ahead) < this.radius + 0.55) gap = Math.max(0, along - 1.5)
    }
    for (const obstacle of [...collision.objects, ...collision.railStops]) {
      if (obstacle === this || distance(this, obstacle) > 43) continue
      // Measure on the alignment, including the tight turns off Powell.
      const { s, distance: across } = this.line.track.closest(obstacle)
      const along = s - this.s
      if (along < 0 || across > this.radius + obstacle.halfLength + obstacle.radius) continue
      const angle = obstacle.yaw - roadPose(this.line.track, s).yaw
      const sin = Math.abs(Math.sin(angle)), cos = Math.abs(Math.cos(angle))
      if (across > this.radius + obstacle.radius * cos + obstacle.halfLength * sin + 0.1) continue
      const separation = along - this.halfLength - obstacle.radius * sin - obstacle.halfLength * cos
      gap = Math.min(gap, Math.max(0, separation - 1.17))
    }
    return gap
  }

  private stopDistance(time: number) {
    const next = this.line.stops[this.station]?.[0] ?? this.terminus
    let gap = Math.min(next, this.terminus) - this.s
    const signal = this.line.signals[this.signal]
    if (signal) {
      const [at, phase] = signal
      const color = signalColor(phase, time)
      const space = at - this.s
      if (space < -0.01 || (phase < 0 && space < 0.16 && this.waiting >= 1)
        || (phase >= 0 && color === 'amber' && space < this.speed ** 2 / 7)) {
        this.signal++
      } else if (phase < 0 || color !== 'green') gap = Math.min(gap, space)
    }
    return Math.max(0, gap)
  }

  update(city: City, collision: Collision, sound: Sound, player: Point, onboard: boolean, dt: number, time: number) {
    const span = distance(this, player)
    this.cabin.root.visible = span < 43
    if (this.cabin.root.visible) {
      const voice = onboard ? sound : undefined
      if (this.cabin instanceof Cablecar) this.cabin.update(dt, voice, this.speed, this.s)
      else this.cabin.update(dt, voice, this.currentStop ?? this.nextStop, this.requested)
    }
    if (dt <= 0 || this.finished) return
    const pan = Math.sin(bearing(player, this) - this.yaw)
    const gain = clamp(1 - span / 49, 0, 1)
    if (this.dwell > 0) {
      this.dwell = Math.max(this.dwell - dt, 0)
      if (this.dwell === 0 && gain > 0) this.clang(sound, gain * .39, pan, 1.1)
    }
    const clearance = this.clearance(collision, onboard ? undefined : player)
    const gap = Math.min(clearance, this.stopDistance(time))
    const target = this.dwell > 0 ? 0 : Math.min(this.limit, Math.sqrt(5.4 * gap), gap * 2.6)
    this.speed = approach(this.speed, target, dt * (this.speed > target ? 4.8 : 1.63))
    this.waiting = this.speed < 0.04 ? this.waiting + dt : 0
    const step = Math.min(this.speed * dt, gap)
    if (step > 0) {
      const next = roadPose(this.line.track, this.s + step)
      if (!onboard && touches(player, { ...next, halfLength: this.halfLength, radius: this.radius }, 0.46)) {
        this.speed = 0
        return
      }
      this.s += step
      this.place(city)
    }
    if (gap < 0.015) this.speed = 0
    const station = this.line.stops[this.station]
    if (station && station[0] - this.s < 0.04) {
      this.speed = 0
      this.station++
      this.dwell = 4.6
      if (gain > 0) sound.play('brakes', gain * 0.44, 1, false, pan)
    }
    if (!this.sounded && span < 23 && this.speed > 1.4) {
      this.sounded = true
      this.clang(sound, gain * .36, pan)
    }
  }
}
