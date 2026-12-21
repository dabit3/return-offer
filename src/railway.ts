import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City, RailLine } from './city'
import type { Collision } from './collision'
import { touches } from './collision'
import { legacy, rollback, shared } from './dialogue'
import { atStop } from './locations'
import type { Place } from './locations'
import type { Lamps } from './lamps'
import { angleDelta, clamp, damp, distance, offset, turn } from './math'
import { Railcar } from './railcar'
import { gripBar } from './reach'
import type { Runner } from './runner'
import type { Sound } from './sound'

interface Service {
  line: RailLine
  fleet: Railcar[]
  stops: Place[]
}

function conversation(line: RailLine) {
  if (line.electric) return shared
  return line.name === 'California' ? rollback : legacy
}

export class Railway {
  readonly root = new T.Group()
  private services: Service[]
  private assets: Assets
  private city: City
  private collision: Collision
  private sound: Sound
  private runner: Runner
  private rider: Actor
  private grips: ((car: T.Object3D) => void)[]
  private platform?: Place['platform']
  private initial = true
  private check = 0
  private heard = new Set<string>()
  private bellCooldown = 0
  private bellNotice = 0
  private cameraReach = 0
  aboard?: Railcar
  seated = false
  nearby?: Railcar
  stop?: Place

  constructor(assets: Assets, city: City, collision: Collision, sound: Sound, runner: Runner, private lamps: Lamps) {
    this.services = city.lines.map(line => ({ line, fleet: [], stops: line.stops.map(stop => atStop(line, stop)) }))
    this.assets = assets
    this.city = city
    this.collision = collision
    this.sound = sound
    this.runner = runner
    this.rider = new Actor(assets, 'miles')
    this.grips = [
      gripBar(this.rider.model, 'Left', new T.Vector3(1.18, 2.094, 3.33), true),
      gripBar(this.rider.model, 'Right', new T.Vector3(1.18, 2.193, 2.55), true),
    ]
  }

  private hide(car: Railcar) {
    this.collision.objects.delete(car)
    car.root.visible = false
  }

  reset(platform?: Place['platform']) {
    this.aboard = this.nearby = this.stop = undefined
    this.runner.root.visible = true
    this.rider.root.removeFromParent()
    this.seated = false
    this.rider.root.visible = false
    this.initial = true
    this.platform = platform
    this.check = 0
    this.bellCooldown = this.bellNotice = this.cameraReach = 0
    for (const { fleet } of this.services) for (const car of fleet) this.hide(car)
    this.sound.loop('streetcar', 0)
    this.sound.loop('grip', 0)
  }

  private dispatch({ line, fleet }: Service) {
    const player = this.runner.position
    const nearest = line.track.closest(player)
    if (nearest.distance > 256) return
    const platform = this.platform?.line === line ? this.platform : undefined
    const headway = line.electric ? 343 : 253
    const approach = this.initial ? 47 : headway
    const start = platform?.s ?? Math.max(9, nearest.s - approach)
    if (start > line.track.length - 16) return
    if (fleet.some(car => car.root.visible && car.s < start + headway - 1)) return
    if (!this.initial && distance(player, line.track.sample(start)) < 128) return
    let car = fleet.find(item => !item.root.visible)
    if (!car) {
      car = new Railcar(this.assets, line)
      this.lamps.addCar(car.root, line.electric)
      fleet.push(car)
      this.root.add(car.root)
    }
    car.start(this.city, start, !!platform)
    if (touches(player, car, 0.6)) return
    for (const obj of this.collision.objects) {
      if (touches(obj, car, obj.radius)) return
    }
    car.root.visible = true
    this.collision.objects.add(car)
    const lines = conversation(line)
    if (!this.heard.has(lines[0].audio)) void this.sound.load(lines.map(entry => entry.audio))
  }

  ring() {
    const car = this.aboard
    if (!car) return
    car.requestStop(!car.requested)
    car.clang(this.sound, .47, 0, car.requested ? 1.27 : .9)
    this.bellCooldown = .22
  }

