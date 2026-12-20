import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { offset, randomSource } from './math'
import { gripBar } from './reach'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'

export const giantGlove: Site = { name: 'Oracle Park Giant Glove & Promenade', x: 5415.7, z: -1987.4, range: 90, models: [] }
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
  collision.objects.add({ ...base, yaw: -base.yaw })
  for (const [left, right, height] of [[-3.01, -.9, 4.02], [-.9, 1.66, 5.62], [1.66, 3.25, 4.72]]) {
    collision.objects.add({
      ...offset(base, -base.yaw, -.33, (left + right) / 2),
      yaw: -base.yaw, radius: (right - left) / 2, halfLength: .91, height,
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

function glovePoint(edge: T.Vector2, radius: number, front: boolean): XYZ {
  const x = edge.x * radius
  const y = 2.42 + (edge.y - 2.42) * radius
  const tilt = .35 - .15 * (y - 2.42)
  const bulk = Math.sqrt(1 - radius * radius) * Math.min(1, .3 + (y - .52) * .9)
  const lip = Math.exp(-(((radius - .84) / .19) ** 2))
  return [x, y, tilt + (front ? -.54 + 2.12 * lip : -1.03 - .42 * lip) * bulk]
}

function gloveSculpture(details: Scenery) {
  const count = 80
  const radii = [.001, .14, .28, .43, .58, .71, .81, .89, .95, .982, 1]
  const perimeter = outline.getSpacedPoints(count)
  const positions: number[] = [], colors: number[] = [], faces: number[] = []
  const rng = randomSource(1958)
  const shade = new T.Color()
  for (const front of [true, false]) {
    const start = positions.length / 3
    for (const [j, radius] of radii.entries()) {
      for (let i = 0; i < count; i++) {
        const [x, y, z] = glovePoint(perimeter[i], radius, front)
        const pocket = front ? Math.exp(-1.7 * ((x + .27) ** 2 + (y - 2.64) ** 2)) : 0
        const edge = Math.max(0, (radius - .95) * 20)
        shade.set(front ? '#9d5730' : '#75452e')
          .multiplyScalar(.96 + (rng() - .5) * .07 - .39 * pocket - .48 * edge + .07 * Math.sin(y * 2 + x))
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

  for (let i = 0; i < count; i += 2) {
    const [x, y, z] = glovePoint(perimeter[i], .97, true)
    const [ix, iy, iz] = glovePoint(perimeter[i], .916, true)
    if (y > .9) details.beam([x, y, z + .055], [ix, iy, iz + .053], .06, '#50291d', .035)
  }
  for (const edge of [new T.Vector2(.49, 4.92), new T.Vector2(1.68, 4.8), new T.Vector2(2.62, 3.97)]) {
    for (let i = 0; i < 8; i++) {
      const a = glovePoint(edge, .49 + i * .052, true)
      const b = glovePoint(edge, .54 + i * .052, true)
      a[2] += .043
      b[2] += .043
      details.beam(a, b, .072, '#653822', .043)
    }
  }
  for (let i = 0; i < 4; i++) {
    const y = 3.42 + i * .19
    details.beam([-1.86, y + .14, .39], [-.76, y, .28], .13, '#8d502c', .11)
    details.beam([-1.82, y + .19, .45], [-.79, y - .08, .34], .055, '#50291d')
  }
  details.beam([-1.77, 3.49, .44], [-1.06, 4.19, .34], .074, '#50291d')
  details.beam([-.9, 3.42, .36], [-1.54, 4.23, .40], .074, '#50291d')
  details.box([0, 1.06, .65], [2.4, .38, .26], '#60351e')
  return geometry
}

function paintGlovePatch(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#542e20'
  c.fillRect(0, 0, w, h)
  c.strokeStyle = '#c58f59'
  c.lineWidth = 4
  c.strokeRect(4, 4, w - 8, h - 8)
  c.fillStyle = '#edbf81'
  c.font = 'bold 25px monospace'
  c.textAlign = 'center'
  c.fillText('SAN FRANCISCO', w / 2, h * .68)
}

function baseball(details: Scenery) {
  const center: XYZ = [-.27, 2.55, .52]
  const radius = .66
  details.sphere(center, [radius, radius, radius], '#ecd6ad')
  for (const side of [-1, 1]) {
    const seam = (t: number): XYZ => {
      const x = side * (.23 + .19 * Math.cos(t))
      const y = Math.sin(t) * .56
      return [center[0] + x, center[1] + y, center[2] + Math.sqrt(radius ** 2 - x ** 2 - y ** 2) + .014]
    }
    for (let i = 0; i < 14; i++) {
      const t = -.98 + i * .145
      details.beam(seam(t), seam(t + .081), .026, '#902e27')
    }
  }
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

function promenade(city: City, worldToExhibit: T.Matrix4) {
  const width = 11, depth = 5.1, segments = 6
  const geometry = new T.PlaneGeometry(width, depth, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  geometry.rotateY(base.yaw)
  const points = geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i) + base.x + .2
    const z = points.getZ(i) + base.z - .91
    points.setXYZ(i, x, city.ground({ x, z }) + .046, z)
  }
  geometry.applyMatrix4(worldToExhibit)
  geometry.computeVertexNormals()
  return geometry
}

function paintPlaque(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#362f2d'
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#f2bd76'
  c.textAlign = 'center'
  c.font = 'bold 40px "Barlow Condensed", sans-serif'
  c.fillText('ORACLE PARK  /  GIANT GLOVE', w / 2, h * .71, w - 20)
}

function gloveAtlas(skin: T.BufferGeometry, city: City, worldToExhibit: T.Matrix4) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const solidUv = new T.Vector2(32 / 1024, 32 / 1024)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 960, 64, 64)
  const paint = (geometry: T.BufferGeometry, x: number, y: number, width: number, height: number,
    brush: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
    ctx.save()
    ctx.translate(x, y)
    brush(ctx, width, height)
    ctx.restore()
    const { uv, position } = geometry.attributes
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (x + 2 + (width - 4) * uv.getX(i)) / 1024,
        1 - (y + 2 + (height - 4) * (1 - uv.getY(i))) / 1024)
    }
    geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3))
    return geometry
  }
  const skinUv = new Float32Array(skin.attributes.position.count * 2).fill(solidUv.x)
  skin.setAttribute('uv', new T.BufferAttribute(skinUv, 2))
  const parts = [
    skin,
    paint(promenade(city, worldToExhibit), 2, 2, 1020, 508, brickPattern),
    paint(new T.PlaneGeometry(1.43, .27).translate(0, 1.06, .783), 2, 524, 256, 48, paintGlovePatch),
    paint(new T.PlaneGeometry(3, .35).translate(0, .23, base.halfLength + .006), 2, 584, 600, 70, paintPlaque),
  ]
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return { parts, material: new T.MeshLambertMaterial({ map, vertexColors: true }), solidUv }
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
  const board = new T.Group()
  board.add(frame.buildMerged(), panel)
  return board
}

