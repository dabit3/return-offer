import * as T from 'three'
import { contact } from './actors'
import type { Crew } from './assignment'
import type { Assets, Prop } from './assets'
import { meridian } from './locations'
import { distance, offset } from './math'
import type { Point } from './math'
import { label, Scenery } from './scenery'
import type { XYZ } from './scenery'
import { seatX, seatZ, studio, toeIn } from './studio'

const halfWidth = 4.44
const depth = 9.86
const ceiling = 3.48
const trim = '#244444'
const iron = '#282524'
const ivory = '#ded3bd'
const wood = '#876144'

export function surface(map: T.Texture, w: number, h: number, at: XYZ, yaw: number, tile?: number) {
  const plane = new T.PlaneGeometry(w, h)
  if (tile) {
    const uv = plane.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * h * 1.5 / tile)
  }
  const mesh = new T.Mesh(plane, new T.MeshStandardMaterial({ map, roughness: 0.86 }))
  mesh.rotation.y = yaw
  mesh.position.set(...at)
  mesh.receiveShadow = true
  return mesh
}

function houseFront(assets: Assets) {
  const root = new T.Group()
  const body = new Scenery()
  const width = halfWidth * 2
  // A converted two-storey garage. The entire width of the roll-up door is traversable.
  body.box([0, ceiling + 0.08, -depth / 2], [width, 0.16, depth], '#b9aa92')
  body.box([0, 5.235, -depth / 2], [width, 3.41, depth], '#bdb29c')
  body.box([0, 6.83, -depth / 2], [width + 0.31, 0.24, depth + 0.23], trim)
  body.box([0, 7.03, -depth / 2], [width + 0.39, 0.17, depth + 0.37], ivory)
  body.box([0, 3.28, -0.13], [width, 0.57, 0.36], trim)
  body.box([0, 3.64, 0.053], [width + 0.11, 0.14, 0.29], ivory)
  body.box([0, ceiling / 2, -depth + 0.066], [width, ceiling, 0.153], '#88563d')
  for (let i = 0; i < 27; i++) {
    body.box([0, 3.76 + 0.11 * i, 0.009], [width, 0.127, 0.049], '#a9b5a2', 0, -0.12)
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 1.65
    body.box([x, 5.274, 0.072], [1.32, 2.22, 0.161], ivory)
    body.box([x, 4.146, 0.19], [1.46, 0.1, 0.32], ivory)
    body.box([x, 5.274, 0.16], [1.142, 2.05, 0.084], trim)
    for (const side of [-1, 1]) {
      body.box([x + side * 0.269, 5.284, 0.205], [0.494, 1.94, 0.032], i % 2 ? '#505d60' : '#334246')
    }
    body.box([x, 5.053, 0.228], [1.13, 0.075, 0.052], ivory)
    for (let j = 0; j < 6 + i; j++) {
      body.box([x, 6.218 - j * 0.068, 0.229], [1.047, 0.056, 0.024], '#a0947c', 0, -0.43)
    }
  }
  for (const side of [-1, 1]) {
    const x = (halfWidth - 0.084) * side
    body.box([x, ceiling / 2, -depth / 2], [0.168, ceiling, depth], '#84503b')
    body.box([side * 3.31, ceiling / 2, -0.129], [2.26, ceiling, 0.254], trim)
    body.box([side * 2.212, 1.515, 0.012], [0.18, 3.03, 0.27], iron)
    body.box([side * 4.31, 3.43, 0.053], [0.235, 6.89, 0.135], ivory)
    body.box([side * 3.25, 0.227, 0.02], [2.19, 0.455, 0.104], '#81776b')
    body.box([side * 2.08, 3.075, -1.62], [0.074, 0.074, 3.13], iron)
    for (let i = 0; i < 14; i++) {
      body.box([side * (2.356 + i * 0.134), 1.765, 0.016], [0.028, 2.554, 0.044], '#30554e')
    }
    root.add(surface(assets.textures.loftbrick, depth, ceiling, [side * (halfWidth - 0.172), ceiling / 2, -depth / 2],
      -side * Math.PI / 2, 3.5))
  }
  for (const z of [-1.5, -4.51, -7.52, -9.51]) {
    body.box([0, 3.39, z], [width, 0.191, 0.18], wood)
    for (const x of [-2.44, 2.44]) {
      body.tube([x, 3.32, z], [x, 2.917, z], 0.009, iron)
      body.cylinder([x, 2.87, z], 0.169, 0.088, iron)
      body.cylinder([x, 2.822, z], 0.144, 0.02, '#ffe5bb')
    }
  }
  for (let i = 0; i < 11; i++) body.box([0, 3.139, -0.18 - i * 0.279], [4.14, 0.042, 0.271], '#796f64')
  const sign = label(1.67, 0.75, 768, (c, w, h) => {
    c.fillStyle = '#e8dcc2'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#133c35'
    c.textAlign = 'center'
    c.font = 'bold 137px Georgia, serif'
    c.fillText('Meridian', w / 2, 178, w - 50)
    c.font = '600 54px Inter, sans-serif'
    c.fillText('H O U S E', w / 2, 266)
  })
  sign.position.set(-3.25, 1.952, 0.062)
  root.add(sign)
  const floor = surface(assets.textures.oak, width, depth, [0, 0.004, -depth / 2], 0, 3.47)
  floor.rotation.x = -Math.PI / 2
  floor.material.color.set('#b39980')
  root.add(floor, surface(assets.textures.loftbrick, width, ceiling, [0, ceiling / 2, -depth + 0.152], 0, 3.5))
  for (const side of [-1, 1]) {
    root.add(surface(assets.textures.loftbrick, depth, ceiling, [side * (halfWidth + 0.004), ceiling / 2, -depth / 2],
      side * Math.PI / 2, 3.5))
  }
  root.add(body.build())
  return root
}

