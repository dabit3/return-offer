import * as T from 'three'
import { roadPose, type City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { bearing, mix, offset } from './math'
import { Scenery, freezeScenery, label, type XYZ } from './scenery'

// The wider Grant Ave sidewalks just south of Bush St keep the intersection clear.
export const dragonGate: Site = { name: 'Dragon Gate', x: 3913.46, z: -3382.26, range: 530, models: [] }
const yaw = 0.0454
const at = (x: number, z: number) => offset(dragonGate, yaw, -z, x)
const span = 8.12
const overlook = at(-2.9, 17)
export const dragonGateOverlook = { ...overlook, yaw: bearing(overlook, dragonGate), pitch: 0.16 }

export const dimSumFounder = () => new LandmarkFounder(at(-8.98, 2.98), at(-8.20, 5.03), {
  id: 'dragon-gate-dim-sum', name: 'Dragon Gate · Dim-Sum Logistics', area: 'Chinatown · Grant Ave & Bush St',
  keywords: 'Dragon Gate Grant Bush Chinatown Vertical-AI Dim-Sum Logistics Founder',
}, 'Vertical-AI Dim-Sum Logistics Founder', 'Chinatown · Dragon Gate', [
  'We’re Palantir for soup dumplings. There’s a sensor in every steamer. If yours goes cold, I know before you do.',
  'Every xiao long bao gets a digital twin. The twins have better margins; nobody can send them back for going cold.',
  'We call it a Series A basket. Investors each get one dumpling, but the lead gets the chili crisp rights.',
])

export function dragonGateObstacles(collision: Collision) {
  for (const side of [-1, 1]) {
    collision.objects.add({ ...at(side * span, 0), yaw, radius: 0.37, halfLength: 0.43, height: 4.3 })
    collision.objects.add({ ...at(side * span, 1.93), yaw, radius: 0.34, halfLength: 0.48, height: 1.26 })
  }
}

const gateGlow = new T.MeshStandardMaterial({
  color: '#ffd89e', emissive: '#ff9b43', emissiveIntensity: 0.55, roughness: 0.7, vertexColors: true,
})

// 天下為公, traced so the plaque does not depend on installed CJK fonts.
const plaqueStrokes = [
  'M15 15 Q48 18 83 13 M9 38 Q52 35 91 38 M49 16 Q51 61 11 87 M49 40 Q65 71 90 86',
  'M9 15 Q50 16 91 13 M46 16 L46 91 M48 33 Q68 42 82 58',
  'M33 10 L49 19 M71 10 Q62 32 44 43 M22 29 L74 26 L68 43 M26 45 L83 41 L76 57 M14 61 L89 55 Q85 91 70 91 L63 82 M28 69 L18 85 M43 69 L46 79 M57 66 L61 76 M70 63 L75 72',
  'M38 13 Q29 37 9 49 M60 13 Q72 37 91 47 M50 38 Q34 67 18 79 Q47 78 76 72 M64 62 Q80 74 85 88',
]

export function buildDragonGate(city: City) {
  const root = new T.Group()
  const base = city.ground(dragonGate)
  root.position.set(dragonGate.x, base, dragonGate.z)
  root.rotation.y = -yaw
  const stone = new Scenery(), glow = new Scenery()
  const granite = '#a6a394', shadow = '#77786d', gold = '#cc9a48', lacquer = '#51382c'
  const ground = (x: number, z: number) => city.ground(at(x, z)) - base
  const pillars = [-span, -4.94, 4.94, span]
  // The two inner supports hang from the clear-span beam, not from the road.
  for (const x of pillars) {
    if (Math.abs(x) === span) {
      const y = ground(x, 0)
      stone.box([x, y + 0.22, 0], [0.74, 0.44, 0.86], shadow)
      stone.box([x, (4.7 + y) / 2, 0], [0.55, 4.7 - y, 0.62], granite)
    }
    for (let i = 0; i < 4; i++)
      stone.box([x, 5.22 + i * 0.18, 0], [0.51 + i * 0.24, 0.16, 0.82 + i * 0.23], i % 2 ? gold : lacquer)
  }
  for (const [y, height, color] of [[4.96, 0.53, lacquer], [5.20, 0.07, gold], [4.71, 0.06, gold]] as const)
    stone.box([0, y, 0], [span * 2 + 0.48, height, 0.72], color)

  const greens = ['#174332', '#236447', '#327957', '#27573e']
  const roof = (center: number, half: number, eave: number, depth: number) => {
    const tile = (x: number, t: number): XYZ => [
      center + x, eave + 0.58 * Math.abs(x / half) ** 5 + depth * 0.78 * Math.abs(t) ** 1.55, depth * (1 - Math.abs(t)) * Math.sign(t),
    ]
    const count = Math.ceil(2 * half / 0.20), step = 2 * half / count
    for (let i = 0; i < count; i++) {
      const x = -half + (i + 0.5) * step
      for (const side of [-1, 1]) {
        let end: XYZ = [center + x, tile(x, 0)[1], side * depth]
        for (let j = 1; j <= 4; j++) {
          const next = tile(x, side * j / 4)
          stone.beam(end, next, step + 0.013, greens[(i + j) % 4], 0.12)
          stone.tube([end[0], end[1] + 0.047, end[2]], [next[0], next[1] + 0.047, next[2]], 0.035, greens[i % 4])
          end = next
        }
        if (i > 0) {
          const lastX = x - step
          stone.tube([center + lastX, tile(lastX, 0)[1] - 0.065, side * depth],
            [center + x, tile(x, 0)[1] - 0.065, side * depth], 0.041, gold)
          glow.box([center + x, tile(x, 0)[1] - 0.155, side * depth * 0.9], [step * 0.91, 0.038, 0.045], '#ffffff')
        }
      }
      if (i > 0) stone.tube(tile(x - step, 1), tile(x, 1), 0.12, '#426b43')
    }
    for (const side of [-1, 1]) {
      const [x, y, z] = tile(side * half, 1)
      stone.tube([x - side * 0.3, y - 0.17, z], [x + side * 0.28, y + 0.20, z], 0.10, gold)
      stone.sphere([x + side * 0.27, y + 0.22, z], [0.13, 0.14, 0.13], gold)
    }
  }
  roof(0, 5.33, 6.29, 1.31)
  for (const side of [-1, 1]) {
    roof(side * 6.62, 2.23, 5.86, 0.99)
    const x = side * span, y = ground(x, 1.93)
    stone.box([x, y + 0.19, 1.93], [0.68, 0.38, 0.96], shadow)
    stone.box([x, y + 0.40, 1.93], [0.62, 0.10, 0.88], granite)
    stone.sphere([x, y + 0.67, 1.89], [0.23, 0.30, 0.27], granite)
    stone.sphere([x, y + 0.99, 2.03], [0.26, 0.28, 0.23], granite)
    stone.sphere([x, y + 0.91, 2.23], [0.17, 0.12, 0.13], shadow)
    for (const paw of [-1, 1]) {
      stone.sphere([x + paw * 0.14, y + 0.53, 2.18], [0.11, 0.09, 0.16], granite)
      stone.sphere([x + paw * 0.17, y + 1.18, 2.03], [0.086, 0.11, 0.08], granite)
    }
    const lamp = side * 7.93
    stone.cylinder([lamp, 4.39, 0.30], 0.11, 0.08, gold)
    glow.sphere([lamp, 4.19, 0.30], [0.16, 0.22, 0.16], '#ffffff')
    stone.cylinder([lamp, 4.01, 0.30], 0.10, 0.07, gold)
  }
  stone.box([0, 5.77, 0], [3.58, 0.86, 0.77], lacquer)
  for (const side of [-1, 1]) {
    const sign = label(3.52, 0.82, 768, (ctx, w, h) => {
      ctx.fillStyle = '#193e32'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = ctx.fillStyle = '#f4c87e'
      ctx.lineWidth = 5
      ctx.strokeRect(7, 7, w - 14, h - 14)
      ctx.textAlign = 'center'
      ctx.lineWidth = 6.5
      ctx.lineJoin = ctx.lineCap = 'round'
      for (const [i, glyph] of plaqueStrokes.entries()) {
        ctx.save()
        ctx.translate(w / 2 - 182 + i * 96, 15)
        ctx.scale(0.8, 0.8)
        ctx.stroke(new Path2D(glyph))
        ctx.restore()
      }
      ctx.font = 'bold 26px sans-serif'
      ctx.fillText('CHINATOWN  ·  GRANT AVENUE', w / 2, h * 0.78)
    })
    sign.material.emissiveMap = sign.material.map
    sign.material.emissive.set('#ffe5ad')
    sign.material.emissiveIntensity = 0.40
    sign.position.set(0, 5.77, 0.395 * side)
    if (side < 0) sign.rotation.y = Math.PI
    root.add(sign)
  }
  const structure = stone.buildMerged()
  structure.receiveShadow = true
  root.add(structure, glow.buildMerged([], gateGlow))
  freezeScenery(root)
  return root
}

const silk = '#d0181c'
const brass = '#eaaa56'
const blackenedSteel = '#383536'

function paperLanterns() {
  const profile = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    return new T.Vector2(0.33 * (0.48 + 0.52 * Math.sin(t * Math.PI)), (t - 0.5) * 0.63)
  })
  const paper = new T.LatheGeometry(profile, 24)
  const position = paper.getAttribute('position')
  const colors = []
  const red = new T.Color('#ad0c18'), orange = new T.Color('#ff6b32'), color = new T.Color()
  for (let i = 0; i < position.count; i++) {
    const angle = Math.atan2(position.getX(i), position.getZ(i))
    const ribs = (1 - Math.cos(angle * 12)) * 0.5
    const height = 1 - Math.abs(position.getY(i)) / 0.315
    color.copy(red).lerp(orange, (0.13 + 0.7 * height ** 0.65) * (0.42 + 0.58 * ribs))
    colors.push(color.r, color.g, color.b)
  }
  paper.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return paper
}

