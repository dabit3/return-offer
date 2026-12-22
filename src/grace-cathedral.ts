import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import { cathedralPoint, cathedralYaw, graceCathedral, huntingtonFountain } from './nob-hill-sites'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'

export function philanthropyFounder() {
  const pitch = 'Longtermist Liquidity for Fifth-Dimension Impact'
  const title = 'Post-Exit Philanthropy Salon Founder'
  return new LandmarkFounder(cathedralPoint(-20, 58), cathedralPoint(-21.9, 59), {
    id: 'grace-cathedral', name: graceCathedral.name, area: 'Nob Hill · California & Taylor',
    keywords: 'Grace Cathedral Huntington Park Fountain Flood rose window labyrinth Post-Exit Philanthropy Salon Founder ' + pitch,
  }, title, pitch, [
    'I’m giving it all away. I just can’t find a cause that’s as good as me.',
    'Every time I walk the labyrinth, I push my donation back two quarters. It’s very calming.',
    'My exit was fully liquid. My giving is vesting over the next four centuries.',
  ])
}

// The aisle walls and buttresses fit inside the old footprint, not the street grid.
const walls: [x: number, z: number, width: number, depth: number, height: number][] = [
  [-3.5, -9, 29.5, 88, 20],
  [-3.5, -53, 18, 11, 23],
  [-3.5, -13, 44, 9, 23],
  [-3.5, 35.8, 23, 3, 27],
  [-15, 31.3, 9, 12.6, 45],
  [8, 31.3, 9, 12.6, 45],
]
const buttresses = [-43, -32, -23, -1, 10, 21]

export function cathedralObstacles(collision: Collision) {
  const wall = (x: number, z: number, width: number, depth: number, height: number) => {
    collision.objects.add({ ...cathedralPoint(x, z), yaw: -cathedralYaw, radius: width / 2, halfLength: depth / 2, height })
  }
  for (const [x, z, width, depth, height] of walls) wall(x, z, width, depth, height + 3)
  for (const z of buttresses) for (const x of [-19.5, 12.5]) wall(x, z, 3, 2, 15)
  // A square curb follows the fountain's broad stone plinth; the paths skirt it.
  wall(3.5, 99.4, 9.6, 9.6, 1)
  for (const x of [-27.5, 2]) for (const z of [47, 62]) wall(x, z, .46, .46, 3.5)
  wall(-25.6, 43, 5.8, .24, 1.5)
}

const limestone = 0xcabea6, trim = 0xe2d3b6, recess = 0x332b31
const roof = new T.CylinderGeometry(1, 1, 1, 4, 1, false, Math.PI / 4)
const pinnacle = new T.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4)
const basin = new T.CylinderGeometry(1, 1, 1, 24)
const molding = new T.TorusGeometry(1, .055, 8, 36)
const pane = new T.CircleGeometry(1, 10)
const gableOutline = new T.Shape().moveTo(-1, 0).lineTo(0, 1).lineTo(1, 0).closePath()
const gable = new T.ExtrudeGeometry(gableOutline, { depth: 1, bevelEnabled: false })
const stoneMaterial = new T.MeshStandardMaterial({ roughness: .84, emissive: 0x5d4034, emissiveIntensity: .29 })
const waterMaterial = new T.MeshStandardMaterial({ metalness: .19, roughness: .22, emissive: 0x14302d })
const glassMaterial = new T.MeshBasicMaterial()
const lampMaterial = new T.MeshStandardMaterial({ emissive: 0xffac51, emissiveIntensity: .9 })

function pointed(x: number, y: number, z: number, half: number, height: number): XYZ[] {
  const points: XYZ[] = [[x - half, y, z], [x - half, y + height * .42, z]]
  for (let i = 1; i <= 14; i++) {
    const t = i / 14
    points.push([x + (t * 2 - 1) * half, y + height * (.42 + .58 * (1 - Math.abs(2 * t - 1) ** 1.6)), z])
  }
  points.push([x + half, y, z])
  return points
}

function trace(batch: Scenery, points: XYZ[], width: number, color: number) {
  for (let i = 1; i < points.length; i++) batch.beam(points[i - 1], points[i], width, color)
}

