import * as T from 'three'
import type { Assets } from './assets'
import { frameShot } from './assignment'
import { hull, wake } from './bay-traffic'
import type { Controls } from './controls'
import { offset, type Point } from './math'
import { Scenery } from './scenery'
import { buyer, launch, receipt, type SprintFlight, type Trial } from './sprint-flight'

const center = { x: -1822, z: -5565 }
const yaw = -1.19
const colors = { dispatch: 0xf87938, shift: 0x169db3, buyer: 0xfac74d }

export const aimHeight = .4
const droneHeight = 2.6

export function flightPoint(p: Point) { return offset(center, yaw, -p.z, p.x) }

function boat(trial: Trial) {
  const yacht = trial === 'buyer'
  const trim = colors[trial], paint = 0xfff6e4, glass = 0x143546
  const root = new T.Group()
  const cabin = new Scenery()
  root.add(hull(1.8, 4.25, .88, yacht ? paint : trim))
  cabin.box([0, .46, .2], [1.6, .11, 2.86], yacht ? 0xbd8656 : paint)
  cabin.box([0, .7, -.25], [1.41, .43, 1.58], paint)
  cabin.box([0, 1, -.25], [1.37, .45, 1.5], glass)
  cabin.box([0, 1.25, -.25], [1.54, .13, 1.65], yacht ? paint : trim)
  cabin.cylinder([0, 1.55, .21], .033, .68, glass)
  cabin.cylinder([0, 1.9, .21], .095, .09, trim)
  for (const side of [-1, 1]) {
    const x = side * .66
    for (const z of [-.96, .04, .46]) cabin.box([x, 1.05, z], [.09, .36, .085], paint)
    cabin.tube([x, .72, 1.86], [side * .82, .72, -.88], .029, paint)
    cabin.tube([side * .82, .72, -.88], [0, .72, -2.04], .029, paint)
    for (const z of [1.84, -.88]) cabin.cylinder([x, .58, z], .03, .3, paint)
    if (trial === 'dispatch') {
      cabin.box([side * .35, .8, 1.15], [.62, .59, .78], 0xd8a265)
      cabin.box([side * .35, 1.1, 1.15], [.12, .017, .78], 0xffefbd)
    } else if (yacht) cabin.box([side * .48, .64, 1.14], [.48, .29, 1.05], paint)
    else cabin.cylinder([side * .42, .72, 1.2], .24, .52, trim)
  }
  root.add(cabin.buildMerged())
  if (yacht) root.scale.setScalar(1.3)
  return root
}

function landingPad() {
  const dock = new Scenery()
  dock.cylinder([0, .12, 0], 1.95, .46, 0xffac32)
  dock.cylinder([0, .37, 0], 1.81, .09, 0x1b3442)
  for (const x of [-.55, .55]) dock.box([x, .43, 0], [.28, .04, 1.82], 0xfff9d8)
  dock.box([0, .43, 0], [1.06, .04, .29], 0xfff9d8)
  return dock.buildMerged()
}

export class SprintFleet {
  readonly root = new T.Group()
  private drone: T.Group
  private droneCenter: number
  private courier = boat('dispatch')
  private twin = this.courier.clone()
  private shift = boat('shift')
  private yacht = boat('buyer')
  private pad = landingPad()
  private dispatchWake = wake(3, 4, 1.9)
  private shiftWake = wake(3, 5, 1.9)

  constructor(assets: Assets) {
    this.drone = assets.object('drone', 2.6)
    this.droneCenter = new T.Box3().setFromObject(this.drone).getCenter(new T.Vector3()).y
    this.root.position.set(center.x, 0, center.z)
    this.root.rotation.y = -yaw
    this.root.add(this.drone, this.courier, this.twin, this.shift, this.yacht, this.pad)
    this.shift.add(this.shiftWake)
    this.twin.add(this.dispatchWake)
    this.yacht.rotation.y = -1.06
    this.courier.rotation.y = .48
  }

  update(run: SprintFlight, time: number) {
    const { velocity, shift } = run
    const float = (object: T.Object3D, p: Point) => {
      object.position.set(p.x, .06 + .07 * Math.sin(2 * time + p.z), p.z)
      object.rotation.z = .038 * Math.sin(time * 1.63 + p.x)
    }
    float(this.courier, receipt)
    this.twin.visible = run.dispatch === run.duplicate
    this.dispatchWake.visible = run.chase > 0
    this.shiftWake.visible = shift.z < this.shift.position.z
    float(this.twin, run.duplicate)
    float(this.shift, shift)
    float(this.yacht, buyer)
    float(this.pad, launch)
    this.drone.rotation.set(velocity.z * .029, Math.PI, -velocity.x * .029)
  }

  camera(cam: T.PerspectiveCamera, run: SprintFlight, controls: Controls) {
    let distance = Math.max(1, 1.55 / cam.aspect)
    if (controls.touch && controls.compactTouchLayout) {
      // At full pan the rings need 1.35 screen heights of width between the two 80px thumb gutters.
      const span = Math.max(innerWidth / 2, innerWidth - 160)
      distance = Math.max(distance, 1.35 * innerHeight / span)
    }
    const x = run.drone.x * .19, z = Math.max(0, run.drone.z) * .46
    frameShot(cam, flightPoint({ x, z: z + 20 * distance }), 10.5 * distance,
      flightPoint({ x, z }), 4.1, 57)
    // Hover on the sight line to the aim point, so the drone covers the spot it will hit.
    const aim = flightPoint(run.drone)
    const { position } = this.drone
    position.set(aim.x, aimHeight, aim.z)
    position.lerp(cam.position, (droneHeight - aimHeight) / (cam.position.y - aimHeight))
    this.root.updateWorldMatrix(true, false)
    this.root.worldToLocal(position)
    position.y -= this.droneCenter
    return true
  }
}
