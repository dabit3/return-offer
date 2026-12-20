import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { offset, randomSource } from './math'
import { gripBar } from './reach'
import { label, paintedSurface, Scenery, type XYZ } from './scenery'

export const giantGlove: Site = { name: 'Oracle Park Giant Glove & Promenade', x: 5415.7, z: -1987.4, range: 120, models: [] }
const base = { x: giantGlove.x, z: giantGlove.z, yaw: -2.28, radius: 3.7, halfLength: 1.12, height: .67 }

export function moneyballFounder() {
  return new LandmarkFounder({ x: 5411.7, z: -1988.1 }, { x: 5410, z: -1989.1 }, {
    id: 'oracle-park-giant-glove', name: giantGlove.name, area: 'Mission Bay · South Beach',
    keywords: 'Oracle Park baseball mitt Giant Glove brick promenade McCovey Cove Moneyball-for-Hiring Founder',
  }, 'Moneyball-for-Hiring Founder', 'South Beach · Sabermetrics for staffing', [
    'We replaced whiteboard interviews with launch-angle telemetry — 0.412 on-base percentage for staff engineers.',
    'We don’t hire for culture fit anymore. We hire for wins above replacement, adjusted for the office park.',
    'Our biggest recruiting inefficiency was paying scouts. Now candidates scout themselves on a take-home spreadsheet.',
  ])
}

export function gloveObstacles(collision: Collision) {
  collision.objects.add(base)
  for (const [left, right, height] of [[-3.01, -.9, 4.02], [-.9, 1.66, 5.62], [1.66, 3.25, 4.72]]) {
    collision.objects.add({
      ...offset(base, -base.yaw, -.10, (left + right) / 2),
      yaw: base.yaw, radius: (right - left) / 2, halfLength: .58, height,
    })
  }
}

const outline = new T.SplineCurve([
  [-1.3, .52], [-2.05, .96], [-2.65, 1.62], [-3.04, 2.65], [-3, 3.58], [-2.72, 4.16], [-2.28, 4.34],
  [-1.87, 4.05], [-1.44, 3.55], [-.97, 3.38], [-.84, 4.35], [-.57, 5.24], [-.14, 5.5], [.26, 5.36],
  [.49, 4.92], [.67, 5.61], [1.04, 5.89], [1.45, 5.71], [1.62, 5.24], [1.68, 4.8], [1.97, 5.13],
  [2.35, 5.18], [2.65, 4.86], [2.71, 4.32], [2.62, 3.97], [2.97, 4.08], [3.24, 3.74], [3.29, 3.28],
  [3.02, 2.55], [2.7, 1.8], [2.12, .98], [1.18, .52], [-1.3, .52],
].map(([x, y]) => new T.Vector2(x, y)))

const leather = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 })

function glovePoint(edge: T.Vector2, radius: number, front: boolean): XYZ {
  const x = edge.x * radius
  const y = 2.59 + (edge.y - 2.59) * radius
  const bias = -.085 * (y - 2.7)
  const bulk = (1 - radius * radius) * Math.max(.045, Math.min(1, (y - .46) * .78))
  return [x, y, .36 + bias + (front ? .94 * radius - .34 : -.93) * bulk]
}

