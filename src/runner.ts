import * as T from 'three'
import { Actor, laptop } from './actors'
import { supportLaptop } from './reach'
import type { City } from './city'
import type { Assets } from './assets'
import type { Collision } from './collision'
import type { Sound } from './sound'
import type { Controls } from './controls'
import type { Footprints } from './footprints'
import { angleDelta, bearing, clamp, damp, mix, offset, turn } from './math'
import type { Point } from './math'

const shoulderPitch = -0.081

interface FixedView {
  fixedYaw: number
  constrain?: (x: number, z: number) => Point
}

export class Runner extends Actor {
  private velocity = new T.Vector2()
  private ascending = 0
  cameraDistance = 10
  private head: T.Object3D
  private eye = new T.Vector3()
  private sight = new T.Vector3()
  private shoulder: T.Object3D
  private computer = laptop()
  private pickupAngle = new T.Quaternion()
  private localAngle = new T.Quaternion()
  readonly support: ReturnType<typeof supportLaptop>
  private city: City
  collision: Collision
  private sound: Sound
  readonly toes: T.Object3D[]
  speed = 0
  firstPerson = false
  yawView = 0
  pitch = shoulderPitch
  zoom = 0
  lastLook = 0
  bob = 0
  private sway = 0
  private breath = 0
  private effort = 0
  private jumpQueued = 0
  private dip = 0
  private rise = 0
  private lead = 0
  // Picture-only turn on top of the view; folded into yawView once the player lets go.
  swing = 0
  landed = 0
  focusAhead = 0
  readonly wear: ReturnType<Assets['wardrobe']>

  constructor(assets: Assets, city: City, collision: Collision, sound: Sound, private tracks: Pick<Footprints, 'imprint'>) {
    super(assets, 'miles')
    this.wear = assets.wardrobe()
    this.head = this.model.getObjectByName('Head')!
    this.toes = ['Left', 'Right'].map(side => this.model.getObjectByName(side + 'ToeBase')!)
    this.city = city
    this.collision = collision
    this.sound = sound
    this.computer.visible = false
    this.shoulder = this.model.getObjectByName('RightArm')!
    this.root.add(this.computer)
    this.support = supportLaptop(this.model)
  }

  carry(visible: boolean) {
    if (!visible && !this.computer.visible) return
    this.computer.visible = visible
    this.rightGrip = visible ? () => this.tuckLaptop() : undefined
  }

  tuckLaptop(from?: T.Object3D, lift = 1, grip = 1) {
    // Let the shoulder drive the motion so the laptop stays outside the ribs
    // as the torso leans forward and twists during a sprint.
    const p = this.root.worldToLocal(this.shoulder.getWorldPosition(this.computer.position))
    const swing = Math.sin((this.stridePhase ?? 0) * 2 * Math.PI) * Math.min(1, this.speed / 6)
    p.set(0.287 + (p.x - 0.19) * 0.37, p.y - 0.407 + swing * 0.02, p.z - 0.365 + swing * 0.038)
    this.computer.rotation.set(-0.15 + swing * 0.08, -0.04, 1.43 + swing * 0.04, 'YXZ')
    if (from && lift < 1) {
      const start = this.root.worldToLocal(from.getWorldPosition(this.sight))
      p.lerp(start, 1 - lift)
      // Pull away from the sill before rolling the computer under the arm.
      const arc = Math.sin(lift * Math.PI)
      p.y += .19 * arc
      p.z += .075 * arc
      from.getWorldQuaternion(this.pickupAngle)
      this.pickupAngle.premultiply(this.localAngle.copy(this.root.quaternion).invert())
      this.computer.quaternion.slerp(this.pickupAngle, 1 - lift * lift)
    }
    return this.support(this.computer, grip)
  }

  override animate(dt: number) {
    // A mission cutaway may take over without calling the follow camera.
    this.model.position.x = this.model.position.z = 0
    const before = this.stridePhase
    super.animate(dt, this.sound)
    const phase = this.stridePhase
    if (phase !== undefined && before !== undefined && Math.floor(phase) !== Math.floor(before) && !this.lift) {
      const road = this.city.closestStreet(this.position, undefined, 18)
      const concrete = road && road.distance < road.street.halfWidth + road.street.sidewalk
      const side = Math.floor(phase)
      const surface = concrete ? 'rubber' : this.tracks.imprint(this.toes[side], this.yaw, side === 1, this.speed)
      this.sound.step(surface, this.speed)
    }
    // Transfer weight between the planted feet. The height repeats on
    // each strike, but the side and roll change sign on alternate steps.
    const pace = phase === undefined || this.lift ? 0 : Math.min(this.speed / 7.92, 1)
    this.effort = damp(this.effort, pace * pace, pace > this.effort ? 1.65 : .69, dt)
    this.breath = (this.breath + dt * (1.8 + 2.2 * this.effort)) % (2 * Math.PI)
    const foot = Math.PI * (phase ?? 0)
    const bob = -.036 * Math.cos(2 * foot) * pace + .012 * Math.sin(this.breath) * this.effort
    this.sway = damp(this.sway, .031 * Math.cos(foot) * pace, 14, dt)
    this.bob = damp(this.bob, bob, 18, dt)
  }

