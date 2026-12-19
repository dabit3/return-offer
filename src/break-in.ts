import * as T from 'three'
import { Actor, Vehicle } from './actors'
import type { Crew } from './assignment'
import type { City } from './city'
import { bearing, clamp, distance, mix, offset, randomSource, smoothstep, turn } from './math'
import type { Point } from './math'
import { reachArm } from './reach'

// Positions in the wagon's frame, with positive X toward the curb.
const seat = new T.Vector3(0.559, 0.92, 0.6)
const handle = new T.Vector3(-0.041, 0.442, 0)
const impact = 1.78
const take = impact + 0.54
const flee = take + 1.05

function glass(car: Vehicle, city: City) {
  const random = randomSource(731)
  const chunks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshStandardMaterial({
    color: 0xadc8c7, roughness: 0.09, metalness: 0.68, transparent: true, opacity: 0.86,
  }), 328)
  const fragment = new T.Object3D()
  car.root.updateMatrixWorld()
  const bits = Array.from({ length: chunks.count }, (_, i) => {
    const sill = i < 55
    const z = 0.354 + 0.482 * random()
    const base = Math.max(1.197 + 0.06 * z, 1.123 + 0.16 * z)
    const y = base + (sill ? 0.01 : random() * (1.56 - base))
    const x = 0.802 - 0.36 * (y - 1.226) - (z - 0.35) * 0.052
    const launch = new T.Vector3(x, y, z)
    const drop = new T.Vector3(1.02 + 1.38 * random() ** 2, 0, z + (random() - 0.5) * 1.92)
    car.root.localToWorld(drop)
    drop.y = city.ground(drop) + 0.011
    car.root.worldToLocal(drop)
    const size = 0.006 + 0.016 * random()
    chunks.setColorAt(i, new T.Color().setScalar(0.56 + 1.86 * random()))
    return { launch, drop, size, sill, flight: 0.42 + 0.31 * random(), spin: 4 + 24 * random() }
  })
  chunks.visible = false
  car.root.add(chunks)
  return (time: number) => {
    chunks.visible = time >= 0
    if (!chunks.visible) return
    for (const [i, bit] of bits.entries()) {
      const { size, spin, flight, launch, drop } = bit
      const u = bit.sill ? 0 : Math.min(1, time / flight)
      fragment.position.lerpVectors(launch, drop, u)
      fragment.position.y += u * (1 - u) * (launch.y - drop.y + 0.4)
      fragment.rotation.set(spin * (1 - u), spin * u + i, 0)
      fragment.scale.set(size, size * 0.44, size * 0.79)
      fragment.updateMatrix()
      chunks.setMatrixAt(i, fragment.matrix)
    }
    chunks.instanceMatrix.needsUpdate = true
    chunks.boundingSphere = null
  }
}

export class BreakIn {
  readonly car: Vehicle
  readonly pack: T.Group
  readonly thief: Actor
  private pane: T.Mesh
  private shatter: (time: number) => void
  private arm: ReturnType<typeof reachArm>
  private wrist = new T.Vector3()
  private elbow = new T.Vector3()
  private direction = new T.Vector3()
  private fingers = new T.Vector3(0, 1, 0)
  private glove = new T.Quaternion()
  private target = new T.Vector3()
  private path: T.CatmullRomCurve3
  private length: number
  private run = 0
  private thrown = 0
  private time = 0
  private origin = new T.Vector3()
  private landing: T.Vector3
  private crew: Crew

  constructor(crew: Crew, set: T.Group, spot: Point & { yaw: number }, path: Point[], drop: Point) {
    this.crew = crew
    const { assets, city } = crew
    this.car = new Vehicle(assets, 'wagon', true)
    this.car.place(city, spot, spot.yaw)
    this.pane = this.car.model.getObjectByName('rearPane') as T.Mesh
    this.shatter = glass(this.car, city)
    this.thief = new Actor(assets, 'snatcher')
    this.arm = reachArm(this.thief.model, 'Right')
    this.pack = assets.object('daypack', 0.455, true)
    set.add(this.car.root, this.pack, this.thief.root)
    const start = offset(spot, spot.yaw, -0.83, 1.81)
    this.path = new T.CatmullRomCurve3([start, ...path].map(p => new T.Vector3(p.x, 0, p.z)))
    this.length = this.path.getLength()
    this.landing = new T.Vector3(drop.x, city.ground(drop) - 0.009, drop.z)
  }

  reset() {
    this.time = this.run = this.thrown = 0
    this.pane.visible = this.pack.visible = true
    this.car.brake(false)
    this.shatter(-1)
    this.pack.position.copy(seat)
    this.car.root.localToWorld(this.pack.position)
    this.pack.quaternion.copy(this.car.root.quaternion)
    this.thief.root.visible = false
    this.thief.rightGrip = undefined
    this.thief.pose('walk', 0)
  }

