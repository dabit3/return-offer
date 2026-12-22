import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { offset, randomSource } from './math'
import { freezeScenery, label, Scenery } from './scenery'

export const calAcademy: Site = {
  name: 'California Academy of Sciences Living Roof & Rainforest Biodome',
  x: -1417.5, z: -1091.125, range: 450, models: [],
}
const yaw = .735
const width = 152
const depth = 96
const roofLine = 10.4
const front = -depth / 2
const point = (x: number, z: number) => offset(calAcademy, -yaw, -z, x)
const pitch = 'Photosynthetic Compute Under a Living Roof'

export const biotechLongevityFounder = () => new LandmarkFounder(point(9, front - 6), point(9, front - 8.3), {
  id: 'cal-academy-living-roof', name: calAcademy.name, area: 'Golden Gate Park · Music Concourse',
  keywords: 'California Academy Cal Academy living roof rainforest biodome skylights Biotech Longevity Founder',
  pitch: -.1,
}, 'Biotech Longevity Founder', pitch, [
  `${pitch}. The GPUs are carbon-neutral if you count every fern as a cofounder.`,
  'Our moss is in a double-blind trial. So far it has outlived two CTOs and a seed extension.',
  'On cloudy days the solar panels quit, so we burn compost. The servers smell terrible, but we’re net zero.',
])

export function calAcademyObstacles(collision: Collision) {
  collision.objects.add({ ...calAcademy, yaw: -yaw, radius: width / 2 + .08, halfLength: depth / 2 + .08, height: roofLine })
}

const hills = [
  [-43, -15, 10, 23, 20], [34, -13, 12, 25, 22],
  [-52, 25, 4.7, 15, 15], [-19, 25, 5.5, 16, 17],
  [14, 27, 4.6, 16, 15], [48, 25, 5.1, 15, 15], [-6, -18, 3.2, 12, 16],
]

function roofHeight(x: number, z: number) {
  const edge = Math.min(1, (width / 2 - Math.abs(x)) / 12, (depth / 2 - Math.abs(z)) / 12)
  return roofLine + Math.max(0, edge) * hills.reduce((y, [hx, hz, rise, rx, rz]) =>
    y + rise * Math.exp(-1.5 * (((x - hx) / rx) ** 2 + ((z - hz) / rz) ** 2)), 0)
}