function cathedral(group: T.Group) {
  const masonry = new Scenery(), glass = new Scenery()
  for (const [x, z, width, depth, height] of walls) {
    masonry.box([x, (height - 10) / 2, z], [width, height + 10, depth], limestone)
  }
  for (const side of [-1, 1]) {
    masonry.box([-3.5 + side * 7.6, 23.6, -11], [16.9, .72, 89], 0x4d625c, 0, 0, -side * .44)
    masonry.box([-3.5, 25.1, -13 - side * 2.5], [7.05, .65, 45], 0x4d625c, Math.PI / 2, 0, -side * .79)
  }
  for (const x of [-15, 8]) {
    for (const y of [1.2, 12, 24, 38.5, 43.7]) masonry.box([x, y, 31.3], [9.65, .65, 13.25], trim)
    for (let y = 2.5; y < 44; y += 1.37) {
      masonry.box([x, y, 37.61], [8.9, .046, .08], 0x9b8f82)
    }
    for (const dx of [-4.2, 4.2]) for (const z of [25.5, 37.35]) {
      masonry.box([x + dx, 23, z], [1.2, 43, 1.35], trim)
      masonry.box([x + dx, 45, z], [1.65, 2.6, 1.65], trim)
      masonry.solid(pinnacle, [x + dx, 47.15, z], [.85, 3.2, .85], limestone)
    }
    for (const dx of [-2, 0, 2]) {
      const xx = x + dx
      masonry.box([xx, 34, 37.64], [1.45, 7.3, .13], recess)
      trace(masonry, pointed(xx, 30.2, 37.84, .84, 8.8), .22, trim)
      for (let y = 30.7; y < 37.1; y += .65) masonry.box([xx, y, 37.83], [1.39, .15, .25], 0x564d45)
    }
    for (const dx of [-2.65, 0, 2.65]) for (const z of [25.3, 37.3])
      masonry.box([x + dx, 44.75, z], [1.18, 1.55, 1], trim)
    for (const dx of [-2.15, 0, 2.15]) {
      const xx = x + dx
      masonry.box([xx, 19.2, 37.63], [.91, 5.6, .13], 0x63504b)
      trace(masonry, pointed(xx, 16.4, 37.75, .56, 6.65), .14, trim)
    }
  }
  masonry.solid(gable, [-3.5, 26.8, 35.6], [7.7, 9.6, 1.7], limestone)
  trace(masonry, [[-11.4, 26.82, 37.4], [-3.5, 36.6, 37.4], [4.4, 26.82, 37.4]], .38, trim)
  masonry.box([-3.5, 37.65, 37.05], [.33, 2.6, .42], trim)
  masonry.box([-3.5, 38.1, 37.05], [1.65, .32, .42], trim)
  for (const [x, size] of [[-15, 1.52], [-3.5, 3], [8, 1.52]]) {
    const z = x === -3.5 ? 37.43 : 37.79
    masonry.box([x, 2.25, z], [2 * size, 4.5, .13], 0x402c30)
    for (const rim of [0, .37, .72]) trace(masonry, pointed(x, -.25, z + .12 - rim * .06, size + rim, 6 + rim * 2), .21, trim)
    masonry.box([x, 2.1, z + .16], [.14, 4.2, .18], 0x9e846d)
  }
  masonry.solid(pane, [-3.5, 17, 37.32], [5.65, 5.65, 1], recess)
  for (const radius of [1.05, 4.35, 5.43]) masonry.solid(molding, [-3.5, 17, 37.64], [radius, radius, 2.2], trim)
  const colors = [0x498dff, 0xc13aec, 0x34bfd0, 0xe54b55, 0x8e60ff, 0xf09b46]
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a)
    glass.solid(pane, [-3.5 + c * 2.63, 17 + s * 2.63, 37.52], [1.65, .61, 1], colors[i % colors.length], 0, 0, a)
    glass.solid(pane, [-3.5 + c * 4.91, 17 + s * 4.91, 37.54], [.4, .4, 1], colors[(i + 2) % colors.length])
    masonry.beam([-3.5 + c, 17 + s, 37.67], [-3.5 + c * 4.34, 17 + s * 4.34, 37.66], .157, trim)
  }
  glass.solid(pane, [-3.5, 17, 37.58], [.86, .86, 1], 0xffb06a)
  for (const z of buttresses) for (const side of [-1, 1]) {
    const x = -3.5 + side * 16
    masonry.box([x, 1, z], [3, 24, 2], limestone)
    masonry.box([x, 13, z], [3.4, .68, 2.3], trim)
    masonry.beam([x, 12, z], [-3.5 + side * 11, 18, z], 1.22, limestone)
    const windowX = -3.5 + side * 14.8
    masonry.box([windowX, 8.9, z + 4.1], [.18, 7.7, 2], recess)
    glass.box([windowX + side * .12, 9, z + 4.1], [.08, 6.6, 1.56], colors[buttresses.indexOf(z)])
    for (const y of [7.9, 9.9, 11.9]) masonry.box([windowX + side * .22, y, z + 4.1], [.16, .13, 1.64], trim)
  }
  group.add(masonry.build(stoneMaterial), glass.build(glassMaterial, false))
}

