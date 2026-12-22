import * as T from 'three'
import { Actor, type Vehicle } from './actors'
import type { Assets, Character } from './assets'
import { damp } from './math'
import { gripWheel, twoBone } from './reach'
import { seats } from './seats'

// A separate seated rig keeps the on-foot body available for disembarking.
// All targets live in chassis space so hills, braking and suspension travel
// move the occupants, the pedals and the steering wheel together.
export class Motorist {
  private person: Actor
  private wheel = new T.Object3D()
  private steer = 0
  private head: T.Object3D
  private local = new T.Quaternion()
  private turn = new T.Quaternion()
  private forward = new T.Vector3()
  private sight = new T.Vector3()
  private passenger = false
  private legs: (() => void)[]
  private hands: (() => void)[]

  constructor(private assets: Assets, name: Character, role?: string) {
    const person = this.person = new Actor(assets, name, undefined, role)
    person.sit(assets)
    person.shadow.visible = false
    this.head = person.model.getObjectByName('Head')!
    const sides = ['Left', 'Right'] as const
    this.hands = sides.map(side => {
      const grip = gripWheel(person.model, side)
      return () => grip(this.wheel)
    })
    this.legs = sides.map(side => {
      const joint = (bone: string) => person.model.getObjectByName(side + bone)!
      const knee = joint('Leg'), ankle = joint('Foot')
      const solve = twoBone(joint('UpLeg'), knee, ankle)
      const sign = side === 'Left' ? -1 : 1
      const target = new T.Vector3(), bend = new T.Vector3()
      return () => {
        target.set(sign * .112, .434, -.619).applyMatrix4(person.root.matrixWorld)
        bend.set(sign * .15, 1, -.1).transformDirection(person.root.matrixWorld)
        solve(target, bend)
      }
    })
  }

  update(car: Vehicle | undefined, dt: number, passenger = false) {
    const { person, wheel } = this
    if (!car) {
      person.root.removeFromParent()
      wheel.removeFromParent()
      return
    }
    if (person.root.parent !== car.body || this.passenger !== passenger) {
      const { hips: [x, y, z], hub, rake, scale } = seats[car.kind]
      this.passenger = passenger
      this.steer = 0
      car.body.add(person.root, wheel)
      wheel.position.set(...hub)
      wheel.rotation.x = -.246
      person.root.scale.setScalar(scale)
      person.root.rotation.x = rake
      person.position.set(passenger ? -x : x, y - .659 * scale, z + (.042 - .659 * Math.sin(rake)) * scale)
      person.leftGrip = passenger ? undefined : this.hands[0]
      person.rightGrip = passenger ? undefined : this.hands[1]
    }
    this.steer = damp(this.steer, car.steering, 10, dt)
    wheel.rotation.z = -this.steer * 1.1
    wheel.updateWorldMatrix(true, false)
    person.animate(dt, passenger ? this.assets.speech?.remark : undefined)
    for (const place of this.legs) place()
    // Aim the calibrated pupil line down the road in the head's parent
    // frame. This also cancels the downward gaze in the seated clip.
    this.head.parent!.getWorldQuaternion(this.local).invert()
    const look = this.steer * .72
    this.sight.set(Math.sin(look), -.041, -Math.cos(look)).normalize()
      .transformDirection(car.body.matrixWorld).applyQuaternion(this.local)
    this.forward.fromArray(this.head.userData.axis).applyQuaternion(this.head.quaternion).normalize()
    this.head.quaternion.premultiply(this.turn.setFromUnitVectors(this.forward, this.sight))
  }
}
