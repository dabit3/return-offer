import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets } from './assets'
import type { Crew } from './assignment'
import type { Street } from './city'
import type { Obstacle } from './collision'
import { offset } from './math'
import { gripBar, twoBone } from './reach'
import { orbitCycleway, roadPose } from './streets'

function pedal(rider: Actor, side: 'Left' | 'Right') {
  const joint = (suffix: string) => rider.model.getObjectByName(side + suffix)!
  const knee = joint('Leg'), ankle = joint('Foot')
  const solve = twoBone(joint('UpLeg'), knee, ankle)
  const sign = side === 'Left' ? -1 : 1
  const target = new T.Vector3(), bend = new T.Vector3()
  const foot = new T.Quaternion(), parent = new T.Quaternion()
  return (bike: T.Group, angle: number) => {
    ankle.getWorldQuaternion(foot)
    bend.set(sign * 0.27, 0.15, -1).transformDirection(bike.matrixWorld)
    target.set(sign * 0.164, 0.466 + sign * Math.cos(angle) * 0.171, 0.155 - sign * Math.sin(angle) * 0.171)
    solve(target.applyMatrix4(bike.matrixWorld), bend)
    ankle.quaternion.copy(knee.getWorldQuaternion(parent)).invert().multiply(foot)
  }
}

export interface RiderVisual {
  root: T.Group
  shadow: T.Mesh
  animate(dt: number, meters: number): void
}

export function bicycle(assets: Assets, ambient = false): RiderVisual {
  const root = new T.Group()
  const bike = assets.object('bike', 1.11, true)
  bike.rotation.y = Math.PI
  const rider = new Actor(assets, 'nik')
  rider.shadow.visible = !ambient
  rider.sit(assets)
  rider.position.set(0.026, 0.416, 0.269)
  rider.root.rotation.x = -0.13
  let angle = 0
  const limbs = (['Left', 'Right'] as const).map((side, i) => {
    const hand = gripBar(rider.model, side, new T.Vector3(i ? 0.25 : -0.25, 1.077, -0.267))
    const foot = pedal(rider, side)
    return () => {
      hand(root)
      foot(root, angle)
    }
  })
  rider.leftGrip = limbs[0]
  rider.rightGrip = limbs[1]
  const shadow = contact(0.84, 2.41, 0.63)
  root.add(bike, rider.root, shadow)
  return { root, shadow, animate(dt, meters) {
    angle = meters * 1.13
    rider.animate(dt)
  } }
}

// A southbound commuter in the curbside bike lane passes the passenger door.
export class Cyclist implements Obstacle {
  readonly root: T.Group
  readonly radius = 0.36
  readonly halfLength = 0.92
  readonly height = 1.84
  private crew: Crew
  private street: Street
  private rider: RiderVisual
  private meters = 0
  private door = 0

  constructor(crew: Crew) {
    this.crew = crew
    this.street = crew.city.streets.get(orbitCycleway.street)!
    this.rider = bicycle(crew.assets)
    this.root = this.rider.root
    this.root.visible = false
  }

  get x() { return this.root.position.x }
  get z() { return this.root.position.z }
  get yaw() { return -this.root.rotation.y }
  get passing() { return this.root.visible && this.meters < this.door + 3.1 }

  start(at: Obstacle) {
    this.door = this.street.closest(at).s
    this.meters = this.door - 28
    this.root.visible = true
    this.crew.collision.objects.add(this)
    this.update(0)
  }

  update(dt: number) {
    if (!this.root.visible) return
    const { city, sound, collision } = this.crew
    const s = this.meters + dt * 6.25
    if (s > this.street.length - 15) return this.clear()
    const p = roadPose(this.street, s, this.street.halfWidth - orbitCycleway.width / 2)
    if (!collision.fits(this, p, p.yaw)) return this.clear()
    if (this.meters < this.door - 6 && s >= this.door - 6) sound.play('bell', 0.23, 1.28, false, 0.76)
    this.meters = s
    const front = city.ground(offset(p, p.yaw, 0.55))
    const rear = city.ground(offset(p, p.yaw, -0.55))
    this.root.position.set(p.x, (front + rear) / 2, p.z)
    this.root.rotation.set(Math.atan2(front - rear, 1.1), -p.yaw, 0, 'YXZ')
    this.rider.animate(dt, this.meters)
  }

  clear() {
    this.root.visible = false
    this.crew.collision.objects.delete(this)
  }
}
