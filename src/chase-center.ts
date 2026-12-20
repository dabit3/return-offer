import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { mix, offset } from './math'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'

export const chaseCenter: Site = {
  name: 'Chase Center & Thrive City Waterfront Plaza',
  x: 5562, z: -947, range: 450, models: [],
}
const yaw = .075
const rx = 43, rz = 32, height = 23
const groundFacadeScale = .975
const columnCount = 100
const sculpture: XYZ = [22, 0, 47]
const screen: XYZ = [-20, 0, 37]
const point = (x: number, z: number) => offset(chaseCenter, -yaw, -z, x)
const pitch = 'Series C Valuations Priced in Courtside Seats'

export const courtsideFounder = () => new LandmarkFounder(point(5, 41), point(5, 43.35), {
  id: 'chase-center-thrive-city', name: chaseCenter.name, area: 'Mission Bay · Terry A Francois Blvd',
  keywords: 'arena basketball waterfront Warriors Thrive City plaza jumbotron sculpture Courtside VC Founder',
  pitch: -.12,
}, 'Courtside VC Founder', pitch, [
  `${pitch}. A seat in row one is worth six board observer seats, pre-popcorn.`,
  'We don’t mark to market anymore. Our auditors mark to halftime.',
  'The liquidation preference gets you into the tunnel. The players still don’t have to make eye contact.',
])

export function chaseCenterObstacles(collision: Collision) {
  const add = (x: number, z: number, radius: number, halfLength: number, h: number, heading = 0) =>
    collision.objects.add({ ...point(x, z), yaw: heading - yaw, radius, halfLength, height: h })
  const segments = 48, step = 2 * Math.PI / segments
  const sagitta = rx * groundFacadeScale * (1 - Math.cos(step / 2)) + .005
  for (let i = 0; i < segments; i++) {
    const [ax, , az] = radial(i * step, 0, groundFacadeScale)
    const [bx, , bz] = radial((i + 1) * step, 0, groundFacadeScale)
    const dx = bx - ax, dz = bz - az, chord = Math.hypot(dx, dz)
    const nx = -dz / chord, nz = dx / chord
    const x = (ax + bx) / 2, z = (az + bz) / 2
    const halfDepth = (x * nx + z * nz + sagitta) / 2
    const shift = sagitta - halfDepth
    add(x + shift * nx, z + shift * nz, chord / 2 + .27, halfDepth, height, Math.atan2(dz, dx))
  }
  for (let i = 0; i < columnCount; i++) {
    const { foot, top, width } = column(i)
    const t = (3.2 - foot[1]) / (top[1] - foot[1]) / 2
    const radius = width / Math.SQRT2 + t * Math.hypot(top[0] - foot[0], top[2] - foot[2])
    add(mix(foot[0], top[0], t), mix(foot[2], top[2], t), radius, radius, 3.2)
  }
  add(sculpture[0], sculpture[2], 2.88, 2.38, .49)
  add(sculpture[0], sculpture[2], 1.4, .66, 9.5)
  add(sculpture[0] + 3.15, sculpture[2] + 1.15, .68, 1.12, 3.2)
  for (const x of [-5.3, 5.3]) add(screen[0] + x, screen[2], .355, .8, 4.4)
}

const radial = (angle: number, y: number, scale = 1): XYZ => [
  Math.sin(angle) * rx * scale, y, Math.cos(angle) * rz * scale,
]

function column(i: number) {
  const angle = i * Math.PI * 2 / columnCount
  return { foot: radial(angle, .15, .985), top: radial(angle, 12.35, .99), width: i % 5 === 0 ? .32 : .13 }
}

function facade(metal: Scenery, glass: Scenery, lighting: Scenery) {
  const shell = (profile: [number, number][], color: number, batch = metal) => {
    const shape = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 96)
    batch.solid(shape, [0, 0, 0], [rx, 1, rz], color)
  }
  shell([[0, -1], [groundFacadeScale, -1], [groundFacadeScale, 3.4], [.97, 11.6], [0, 12]], 0x303e4a)
  shell([[.95, 11.7], [1, 12.8], [1.012, 16.2], [.994, 16.7], [.977, 17.4], [.976, 21.75], [.932, height], [0, height]], 0xc0ced3)
  shell([[.985, 17.04], [.989, 17.05], [.989, 17.24], [.983, 17.25]], 0x8dc6ff, lighting)
  shell([[.949, 3.2], [.992, 3.44], [.995, 3.92], [.949, 4.06]], 0xb9c1c4)
  for (let i = 0; i < columnCount; i++) {
    const a = i * Math.PI * 2 / columnCount, b = (i + 1) * Math.PI * 2 / columnCount, m = (a + b) / 2
    glass.beam(radial(a + .001, 7.83, .979), radial(b - .001, 7.83, .979), .19, i % 7 < 2 ? 0x6387a7 : 0x284d66, 7.61)
    const { foot, top, width } = column(i)
    metal.beam(foot, top, width, 0xa6bcc7)
    if (i % 2 === 0) metal.beam(radial(a, 12.58, 1.007), radial(m, 16.51, 1.017), .12, 0x8d9da8)
    if (i % 4 === 0) {
      lighting.beam(radial(a, 4.32, .988), radial(b, 4.32, .988), .12, 0x77b8ff, .1)
      lighting.beam(radial(a, 10.66, .985), radial(b, 10.66, .985), .11, 0xc59550, .095)
    }
  }
}