export class Residence {
  readonly yaw: number
  readonly floor: number
  readonly studio: ReturnType<typeof studio>
  readonly breakfast: T.Group
  readonly blender: T.Group
  private front: Point
  private root = new T.Group()
  private furnishings = new T.Group()
  private lamps = new T.Group()

  constructor({ assets, scene, city, collision }: Crew) {
    const lot = meridian(city)
    this.front = lot
    this.yaw = lot.yaw
    this.floor = city.ground(lot)
    this.root.position.set(lot.x, this.floor, lot.z)
    this.root.rotation.y = -this.yaw
    this.studio = studio(assets)
    this.breakfast = assets.object('shake', 0.214, true)
    this.blender = assets.object('smoothie', 0.488, true)
    this.root.add(houseFront(assets), this.furnishings, this.lamps)
    this.furnishings.add(this.studio.root)
    scene.add(this.root)
    const wall = (x: number, z: number, radius: number, halfLength: number, height = ceiling) =>
      ({ ...this.point(x, z), yaw: this.yaw, radius, halfLength, height })
    collision.interiors.push({
      ...wall(0, -depth / 2, halfWidth + 0.3, depth / 2 + 0.48), ceiling: ceiling - 0.19,
      walls: [
        wall(0, -depth + 0.114, halfWidth, 0.163), wall(0, seatZ, 0.627, 0.48, 0.821),
        wall(-seatX, seatZ, 0.325, 0.324, 0.86), wall(seatX, seatZ, 0.325, 0.324, 0.86),
        wall(-3.606, -2.08, 0.65, 1.02, 0.99), wall(3.753, -1.583, 0.48, 0.92, 1.74),
        wall(3.826, -4.54, 0.43, 1.37, 1.06), wall(-3.881, -4.839, 0.399, 1.13, 1.32),
        wall(-3.17, -9.24, 0.719, 0.451, 1.97), wall(3.084, -9.167, 0.58, 0.458, 2.03),
        wall(-2.556, -8.52, 0.234, 0.231, 1.9), wall(3.324, -7.5, 0.46, 0.46, 1.73),
        wall(-3.662, -6.653, 0.391, 0.391, 1.64),
        ...[-1, 1].flatMap(side => [
          wall(side * (halfWidth - 0.08), -depth / 2, 0.109, depth / 2),
          wall(side * 3.305, -0.068, 1.195, 0.233),
        ]),
      ],
    })
    this.dress(assets)
    for (const [x, y, z, color, power, range] of [
      [-1.78, 2.53, -6.472, 0xffdea9, 7, 5.5], [1.73, 2.647, -6.884, 0xffebd7, 6.7, 5.45],
      [-2.556, 1.48, -8.52, 0xffa45d, 3.4, 3.94], [0.243, 2.78, -3.25, 0xffe3c3, 11.6, 6.89],
    ]) {
      const lamp = new T.PointLight(color, power, range, 1.68)
      lamp.position.set(x, y, z)
      this.lamps.add(lamp)
    }
  }

  // Local +X is to the right from the sidewalk. The rear wall is at negative Z.
  point(x: number, z: number) {
    return offset(this.front, this.yaw, -z, x)
  }

  seat(side: number) {
    return { ...this.point(side * seatX, seatZ), yaw: this.yaw - side * (Math.PI / 2 + toeIn) }
  }

