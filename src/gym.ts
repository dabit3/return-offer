import * as T from 'three'
import { Actor, contact, laptop } from './actors'
import type { Assets, Prop } from './assets'
import type { Crew } from './assignment'
import { boulders, faceZ } from './boulders'
import { orbit } from './locations'
import { distance, offset } from './math'
import type { Point } from './math'
import { surface } from './residence'
import { label, paintedSurface, Scenery } from './scenery'

const depth = 12.84
const width = 14.21
const height = 6.31
const iron = '#253237'
const plaster = '#d4ceba'
const cedar = '#a67448'
const yellow = '#ffb830'

function frontage(assets: Assets) {
  const root = new T.Group()
  const shell = new Scenery()
  shell.box([0, height + 0.16, -depth / 2], [width, 0.32, depth], plaster)
  shell.box([0, height / 2, -depth], [width, height, 0.23], '#c6b99d')
  shell.box([0, 6.631, -0.027], [width + 0.2, 0.164, 0.571], iron)
  shell.box([0, 5.18, -0.1], [width, 2.12, 0.234], iron)
  shell.box([0, 4.09, 0.1], [width + 0.03, 0.115, 0.55], yellow)
  shell.box([0, 3.97, 0.1], [width + 0.03, 0.12, 0.55], iron)
  for (let i = -52; i <= 52; i++) {
    shell.box([i * 0.134, 5.213, 0.018], [0.024, 2.16, 0.041], '#35413f')
  }
  const floor = surface(assets.textures.walk, width, depth, [0, 0.005, -depth / 2], 0, 4.3)
  floor.rotation.x = -Math.PI / 2
  floor.material.color.set('#c3bcb2')
  root.add(floor)
  const glass = new T.MeshStandardMaterial({
    color: '#82a7ae', opacity: 0.27, metalness: 0.34, roughness: 0.156,
    transparent: true, depthWrite: false, side: T.DoubleSide,
  })
  for (const side of [-1, 1]) {
    const edge = side * (width / 2 - 0.094)
    shell.box([edge, height / 2, -depth / 2], [0.189, height, depth], plaster)
    root.add(surface(assets.textures.loftbrick, depth, height,
      [edge - side * 0.101, height / 2, -depth / 2], -side * Math.PI / 2, 4.22))
    shell.box([side * 4.787, 0.355, -0.12], [4.454, 0.71, 0.261], iron)
    const pane = new T.Mesh(new T.PlaneGeometry(4.385, 3.22), glass)
    pane.position.set(side * 4.786, 2.308, -0.075)
    root.add(pane)
    for (let i = 0; i <= 5; i++) {
      shell.box([side * (2.578 + 0.876 * i), 2.01, -0.07], [i % 5 ? 0.063 : 0.227, 4, 0.224], iron)
    }
    for (let i = 0; i < 4; i++) {
      shell.box([side * 4.786, 0.714 + i * 0.808, -0.085], [4.454, 0.056, 0.137], iron)
    }
    // Exposed I-beams supporting the old loading bay.
    for (let i = 1; i < 5; i++) {
      shell.box([side * 6.9, 3.07, -2.96 * i], [0.173, 6.16, 0.193], iron)
      shell.box([side * 6.805, 3.07, -2.96 * i], [0.059, 6.16, 0.248], iron)
    }
  }
  for (let i = 1; i < 5; i++) {
    const z = -2.96 * i
    shell.box([0, 6.018, z], [width, 0.615, 0.065], iron)
    shell.box([0, 5.7, z], [width, 0.061, 0.254], iron)
  }
  const logo = label(6.2, 1.77, 1536, (c, w, h) => {
    c.fillStyle = iron
    c.fillRect(0, 0, w, h)
    c.fillStyle = yellow
    c.beginPath()
    c.arc(259, 220, 112, 0, Math.PI * 2)
    c.fill()
    c.lineWidth = 16
    c.strokeStyle = '#f8f2dd'
    c.beginPath()
    c.ellipse(259, 220, 179, 49, -0.68, 0, Math.PI * 2)
    c.stroke()
    c.fillStyle = '#f8f2dd'
    c.font = 'italic 900 305px sans-serif'
    c.fillText('ORBIT', 481, 286, 948)
    c.font = 'bold 61px sans-serif'
    c.fillText('B O U L D E R I N G', 521, 375)
  })
  logo.position.set(0, 5.236, 0.108)
  shell.box([0, 5.236, 0.073], [6.24, 1.81, 0.065], iron)
  root.add(shell.build(), logo)
  return root
}

export function coffee() {
  const cup = new Scenery()
  cup.cylinder([0, 0.068, 0], 0.044, 0.136, '#fbefd5')
  cup.cylinder([0, 0.074, 0], 0.045, 0.066, '#a66d3a')
  cup.cylinder([0, 0.137, 0], 0.047, 0.016, '#1d2225')
  cup.cylinder([0, 0.146, 0], 0.043, 0.005, '#272929')
  return cup.build()
}