function ribbon() {
  const geometry = new T.PlaneGeometry(1, 1, 6, 90)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const t = (position.getY(i) + .5) * Math.PI * 2
    const edge = position.getX(i)
    const twist = Math.cos(t * 1.5)
    const x = Math.sin(t) * (3.3 + .58 * Math.sin(t)) + .5 * (1 - Math.cos(t))
    const y = .73 + 4.6 * (1 - Math.cos(t))
    const z = 1.32 * Math.sin(t * 2)
    position.setXYZ(i, x + edge * 1.8 * Math.sin(t + .65) * twist,
      y + edge * 1.8 * Math.cos(t + .65) * twist, z + edge * 1.8 * Math.sin(t * 1.5))
  }
  geometry.computeVertexNormals()
  return geometry
}

function plaza(paving: Scenery, lighting: Scenery, sculptureBatch: Scenery, city: City, base: number) {
  for (let i = 0; i < 22; i++) for (let j = 0; j < 8; j++) {
    const x = (i - 10.5) * 3.55, z = 27 + j * 3.28
    if ((x / rx) ** 2 + (z / rz) ** 2 < .94) continue
    const floor = city.ground(point(x, z)) - base
    paving.box([x, floor + .018, z], [3.53, .075, 3.26], (i + j * 7) % 5 === 0 ? 0x9da0a5 : 0x7d858a)
  }
  paving.box([sculpture[0], .15, sculpture[2]], [5.6, .54, 4.6], 0x323a44)
  sculptureBatch.solid(ribbon(), sculpture, [1, 1, 1], 0xb0c4d2)
  for (const x of [-2.45, 2.45]) lighting.box([sculpture[0] + x, .43, sculpture[2]], [.3, .12, 2.5], 0x92b7ff)
  for (const x of [-5.3, 5.3]) paving.box([screen[0] + x, 2.21, screen[2]], [.55, 4.4, 1.44], 0x273342)
  paving.box([screen[0], 5.76, screen[2]], [11.6, 4.7, 1.44], 0x273342)
  lighting.box([screen[0], 3.49, screen[2] + .72], [11.1, .11, .05], 0x5da6ff)
}

function signboard() {
  const sign = label(10.95, 4.03, 1024, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, h)
    gradient.addColorStop(0, '#091345')
    gradient.addColorStop(.53, '#1c3b94')
    gradient.addColorStop(1, '#076780')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
    for (let i = -7; i < 15; i++) {
      ctx.strokeStyle = i % 4 === 0 ? '#5985b9' : '#325590'
      ctx.lineWidth = i % 4 === 0 ? 4 : 1
      ctx.beginPath()
      ctx.moveTo(i * 99, h)
      ctx.lineTo(i * 99 + 330, 0)
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f1c365'
    ctx.font = '600 29px sans-serif'
    ctx.fillText('M I S S I O N   B A Y   /   S A N   F R A N C I S C O', w / 2, h * .24)
    ctx.fillStyle = '#eaf4ff'
    ctx.font = '900 124px sans-serif'
    ctx.fillText('THRIVE CITY', w / 2, h * .62)
    ctx.fillStyle = '#f1c365'
    ctx.fillRect(w * .2, h * .71, w * .6, 3)
    ctx.fillStyle = '#d1edff'
    ctx.font = '700 31px sans-serif'
    ctx.fillText('G A M E   N I G H T    •    W E L C O M E   T O   T H E   B A Y', w / 2, h * .87)
  })
  sign.position.set(screen[0], 5.76, screen[2] + .74)
  sign.material.emissive.set(0xb8daff)
  sign.material.emissiveMap = sign.material.map
  sign.material.emissiveIntensity = 1.5
  return sign
}

export function buildChaseCenter(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const structure = new T.Group()
  const base = city.ground(chaseCenter)
  structure.position.set(chaseCenter.x, base, chaseCenter.z)
  structure.rotation.y = yaw
  const metal = new Scenery(), glass = new Scenery(), lighting = new Scenery()
  const paving = new Scenery(), sculptureBatch = new Scenery()
  facade(metal, glass, lighting)
  plaza(paving, lighting, sculptureBatch, city, base)
  const logo = label(24, 3.2, 768, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    const x = 53, y = h / 2, r = 29, d = 14
    ctx.fillStyle = '#4c9aff'
    for (let i = 0; i < 4; i++) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(i * Math.PI / 2)
      ctx.beginPath()
      ctx.moveTo(-d, -r)
      ctx.lineTo(d, -r)
      ctx.lineTo(r, -d)
      ctx.lineTo(-d, -d)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = '#eef7fb'
    ctx.font = '700 71px sans-serif'
    ctx.fillText('CHASE CENTER', 99, h * .75, w - 112)
  })
  logo.position.set(0, 14.5, rz + .86)
  metal.box([0, 14.5, rz - .72], [25.8, 3.9, 3.12], 0x263b50)
  logo.material.emissive.set(0xffffff)
  logo.material.emissiveMap = logo.material.map
  logo.material.emissiveIntensity = .65
  const steel = new T.MeshStandardMaterial({ vertexColors: true, metalness: .46, roughness: .4 })
  structure.add(logo, signboard(), metal.buildMerged([], steel), paving.buildMerged(),
    glass.buildMerged([], new T.MeshStandardMaterial({ vertexColors: true, roughness: .23, metalness: .28, emissive: 0x232f3a, emissiveIntensity: .45 })),
    lighting.buildMerged([], new T.MeshBasicMaterial({ vertexColors: true })),
    sculptureBatch.buildMerged([], new T.MeshStandardMaterial({
      vertexColors: true, metalness: .66, roughness: .23, side: T.DoubleSide, emissive: 0x253851, emissiveIntensity: .49,
    })))
  root.add(structure)
  freezeScenery(structure)
  return founder.build(root, assets, city, 'dev', 0x427dae, { lightweight: true })
}