  clang() {
    const car = this.aboard
    if (!car || this.bellCooldown > 0) return false
    car.clang(this.sound, .64, -.26)
    this.bellCooldown = .22
    this.bellNotice = 1.55
    return true
  }

  get bellRecent() { return this.bellNotice > 0 }

  private positionRider(car: Railcar) {
    const standing = !car.line.electric && !this.seated
    this.rider.gripping = standing
    if (standing) {
      this.rider.position.set(1.37, 0.762, 2.93)
      this.rider.yaw = -1.35
    } else if (car.line.electric) {
      this.rider.position.set(0.882, 0.939, 1.279)
      this.rider.yaw = 0
    } else {
      this.rider.position.set(0.407, 0.873, 1.424)
      this.rider.yaw = -1.52
    }
    this.rider.pose(standing ? 'listen' : 'sit', 0, 0.7)
    this.rider.animate(0.3)
  }

  changeSeat() {
    const car = this.aboard
    if (!car || car.line.electric) return
    this.seated = !this.seated
    this.positionRider(car)
    this.sound.play('foley', 0.47)
    this.runner.firstPerson = true
    this.runner.yawView = this.passengerFacing(car)
    this.runner.lastLook = this.runner.zoom = 0
    this.runner.pitch = -0.08
  }

  interact() {
    if (this.aboard) {
      const car = this.aboard
      car.requestStop(false)
      const point = offset(car, car.yaw, -1, car.radius + 1.38)
      this.aboard = undefined
      this.seated = false
      this.rider.root.removeFromParent()
      this.runner.root.visible = true
      this.runner.travel(this.collision.safePoint(point), car.yaw - 0.42)
      this.runner.pose('idle', 0)
      this.sound.clear()
      this.sound.play('foley')
      return
    }
    const car = this.nearby
    if (!car) return
    this.aboard = car
    this.cameraReach = this.bellCooldown = this.bellNotice = 0
    this.nearby = undefined
    this.runner.root.visible = false
    const face = this.runner.firstPerson ? this.passengerFacing(car) : car.yaw - (car.line.electric ? 0.76 : 0.62)
    this.runner.travel(car, face)
    this.runner.lastLook = 0
    car.dwell = Math.min(car.dwell, 0.42)
    this.rider.root.visible = true
    this.positionRider(car)
    car.root.add(this.rider.root)
    const lines = conversation(car.line)
    if (!this.heard.has(lines[0].audio)) {
      this.sound.say(...lines)
      this.heard.add(lines[0].audio)
    }
    this.sound.play('door', 0.31, 0.79)
  }

  update(dt: number, time: number) {
    const { runner, city, sound, collision } = this
    const player = runner.position
    this.nearby = undefined
    this.stop = undefined
    let closest = 6
    let rumble = 0, cable = 0
    this.check -= dt
    this.bellCooldown -= dt
    this.bellNotice -= dt
    for (const service of this.services) {
      if (!this.aboard) {
        for (const stop of service.stops) {
          const span = distance(stop, player)
          if (span < closest) {
            this.stop = stop
            closest = span
          }
        }
      }
      if (this.check <= 0) this.dispatch(service)
      for (const car of service.fleet) {
        if (!car.root.visible) continue
        const d = distance(car, player)
        if (d > 389 || (car.finished && d > 137)) {
          this.hide(car)
          continue
        }
        const yaw = car.yaw
        car.update(city, collision, sound, player, car === this.aboard, dt, time)
        if (car === this.aboard) {
          runner.position.copy(car.root.position)
          runner.yaw = car.yaw
          if (runner.firstPerson) runner.yawView += angleDelta(yaw, car.yaw)
          if (car.finished || car.arrived) this.interact()
          else {
            this.rider.animate(dt, sound)
            if (!car.line.electric && !this.seated) for (const grip of this.grips) grip(car.root)
          }
        } else if (!this.aboard && car.speed < 0.6 && !car.finished && touches(player, car, 4.1)
          && (!this.nearby || d < distance(this.nearby, player))) this.nearby = car
        const loudness = Math.min(1, car.speed / 3.6) * clamp(1 - d / 58, 0, 1) ** 2
        if (car.line.electric) rumble = Math.max(rumble, loudness)
        else cable = Math.max(cable, loudness)
      }
    }
    if (this.check <= 0) this.check = 0.8
    this.initial = false
    this.platform = undefined
    sound.loop('streetcar', rumble * 0.34, 0.8 + rumble * 0.22)
    sound.loop('grip', cable * 0.32, 0.83 + cable * 0.17)
  }