export function chinatown(city: City) {
  const root = new T.Group()
  const fixtures = new Scenery()
  const lanterns = new Scenery()
  const paper = paperLanterns()
  const metal = new T.MeshStandardMaterial({ roughness: 0.82 })
  const addLantern = (at: XYZ, size: number, drop: number) => {
    const [x, y, z] = at
    const center = y - drop - 0.315 * size
    fixtures.tube(at, [x, center, z], 0.009, blackenedSteel)
    lanterns.solid(paper, [x, center, z], [size, size, size], '#ffffff')
    for (const side of [-1, 1])
      fixtures.cylinder([x, center + side * 0.322 * size, z], 0.162 * size, 0.042 * size, brass)
    fixtures.cylinder([x, center - 0.453 * size, z], 0.027 * size, 0.24 * size, silk)
    fixtures.cylinder([x, center - 0.553 * size, z], 0.05 * size, 0.085 * size, '#f59e2b')
  }

  for (const [road, stations] of [
    [city.streets.get('6390000'), [21, 15.5, 10]],
    [city.streets.get('6391000'), [11, 19, 30, 42, 55]],
  ] as const) {
    if (!road) continue
    for (const [row, along] of stations.entries()) {
      const span = road.halfWidth + 1.55
      const a = roadPose(road, along, -span), b = roadPose(road, along, span)
      const leftY = city.ground(a), rightY = city.ground(b)
      const cable = (t: number): XYZ => [mix(a.x, b.x, t), mix(leftY, rightY, t) + 8.25 - 1.05 * 4 * t * (1 - t), mix(a.z, b.z, t)]
      for (const [p, y] of [[a, leftY], [b, rightY]] as const) {
        city.addPole(p)
        fixtures.cylinder([p.x, y + 4.1, p.z], 0.073, 8.2, blackenedSteel)
        fixtures.cylinder([p.x, y + 0.49, p.z], 0.112, 0.98, '#444142')
        fixtures.cylinder([p.x, y + 0.07, p.z], 0.184, 0.14, '#514b47')
        fixtures.cylinder([p.x, y + 8.25, p.z], 0.105, 0.1, brass)
      }
      for (let i = 0; i < 12; i++) fixtures.tube(cable(i / 12), cable((i + 1) / 12), 0.014, blackenedSteel)
      for (let i = 1; i < 8; i++) addLantern(cable(i / 8), i === 4 ? 1.22 : 1, 0.12 + ((i + row) % 3) * 0.09)
    }
  }

  root.add(fixtures.build(metal), lanterns.build(new T.MeshBasicMaterial({ vertexColors: true }), false))
  freezeScenery(root)
  return root
}