  private grab(t: number) {
    const { car, pack, thief, target } = this
    // Track the handle through the window, tipping the pack to clear the sill.
    const pull = smoothstep(take, flee - 0.14, t)
    const tilt = smoothstep(take, take + 0.35, t) * (1 - smoothstep(take + 0.63, flee, t))
    pack.quaternion.copy(car.root.quaternion)
    pack.rotateZ(-1.22 * tilt)
    target.copy(seat).add(handle)
    target.x += 1.478 * pull
    target.y += 0.068 * tilt - 0.434 * smoothstep(take + 0.73, flee, t)
    target.z -= 0.41 * smoothstep(take + 0.22, take + 0.69, t)
    if (t > take) {
      pack.position.copy(target)
      car.root.localToWorld(pack.position)
      pack.position.sub(this.wrist.copy(handle).applyQuaternion(pack.quaternion))
    }
    const windup = smoothstep(impact - 0.5, impact - 0.16, t)
    const strike = smoothstep(impact - 0.158, impact, t)
    const reach = smoothstep(impact + 0.14, take, t)
    this.wrist.set(1.17 + 0.17 * windup - 0.52 * strike, 0.92 + 0.49 * windup, 0.47 + strike * 0.11)
    this.wrist.lerp(target, reach)
    this.direction.set(-1 + pull, -0.12 - 0.96 * pull, 0).normalize()
    this.wrist.addScaledVector(this.direction, -0.115 * reach)
    car.root.localToWorld(this.wrist)
    this.direction.transformDirection(car.root.matrixWorld)
    this.glove.setFromUnitVectors(this.fingers, this.direction)
    this.elbow.set(0.26, -1, -0.76).transformDirection(car.root.matrixWorld)
    thief.rightGrip = () => this.arm(this.wrist, this.elbow, this.glove)
  }

  private escape(dt: number) {
    const { city } = this.crew
    const { thief, pack } = this
    const speed = mix(1.25, 5.65, smoothstep(flee, flee + 0.56, this.time))
    this.run += speed * dt
    const u = clamp(this.run / this.length, 0, 1)
    const at = this.path.getPointAt(u)
    const ahead = this.path.getPointAt(Math.min(1, u + 0.01))
    thief.place(city, at, turn(thief.yaw, bearing(at, ahead), 10, dt))
    thief.locomotion(speed)
    thief.rightGrip = undefined
    if (!this.thrown && distance(at, this.landing) < 1.28) {
      this.origin.copy(pack.position)
      this.thrown = this.time
    }
    if (this.thrown) {
      const drop = clamp((this.time - this.thrown) / 0.52, 0, 1)
      pack.position.lerpVectors(this.origin, this.landing, drop)
      pack.position.y += 0.87 * drop * (1 - drop)
      pack.rotation.set(0, -this.car.yaw, 0.042 * drop, 'YXZ')
    } else {
      const swing = Math.sin(this.run * 3.55)
      const grip = offset(at, thief.yaw, 0.17 * swing, 0.404)
      this.wrist.set(grip.x, thief.position.y + 0.941 + 0.07 * swing ** 2, grip.z)
      this.elbow.set(0.65, 0.1, 1).applyQuaternion(thief.root.quaternion)
      thief.rightGrip = () => this.arm(this.wrist, this.elbow)
      pack.rotation.set(0, -thief.yaw, 0.08, 'YXZ')
      pack.position.copy(this.wrist).sub(this.target.copy(handle).applyQuaternion(pack.quaternion))
      pack.position.y -= 0.09
    }
    if (u >= 1) thief.root.visible = false
  }

  advance(dt: number) {
    const { sound, city } = this.crew
    const { car, thief } = this
    this.time += dt
    const t = this.time
    if (this.pane.visible && t >= impact) {
      this.pane.visible = false
      sound.play('sideglass', 1)
    }
    const age = t - impact
    if (age <= 0.85) this.shatter(age)
    if (age > 0 && age < 7) {
      car.brake(age % 0.68 < 0.34)
      sound.loop('caralarm', age < 3.5 ? 0.32 : 0.13)
    } else if (age >= 7 && age - dt < 7) {
      car.brake(false)
      sound.loop('caralarm', 0)
    }
    if (t <= flee) {
      thief.root.visible = true
      const walk = clamp(t / 1.33, 0, 1)
      const step = smoothstep(take + 0.04, take + 0.74, t)
      const p = offset(car, car.yaw, -0.83 - 1.98 * (1 - walk), 1.121 + 0.55 * (1 - walk) + 0.689 * step)
      const yaw = car.yaw - Math.PI / 2 * smoothstep(0.88, 1.43, t) + 1.56 * smoothstep(take + 0.4, flee, t)
      thief.place(city, p, yaw)
      thief.locomotion(walk < 1 ? 1.49 : 0)
      if (walk === 1) this.grab(t)
      thief.attention = this.pack.position
    } else if (thief.root.visible) this.escape(dt)
    if (thief.root.visible) thief.animate(dt)
  }
}