function plaza(group: T.Group, ground: (x: number, z: number) => number) {
  const paving = new Scenery(), inlay = new Scenery(), lamps = new Scenery()
  const stones = [0xa18a76, 0xab9480, 0x9d8472, 0xb09a84]
  for (let x = -29; x < 4; x += 2) for (let z = 42; z < 65; z += 2) {
    paving.box([x, ground(x, z) - .04, z], [1.99, .15, 1.99], stones[(x * x + z * z / 4) % stones.length])
  }
  const hub = -10.5, front = 54
  for (let ring = 0; ring < 8; ring++) {
    const radius = 1.65 + ring * .97
    const start = Math.PI / 2 + (ring % 2 ? -.125 : .125)
    const length = Math.PI * 2 - .29
    const points: XYZ[] = Array.from({ length: 61 }, (_, i) => {
      const a = start + (ring % 2 ? 1 : -1) * i / 60 * length
      const x = hub + Math.cos(a) * radius, z = front + Math.sin(a) * radius
      return [x, ground(x, z) + .075, z]
    })
    trace(inlay, points, .105, ring === 7 ? 0xffc98b : 0xd59f68)
    if (ring < 7) {
      const [x, , z] = points[60]
      const nextX = hub + (x - hub) * (radius + .97) / radius, nextZ = front + (z - front) * (radius + .97) / radius
      inlay.beam(points[60], [nextX, ground(nextX, nextZ) + .075, nextZ], .105, 0xd59f68)
    }
  }
  for (const x of [-27.5, 2]) for (const z of [47, 62]) {
    const y = ground(x, z)
    paving.cylinder([x, y + .2, z], .23, .4, 0x464044)
    paving.cylinder([x, y + 1.55, z], .076, 3, 0x332e36)
    paving.solid(roof, [x, y + 3.5, z], [.22, .25, .22], 0x332e36)
    lamps.box([x, y + 3.22, z], [.26, .44, .26], 0xffdb97)
  }
  const sign = label(5.8, 1.15, 512, (ctx, w, h) => {
    ctx.fillStyle = '#362d33'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c6ac7d'
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.fillStyle = '#f2dbb0'
    ctx.textAlign = 'center'
    ctx.font = '30px Georgia'
    ctx.fillText('GRACE CATHEDRAL', w / 2, 44)
    ctx.font = '17px Georgia'
    ctx.fillText('NOB HILL  ·  THE LABYRINTH', w / 2, 72)
  })
  sign.position.set(-25.6, ground(-25.6, 43) + .91, 43)
  for (const x of [-28.05, -23.15]) paving.box([x, ground(x, 43) + .64, 42.9], [.14, 1.55, .19], 0x463841)
  group.add(paving.build(), inlay.build(lampMaterial, false), lamps.build(lampMaterial, false), sign)
}

function fountain(group: T.Group, y: number) {
  const stone = new Scenery(), water = new Scenery()
  const x = 3.5, z = 99.4
  stone.box([x, y - .11, z], [9.6, .64, 9.6], 0xbfb5a1)
  for (const [r, height, lift] of [[4.4, .6, .5], [2.28, .22, 2.15], [1.28, .19, 3.42]]) {
    stone.solid(basin, [x, y + lift, z], [r, height, r], 0xb7a78e)
    stone.solid(molding, [x, y + lift + height / 2, z], [r, r, 1.45], trim, 0, -Math.PI / 2)
    water.solid(basin, [x, y + lift + height / 2 + .018, z], [r * .94, .047, r * .94], 0x518785)
  }
  stone.cylinder([x, y + 1.33, z], .73, 1.68, 0x998473)
  stone.cylinder([x, y + 2.8, z], .42, 1.2, limestone)
  stone.sphere([x, y + 3.82, z], [.29, .48, .29], trim)
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    for (const [r, start, end] of [[2.9, 2.33, .83], [1.6, 3.55, 2.28]]) {
      const points: XYZ[] = Array.from({ length: 7 }, (_, step) => {
        const t = step / 6
        return [x + Math.cos(a) * r * (.64 + .36 * t), y + start + (end - start) * t * t,
          z + Math.sin(a) * r * (.64 + .36 * t)]
      })
      for (let j = 1; j < points.length; j++) water.tube(points[j - 1], points[j], .032, 0x9ed6c9)
    }
  }
  group.add(stone.build(), water.build(waterMaterial, false))
}

export function buildGraceCathedral(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const group = new T.Group()
  const base = city.ground(cathedralPoint(-3.5, 38))
  const ground = (x: number, z: number) => city.ground(cathedralPoint(x, z)) - base
  group.name = graceCathedral.name
  group.position.set(graceCathedral.x, base, graceCathedral.z)
  group.rotation.y = cathedralYaw
  cathedral(group)
  plaza(group, ground)
  fountain(group, city.ground(huntingtonFountain) - base)
  root.add(group)
  freezeScenery(group)
  return founder.build(root, assets, city, 'juno', 0x76536a, { lightweight: true })
}
