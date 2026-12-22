import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets, Character, Prop } from './assets'
import type { Crew } from './assignment'
import { roadPose } from './city'
import { distance, offset, type Point } from './math'
import { surface } from './residence'
import { label, Scenery, type XYZ } from './scenery'

const green = '#143d32'
const bronze = '#ac7437'
const wine = '#912f2b'
const linen = '#f5e4bf'
const iron = '#262321'
const width = 9.3
export const tableZ = -4.19
const placeSettings: [number, number, number][] = [[-3.24, -4.6, 4], [0, tableZ, 6], [3.24, -4.7, 8]]
const seatX = 1.067
const toeIn = 0.13

function prop(parent: T.Group, assets: Assets, name: Prop, position: XYZ, size: number, yaw = 0, tall = false) {
  const item = assets.object(name, size, tall)
  item.position.set(...position)
  item.rotation.y = yaw
  parent.add(item)
  return item
}

function shade(parent: T.Group, position: XYZ, across: number, along: number) {
  const patch = contact(across, along, 0.82)
  patch.position.set(...position)
  parent.add(patch)
}

function facade(assets: Assets) {
  const root = new T.Group()
  const walls = new Scenery()
  const trim = new Scenery()
  const glow = new Scenery()
  walls.box([0, 1.985, -8.43], [width, 4.13, 1.05], '#b37548')
  walls.box([0, 3.96, -8.4], [width + 0.18, 0.23, 1.38], green)
  walls.box([0, 0.29, -7.84], [width + 0.04, 0.62, 0.16], '#784534')
  root.add(surface(assets.textures.intonaco, width, 4, [0, 2, -7.9], 0, 3.7))
  const window = surface(assets.textures.linadining, 5.12, 2.79, [0, 1.43, -7.883], 0)
  window.material.emissiveMap = window.material.map
  window.material.emissive.setScalar(0.48)
  root.add(window)
  for (const x of [-2.59, -1.61, -0.57, 0.57, 1.61, 2.59]) {
    walls.box([x, 1.43, -7.776], [0.092, 2.89, 0.21], green)
  }
  for (const y of [0.25, 1.006, 2.34, 2.8]) {
    walls.box([0, y, -7.738], [5.2, 0.075, 0.08], green)
  }
  for (const side of [-1, 1]) {
    walls.box([1.592 * side, 0.469, -7.729], [2.081, 0.962, 0.099], green)
    walls.box([1.61 * side, 1.045, -7.65], [2.17, 0.073, 0.286], green)
    trim.cylinder([0.366 * side, 1.173, -7.585], 0.02, 0.319, bronze)
    for (const y of [1.054, 1.292]) trim.tube([0.366 * side, y, -7.585], [0.366 * side, y, -7.76], 0.014, bronze)
    for (const x of [2.885, 4.301]) {
      trim.beam([side * x, 2.079, -7.91], [side * x, 2.242, -7.533], 0.043, iron)
      trim.cylinder([side * x, 2.185, -7.533], 0.123, 0.084, iron)
      glow.sphere([side * x, 2.117, -7.533], [0.068, 0.097, 0.068], '#ffbc67')
    }
    const x = 3.595 * side
    walls.box([x, 1.643, -7.853], [1.017, 1.345, 0.092], iron)
    walls.box([x, 1.643, -7.797], [0.959, 1.285, 0.024], linen)
    if (side < 0) {
      root.add(surface(assets.textures.linalamp, 0.88, 1.207, [x, 1.643, -7.778], 0))
    } else {
      const menu = label(0.88, 1.207, 640, (c, w, h) => {
        c.fillStyle = '#ffedd4'
        c.fillRect(0, 0, w, h)
        c.textAlign = 'center'
        c.fillStyle = wine
        c.font = 'italic bold 86px Georgia, serif'
        c.fillText('Lina', w / 2, 117)
        c.font = 'bold 27px Inter'
        c.fillText('C E N A', w / 2, 190)
        c.fillStyle = green
        c.font = '40px Georgia, serif'
        const dishes = ['Insalata di finocchi', 'Burrata e pomodori', 'Ravioli di ricotta', 'Spaghetti al pomodoro', 'Pollo al limone', 'Panna cotta']
        dishes.forEach((dish, i) => c.fillText(dish, w / 2, 294 + i * 78, w - 64))
        c.font = 'italic 32px Georgia, serif'
        c.fillText('North Beach, San Francisco', w / 2, 815)
      })
      menu.position.set(x, 1.643, -7.777)
      root.add(menu)
    }
  }
  walls.box([0, 3.447, -7.77], [7.02, 0.715, 0.242], green)
  const sign = label(6.95, 0.674, 2048, (c, w, h) => {
    c.fillStyle = green
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#e4b773'
    c.lineWidth = 4
    c.strokeRect(7, 7, w - 14, h - 14)
    c.fillStyle = linen
    c.textAlign = 'center'
    c.font = 'bold 138px Georgia, serif'
    c.fillText('T R A T T O R I A    L I N A', w / 2, h * 0.72, w - 160)
  })
  sign.position.set(0, 3.447, -7.642)
  root.add(sign)
  // The striped awning shades the doorway. Leave the central court open to the sky.
  for (let i = 0; i < 37; i++) {
    const x = (i - 18) * 0.24
    const color = i % 2 ? linen : wine
    walls.box([x, 2.895, -7.129], [0.24, 0.028, 1.514], color, 0, 0.226)
    walls.box([x, 2.61, -6.395], [0.24, 0.238, 0.03], color)
  }
  for (const side of [-1, 1]) {
    for (const z of [-0.42, -3.51, -6.64]) {
      trim.cylinder([side * 4.49, 1.714, z], 0.042, 3.426, iron)
      trim.sphere([side * 4.49, 3.437, z], [0.066, 0.066, 0.066], bronze)
    }
    walls.box([side * 4.51, 0.244, -3.865], [0.22, 0.556, 7.41], '#aa5d3a')
    walls.box([side * 2.869, 0.244, -0.27], [3.48, 0.556, 0.22], '#aa5d3a')
    walls.box([side * 4.51, 0.535, -3.865], [0.302, 0.076, 7.48], '#ddb280')
    walls.box([side * 2.869, 0.535, -0.27], [3.48, 0.076, 0.302], '#ddb280')
  }
  for (const z of [-0.42, -3.51, -6.64]) {
    const at = (i: number): XYZ => {
      const t = i / 12 - 1
      return [4.49 * t, 2.978 + t * t * 0.397, z]
    }
    for (let i = 1; i <= 24; i++) {
      trim.tube(at(i - 1), at(i), 0.008, iron)
      if (i % 2) {
        const [x, y] = at(i)
        trim.cylinder([x, y - 0.046, z], 0.024, 0.092, iron)
        glow.sphere([x, y - 0.126, z], [0.034, 0.052, 0.034], '#ffcb81')
      }
    }
  }
  root.add(walls.build(), trim.build(new T.MeshStandardMaterial({ roughness: 0.393, metalness: 0.354 })),
    glow.build(new T.MeshBasicMaterial({ color: new T.Color(4.3, 3.89, 3.37) }), false))
  return root
}

