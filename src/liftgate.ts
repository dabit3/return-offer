import * as T from 'three'
import { contact, laptop, type Vehicle } from './actors'
import { smoothstep } from './math'

// The hinge and strut mounts are in robotaxi body space. Both halves of
// each gas spring follow the lid, with the piston sliding inside the barrel.
function strut(side: number, body: T.Object3D, hinge: T.Object3D) {
  const base = new T.Vector3(.565 * side, 1.032, 2.079)
  const anchor = new T.Vector3(.565 * side, 1.424, 1.819).sub(hinge.position)
  const sleeve = new T.Mesh(new T.CylinderGeometry(.017, .017, .389, 10),
    new T.MeshStandardMaterial({ color: 0x191c20, roughness: .38 }))
  const piston = new T.Mesh(new T.CylinderGeometry(.009, .009, 1, 10),
    new T.MeshStandardMaterial({ color: 0xc8ccce, metalness: .63, roughness: .21 }))
  const axis = new T.Vector3(0, 1, 0)
  const direction = new T.Vector3()
  body.add(sleeve, piston)
  return () => {
    sleeve.visible = piston.visible = hinge.rotation.x !== 0
    direction.copy(anchor).applyQuaternion(hinge.quaternion).add(hinge.position).sub(base)
    const length = direction.length()
    direction.normalize()
    sleeve.quaternion.setFromUnitVectors(axis, direction)
    piston.quaternion.copy(sleeve.quaternion)
    sleeve.position.copy(base).addScaledVector(direction, .1945)
    piston.scale.y = length - .385
    piston.position.copy(base).addScaledVector(direction, length - piston.scale.y * .5)
  }
}

export class Liftgate {
  private hinge = new T.Group()
  private trim: T.Object3D
  private well: T.Object3D
  private springs: (() => void)[]
  private shade = contact(.57, .41, .91)
  readonly device = laptop()
  private opening = 0

  constructor({ body }: Vehicle) {
    const lid = new T.Group()
    this.trim = body.getObjectByName('hatchTrim')!
    this.well = body.getObjectByName('cargoWell')!
    lid.add(body.getObjectByName('liftgate')!, this.trim, body.getObjectByName('rearPlate')!)
    this.hinge.position.set(0, 1.543, 1.581)
    lid.position.copy(this.hinge.position).negate()
    this.hinge.add(lid)
    this.springs = [-1, 1].map(side => strut(side, body, this.hinge))
    this.shade.position.set(.163, .884, 2.066)
    body.add(this.hinge, this.device, this.shade)
  }

  reset() {
    this.setOpening(0)
    this.take()
    this.device.position.set(.163, .895, 2.066)
    this.device.rotation.set(0, -.11, 0)
  }

  private setOpening(fraction: number) {
    this.opening = fraction
    this.trim.visible = this.well.visible = fraction > 0
    this.hinge.rotation.x = -1.54 * smoothstep(0, 1, fraction)
    for (const spring of this.springs) spring()
  }

  open(time: number) {
    if (this.opening === 1) return
    this.setOpening(Math.min(1, time / 1.04))
    this.device.visible = this.shade.visible = true
  }

  close(dt: number) {
    if (this.opening <= 0) return false
    this.setOpening(Math.max(0, this.opening - dt / 1.12))
    return this.opening === 0
  }

  take() {
    this.device.visible = this.shade.visible = false
  }
}
