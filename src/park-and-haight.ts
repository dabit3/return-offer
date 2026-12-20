import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Actor } from './actors'
import type { Assets, Character } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, randomSource, type Point } from './math'
import { label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

export const teaGarden: Site = {
  name: 'Japanese Tea Garden & Bison Paddock', x: -1709.8, z: -1154.8, range: 115, models: [],
}
const gardenPoint = (x: number, z: number) => offset(teaGarden, 0, -z, x)
const lantern = [-1.93, 3.05] as const
export const mindfulnessFounder = () => new LandmarkFounder(gardenPoint(-2.8, 3.23), gardenPoint(-3.5, 5.51), {
  id: 'tea-garden-mindfulness', name: 'Japanese Tea Garden · Mindfulness SaaS', area: 'Golden Gate Park',
  keywords: 'Japanese Tea Garden Torii Drum Bridge koi stone lantern Enterprise Mindfulness SaaS Founder',
}, 'Enterprise Mindfulness SaaS Founder', 'Golden Gate Park · Japanese Tea Garden', [
  'We distilled 800 years of Zen contemplation into a $29/seat Slack bot that pings you to breathe between standups.',
  'Our dashboard tracks mindful minutes. Managers get a red badge if their team is not relaxing hard enough.',
  'The Enterprise tier adds single sign-on and a quarterly offsite about having fewer meetings.',
])
export const haightSwag: Site = {
  name: 'Vintage Startup Swag Pop-Up', x: 321.73, z: -1128.35, range: 75, models: [],
}

function encounter(site: Site, rotation: number, host: XYZ, entry: XYZ, focus: XYZ, radius: number,
  id: string, area: string, keywords: string, speaker: string, prompt: string, dialogue: [string, string, string]) {
  const at = ([x, , z]: XYZ) => offset(site, -rotation, -z, x)
  const position = at(host)
  const approach = at(entry)
  const place: Place = { ...approach, yaw: bearing(approach, at(focus)), pitch: -0.06, id, name: site.name, area, keywords, type: 'place' }
  const near = (point: Point) => distance(point, position) < radius ? { title: site.name, goal: area, prompt } : undefined
  const order = Shuffle.pitch(dialogue.length)
  let speaking = false
  return {
    place, position, at, near,
    interact(point: Point): Line[] {
      if (!near(point)) return []
      const text = dialogue[order.next()]
      return [spoken(speaker, text)]
    },
    update(line?: Line) { speaking = line?.speaker === speaker },
    build(root: T.Group, assets: Assets, city: City, collision: Collision, character: Character,
      shirt: number, decorate: (actor: Actor) => void, scene: (stage: T.Group, floor: (x: number, z: number) => number) => void) {
      const stage = new T.Group()
      const base = city.ground(site)
      stage.position.set(site.x, base, site.z)
      stage.rotation.y = rotation
      scene(stage, (x, z) => city.ground(at([x, 0, z])) - base)
      stage.updateMatrixWorld(true)
      stage.traverse(node => {
        node.matrixAutoUpdate = false
        node.matrixWorldAutoUpdate = false
      })
      const actor = new Actor(assets, character, shirt, speaker)
      actor.place(city, position, bearing(position, approach))
      actor.pose('idle', 0)
      decorate(actor)
      collision.objects.add({ ...position, yaw: 0, radius: 0.26, halfLength: 0.24, height: 1.75 })
      root.add(stage, actor.root)
      let last = 0
      return (time: number, point: Point) => {
        const close = !!near(point)
        actor.pose(speaking && close ? 'talk' : 'idle')
        actor.animate(Math.min(0.08, time - last), undefined, close ? point : approach)
        last = time
      }
    },
  }
}

export const teaGardenEncounter = () => encounter(teaGarden, 0, [0.9, 0, 0.1], [0.2, 0, 6.8], [0.2, 0, -4], 7.4,
  'tea-garden-bison', 'Golden Gate Park', 'Japanese Tea Garden red footbridge bison paddock Grass-Fed Compute',
  'Grass-Fed Founder', 'Hear the Grass-Fed Compute pitch', [
    'Grass-Fed Compute. We turn idle grazing into inference.',
    'Our herd runs entirely on renewable grass. The GPUs are mostly for show.',
    'Latency? About three business chews. The bison are still in stealth.',
  ])

export const haightSwagEncounter = () => encounter(haightSwag, 0.16, [-1.45, 0, 0.26], [0.5, 0, 2.23], [0.02, 0, 0.02], 4.1,
  'haight-swag', 'Haight-Ashbury', 'vintage thrift sidewalk faded YC W14 hoodie pre-seed tote',
  'Swag Curator', 'Ask about the vintage swag', [
    'Four-eighty for the Faded YC W14 Hoodie. The stain is original.',
    'The Pre-Seed Tote holds exactly one deck and no revenue.',
    'No returns. The last founder tried to pivot into a store credit.',
  ])

function sign(stage: T.Group, p: XYZ, width: number, height: number, ink: string, paper: string, title: string, detail: string) {
  const face = label(width, height, 512, (ctx, w, h) => {
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = ink
    ctx.lineWidth = 2
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 43px sans-serif'
    ctx.fillText(title, w / 2, h * 0.39, w - 38)
    ctx.font = '700 24px monospace'
    ctx.fillText(detail, w / 2, h * 0.72, w - 38)
  })
  face.position.set(...p)
  stage.add(face)
}

function vest(actor: Actor) {
  const chest = actor.model.getObjectByName('Spine02')
  if (!chest) return
  const quilt = new Scenery()
  const baffle = new RoundedBoxGeometry(1, 1, 1, 1, 0.15)
  for (let i = 0; i < 5; i++) {
    quilt.solid(baffle, [0, -0.101 + i * 0.084, 0.027], [0.422 - i * 0.011, 0.089, 0.37],
      i % 2 ? '#293c49' : '#24343f')
  }
  quilt.cylinder([0, 0.265, 0.025], 0.109, 0.065, '#23323b')
  quilt.box([0, 0.065, 0.212], [0.012, 0.41, 0.012], '#839397')
  quilt.box([0.097, 0.178, 0.214], [0.066, 0.028, 0.010], '#232139')
  for (const [i, color] of ['#e7885b', '#c58186', '#818bc4'].entries())
    quilt.box([0.097, 0.171 + i * 0.007, 0.220], [0.055, 0.005, 0.006], color)
  const layers = quilt.build(undefined, false)
  layers.scale.setScalar(1 / chest.getWorldScale(new T.Vector3()).y)
  chest.add(layers)
}

function bison(props: Scenery, floor: (x: number, z: number) => number, x: number, z: number, yaw: number, size: number) {
  const y = floor(x, z)
  const p = (side: number, up: number, along: number): XYZ => [
    x + size * (side * Math.cos(yaw) + along * Math.sin(yaw)),
    y + size * up, z + size * (along * Math.cos(yaw) - side * Math.sin(yaw)),
  ]
  const oval = (side: number, up: number, along: number, w: number, h: number, l: number, color: string) =>
    props.solid(bisonFur, p(side, up, along), [w * size, h * size, l * size], color, yaw)
  oval(0, 1.03, -0.40, 0.46, 0.52, 0.73, '#714831')
  oval(0, 1.21, 0.33, 0.55, 0.65, 0.61, '#563624')
  oval(0, 1.52, 0.26, 0.46, 0.41, 0.44, '#67452c')
  oval(0, 0.99, 0.94, 0.37, 0.48, 0.42, '#3d2a20')
  oval(0, 0.81, 1.24, 0.27, 0.17, 0.22, '#2c2019')
  oval(0, 0.54, 0.93, 0.16, 0.28, 0.23, '#39261c')
  for (const side of [-1, 1]) {
    for (const along of [-0.72, 0.42]) {
      oval(side * 0.30, 0.70, along, 0.15, 0.41, 0.17, along > 0 ? '#503324' : '#69462d')
      props.tube(p(side * 0.31, 0.52, along), p(side * 0.32, 0.12, along + 0.05), 0.09 * size, '#533823')
      oval(side * 0.32, 0.095, along + 0.07, 0.105, 0.095, 0.14, '#241a16')
    }
    oval(side * 0.34, 1.25, 0.92, 0.15, 0.07, 0.10, '#493224')
    oval(side * 0.285, 1.12, 1.13, 0.038, 0.036, 0.043, '#160f0d')
    props.tube(p(side * 0.27, 1.31, 0.97), p(side * 0.46, 1.37, 0.98), 0.063 * size, '#c5ae88')
    props.tube(p(side * 0.46, 1.37, 0.98), p(side * 0.49, 1.51, 0.99), 0.041 * size, '#dbc5a0')
  }
  props.tube(p(0, 1.24, -1), p(0.15, 0.65, -1.11), 0.052 * size, '#593822')
  oval(0.15, 0.64, -1.13, 0.085, 0.13, 0.078, '#39271c')
}

const bisonFur = new T.SphereGeometry(1, 14, 10)
const koiShape = new T.SphereGeometry(1, 10, 6)
const lanternGlow = new T.MeshStandardMaterial({
  color: '#ffdea0', emissive: '#ff9b43', emissiveIntensity: 0.58, roughness: 0.7, vertexColors: true,
})

export function buildTeaGarden(root: T.Group, assets: Assets, city: City, collision: Collision, stop: ReturnType<typeof teaGardenEncounter>) {
  return stop.build(root, assets, city, collision, 'otto', 0xc0b6a0, vest, (stage, floor) => {
    const hard = new Scenery(), soft = new Scenery(), glow = new Scenery()
    const red = '#c43a20', darkRed = '#812b1b', wood = '#ac8154', jade = '#223d37'
    const random = randomSource(149)
    const garden = -4.4
    for (const z of [-3.8, -3.13, -2.52, 2.28, 2.94, 3.62, 4.36, 5.06]) {
      const x = garden + (random() - 0.5) * 0.32
      soft.sphere([x, floor(x, z) + 0.025, z], [0.49 + random() * 0.18, 0.067, 0.31], '#999581')
    }
    const block = (x: number, z: number, yaw: number, radius: number, halfLength: number, height: number) =>
      collision.objects.add({ ...stop.at([x, 0, z]), yaw, radius, halfLength, height })
    const gate = -4.5, gateFloor = floor(garden, gate)
    for (const side of [-1, 1]) {
      const x = garden + side * 1.32
      const ground = floor(x, gate)
      hard.box([x, ground + 1.46, gate], [0.25, 3.04, 0.28], red)
      hard.box([x, ground + 0.13, gate], [0.46, 0.27, 0.44], '#686963')
      block(x, gate, 0, 0.16, 0.17, 3)
    }
    hard.box([garden, gateFloor + 2.57, gate], [3.65, 0.20, 0.30], red)
    hard.box([garden, gateFloor + 2.86, gate], [0.22, 0.48, 0.27], darkRed)
    hard.box([garden, gateFloor + 3.13, gate], [3.97, 0.21, 0.49], red)
    hard.box([garden, gateFloor + 3.25, gate], [3.35, 0.21, 0.93], jade)
    for (const side of [-1, 1])
      hard.beam([garden + side * 1.65, gateFloor + 3.26, gate], [garden + side * 2.16, gateFloor + 3.41, gate], 0.91, jade, 0.18)
    for (let i = -11; i <= 11; i++)
      hard.beam([garden + i * 0.16, gateFloor + 3.39, gate - 0.43], [garden + i * 0.16, gateFloor + 3.35, gate + 0.46], 0.09, '#34524a')
    sign(stage, [garden, gateFloor + 2.87, gate + 0.18], 1.26, 0.36, '#ffe6ba', '#352a23', 'JAPANESE TEA GARDEN', 'GOLDEN GATE PARK')

    const bridge = -0.2, half = 2.19
    const rise = (z: number) => 0.72 * Math.max(0, 1 - ((z - bridge) / half) ** 2)
    const deck = (z: number) => floor(garden, z) + rise(z)
    const water = floor(garden, bridge) + 0.16
    soft.sphere([garden, water - 0.025, bridge], [2.83, 0.038, 1.76], '#255751')
    soft.sphere([garden - 0.92, water - 0.016, bridge + 0.29], [1.73, 0.032, 1.25], '#377973')
    for (const [x, z, angle, color] of [
      [-6.21, 0.57, 0.62, '#ee7c3d'], [-5.75, -0.48, -0.48, '#f3e2b6'],
      [-6.56, -0.58, 1.4, '#ebad52'], [-2.95, 0.55, 0.25, '#f3e2b6'],
      [-2.74, -0.41, -0.62, '#e27136'], [-2.31, 0.12, 1.65, '#edd8a9'],
    ] as const) {
      soft.solid(koiShape, [x, water + 0.023, z], [0.09, 0.028, 0.21], color, angle)
      soft.solid(koiShape, [x - 0.08 * Math.sin(angle), water + 0.033, z - 0.08 * Math.cos(angle)], [0.051, 0.022, 0.068], '#e97541', angle)
      soft.solid(koiShape, [x + 0.24 * Math.sin(angle), water + 0.019, z + 0.24 * Math.cos(angle)], [0.086, 0.016, 0.10], color, angle)
    }
    for (let i = 0; i < 22; i++) {
      const z = bridge - half + (i + 0.5) * 0.2
      hard.box([garden, deck(z) - 0.05, z], [1.72, 0.1, 0.197], i % 3 ? '#b87a50' : '#a76843')
    }
    for (const side of [-1, 1]) {
      const x = garden + side * 0.90
      for (let i = 0; i <= 8; i++) {
        const z = bridge + (i - 4) * half / 4
        hard.box([x, deck(z) + 0.34, z], [0.117, 0.84, 0.117], darkRed)
        hard.sphere([x, deck(z) + 0.78, z], [0.075, 0.071, 0.075], wood)
        if (!i) continue
        const prev = z - half / 4
        for (const y of [0.44, 0.70])
          hard.beam([x, deck(prev) + y, prev], [x, deck(z) + y, z], 0.09, '#a44828')
        hard.beam([x, deck(prev) - 0.14, prev], [x, deck(z) - 0.14, z], 0.14, '#6c3e27', 0.26)
      }
      block(x, bridge, 0, 0.05, half, 1.18)
    }
    const ends = [stop.at([garden - 0.85, 0, bridge - half]), stop.at([garden + 0.85, 0, bridge + half])]
    city.addSurface(ends[0].x, ends[0].z, ends[1].x, ends[1].z, {
      height(x, z, terrain) {
        if (x < ends[0].x || x > ends[1].x || z < ends[0].z || z > ends[1].z) return 0
        return city.terrainHeight(teaGarden.x + garden, z) + rise(z - teaGarden.z) - terrain
      },
    })
    for (let i = 0; i < 15; i++) {
      const x = garden + (i % 2 ? -1 : 1) * (1.2 + random() * 1.6)
      const z = bridge + (random() - 0.5) * 3.3
      soft.sphere([x, floor(x, z) + 0.12, z], [0.33 + random() * 0.29, 0.18, 0.34], '#858373')
    }
    for (const [x, z, bloom] of [[-8.4, -2.8, true], [-1.8, -5.8, true], [-7.9, -6.5, false], [-8.35, 2.2, false]] as const) {
      const y = floor(x, z)
      hard.tube([x, y, z], [x + 0.22, y + 2.5, z], 0.14, '#594131')
      for (let i = 0; i < 9; i++) {
        const dx = (random() - 0.5) * 2.75, dz = (random() - 0.5) * 1.9, h = 1.85 + random() * 1.4
        hard.tube([x + 0.12, y + 1.34, z], [x + dx, y + h, z + dz], 0.048, '#634939')
        const color = (bloom ? ['#f4bdb0', '#e8888d', '#f6cfc1'] : ['#375c35', '#4a733d', '#668647'])[i % 3]
        soft.sphere([x + dx, y + h, z + dz], [0.87, 0.45, 0.72], color)
      }
      block(x, z, 0, 0.14, 0.14, 2)
    }
    for (const [x, z] of [[-7.2, 2.2], [-6, -2.8], [-2.5, 2.25], [-6.7, -4.4], [-1.8, -4.6], [-1.8, -1.9]]) {
      const y = floor(x, z)
      for (let i = 0; i < 7; i++)
        soft.sphere([x + (random() - 0.5) * 1.8, y + 0.13 + random() * 0.38, z + (random() - 0.5) * 0.8],
          [0.46, 0.34, 0.4], ['#456331', '#6e893d', '#3e653e'][i % 3])
    }
    const cap = new T.ConeGeometry(1, 1, 4)
    for (const [x, z, scale] of [[-6.2, 3.1, 0.77], [-2.85, -2.9, 0.71], [...lantern, 1.27]] as const) {
      const y = floor(x, z)
      hard.box([x, y + 0.076 * scale, z], [0.46 * scale, 0.15 * scale, 0.46 * scale], '#76776e')
      hard.box([x, y + 0.34 * scale, z], [0.22 * scale, 0.53 * scale, 0.23 * scale], '#8c8d82')
      hard.box([x, y + 0.61 * scale, z], [0.40 * scale, 0.10 * scale, 0.40 * scale], '#777a72')
      for (const dx of [-0.137, 0.137]) for (const dz of [-0.137, 0.137])
        hard.box([x + dx * scale, y + 0.77 * scale, z + dz * scale], [0.057 * scale, 0.24 * scale, 0.057 * scale], '#696c62')
      glow.box([x, y + 0.765 * scale, z], [0.244 * scale, 0.202 * scale, 0.244 * scale], '#ffffff')
      hard.solid(cap, [x, y + 0.985 * scale, z], [0.43 * scale, 0.24 * scale, 0.43 * scale], '#85857a', Math.PI / 4)
      hard.sphere([x, y + 1.14 * scale, z], [0.079 * scale, 0.09 * scale, 0.079 * scale], '#777a72')
      block(x, z, 0, 0.23 * scale, 0.23 * scale, 1.23 * scale)
    }

    const corners = [[1.9, -1.7], [9.5, -1.7], [9.5, -8.8], [1.9, -8.8], [1.9, -1.7]]
    for (let k = 1; k < corners.length; k++) {
      const [ax, az] = corners[k - 1], [bx, bz] = corners[k]
      const beamYaw = bearing({ x: ax, z: az }, { x: bx, z: bz })
      block((ax + bx) / 2, (az + bz) / 2, beamYaw, 0.085, Math.hypot(bx - ax, bz - az) / 2, 1.13)
      for (let i = 0; i < 4; i++) {
        const from = i / 4, to = (i + 1) / 4
        const x = ax + (bx - ax) * from, z = az + (bz - az) * from
        const tx = ax + (bx - ax) * to, tz = az + (bz - az) * to
        const y = floor(x, z), ty = floor(tx, tz)
        hard.box([x, y + 0.56, z], [0.16, 1.19, 0.16], '#705744')
        for (const h of [0.35, 0.83])
          hard.beam([x, y + h, z], [tx, ty + h, tz], 0.09, wood, 0.105)
      }
    }
    bison(hard, floor, 4.75, -3.88, -0.65, 1)
    bison(hard, floor, 7.24, -6.42, 0.86, 0.78)
    for (let i = 0; i < 42; i++) {
      const x = 2.15 + random() * 7.06, z = -2.01 - random() * 6.35
      soft.sphere([x, floor(x, z) + 0.04, z], [0.18 + random() * 0.22, 0.09, 0.23], i % 2 ? '#6c7940' : '#86904a')
    }
    const board = floor(5.75, -1.6)
    for (const x of [4.68, 6.82])
      hard.box([x, floor(x, -1.66) + 0.67, -1.66], [0.10, 1.43, 0.10], '#634939')
    hard.box([5.75, board + 1.36, -1.64], [2.56, 0.61, 0.075], '#634939')
    sign(stage, [5.75, board + 1.36, -1.595], 2.47, 0.54, '#523522', '#efd9a9', 'GRASS-FED COMPUTE', 'BISON PADDOCK / BATCH INFERENCE')
    const structures = hard.buildMerged()
    structures.castShadow = structures.receiveShadow = true
    const gardenDetails = soft.buildMerged()
    gardenDetails.receiveShadow = true
    stage.add(structures, gardenDetails, glow.buildMerged([], lanternGlow))
  })
}

function hoodieShape() {
  const shape = new T.Shape()
  for (const [i, [x, y]] of [[-0.20, 0.30], [-0.40, 0.19], [-0.51, -0.28], [-0.39, -0.33], [-0.25, -0.04],
    [-0.25, -0.34], [0.25, -0.34], [0.25, -0.04], [0.39, -0.33], [0.51, -0.28], [0.40, 0.19], [0.20, 0.30]].entries()) {
    if (i) shape.lineTo(x, y)
    else shape.moveTo(x, y)
  }
  shape.closePath()
  return new T.ExtrudeGeometry(shape, { depth: 0.046, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 1 })
}

export function buildHaightSwag(root: T.Group, assets: Assets, city: City, collision: Collision, stop: ReturnType<typeof haightSwagEncounter>) {
  return stop.build(root, assets, city, collision, 'juno', 0x4f3156, actor => {
    actor.model.traverse(part => { part.castShadow = false })
  }, (stage, floor) => {
    const props = new Scenery()
    const lilac = '#ad80cc', orange = '#f68946', dark = '#3d263e', cream = '#ffdfaa'
    const center = 0.33
    const rack = floor(center, 0)
    const awning = [orange, '#f3c653', '#e66b8e', lilac, '#5fa79e']
    const hoodie = hoodieShape()
    for (const x of [-2.03, 2.14]) {
      for (const z of [-0.43, 0.51]) {
        const y = floor(x, z)
        props.box([x, y + 1.18, z], [0.063, 2.4, 0.063], dark)
        props.box([x, y + 0.045, z], [0.16, 0.09, 0.15], '#58384d')
      }
      props.box([x, rack + 2.39, 0.06], [0.07, 0.07, 1.11], dark)
    }
    for (let i = 0; i < 15; i++) {
      const x = -1.96 + i * 0.29
      const color = awning[i % awning.length]
      props.beam([x, rack + 2.54, -0.58], [x, rack + 2.39, 0.68], 0.29, color, 0.043)
      props.box([x, rack + 2.32, 0.68], [0.29, 0.16, 0.048], color)
    }
    props.box([center, rack + 2.63, 0.64], [2.94, 0.41, 0.059], dark)
    sign(stage, [center, rack + 2.63, 0.676], 2.86, 0.36, cream, dark, 'VINTAGE STARTUP SWAG', 'HAIGHT-ASHBURY / ONE RACK ONLY')
    props.tube([-0.88, rack + 1.83, 0.22], [1.99, rack + 1.83, 0.22], 0.025, '#7d665e')
    props.box([1.53, rack + 0.43, 0.13], [0.87, 0.75, 0.71], '#94675e')
    for (let i = 0; i < 5; i++)
      props.box([1.53, rack + 0.14 + i * 0.15, 0.49], [0.83, 0.13, 0.04], i % 2 ? '#b18368' : '#aa795e')
    for (const [i, color] of ['#b06978', '#709498', '#717080', '#bc7855'].entries()) {
      const x = -0.72 + i * 0.51
      const y = rack + 1.26 + (i % 2) * 0.03
      const z = i === 2 ? 0.47 : 0.23
      props.tube([x, y + 0.29, z], [x, rack + 1.86, 0.22], 0.013, '#b5a098')
      props.solid(hoodie, [x, y, z], [0.57, 0.97, 1], color, i === 2 ? 0 : -0.6)
      props.sphere([x, y + 0.28, z + 0.036], [0.129, 0.115, 0.070], color)
      if (i === 2) {
        props.box([x, y + 0.07, z + 0.076], [0.20, 0.14, 0.005], '#e19361')
        sign(stage, [x, y + 0.07, z + 0.08], 0.19, 0.13, cream, '#b65f3d', 'YC', 'W14')
        props.sphere([x + 0.081, y - 0.18, z + 0.075], [0.047, 0.063, 0.007], '#5c5362')
        for (const side of [-1, 1])
          props.tube([x + side * 0.028, y + 0.25, z + 0.09], [x + side * 0.041, y + 0.12, z + 0.061], 0.008, '#bbb49f')
      }
    }
    props.box([1.58, rack + 1.31, 0.38], [0.47, 0.43, 0.1], cream)
    for (const side of [-1, 1])
      props.tube([1.58 + side * 0.13, rack + 1.49, 0.41], [1.58 + side * 0.04, rack + 1.79, 0.23], 0.022, '#dfb080')
    sign(stage, [1.58, rack + 1.31, 0.437], 0.43, 0.31, '#64435f', cream, 'PRE-SEED', 'TOTE')
    for (const [x, title, subtitle, color] of [
      [0.26, '$480 Faded YC W14 Hoodie', 'ORIGINAL STAIN / NO RETURNS', '#f0c46f'],
      [1.51, 'Pre-Seed Tote', 'DECK NOT INCLUDED', '#e2bad7'],
    ] as const) {
      props.box([x, rack + 0.86, 0.56], [1.13, 0.33, 0.043], dark)
      sign(stage, [x, rack + 0.86, 0.587], 1.08, 0.285, dark, color, title, subtitle)
    }
    for (const [x, z] of [[-2.03, 0.51], [2.14, 0.51], [-2.03, -0.43], [2.14, -0.43]]) {
      collision.objects.add({ ...stop.at([x, 0, z]), yaw: 0, radius: 0.05, halfLength: 0.05, height: 2.4 })
    }
    collision.objects.add({ ...stop.at([0.54, 0, 0.25]), yaw: Math.PI / 2 - 0.16, radius: 0.27, halfLength: 1.5, height: 1.84 })
    stage.add(props.build(undefined, false))
  })
}