function dinnerTable(assets: Assets, number: number) {
  const table = new T.Group()
  const base = new Scenery()
  const cutlery = new Scenery()
  const top = new T.Mesh(new T.BoxGeometry(1.127, 0.055, 0.906),
    new T.MeshStandardMaterial({ map: assets.textures.oak, color: '#bc8655', roughness: 0.45 }))
  top.position.y = 0.7155
  top.castShadow = top.receiveShadow = true
  table.add(top)
  base.cylinder([0, 0.368, 0], 0.061, 0.73, green)
  base.cylinder([0, 0.05, 0], 0.231, 0.06, iron)
  shade(table, [0, 0.019, 0], 1.99, 1.74)
  for (const side of [-1, 1]) {
    const x = side * (seatX - 0.082)
    const angle = -0.536 - side * (Math.PI / 2 - toeIn)
    prop(table, assets, 'osteriachair', [x, 0.009, 0], 0.869, angle, true)
    shade(table, [x, 0.021, 0], 1.176, 1.135)
    const sx = 0.357 * side
    prop(table, assets, 'tablelinen', [sx, 0.744, 0.249 * side], 0.22, 0.03 * side)
    shade(table, [sx, 0.746, 0.249 * side], 0.43, 0.193)
    prop(table, assets, side < 0 ? 'pomodoro' : 'ravioli', [sx, 0.744, 0], 0.287, number * side)
    shade(table, [sx, 0.746, 0], 0.484, 0.461)
    const z = 0.245 * side
    cutlery.box([0.389 * side, 0.766, z], [0.138, 0.004, 0.012], '#e2e0d6')
    cutlery.box([0.309 * side, 0.767, z], [0.026, 0.005, 0.026], '#e2e0d6')
    for (const tine of [-0.012, -0.004, 0.004, 0.012]) {
      cutlery.box([0.28 * side, 0.77, z + tine], [0.036, 0.003, 0.003], '#e2e0d6')
    }
    const glass = new T.Mesh(new T.CylinderGeometry(0.04, 0.033, 0.114, 32),
      new T.MeshStandardMaterial({ transparent: true, opacity: 0.39, roughness: 0.084, color: '#c1e6e1', depthWrite: false }))
    glass.position.set(sx * 0.71, 0.801, -side * 0.254)
    const rim = new T.Mesh(new T.TorusGeometry(0.04, 0.0018, 5, 32), glass.material)
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.057
    glass.add(rim)
    table.add(glass)
    shade(table, [glass.position.x, 0.745, glass.position.z], 0.152, 0.177)
  }
  prop(table, assets, 'marigolds', [0.056, 0.744, -0.326], 0.291, number * 0.34, true)
  shade(table, [0.056, 0.746, -0.326], 0.19, 0.185)
  prop(table, assets, 'breadbasket', [0.006, 0.744, -0.093], 0.207, -0.61)
  shade(table, [0.006, 0.745, -0.093], 0.379, 0.355)
  const tag = label(0.129, 0.128, 192, (c, w, h) => {
    c.fillStyle = linen
    c.fillRect(0, 0, w, h)
    c.fillStyle = wine
    c.textAlign = 'center'
    c.font = 'bold 131px Georgia, serif'
    c.fillText(String(number), w / 2, h * 0.739)
  })
  tag.position.set(0, 0.808, 0.322)
  tag.rotation.x = -0.286
  base.box([0, 0.808, 0.319], [0.13, 0.13, 0.004], linen, 0, -0.286)
  base.box([0, 0.808, 0.28], [0.13, 0.13, 0.004], linen, 0, 0.286)
  table.add(tag, base.build(), cutlery.build(new T.MeshStandardMaterial({ metalness: 0.82, roughness: 0.24 })))
  return table
}