  travel(p: Point, yaw: number, floor?: number) {
    this.model.position.x = this.model.position.z = 0
    this.velocity.set(0, 0)
    this.speed = this.lift = this.ascending = 0
    this.yawView = yaw
    this.lastLook = 2
    this.cameraDistance = 10
    this.bob = this.sway = this.breath = this.effort = 0
    this.jumpQueued = this.dip = this.rise = this.lead = this.landed = this.swing = 0
    this.zoom = 0
    this.pitch = shoulderPitch
    this.place(this.city, p, yaw)
    if (floor !== undefined) this.position.y = this.city.ground(p, floor)
  }

  look(dt: number, controls: Controls) {
    this.lastLook += dt
    const dx = controls.lookX + controls.turn * dt * 2.02
    const dy = controls.lookY
    if (Math.abs(dx) + Math.abs(dy) > 0.0007) this.lastLook = 0
    this.yawView += dx
    this.pitch = clamp(this.pitch - dy, -1.02, 1.19)
    const riding = !this.firstPerson && (controls.driving || controls.passenger)
    this.zoom = clamp(this.zoom + controls.zoom * 0.36, riding ? -3.56 : -1.76, 3.2)
    if (controls.pressed('KeyC')) {
      this.yawView = this.yaw
      this.lead = this.lastLook = this.swing = 0
      this.pitch = shoulderPitch
      this.zoom = 0
    }
  }

  move(dt: number, controls: Controls, view?: Point | FixedView, sprintMultiplier = 1, matchPace?: number) {
    const floor = this.position.y - this.lift
    this.landed = 0
    const { forward, side } = controls
    if (view && 'fixedYaw' in view) {
      this.yawView = view.fixedYaw
      this.swing = 0
    } else if (view && this.lastLook > 1.2 && forward > 0 && Math.abs(side) < 0.08) {
      const heading = bearing(this.position, view)
      if (Math.abs(angleDelta(this.yawView, heading)) < 0.72) this.yawView = turn(this.yawView, heading, 2.7, dt)
    }
    const input = Math.min(1, Math.hypot(forward, side))
    if (!input && this.swing) {
      this.yawView += this.swing
      this.swing = 0
    }
    // Swing the camera toward a diagonal run with no hand on the camera. Only
    // the picture turns, so held keys still run in a straight line.
    const leading = !(view && 'fixedYaw' in view) && matchPace === undefined && this.lastLook > .9 && forward > 0
    this.lead = damp(this.lead, leading ? .76 * side * forward / (side * side + forward * forward) : 0, 2.2, dt)
    if (this.lastLook < 2 && !this.attention && !input) {
      const angle = angleDelta(this.yaw, this.yawView)
      if (Math.abs(angle) < 2.06) {
        const to = offset(this.position, this.yaw + clamp(angle, -1.28, 1.28), 5)
        this.attention = this.sight.set(to.x, this.position.y + 1.655 + 4 * Math.sin(this.pitch), to.z)
      }
    }
    const pace = matchPace ?? (controls.sprint ? 7.92 * sprintMultiplier : controls.down('AltLeft', 'KeyX') ? 1.46 : 4.32)
    const desired = this.yawView + Math.atan2(side, forward)
    const speed = input * pace
    const accel = this.lift > 0 ? 4.4 : speed > 0 ? 11 : 16
    if (input > 0.05) this.yaw = turn(this.yaw, desired, 14.8, dt)
    this.velocity.x = damp(this.velocity.x, Math.sin(desired) * speed, accel, dt)
    this.velocity.y = damp(this.velocity.y, -Math.cos(desired) * speed, accel, dt)
    // Remember a press made just before touching down.
    this.jumpQueued = controls.pressed('Space') ? .13 : this.jumpQueued - dt
    if (this.jumpQueued > 0 && this.lift <= 0) {
      this.jumpQueued = 0
      this.ascending = 5.82
      this.pose('jump', 0.105, 1.44, 0.38)
    }
    this.ascending -= 15.9 * dt
    this.lift = Math.max(0, this.lift + this.ascending * dt)
    if (!this.lift) {
      if (this.ascending < -4.4) {
        this.sound.play('foley', 0.45)
        this.landed = clamp(-this.ascending / 8, 0, 1)
        this.dip = this.landed
      }
      this.ascending = 0
    }
    const count = Math.max(1, Math.ceil(this.velocity.length() * dt / 0.18))
    const x = this.position.x, z = this.position.z
    let dx = this.velocity.x * dt, dz = this.velocity.y * dt
    if (view && 'fixedYaw' in view && view.constrain) {
      const end = view.constrain(x + dx, z + dz)
      dx = end.x - x
      dz = end.z - z
    }
    for (let i = 0; i < count; i++) {
      const target = this.collision.move(this.position, dx / count, dz / count, this.lift > 0.73, floor)
      this.position.x = target.x
      this.position.z = target.z
    }
    const ground = this.city.ground(this.position, floor)
    this.position.y = ground + this.lift
    const amount = Math.hypot(this.position.x - x, this.position.z - z)
    // Curbs and stairs lift the feet at once. Let the camera climb after them.
    const step = ground - floor
    this.rise = clamp(this.rise - Math.sign(step) * Math.max(0, Math.abs(step) - .45 * amount), -.4, .4)
    this.speed = damp(this.speed, amount / Math.max(dt, 0.001), 23, dt)
    if (!this.lift) this.locomotion(this.speed)
  }

