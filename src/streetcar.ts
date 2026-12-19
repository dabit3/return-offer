import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets, Character } from './assets'
import { gripBar } from './reach'
import type { Sound } from './sound'
import { label, ModelBatch, Scenery } from './scenery'

const floor = 1.012
const mint = 0x86afa1
const cream = 0xd6c9a5
const nickel = 0xa8a597
const seats = [-3.63, -2.74, -1.85, -0.96, 1.53, 2.42, 3.31, 4.2, 5.09]

function interior(assets: Assets) {
  const root = new T.Group()
  const walls = new Scenery()
  const metal = new Scenery()
  const light = new Scenery()
  const fixtures = new ModelBatch()
  const ads = new T.MeshStandardMaterial({ map: assets.textures.seatads })
  const glass = new T.MeshStandardMaterial({
    transparent: true, color: 0xaec7b9, roughness: 0.23, metalness: 0.35,
    opacity: 0.085, depthWrite: false, side: T.DoubleSide,
  })
  walls.box([0, floor - 0.028, 0.27], [2.17, 0.054, 11.65], 0x423a32)
  for (let i = -6; i <= 6; i++) {
    walls.box([i * 0.044, floor, 0.25], [0.034, 0.005, 11.4], 0x282326)
  }
  walls.box([0, 3.137, 0.14], [1.7, 0.064, 10.68], cream)
  for (const sign of [-1, 1]) {
    const x = sign * 1.03
    walls.box([x, 1.37, 0.26], [0.075, 0.727, 10.92], mint)
    walls.box([x, 1.08, 0.26], [0.09, 0.16, 10.93], 0x41372d)
    walls.box([x, 1.75, 0.26], [0.106, 0.058, 10.92], 0x593727)
    metal.tube([x, 1.78, -5.2], [x, 1.78, 5.72], 0.011, nickel)
    // Bell cord, grab rails and porcelain lamps.
    walls.tube([x, 2.34, -5.18], [x, 2.34, 5.64], 0.006, 0xedb325)
    const pane = new T.Mesh(new T.PlaneGeometry(10.22, 0.96), glass)
    pane.position.set(sign * 1.094, 2.244, 0.075)
    pane.rotation.y = -sign * Math.PI / 2
    root.add(pane)
    for (const z of [-4.39, -2.32, -0.38, 2.89, 5.35]) {
      metal.cylinder([sign * 0.345, 1.93, z], 0.017, 1.84, nickel)
      metal.cylinder([sign * 0.345, floor + 0.03, z], 0.044, 0.064, nickel)
      metal.cylinder([sign * 0.345, 2.967, z], 0.026, 0.319, nickel)
      metal.cylinder([sign * 0.345, 3.096, z], 0.052, 0.04, nickel)
      walls.cylinder([sign * 0.535, 3.031, z], 0.114, 0.128, 0x8a765c)
      light.sphere([sign * 0.535, 2.977, z], [0.089, 0.071, 0.089], 0xffe2b2)
    }
    metal.tube([sign * 0.345, 2.834, -4.56], [sign * 0.345, 2.834, 5.49], 0.021, nickel)
    for (const z of seats) {
      fixtures.add('pccchair', [sign * 0.663, floor, z], 0.872, Math.PI / 2, 0.706)
    }
    for (const z of [-2.3, 3.3]) {
      const shade = contact(1.128, 6.1, 0.77)
      shade.position.set(sign * 0.701, floor + 0.012, z)
      root.add(shade)
    }
    walls.box([sign * 0.967, 2.936, 0.07], [0.06, 0.45, 10.36], mint, 0, 0, sign * 0.55)
    for (const [ax, ay] of [[0.82, 3.097], [1.043, 2.723]]) {
      metal.tube([sign * ax, ay, -5.08], [sign * ax, ay, 5.23], 0.015, nickel)
    }
    const panel = new T.PlaneGeometry(10.16, 0.354)
    const uv = panel.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, 2.75 * uv.getX(i) + 0.25 * sign)
    const cards = new T.Mesh(panel, ads)
    cards.position.set(sign * 0.932, 2.914, 0.07)
    cards.rotation.set(0.55, -sign * Math.PI / 2, 0, 'YXZ')
    cards.receiveShadow = true
    root.add(cards)
  }
  fixtures.add('farebox', [0.122, floor, -4.825], 1.105, 0.13, 0.77)
  fixtures.add('pccchair', [-0.547, floor, -4.98], 0.981, Math.PI / 2, 0.67)
  walls.box([-0.46, 1.53, -5.65], [0.976, 0.49, 0.44], mint)
  walls.box([-0.46, 1.766, -5.654], [0.996, 0.042, 0.46], 0x373734)
  metal.tube([-0.92, 1.842, -5.51], [-0.21, 1.842, -5.51], 0.022, nickel)
  for (const x of [-0.92, -0.21]) metal.cylinder([x, 1.809, -5.51], 0.021, 0.072, nickel)
  for (let i = 0; i < 5; i++) {
    metal.cylinder([-0.711 + i * 0.081, 1.793, -5.584], 0.028, 0.025, nickel)
    walls.cylinder([-0.711 + i * 0.081, 1.811, -5.584], 0.019, 0.018, i ? 0x211911 : 0xa83521)
  }
  root.add(fixtures.build(assets), walls.build(),
    metal.build(new T.MeshStandardMaterial({ metalness: 0.63, roughness: 0.33 })),
    light.build(new T.MeshBasicMaterial({ color: new T.Color(2.1, 1.81, 1.55) }), false))
  return root
}