function membershipPass() {
  const pass = paintedSurface(384, 810, (c, w, h) => {
    c.fillStyle = '#142120'
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = yellow
    c.font = '800 italic 96px "Barlow Condensed"'
    c.fillText('ORBIT', w / 2, 172)
    c.font = '700 31px "Barlow Condensed"'
    c.fillText('B O U L D E R I N G', w / 2, 215)
    c.fillStyle = '#ffffff'
    c.font = '600 39px Inter'
    c.fillText('Miles Chen', w / 2, 321)
    c.fillRect(30, 370, w - 60, 167)
    c.fillStyle = '#000000'
    for (let x = 46; x < w - 46; x += 6) c.fillRect(x, 388, 2 + x % 5, 131)
    c.fillStyle = '#9be9b7'
    c.fillRect(30, 627, w - 60, 86)
    c.fillStyle = '#192722'
    c.font = '700 34px Inter'
    c.fillText('Check in', w / 2, 682)
  })
  pass.map!.flipY = false
  pass.emissive.setScalar(0.66)
  pass.emissiveMap = pass.map
  return pass
}

function membershipScreen(checkedIn: boolean) {
  const screen = label(0.283, 0.182, 896, (c, w, h) => {
    c.fillStyle = '#101e21'
    c.fillRect(0, 0, w, h)
    c.fillStyle = checkedIn ? '#95e6b6' : yellow
    c.font = '800 italic 48px "Barlow Condensed"'
    c.fillText('ORBIT   /   BOULDERING', 50, 78)
    c.font = '600 35px Inter'
    c.textAlign = 'right'
    c.fillText(checkedIn ? 'CHECKED IN' : 'FRONT DESK', w - 50, 76)
    c.textAlign = 'left'
    c.fillStyle = '#fff6e1'
    c.font = '700 70px Inter'
    c.fillText(checkedIn ? 'Welcome back, Miles' : 'Member check-in', 50, 211)
    c.fillStyle = '#344649'
    c.fillRect(50, 262, w - 100, 3)
    c.fillStyle = '#b5c7c5'
    c.font = '500 44px Inter'
    c.fillText(checkedIn ? 'Last month' : 'Open your pass and hold', 50, 358)
    c.font = '600 55px Inter'
    c.fillStyle = '#ffffff'
    c.fillText(checkedIn ? '17 visits     /     0 climbs' : 'your phone near the reader.', 50, 469, w - 100)
  })
  screen.material.emissive.setScalar(0.58)
  screen.material.emissiveMap = screen.material.map
  screen.position.z = 0.011
  return screen
}

export class BoulderingGym {
  readonly pass = membershipPass()
  readonly yaw: number
  readonly floor: number
  readonly front: Point
  private hall = new T.Group()
  private furnishings = new T.Group()
  private lamps = new T.Group()
  private friends: Actor[]
  private welcome = membershipScreen(false)
  private member = membershipScreen(true)

  constructor({ assets, scene, city, collision }: Crew) {
    const lot = orbit(city)
    this.front = lot
    this.yaw = lot.yaw
    this.floor = city.ground(lot)
    this.hall.position.set(lot.x, this.floor, lot.z)
    this.hall.rotation.y = -this.yaw
    this.hall.add(frontage(assets), this.furnishings, this.lamps)
    this.furnishings.add(boulders(assets))
    scene.add(this.hall)
    const wall = (x: number, z: number, radius: number, halfLength: number, top = height) =>
      ({ ...this.point(x, z), yaw: this.yaw, radius, halfLength, height: top })
    collision.interiors.push({
      ...wall(0, -depth / 2, width / 2 + 0.4, depth / 2 + 0.38), ceiling: height - 0.59,
      walls: [
        wall(0, -depth, width / 2, 0.18), wall(0, faceZ - 0.37, width / 2, 0.59, 4.92),
        wall(-4.294, -2.385, 1.54, 0.48, 1.24), wall(4.12, -4.396, 1.548, 0.59, 1.25),
        wall(-5.658, -7.536, 0.56, 0.421, 1.13), wall(6.51, -1.012, 0.454, 0.467, 1.82),
        wall(6.43, -6.67, 0.38, 0.38, 1.28),
        ...[-1, 1].flatMap(side => [
          wall(side * 7.018, -depth / 2, 0.169, depth / 2),
          wall(side * 4.816, -0.092, 2.35, 0.161),
          wall(-6.611, -4.92 + side * 0.913, 0.286, 0.899, 2.18),
        ]),
      ],
    })
    this.friends = (['kim', 'isaac'] as const).map((name, i) => {
      const side = i ? 1 : -1
      const friend = new Actor(assets, name)
      friend.place(city, this.point(4.12 + side * 1.135, -4.396), this.yaw - side * (Math.PI / 2 + 0.167))
      friend.sitAtTable(assets, i * 1.851)
      scene.add(friend.root)
      return friend
    })
    this.dress(assets)
  }

