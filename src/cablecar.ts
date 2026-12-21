import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets, Character } from './assets'
import { gripBar } from './reach'
import { cableLights } from './lamps'
import type { Sound } from './sound'
import { label, Scenery } from './scenery'

const floor = 0.951
const brass = 0xdfad59

function saloon(assets: Assets) {
  const room = new T.Group()
  const wood = new Scenery()
  const trim = new Scenery()
  const light = new Scenery()
  wood.box([0, floor - 0.092, 0], [2.13, 0.156, 7.96], 0x38281e)
  for (let i = -8; i <= 8; i++) {
    wood.box([i * 0.124, floor - 0.021, 0], [0.12, 0.042, 7.95], i % 3 ? 0x8a9896 : 0x75828a)
  }
  for (const side of [-1, 1]) {
    const x = (v: number) => v * side
    // Paired longitudinal benches, foot rails, grab rails and glazing.
    wood.box([x(1.017), 1.342, 0], [0.135, 0.83, 4.8], 0xedbac0)
    wood.box([x(0.762), 1.318, 0], [0.47, 0.066, 4.69], 0x955337)
    for (let i = 0; i < 6; i++) {
      const tone = i % 2 ? 0xf7cebe : 0xdfbdab
      wood.box([x(0.558 + 0.075 * i), 1.364, 0], [0.072, 0.048, 4.69], tone)
      wood.box([x(0.924 + 0.007 * i), 1.404 + i * 0.061, 0], [0.051, 0.059, 4.69], tone, 0, 0, -side * 0.11)
    }
    trim.tube([x(0.519), 1.105, -2.28], [x(0.519), 1.105, 2.28], 0.015, brass)
    trim.tube([x(0.921), 1.749, -2.31], [x(0.921), 1.749, 2.31], 0.012, brass)
    for (const z of [-2.25, -0.8, 0.8, 2.25]) {
      trim.box([x(0.61), 1.122, z], [0.049, 0.36, 0.058], 0x312b2b)
      trim.tube([x(0.96), floor, z], [x(0.596), 1.313, z], 0.026, 0x272321)
      trim.tube([x(0.61), 1.105, z], [x(0.519), 1.105, z], 0.014, brass)
    }
    const shade = contact(1.32, 6.13, 0.91)
    shade.position.set(x(0.855), floor + 0.006, 0)
    const glass = new T.Mesh(new T.PlaneGeometry(4.63, 1.126), new T.MeshStandardMaterial({
      color: 0xbfd7cd, roughness: 0.19, transparent: true, depthWrite: false, opacity: 0.075, side: T.DoubleSide,
    }))
    glass.position.set(x(1.076), 2.31, 0)
    glass.rotation.y = -side * Math.PI / 2
    room.add(glass, shade)

    const end = x(2.36)
    wood.box([0, 2.983, end], [1.97, 0.31, 0.096], 0xa95f45)
    trim.box([0, floor + 0.007, end], [0.87, 0.014, 0.166], brass)
    for (const sign of [-1, 1]) {
      wood.box([sign * 0.693, 1.388, end], [0.593, 0.89, 0.186], 0xd09279)
      wood.box([sign * 0.428, 1.926, end], [0.103, 2.02, 0.185], 0xf4c5af)
      trim.cylinder([sign * 0.408, 1.97, x(2.188)], 0.019, 2.05, brass)
      for (const h of [0.971, 2.74, 2.963]) trim.cylinder([sign * 0.408, h, x(2.188)], 0.038, 0.05, brass)
      wood.box([sign * 0.706, 2.328, x(2.43)], [0.48, 0.08, 0.11], 0x955337)
    }
    for (const z of cableLights) {
      trim.cylinder([x(0.46), 3.11, z], 0.076, 0.199, brass)
      trim.cylinder([x(0.46), 3.0, z], 0.095, 0.048, 0x97532a)
      light.sphere([x(0.46), 2.956, z], [0.086, 0.076, 0.086], 0xffe4a4)
    }
    const notice = label(1.49, 0.215, 896, (c, w, h) => {
      c.fillStyle = '#35231c'
      c.fillRect(0, 0, w, h)
      c.lineWidth = 3
      c.strokeStyle = '#daa851'
      c.strokeRect(4, 4, w - 8, h - 8)
      c.font = 'bold 44px Georgia'
      c.textAlign = 'center'
      c.fillStyle = '#ffe2a0'
      c.fillText(side < 0 ? 'PLEASE DO NOT PITCH THE GRIPMAN' : 'HOLD ON  •  CARS STOP FREQUENTLY', w / 2, h * 0.625, w - 54)
    })
    notice.position.set(0, 2.949, x(2.251))
    notice.rotation.y = side < 0 ? 0 : Math.PI
    room.add(notice)
  }
  const handles = assets.object('gripbrake', 1.12, true)
  handles.position.set(-0.036, floor, -3.57)
  room.add(wood.build(new T.MeshStandardMaterial({ map: assets.textures.oak, roughness: 0.37 })),
    trim.build(new T.MeshStandardMaterial({ metalness: 0.66, roughness: 0.28 })),
    light.build(new T.MeshBasicMaterial({ color: new T.Color(2.7, 2.1, 1.55) }), false), handles)
  return room
}