function plantedRoof() {
  const geometry = new T.PlaneGeometry(width, depth, 112, 72)
  geometry.rotateX(-Math.PI / 2)
  geometry.deleteAttribute('uv')
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  const rng = randomSource(2008)
  const dark = new T.Color(0x46672d), light = new T.Color(0xa1ad57), color = new T.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    position.setY(i, roofHeight(x, z))
    const patch = Math.sin(x * .29 + Math.cos(z * .18)) * Math.cos(z * .24)
    color.copy(dark).lerp(light, .47 + patch * .22 + rng() * .2)
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function roofLights(trim: Scenery, glass: Scenery) {
  const ring = new T.CylinderGeometry(1, 1, 1, 24)
  const lens = new T.SphereGeometry(1, 24, 10)
  for (const [cx, cz] of hills.slice(0, 2)) {
    for (const [dx, dz] of [[0, 0], [-6, -5], [6, -5], [-10, 2], [10, 2], [-6, 9], [6, 9], [0, -11]]) {
      const x = cx + dx, z = cz + dz
      const y = roofHeight(x, z)
      const tilt = Math.atan2(roofHeight(x, z - .25) - roofHeight(x, z + .25), .5)
      const lean = Math.atan2(roofHeight(x + .25, z) - roofHeight(x - .25, z), .5)
      trim.solid(ring, [x, y + .19, z], [1.94, .35, 1.94], 0, tilt, lean)
      glass.solid(lens, [x, y + .32, z], [1.61, .47, 1.61], 0, tilt, lean)
    }
  }
}

function rainforest(frame: Scenery, lights: Scenery) {
  const x = 34, z = -36, y = -.5, rx = 18, ry = 10, rz = 11.65
  const dome = new T.SphereGeometry(1, 56, 20, 0, Math.PI * 2, 0, Math.PI / 2)
  lights.solid(dome, [x, y, z], [rx, ry, rz], 0xffaa59)
  for (let i = 0; i < 20; i++) {
    const theta = i * Math.PI / 10
    const onDome = (t: number): [number, number, number] => [
      x + (rx + .1) * Math.sin(t) * Math.cos(theta), y + (ry + .1) * Math.cos(t), z + (rz + .1) * Math.sin(t) * Math.sin(theta),
    ]
    for (let j = 0; j < 8; j++) frame.beam(onDome(j * Math.PI / 16), onDome((j + 1) * Math.PI / 16), .115, 0xe0b482)
  }
  for (const t of [.51, .96, 1.31]) {
    const onRing = (a: number): [number, number, number] => [
      x + (rx + .1) * Math.sin(t) * Math.cos(a), y + (ry + .1) * Math.cos(t), z + (rz + .1) * Math.sin(t) * Math.sin(a),
    ]
    for (let j = 0; j < 48; j++) frame.beam(onRing(j * Math.PI / 24), onRing((j + 1) * Math.PI / 24), .11, 0xe0b482)
  }
  const rng = randomSource(414)
  for (let i = 0; i < 36; i++) {
    const a = Math.PI + rng() * Math.PI, r = .5 + rng() * .46
    const px = x + Math.cos(a) * rx * r, pz = z + Math.sin(a) * rz * r - .5
    const height = 1.9 + rng() * 4.1
    frame.cylinder([px, height / 2, pz], .16, height, 0x675136)
    const sx = 1.25 + rng(), sy = .76 + rng(), sz = .7 + rng()
    frame.sphere([px, height, Math.max(pz, front + sz)], [sx, sy, sz], i % 2 ? 0x304c24 : 0x4e632e)
  }
}

export function buildCalAcademy(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const structure = new T.Group()
  structure.position.set(calAcademy.x, city.ground(calAcademy), calAcademy.z)
  structure.rotation.y = yaw
  const finish = new Scenery(), trim = new Scenery(), portholes = new Scenery()
  const windows = new Scenery(), lights = new Scenery()
  finish.box([0, -2.35, 0], [width, 5.3, depth], 0x968b72)
  finish.box([0, roofLine - .36, 0], [width, .72, depth], 0xd3d0af)
  finish.box([0, 8.92, front + .25], [width - .8, .38, .5], 0xf4e5c7)
  finish.box([0, 4.6, 5], [width - 8, 10, depth - 16], 0x485653)
  const rng = randomSource(314)
  for (let i = -12; i <= 12; i++) {
    const x = i * 6.05
    finish.box([x, 4.75, front + .18], [.25, 10, .42], 0xe8e1cc)
    finish.box([x, 4.7, 45.7], [.3, 10, .36], 0xcfccbc)
    for (let j = 0; j < 2 && i < 12; j++) {
      const px = x + (j + .5) * 3.025
      const domeBay = px > 14 && px < 54
      const color = domeBay ? 0x94735b : new T.Color().setHSL(.48 + rng() * .08, .21, .23 + rng() * .19)
      windows.box([px, 4.64, front + .34], [2.92, 8.45, .1], color)
      finish.box([px, 4.6, 45.5], [2.92, 8.45, .24], 0x44615e)
      finish.box([px, 3.67, front + .22], [2.96, .09, .15], 0xbab5a6)
      finish.box([px, 7.26, front + .22], [2.96, .09, .15], 0xbab5a6)
    }
  }
  for (const x of [-width / 2 + .4, width / 2 - .4]) for (let i = -7; i <= 7; i++) {
    finish.box([x, 4.7, i * 6.25], [.4, 10, .26], 0xe0dcc9)
    const z = (i + .5) * 6.25
    finish.box([x, 4.7, z], [.25, 8.9, Math.min(6.11, depth - 2 * z)], 0x456562)
  }
  rainforest(finish, lights)
  const sign = label(39, 1.5, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#e7e4cb'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#323730'
    ctx.font = '600 29px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('C A L I F O R N I A   A C A D E M Y   O F   S C I E N C E S', w / 2, h * .77, w - 30)
  })
  sign.position.set(-20, 8.29, front - .065)
  sign.rotation.y = Math.PI
  const shell = finish.buildMerged([plantedRoof()])
  shell.castShadow = shell.receiveShadow = true
  roofLights(trim, portholes)
  structure.add(sign, shell,
    trim.buildMerged([], new T.MeshStandardMaterial({ vertexColors: true, metalness: .28, roughness: .45 })),
    portholes.buildMerged([], new T.MeshStandardMaterial({ color: 0x8cbcb4, roughness: .21, metalness: .39 })),
    windows.buildMerged([], new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: .43, depthWrite: false, roughness: .33 })),
    lights.buildMerged([], new T.MeshStandardMaterial({ vertexColors: true, emissive: 0xf28835, emissiveIntensity: .55 })))
  root.add(structure)
  freezeScenery(structure)
  return founder.build(root, assets, city, 'juno', 0x47816d, { lightweight: true })
}