export function buildGiantGlove(root: T.Group, assets: Assets, city: City, encounter: LandmarkFounder) {
  const exhibit = new T.Group()
  exhibit.position.set(base.x, city.ground(base) + .04, base.z)
  exhibit.rotation.y = base.yaw
  exhibit.updateMatrix()
  const glove = new Scenery()
  glove.box([0, .18, 0], [base.radius * 2, .56, base.halfLength * 2], '#793e32')
  glove.box([0, .48, 0], [base.radius * 2, .14, base.halfLength * 2], '#b28d69')
  const skin = gloveSculpture(glove)
  baseball(glove)
  const { parts, material, solidUv } = gloveAtlas(skin, city, exhibit.matrix.clone().invert())
  exhibit.add(glove.buildMerged(parts, material, solidUv))
  root.add(exhibit)
  freezeScenery(exhibit)
  return encounter.build(root, assets, city, 'asha', 0xff783a, {
    lightweight: true,
    decorate: actor => {
      const clipboard = glowingClipboard()
      clipboard.position.set(-.195, 1.06, -.30)
      clipboard.rotation.set(-.21, Math.PI, -.14)
      actor.root.add(clipboard)
      const grip = gripBar(actor.model, 'Left', new T.Vector3(-.13, -.085, .025))
      actor.leftGrip = () => grip(clipboard)
    },
  })
}