export class Cablecar {
  readonly root: T.Group
  private passengers: Actor[]
  private gripman: Actor
  private hands: ((car: T.Object3D) => void)[]
  private gong = new T.Group()
  private clapper: T.Group
  private ringing = 0
  private motion = 0

  constructor(assets: Assets) {
    this.root = saloon(assets)
    const bell = new Scenery()
    bell.cylinder([0, .03, 0], .094, .13, brass)
    bell.sphere([0, .093, 0], [.093, .056, .093], brass)
    bell.cylinder([0, -.047, 0], .121, .035, 0xb5732f)
    const striker = new Scenery()
    striker.cylinder([0, -.046, 0], .012, .124, 0x605039)
    striker.sphere([0, -.109, 0], [.029, .029, .029], 0x856544)
    this.clapper = striker.build()
    this.gong.position.set(-.77, 2.86, -3.32)
    this.gong.add(bell.build(), this.clapper)
    this.root.add(this.gong)
    const passenger = (name: Character, pose: string, x: number, z: number, yaw: number, height = 0) => {
      const person = new Actor(assets, name)
      person.position.set(x, floor + height, z)
      person.yaw = yaw
      person.pose(pose, 0, 0.75)
      person.animate(0.62)
      this.root.add(person.root)
      return person
    }
    this.passengers = [
      passenger('kim', 'text', -0.128, 0.62, 2.21),
      passenger('mei', 'sit', -0.026, -1.06, 1.52, -0.126),
      passenger('blake', 'sit', 0.777, -0.34, -1.48, -0.087),
    ]
    this.gripman = passenger('earl', 'idle', -0.067, -3.118, 0)
    this.gripman.gripping = true
    this.hands = [
      gripBar(this.gripman.model, 'Left', new T.Vector3(-0.257, 2.049, -3.57)),
      gripBar(this.gripman.model, 'Right', new T.Vector3(0.175, 2.049, -3.57)),
    ]
  }

  ring() { this.ringing = .82 }

  update(dt: number, sound?: Sound, speed = 0, travel = 0) {
    if (this.ringing > 0) {
      this.ringing = Math.max(0, this.ringing - dt)
      this.clapper.rotation.z = Math.sin(this.ringing * 56) * this.ringing * .72
    }
    this.motion += dt
    const sway = Math.min(1, speed / 4.25) * Math.sin(travel * 2.25)
    for (const [i, person] of this.passengers.entries()) {
      person.animate(dt)
      person.model.rotation.z = .014 * Math.sin(this.motion * 1.14 + i * 1.9) + .018 * sway
    }
    this.gripman.animate(dt, sound)
    this.gripman.model.rotation.z = -.012 * sway
    this.root.updateWorldMatrix(true, false)
    for (const hold of this.hands) hold(this.root)
  }
}
