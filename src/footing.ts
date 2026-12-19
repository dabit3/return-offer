import * as T from 'three'
import type { City } from './city'
import { clamp, damp, smoothstep } from './math'
import { twoBone } from './reach'
import { contactTexture } from './scenery'

const up = new T.Vector3(0, 1, 0)
const horizontal = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2)
const footprint = new T.PlaneGeometry(0.258, 0.47)
const identity = new T.Quaternion()
const rotation = new T.Quaternion()

function leg(model: T.Object3D, side: 'Left' | 'Right') {
  const hip = model.getObjectByName(side + 'UpLeg')!
  const knee = model.getObjectByName(side + 'Leg')!
  const foot = model.getObjectByName(side + 'Foot')!
  const toe = model.getObjectByName(side + 'ToeBase')!
  const solve = twoBone(hip, knee, foot)
  const shade = new T.Mesh(footprint, new T.MeshBasicMaterial({
    transparent: true, map: contactTexture(), depthWrite: false,
  }))
  model.parent!.add(shade)
  const start = new T.Vector3(), bend = new T.Vector3(), ankle = new T.Vector3()
  const direction = new T.Vector3()
  const orientation = new T.Quaternion()
  let swing = 0

  // Tilt the reference floor, preserving the heel strike, toe roll and
  // clearance in the clip. The leg in the air should follow the pelvis.
  function plan(city: City, floor: number, normal: T.Vector3, forward: T.Vector3) {
    hip.getWorldPosition(start)
    knee.getWorldPosition(bend)
    foot.getWorldPosition(ankle)
    const length = start.distanceTo(bend) + bend.distanceTo(ankle)
    direction.subVectors(ankle, start).normalize()
    bend.sub(start)
    bend.addScaledVector(direction, -direction.dot(bend)).addScaledVector(forward, 0.012)
    const height = ankle.y - floor
    // Keep the ball of the foot on the slope through toe-off. In boots the
    // heel can rise well into the swing range before the toe leaves the ground.
    const toeHeight = toe.getWorldPosition(direction).y - Math.max(floor, city.ground(direction, floor))
    swing = smoothstep(0.24, 0.46, height) * smoothstep(-0.025, 0.208, toeHeight)
    const rise = city.ground(ankle, floor) - floor + height * (1 / normal.y - 1)
    ankle.y += clamp(rise, -0.19, 0.19) * (1 - swing)
    orientation.setFromUnitVectors(up, normal).slerp(identity, swing)
    orientation.multiply(foot.getWorldQuaternion(rotation))

    // Lower the hips just enough for the downhill foot to reach the street.
    const across = (ankle.x - start.x) ** 2 + (ankle.z - start.z) ** 2
    return start.y - ankle.y - Math.sqrt(Math.max(0, (length - 0.002) ** 2 - across))
  }

  function plant(drop: number) {
    ankle.y -= drop * swing
    solve(ankle, bend)
    foot.quaternion.copy(knee.getWorldQuaternion(rotation)).invert().multiply(orientation)
  }

  function contact(city: City, shadow: T.Object3D) {
    toe.getWorldPosition(direction)
    const gap = direction.y - city.ground(direction, direction.y)
    shade.visible = gap < 0.23
    if (!shade.visible) return
    foot.getWorldPosition(ankle)
    const point = shade.position.lerpVectors(ankle, direction, 0.65)
    point.y = city.ground(point, direction.y) + 0.009
    shade.parent!.worldToLocal(point)
    shade.quaternion.copy(shadow.quaternion)
    shade.material.opacity = 0.82 * (1 - smoothstep(0.035, 0.23, gap))
  }
  return { hip, knee, foot, plan, plant, shade, contact }
}

export class Footing {
  private model: T.Object3D
  private legs: ReturnType<typeof leg>[]
  private spine: T.Object3D
  private pose: { bone: T.Object3D, rotation: T.Quaternion }[]
  private forward = new T.Vector3()
  private normal = new T.Vector3()
  private axis = new T.Vector3()
  private drop = 0
  private adjusted = false

  constructor(model: T.Object3D) {
    this.model = model
    this.legs = [leg(model, 'Left'), leg(model, 'Right')]
    this.spine = model.getObjectByName('Spine02')!
    const bones = this.legs.flatMap(l => [l.hip, l.knee, l.foot])
    this.pose = [...bones, this.spine].map(bone => ({ bone, rotation: new T.Quaternion() }))
  }

  // The mixer can skip constant tracks and repeated samples.
  restore() {
    for (const l of this.legs) l.shade.visible = false
    if (!this.adjusted) return
    for (const p of this.pose) p.bone.quaternion.copy(p.rotation)
    this.adjusted = false
  }

  align(dt: number, city: City | undefined, shadow: T.Object3D, moving: boolean, airborne: boolean) {
    if (!city) {
      shadow.quaternion.copy(horizontal)
      this.drop = 0
      return
    }
    const root = this.model.parent!
    const { x, y, z } = root.position
    const { normal, axis } = this
    normal.set(
      city.height(x - 0.5, z, y) - city.height(x + 0.5, z, y),
      0,
      city.height(x, z - 0.5, y) - city.height(x, z + 0.5, y),
    ).clampLength(0, 0.42)
    normal.y = 1
    normal.normalize()
    axis.copy(normal).applyQuaternion(rotation.copy(root.quaternion).invert())
    shadow.quaternion.setFromUnitVectors(up, axis).multiply(horizontal)
    if (airborne) {
      this.drop = 0
      return
    }
    if (normal.y < 0.99995 || this.drop >= 0.001) this.adjust(city, y, dt, moving)
    for (const l of this.legs) l.contact(city, shadow)
  }

  private adjust(city: City, y: number, dt: number, moving: boolean) {
    const { normal, axis, forward } = this
    const root = this.model.parent!
    for (const p of this.pose) p.rotation.copy(p.bone.quaternion)
    this.adjusted = true
    forward.set(0, 0, -1).applyQuaternion(root.quaternion)
    let needed = 0
    for (const l of this.legs) needed = Math.max(needed, l.plan(city, y, normal, forward))
    this.drop = damp(this.drop, Math.min(0.135, needed), needed > this.drop ? 34 : 9, dt)
    this.model.position.y -= this.drop / root.scale.y
    for (const l of this.legs) l.plant(this.drop)
    if (moving) {
      // The spine pitches into a climb and braces on the descent.
      axis.crossVectors(forward, up).applyQuaternion(this.spine.getWorldQuaternion(rotation).invert())
      this.spine.rotateOnAxis(axis, normal.dot(forward) * 0.38)
    }
  }
}