  point(x: number, z: number) {
    return offset(this.front, this.yaw, -z, x)
  }

  setCheckedIn(checkedIn: boolean) {
    this.welcome.visible = !checkedIn
    this.member.visible = checkedIn
  }

  private dress(assets: Assets) {
    const fixtures = new Scenery()
    const lights = new Scenery()
    const item = (name: Prop, x: number, z: number, h: number, yaw = 0) => {
      const prop = assets.object(name, h, true)
      prop.position.set(x, 0.012, z)
      prop.rotation.y = yaw
      const bounds = new T.Box3().setFromObject(prop).getSize(new T.Vector3())
      const shadow = contact(bounds.x * 1.69, bounds.z * 1.67, 0.92)
      shadow.position.set(x, 0.022, z)
      this.furnishings.add(prop, shadow)
    }
    for (const side of [-1, 1]) {
      item('cubbies', -6.611, -4.92 + side * 0.913, 2.17)
      item('studiochair', 4.12 + side * 1.055, -4.396, 0.806, side < 0 ? -0.17 : Math.PI + 0.17)
      const cup = coffee()
      cup.position.set(4.12 + side * 0.457, 0.741, -4.209)
      this.furnishings.add(cup)
      for (const z of [-4.742, -4.05]) fixtures.box([4.12 + side * 0.523, 0.36, z], [0.065, 0.72, 0.065], iron)
    }
    fixtures.box([4.12, 0.713, -4.396], [1.326, 0.053, 0.879], cedar)
    item('gymfan', -5.658, -7.536, 1.032, 0.76)
    item('chalkbag', -2.654, -7.216, 0.278, -1.484)
    item('chalkbag', 3.693, -7.103, 0.29, -1.83)
    item('gymbag', 4.252, -6.713, 0.39, 2.8)
    item('monstera', 6.51, -1.012, 1.91)
    item('floorlamp', 6.43, -6.67, 1.71)
    fixtures.box([-4.294, 0.48, -2.385], [2.942, 0.96, 0.749], iron)
    fixtures.box([-4.294, 0.982, -2.385], [3.044, 0.063, 0.891], '#c9a678')
    for (let i = 0; i < 41; i++) {
      fixtures.box([-5.72 + i * 0.071, 0.479, -2.002], [0.053, 0.928, 0.064], cedar)
    }
    const computer = laptop()
    computer.position.set(-4.58, 1.019, -2.316)
    computer.rotation.y = 2.734
    this.furnishings.add(computer)
    const tablet = new Scenery()
    tablet.box([0, 0, 0], [0.31, 0.209, 0.021], '#0c1418')
    tablet.sphere([0, 0.098, 0.011], [0.003, 0.003, 0.001], '#383b44')
    const reader = tablet.build()
    reader.position.set(-3.73, 1.184, -2.093)
    reader.rotation.x = -0.62
    fixtures.box([-3.73, 1.025, -2.154], [0.2, 0.022, 0.153], iron)
    fixtures.tube([-3.73, 1.035, -2.154], [-3.73, 1.18, -2.144], 0.025, iron)
    this.setCheckedIn(false)
    reader.add(this.welcome, this.member)
    this.furnishings.add(reader)
    const desk = label(1.214, 0.304, 616, (c, w, h) => {
      c.fillStyle = iron
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#ffcc64'
      c.font = 'bold 96px sans-serif'
      c.fillText('CHECK IN', 54, 111, w - 110)
    })
    desk.position.set(-3.618, 0.681, -1.958)
    this.furnishings.add(desk)
    for (const side of [-1, 1]) {
      const center = side * 6.886
      const poster = surface(assets.textures.gymprint, 2.139, 2.932,
        [center, 2.653, side > 0 ? -4.411 : -7.792], -side * Math.PI / 2)
      this.furnishings.add(poster)
      for (const z of [-9.13, -4.195]) {
        const x = side * 3.63
        for (const dx of [-1.19, 1.19]) {
          fixtures.tube([x + dx, height, z], [x + dx, 5.333, z], 0.014, iron)
        }
        fixtures.box([x, 5.411, z], [2.835, 0.131, 0.317], iron)
        lights.box([x, 5.329, z], [2.754, 0.051, 0.279], '#fff7d8')
        const lamp = new T.PointLight(z < -6 ? 0xffefd6 : 0xffe1be, z < -6 ? 28 : 21, 8.8, 1.62)
        lamp.position.set(x, 4.954, z)
        this.lamps.add(lamp)
      }
    }
    this.furnishings.add(fixtures.build(), lights.build(new T.MeshBasicMaterial(), false))
  }

  update(player: Point, dt: number) {
    const d = distance(player, this.front)
    this.hall.visible = d < 307
    this.furnishings.visible = d < 76
    this.lamps.visible = d < 34
    for (const [i, friend] of this.friends.entries()) {
      friend.root.visible = d < 49
      if (friend.root.visible) friend.animate(dt, undefined, this.friends[1 - i])
    }
  }
}