export class Streetcar {
  readonly root: T.Group
  private passengers: Actor[] = []
  private indicator = label(1.06, 0.185, 768, () => {})
  private destination = ''
  private operator: Actor
  private hands: ((car: T.Object3D) => void)[]

  constructor(assets: Assets) {
    this.root = interior(assets)
    this.indicator.position.set(0, 2.721, -0.35)
    this.root.add(this.indicator)
    const passenger = (name: Character, pose: string, x: number, z: number, yaw: number, height = 0) => {
      const person = new Actor(assets, name)
      person.pose(pose, 0, 0.74)
      person.yaw = yaw
      person.animate(0.56)
      person.position.set(x, floor + height, z)
      this.root.add(person.root)
      return person
    }
    this.passengers.push(
      passenger('blake', 'sit', -0.657, -2.652, 0.03, -0.082),
      passenger('mei', 'sit', 0.838, -3.368, -0.024, -0.125),
      passenger('kim', 'text', -0.624, 0.118, 0.97),
      passenger('asha', 'idle', 0.019, 3.734, -0.12),
    )
    this.operator = passenger('earl', 'sit', -0.328, -5.394, 0, -0.058)
    this.operator.gripping = true
    this.hands = [
      gripBar(this.operator.model, 'Left', new T.Vector3(-0.738, 1.842, -5.51)),
      gripBar(this.operator.model, 'Right', new T.Vector3(-0.33, 1.842, -5.51)),
    ]
  }

  update(dt: number, sound: Sound | undefined, destination: string, requested: boolean) {
    for (const passenger of this.passengers) passenger.animate(dt)
    this.operator.animate(dt, sound)
    this.root.updateWorldMatrix(true, false)
    for (const hold of this.hands) hold(this.root)
    const text = requested ? 'STOP REQUESTED' : destination.toUpperCase()
    if (text === this.destination) return
    this.destination = text
    const map = this.indicator.material.map!
    const canvas = map.image as HTMLCanvasElement
    const c = canvas.getContext('2d')!
    const { width, height } = canvas
    c.fillStyle = '#281d17'
    c.fillRect(0, 0, width, height)
    c.lineWidth = 6
    c.strokeStyle = '#b29a69'
    c.strokeRect(5, 5, width - 10, height - 10)
    c.fillStyle = requested ? '#ff7738' : '#ffdf92'
    c.font = '700 80px "Barlow Condensed"'
    c.textAlign = 'center'
    c.fillText(text, width / 2, height * 0.704, width - 52)
    this.indicator.material.emissiveMap = map
    this.indicator.material.emissive.setScalar(requested ? 1.7 : 0.55)
    map.needsUpdate = true
  }
}