  freeze(yaw: number, dt: number) {
    this.velocity.set(0, 0)
    this.speed = 0
    this.yaw = turn(this.yaw, yaw, 12, dt)
    this.lift = this.ascending = 0
    this.position.y = this.city.ground(this.position, this.position.y)
  }

  camera(cam: T.PerspectiveCamera, dt: number, eyes = this.firstPerson) {
    this.dip = damp(this.dip, 0, 9, dt)
    this.rise = damp(this.rise, 0, 13, dt)
    const settle = this.rise - .13 * this.dip
    const running = clamp(this.speed / 7.92, 0, 1)
    if (eyes) {
      // Anchor the eyes to the collision capsule while the sprinter leans
      // forward. Only the visual rig moves, independent of the follow camera.
      const local = this.root.worldToLocal(this.head.getWorldPosition(this.eye))
      local.y = 0
      this.model.position.sub(local)
      if (this.computer.visible) this.computer.position.sub(local)
      const eye = offset(this.position, this.yawView, 0.109, this.sway)
      cam.position.set(eye.x, this.position.y + 1.655 + this.bob * 0.66 + settle, eye.z)
      cam.rotation.set(this.pitch + this.bob * .09, -this.yawView, -this.sway * .27, 'YXZ')
      cam.fov = 66 + 4.2 * running + 7 * this.zoom + 13 * clamp(1.25 - cam.aspect, 0, 1)
      cam.updateProjectionMatrix()
      return true
    }
    const format = clamp(1.12 / cam.aspect, 1, 1.5)
    const radius = (3.08 + this.zoom + 0.46 * running) * format
    const behind = radius * Math.cos(this.pitch)
    const yaw = this.yawView + this.lead + this.swing
    const anchor = offset(offset(this.position, this.yaw, this.focusAhead), yaw, 0, .58 + this.sway * .43)
    const y = this.position.y + 1.114 + this.bob * .53 - this.lift * .65 + settle
    // Cast from inside the player capsule. Near a parked car the shoulder
    // offset alone can put the start of a parallel camera ray inside the car.
    const eye = offset(anchor, yaw, -behind)
    const height = Math.max(y - radius * Math.sin(this.pitch), this.city.ground(eye, this.position.y - this.lift) + 0.36)
    const head = this.position.y + 1.655 + settle
    const length = Math.max(0.001, Math.hypot(eye.x - this.position.x, eye.z - this.position.z, height - head))
    const steps = Math.max(1, Math.ceil(length / 0.24))
    let end = length
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const p = { x: mix(this.position.x, eye.x, t), z: mix(this.position.z, eye.z, t) }
      if (this.collision.cameraBlocked(p, mix(head, height, t) - this.city.ground(p))) {
        end = length * (i - 1) / steps
        break
      }
    }
    // Pull in immediately at an obstacle, then settle back over the shoulder.
    end = Math.min(end, damp(this.cameraDistance, end, 7.5, dt))
    this.cameraDistance = end
    const t = end / length
    cam.position.set(mix(this.position.x, eye.x, t), mix(head, height, t), mix(this.position.z, eye.z, t))
    const pitch = this.pitch > 0 ? this.pitch : Math.atan2(y - height, behind)
    cam.rotation.set(pitch, -yaw, -this.sway * .09, 'YXZ')
    cam.fov = damp(cam.fov, 51.5 + 4.7 * running, 4.7, dt)
    cam.updateProjectionMatrix()
    return end < 0.55
  }
}