export class Trattoria {
  readonly front: Point
  readonly yaw: number
  readonly floor: number
  readonly aisle: Point
  private root = new T.Group()
  private furniture = new T.Group()
  private lights = new T.Group()
  private guests: Actor[] = []

  constructor({ scene, city, assets, collision }: Crew) {
    const street = city.streets.get('6454000')!
    const front = roadPose(street, 44, -street.halfWidth - street.sidewalk - 0.32)
    this.front = front
    this.yaw = front.yaw - Math.PI / 2
    this.floor = city.ground(front)
    this.aisle = this.point(-0.79, -3.047)
    this.root.position.set(front.x, this.floor, front.z)
    this.root.rotation.y = -this.yaw
    const brick = surface(assets.textures.tavernfloor, width, 7.9, [0, 0.009, -3.95], 0, 2.46)
    brick.rotation.x = -Math.PI / 2
    this.root.add(brick, facade(assets), this.furniture, this.lights)
    scene.add(this.root)

    const box = (x: number, z: number, radius: number, halfLength: number, height: number) =>
      ({ ...this.point(x, z), yaw: this.yaw, radius, halfLength, height })
    const walls = [box(0, -8.32, 4.65, 0.69, 4.15)]
    for (const side of [-1, 1]) {
      walls.push(box(4.51 * side, -3.865, 0.186, 3.769, 1.18), box(2.869 * side, -0.27, 1.744, 0.195, 1.16))
      for (let i = 0; i < 3; i++) {
        prop(this.furniture, assets, 'rosemary', [side * (1.781 + i * 1.065), 0.557, -0.278], 1.051, Math.PI / 2)
      }
      for (let i = 0; i < 7; i++) {
        prop(this.furniture, assets, 'rosemary', [side * 4.51, 0.557, -1.036 - i * 0.953], 0.952)
      }
      for (const [x, z] of [[1.758, -0.972], [2.792, -6.857], [4.047, -2.32]]) {
        prop(this.furniture, assets, 'citron', [side * x, 0.01, z], 2.014 + 0.12 * side, x * z, true)
        walls.push(box(side * x, z, 0.324, 0.324, 1.926))
        shade(this.furniture, [side * x, 0.019, z], 1.42, 1.42)
      }
      const light = new T.PointLight(0xffddb3, 4.85, 5.87, 1.68)
      light.position.set(side * 1.71, 2.745, -3.43)
      this.lights.add(light)
    }

    const diners: Character[] = ['asha', 'nik', 'otto', 'carmen']
    for (const [x, z, number] of placeSettings) {
      const table = dinnerTable(assets, number)
      table.position.set(x, 0, z)
      table.rotation.y = x ? Math.PI / 2 : 0
      this.furniture.add(table)
      walls.push(box(x, z, x ? 0.477 : 1.333, x ? 1.333 : 0.477, 1.36))
      if (!x) continue
      for (const side of [-1, 1]) {
        const guest = new Actor(assets, diners[this.guests.length])
        guest.place(city, this.point(x, z - side * seatX), this.yaw - Math.PI / 2 - side * (Math.PI / 2 + toeIn))
        guest.sitAtTable(assets, this.guests.length * 0.74)
        this.guests.push(guest)
        scene.add(guest.root)
      }
    }
    collision.interiors.push({ ...box(0, -4.52, 4.914, 4.79, 4.16), ceiling: 2.739, outdoors: true, walls })
  }

  seat(side: number) {
    return { ...this.point(side * seatX, tableZ), yaw: this.yaw - side * (Math.PI / 2 + toeIn) }
  }

  point(x: number, z: number) {
    return offset(this.front, this.yaw, -z, x)
  }

  update(player: Point, dt: number) {
    const d = distance(player, this.front)
    this.root.visible = d < 235
    this.furniture.visible = d < 82
    this.lights.visible = d < 32
    this.guests.forEach((guest, i) => {
      guest.root.visible = d < 52
      if (guest.root.visible) guest.animate(dt, undefined, this.guests[i ^ 1])
    })
  }
}