function gloveSculpture() {
  const count = 100, rings = 12
  const perimeter = outline.getSpacedPoints(count)
  const positions: number[] = [], colors: number[] = [], faces: number[] = []
  const rng = randomSource(1958)
  const shade = new T.Color()
  for (const front of [true, false]) {
    const start = positions.length / 3
    for (let j = 0; j <= rings; j++) {
      const radius = Math.max(.001, j / rings)
      for (let i = 0; i < count; i++) {
        const [x, y, z] = glovePoint(perimeter[i], radius, front)
        const crease = front ? Math.exp(-3 * ((x + .25) ** 2 + (y - 3.1) ** 2)) : 0
        shade.set(front ? '#b36f39' : '#855033')
          .multiplyScalar(.93 + (rng() - .5) * .09 * radius + .18 * radius - .41 * crease + .055 * Math.sin(y * 2.0 + x))
        positions.push(x, y, z)
        colors.push(shade.r, shade.g, shade.b)
        if (j === 0) continue
        const a = start + (j - 1) * count + i
        const b = start + (j - 1) * count + (i + 1) % count
        const c = start + j * count + i
        const d = start + j * count + (i + 1) % count
        if (front) faces.push(a, b, c, b, d, c)
        else faces.push(a, c, b, b, c, d)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  const skin = new T.Mesh(geometry, leather)
  skin.castShadow = skin.receiveShadow = true

  const lacing = new Scenery()
  for (let i = 0; i < count; i++) {
    const a = glovePoint(perimeter[i], .993, true)
    const b = glovePoint(perimeter[i + 1], .993, true)
    lacing.tube(a, b, .057, '#4f2a1e')
    if (i % 2 === 0 && a[1] > .8) {
      const [x, y, z] = glovePoint(perimeter[i], .945, true)
      lacing.tube([a[0], a[1], a[2] + .048], [x, y, z + .045], .026, '#e4b47c')
    }
  }
  for (const [x, y, endX, endY] of [[.49, 4.92, .18, 2.63], [1.68, 4.8, .95, 2.69], [2.62, 3.97, 1.53, 2.36]]) {
    const seam = new T.SplineCurve([new T.Vector2(x, y), new T.Vector2((x + endX) / 2 + .1, (y + endY) / 2),
      new T.Vector2(endX, endY)]).getSpacedPoints(18)
    for (let i = 0; i < seam.length - 1; i++) {
      const a = seam[i], b = seam[i + 1]
      const z = (py: number) => .49 - .085 * (py - 2.7)
      lacing.tube([a.x, a.y, z(a.y)], [b.x, b.y, z(b.y)], .029, '#754124')
    }
  }
  for (let i = 0; i < 4; i++) {
    const y = 3.29 + i * .18
    lacing.tube([-1.66, y + .15, .32], [-.91, y, .34], .083, '#aa6336')
    lacing.tube([-1.64, y + .24, .38], [-.95, y - .08, .40], .036, '#65381f')
  }
  lacing.box([0, 1.06, .52], [2.4, .38, .26], '#60351e')
  const patch = label(1.43, .27, 256, (c, w, h) => {
    c.fillStyle = '#542e20'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#c58f59'
    c.lineWidth = 4
    c.strokeRect(4, 4, w - 8, h - 8)
    c.fillStyle = '#edbf81'
    c.font = 'bold 25px monospace'
    c.textAlign = 'center'
    c.fillText('SAN FRANCISCO', w / 2, h * .68)
  })
  patch.position.set(0, 1.06, .653)
  const glove = lacing.build(undefined, false)
  glove.add(skin, patch)
  return glove
}

function brickPattern(c: CanvasRenderingContext2D, w: number, h: number) {
  const rng = randomSource(2000)
  c.fillStyle = '#b19984'
  c.fillRect(0, 0, w, h)
  const width = w / 34, height = h / 29
  for (let j = 0; j < 29; j++) {
    for (let i = -1; i < 34; i++) {
      c.fillStyle = ['#a95b46', '#904e3e', '#aa6e55', '#995942', '#b17862'][Math.floor(rng() * 5)]
      c.fillRect((i + (j % 2) * .5) * width + 1, j * height + 1, width - 2, height - 2)
    }
  }
}

function promenade(city: City) {
  const width = 11, depth = 5.1, segments = 12
  const geometry = new T.PlaneGeometry(width, depth, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  geometry.rotateY(base.yaw)
  const points = geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i) + base.x + .2
    const z = points.getZ(i) + base.z - .91
    points.setXYZ(i, x, city.ground({ x, z }) + .046, z)
  }
  geometry.computeVertexNormals()
  const surface = new T.Mesh(geometry, paintedSurface(1024, 512, brickPattern))
  surface.receiveShadow = true
  return surface
}

function glowingClipboard() {
  const frame = new Scenery()
  frame.box([0, 0, 0], [.305, .373, .025], '#fc842e')
  frame.box([0, .172, .022], [.11, .043, .024], '#e5b083')
  const panel = label(.278, .329, 192, (c, w, h) => {
    c.fillStyle = '#064859'
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = '#a8fff2'
    c.font = 'bold 22px monospace'
    c.fillText('SCOUTING', w / 2, 43)
    c.font = 'bold 41px monospace'
    c.fillText('.412', w / 2, 106)
    for (let i = 0; i < 5; i++) c.fillRect(24, 131 + i * 12, 47 + (i * 43) % 91, 4)
  })
  panel.position.z = .015
  panel.material.emissive.set('#76ffec')
  panel.material.emissiveMap = panel.material.map
  panel.material.emissiveIntensity = 1.7
  const board = frame.build(undefined, false)
  board.add(panel)
  return board
}

export function buildGiantGlove(root: T.Group, assets: Assets, city: City, encounter: LandmarkFounder) {
  const blocks = new Scenery()
  blocks.box([0, .28, 0], [base.radius * 2, .56, base.halfLength * 2], '#793e32')
  blocks.box([0, .58, 0], [base.radius * 2, .14, base.halfLength * 2], '#b28d69')
  const exhibit = blocks.build()
  const sculpture = gloveSculpture()
  sculpture.position.y = .1
  exhibit.add(sculpture)
  const plaque = label(3, .35, 600, (c, w, h) => {
    c.fillStyle = '#362f2d'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#f2bd76'
    c.textAlign = 'center'
    c.font = 'bold 40px "Barlow Condensed", sans-serif'
    c.fillText('ORACLE PARK  /  GIANT GLOVE', w / 2, h * .71, w - 20)
  })
  plaque.position.set(0, .33, base.halfLength + .006)
  exhibit.add(plaque)
  exhibit.position.set(base.x, city.ground(base) - .06, base.z)
  exhibit.rotation.y = base.yaw
  root.add(exhibit, promenade(city))
  return encounter.build(root, assets, city, 'asha', 0xff783a, actor => {
    const clipboard = glowingClipboard()
    clipboard.position.set(-.195, 1.06, -.30)
    clipboard.rotation.set(-.21, Math.PI, -.14)
    actor.root.add(clipboard)
    const grip = gripBar(actor.model, 'Left', new T.Vector3(-.13, -.085, .025))
    actor.leftGrip = () => grip(clipboard)
  })
}