  passengerFacing(car: Railcar) {
    return car.yaw + (car.line.electric ? -0.29 : this.seated ? -0.39 : 0.095)
  }

  get passenger() { return this.rider.root }

  camera(camera: T.PerspectiveCamera, dt: number) {
    const { runner } = this
    const car = this.aboard!
    if (runner.firstPerson) {
      this.cameraReach = 0
      const electric = car.line.electric
      if (runner.lastLook > 3.8) {
        runner.yawView = turn(runner.yawView, this.passengerFacing(car), 1.55, dt)
        runner.pitch = damp(runner.pitch, -0.08, 2.2, dt)
      }
      const angle = angleDelta(car.yaw, runner.yawView)
      const pan = this.seated ? clamp(angle, -2.94, 0.29) : clamp(angle, electric ? -2.05 : -0.36, electric ? 2.09 : 2.45)
      runner.yawView = car.yaw + pan
      runner.pitch = clamp(runner.pitch, electric ? -0.83 : -0.62, 0.93)
      const sway = Math.min(1, car.speed / 4) * Math.sin(car.s * 0.87)
      if (electric) camera.position.set(0.641 + 0.013 * sway, 2.18, 1.47)
      else if (this.seated) camera.position.set(0.592 + 0.012 * sway, 2.132, 1.65)
      else camera.position.set(1.426 + 0.009 * sway, 2.436, 2.936)
      camera.position.applyQuaternion(car.root.quaternion).add(car.root.position)
      camera.rotation.set(runner.pitch, -pan, sway * 0.006, 'YXZ')
      camera.quaternion.premultiply(car.root.quaternion)
      camera.fov = 67 + 6 * runner.zoom
      camera.updateProjectionMatrix()
      return
    }
    if (runner.lastLook > 2.4) {
      runner.yawView = turn(runner.yawView, car.yaw - 0.26, 1.42, dt)
      runner.pitch = damp(runner.pitch, (car.line.electric ? -0.22 : -0.158) + car.root.rotation.x * 0.74, 2.3, dt)
    }
    const reach = (car.halfLength + 5.2 + runner.zoom) * clamp(1.13 / camera.aspect, 1, 1.7)
    const pitch = clamp(runner.pitch, -0.66, 0.15)
    const side = car.line.electric ? 0 : .65 + .36 * Math.sin(angleDelta(car.yaw, runner.yawView))
    const center = offset(car, car.yaw, .48, side)
    const y = car.root.position.y + 1.86
    let length = reach
    for (let s = 1; s < reach; s += 0.51) {
      const p = offset(center, runner.yawView, -s * Math.cos(pitch))
      if (this.collision.building(p, 0.34)) { length = s - 0.4; break }
    }
    this.cameraReach = this.cameraReach && length > this.cameraReach
      ? damp(this.cameraReach, length, 4.5, dt) : length
    const eye = offset(center, runner.yawView, -this.cameraReach * Math.cos(pitch))
    const height = Math.max(y - this.cameraReach * Math.sin(pitch), this.city.ground(eye) + 1.12,
      y + (reach - this.cameraReach) * 0.65)
    camera.position.set(eye.x, height, eye.z)
    camera.lookAt(center.x, y, center.z)
    camera.fov = damp(camera.fov, 54, 5, dt)
    camera.updateProjectionMatrix()
  }
}