  private dress(assets: Assets) {
    const item = (name: Prop, x: number, z: number, size: number, yaw = 0, byHeight = true) => {
      const prop = assets.object(name, size, byHeight)
      prop.position.set(x, 0.005, z)
      prop.rotation.y = yaw
      const bounds = new T.Box3().setFromObject(prop).getSize(new T.Vector3())
      const shade = contact(bounds.x * 1.47, bounds.z * 1.47, 0.8)
      shade.position.set(x, 0.012, z)
      this.furnishings.add(prop, shade)
    }
    item('recordcase', -3.325, -9.21, 1.93, -Math.PI / 2)
    item('monstera', 3.113, -9.075, 1.929, -1.175)
    item('floorlamp', -2.556, -8.52, 1.81)
    item('monstera', -3.676, -6.653, 1.626)
    item('monstera', 3.324, -7.5, 1.57, 2.734)
    item('housebench', 3.713, -4.54, 2.59, Math.PI, false)
    item('swag', 3.751, -1.583, 1.659, Math.PI)
    item('plunge', -3.606, -2.08, 2.025, Math.PI / 2, false)
    const extras = new Scenery()
    extras.box([-3.891, 0.435, -4.839], [0.713, 0.87, 2.23], trim)
    extras.box([-3.86, 0.886, -4.839], [0.79, 0.065, 2.298], ivory)
    this.kitchen(assets, extras)
    for (let i = 0; i < 4; i++) {
      const z = -5.67 + i * 0.55
      extras.box([-3.528, 0.441, z], [0.025, 0.74, 0.53], '#426358')
      extras.box([-3.505, 0.734, z], [0.025, 0.032, 0.186], '#bb8856')
    }
    extras.box([4.218, 1.84, -7.278], [0.102, 1.64, 1.248], iron)
    const print = surface(assets.textures.missionprint, 1.161, 1.548, [4.162, 1.84, -7.278], -Math.PI / 2)
    this.furnishings.add(extras.build(), print)
  }

  private kitchen(assets: Assets, fixtures: Scenery) {
    const counter = 0.919
    const shelf = assets.object('vitamins', 0.262, true)
    const glass = assets.object('shake', 0.218, true)
    const place = (prop: T.Group, x: number, z: number, yaw: number, width: number) => {
      prop.position.set(x, counter, z)
      prop.rotation.y = yaw
      const shadow = contact(width, width, 0.85)
      shadow.position.y = 0.002
      prop.add(shadow)
      this.furnishings.add(prop)
    }
    place(this.blender, -3.88, -4.104, 1.27, 0.37)
    place(this.breakfast, -3.635, -4.342, 2.17, 0.172)
    place(glass, -3.939, -4.562, 1.768, 0.17)
    place(shelf, -3.968, -5.147, 0.19, 0.47)
    fixtures.box([-4.238, 1.21, -4.068], [0.047, 0.133, 0.082], ivory)
    fixtures.tube([-4.19, 1.21, -4.07], [-4.144, 0.952, -4.26], 0.007, iron)
    fixtures.tube([-4.144, 0.952, -4.26], [-3.891, 0.951, -4.158], 0.007, iron)
    // Five rows of six capsules in the open organiser, visible from above.
    fixtures.box([-3.676, 0.927, -5.159], [0.214, 0.017, 0.348], '#76532b')
    const colors = ['#ffd892', '#f3e0c7', '#ad571e', '#dedaca', '#608067']
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 6; col++) {
        const x = -3.752 + row * 0.038, z = -5.298 + col * 0.055
        fixtures.box([x, 0.936, z], [0.035, 0.008, 0.051], '#b28054')
        fixtures.sphere([x, 0.947, z], [0.0074, 0.0072, 0.015], colors[row])
      }
    }
    const chalk = label(0.856, 0.46, 768, (c, w, h) => {
      c.fillStyle = '#2c3b39'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#f8e5c6'
      c.font = 'italic 600 46px Georgia'
      c.fillText('House meeting  /  7:30', 52, 84)
      c.font = '36px Inter'
      c.fillText('Buy oat milk', 55, 168)
      c.fillText('Move standup out of kitchen', 55, 237)
      c.fillText('Plunge filter — Miles', 55, 306)
    })
    chalk.position.set(-4.23, 1.707, -5.173)
    chalk.rotation.y = Math.PI / 2
    fixtures.box([-4.25, 1.707, -5.173], [0.037, 0.509, 0.906], wood)
    this.furnishings.add(chalk)
    fixtures.box([-3.064, 1.026, -1.556], [0.129, 0.126, 0.211], iron)
    const reading = label(0.179, 0.08, 352, (c, w, h) => {
      c.fillStyle = '#141c1d'
      c.fillRect(0, 0, w, h)
      c.font = 'bold 92px monospace'
      c.fillStyle = '#93eaff'
      c.fillText('39°F', 37, 110)
    })
    reading.position.set(-2.997, 1.027, -1.556)
    reading.rotation.y = Math.PI / 2
    reading.material.emissiveMap = reading.material.map
    reading.material.emissive.set('#b1f5ff')
    this.furnishings.add(reading)
  }

  update(player: Point) {
    const d = distance(player, this.front)
    this.root.visible = d < 288
    this.furnishings.visible = d < 74
    this.lamps.visible = d < 27
  }
}
