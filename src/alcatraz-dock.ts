import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, clamp, distance, offset, randomSource, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

const title = 'Alcatraz Ferry Dock & Bay Binoculars'
const area = 'North Waterfront · Ferry landing'
const speaker = 'Hardcore Founder'
const dock = { x: 4013, z: -5414 }
const dockYaw = -0.72
const at = (along: number, across = 0) => offset(dock, dockYaw, along, across)
const island = { x: 2295, z: -7400 }
const scope = at(8.4, 0.45)
const founder = at(4, -1.85)
const audience = at(2.8, -0.1)
const viewYaw = bearing(scope, island)
const deckLength = 10.8
const deckHalfWidth = 2.85
const approachGrade = 0.8
const taperEnd = (deck: number) => (deck + 1) / approachGrade
const approachRise = (deck: number, span: number, terrain: number) =>
  Math.max(0, deck - span * approachGrade - terrain) * clamp(taperEnd(deck) - span, 0, 1)

export const alcatrazDock: Site = { name: title, ...dock, range: 115, models: [] }

export class AlcatrazDock {
  readonly place: Place = {
    id: 'alcatraz-dock', name: title, area, type: 'place',
    keywords: 'Pier 33 ferry Alcatraz island lighthouse binoculars viewfinder hardcore founder',
    ...at(0.3), yaw: dockYaw + 0.15, pitch: 0.05,
  }
  speaking = false
  landing?: ReturnType<typeof dockSurface>

  get deck() { return this.landing?.deck }

  nearViewer(point: T.Vector3) {
    return this.deck !== undefined && Math.abs(this.deck - point.y) < 0.45 && distance(scope, point) < 2.05
  }

  near(point: Point) {
    if (this.deck !== undefined && distance(point, audience) < 2.35) {
      return { title: speaker, goal: area, prompt: 'Hear the office relocation pitch' }
    }
  }

  interact(point: Point): Line[] {
    return this.near(point) ? [
      spoken(speaker, 'We’re moving the office to Alcatraz so nobody gets distracted. If you miss the last ferry, that’s retention.'),
    ] : []
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }

  aim(camera: T.PerspectiveCamera) {
    const eye = offset(scope, viewYaw, 0.42)
    const height = this.deck! + 1.55
    camera.position.set(eye.x, height, eye.z)
    camera.rotation.set(Math.atan2(24 - height, distance(eye, island)), -viewYaw, 0, 'YXZ')
    camera.fov = 5.5 * Math.max(1, 1 / camera.aspect)
    camera.updateProjectionMatrix()
  }

  get reading() {
    return { bearing: (360 + viewYaw * 180 / Math.PI) % 360, power: 10, title: 'ALCATRAZ',
      caption: 'Nobody quits here. The last ferry left at four.' }
  }
}

function buildIsland(root: T.Group) {
  const rock = new T.Group()
  rock.position.set(island.x, 0, island.z)
  rock.rotation.y = 0.63
  const mass = new Scenery()
  const random = randomSource(821)
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const rings = [[186, 83, -1], [172, 73, 11], [128, 52, 27], [73, 34, 35], [0, 0, 37]]
  const segments = 32
  const stone = new T.Color()
  rings.forEach(([long, wide, h], ring) => {
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments
      const rough = 0.84 + random() * 0.24
      positions.push(Math.cos(angle) * long * rough, h + (ring && long ? random() * 6 : 0), Math.sin(angle) * wide * rough)
      stone.set(ring < 2 ? '#444b49' : '#55584b').multiplyScalar(0.83 + random() * 0.28)
      colors.push(stone.r, stone.g, stone.b)
      if (!ring) continue
      const a = (ring - 1) * segments + i, b = (ring - 1) * segments + (i + 1) % segments
      indices.push(a, a + segments, b, b, a + segments, b + segments)
    }
  })
  const slope = new T.BufferGeometry()
  slope.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  slope.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  slope.setIndex(indices)
  slope.computeVertexNormals()
  rock.add(new T.Mesh(slope, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })))

  mass.box([-12, 42, 2], [99, 14, 37], '#b5b3a2')
  mass.box([-12, 49, 2], [101, 2.2, 39], '#70736b')
  mass.box([-26, 51, 0], [65, 3.2, 18], '#89897e')
  for (let i = 0; i < 18; i++) {
    for (const y of [41, 45.6]) mass.box([-57 + i * 5.2, y, 20.6], [1.65, 2.2, 0.2], '#39464a')
  }
  mass.box([-95, 31, 9], [32, 11, 20], '#8a8475')
  mass.box([83, 35, 13], [25, 13, 17], '#9e9783')
  mass.box([118, 16, 26], [35, 12, 18], '#a8987f')
  mass.solid(new T.CylinderGeometry(2.3, 4, 29, 8), [54, 49, 20], [1, 1, 1], '#d2c5a1')
  mass.cylinder([54, 63.9, 20], 3.3, 1.8, '#423f31')
  mass.solid(new T.ConeGeometry(3.5, 3.1, 8), [54, 68, 20], [1, 1, 1], '#584435')
  const lamp = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 3.5, 8),
    new T.MeshBasicMaterial({ color: '#fff0ad' }))
  lamp.position.set(54, 65.9, 20)
  const beamGeometry = new T.ConeGeometry(15, 245, 20, 1, true)
  beamGeometry.rotateX(-Math.PI / 2).translate(0, 0, 122.5)
  const beam = new T.Mesh(beamGeometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `
      varying float reach;
      void main() {
        reach = position.z / 245.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying float reach;
      void main() {
        gl_FragColor = vec4(1., .85, .51, .26 * pow(1. - clamp(reach, 0., 1.), 1.9));
      }`,
  }))
  beam.position.copy(lamp.position)
  rock.add(mass.build(undefined, false), lamp, beam)
  root.add(rock)
  return beam
}

export function alcatrazWalk(city: City, collision: Collision, encounter: AlcatrazDock) {
  const landing = dockSurface(city, city.ground(dock) + 0.08)
  encounter.landing = landing
  const corners = [at(landing.front, landing.left), at(landing.front, landing.right),
    at(landing.back, landing.left), at(landing.back, landing.right)]
  city.addSurface(Math.min(...corners.map(p => p.x)), Math.min(...corners.map(p => p.z)),
    Math.max(...corners.map(p => p.x)), Math.max(...corners.map(p => p.z)), landing)
  for (const x of [-2.7, 2.7]) {
    collision.objects.add({ ...at(5.55, x), yaw: dockYaw, radius: 0.11, halfLength: 5.1, height: 1.12 })
  }
  collision.objects.add({ ...at(10.55), yaw: dockYaw + Math.PI / 2, radius: 0.11, halfLength: 2.7, height: 1.12 })
  collision.objects.add({ ...scope, yaw: viewYaw, radius: 0.31, halfLength: 0.31, height: 1.65 })
}

function dockSurface(city: City, deck: number) {
  const reach = taperEnd(deck)
  const sections = [-reach, 0, deckLength, deckLength + reach]
  const widths = [-deckHalfWidth - reach, -deckHalfWidth, deckHalfWidth, deckHalfWidth + reach]
  const positions: number[] = [], indices: number[] = []
  const patches: ((along: number, across: number) => number | undefined)[] = []
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const onDeck = row === 1 && column === 1
      const length = sections[row + 1] - sections[row], width = widths[column + 1] - widths[column]
      const rows = onDeck ? 1 : Math.ceil(length * 8), columns = onDeck ? 1 : Math.ceil(width * 8), stride = columns + 1
      const start = positions.length / 3
      const raised: boolean[] = []
      const triangles: boolean[] = []
      for (let i = 0; i <= rows; i++) {
        const along = sections[row] + i * length / rows
        for (let j = 0; j <= columns; j++) {
          const across = widths[column] + j * width / columns
          const span = Math.hypot(Math.max(0, -along, along - deckLength), Math.max(0, Math.abs(across) - deckHalfWidth))
          const p = at(along, across)
          const terrain = city.terrainHeight(p.x, p.z)
          const rise = approachRise(deck, span, terrain)
          raised.push(onDeck || rise > 0.01)
          positions.push(across, onDeck ? 0 : terrain + rise - deck, -along)
          if (!i || !j) continue
          const a = (i - 1) * stride + j - 1, b = a + stride
          const upper = raised[a] || raised[a + 1] || raised[b], lower = raised[b] || raised[b + 1] || raised[a + 1]
          triangles.push(upper, lower)
          if (!onDeck && upper) indices.push(start + a, start + a + 1, start + b)
          if (!onDeck && lower) indices.push(start + b, start + a + 1, start + b + 1)
        }
      }
      patches.push((along, across) => {
        const u = clamp((across - widths[column]) / width, 0, 1) * columns
        const v = clamp((along - sections[row]) / length, 0, 1) * rows
        const j = Math.min(Math.floor(u), columns - 1), i = Math.min(Math.floor(v), rows - 1)
        const f = u - j, h = v - i
        const triangle = (i * columns + j) * 2
        const a = (start + i * stride + j) * 3 + 1, b = a + stride * 3
        if (f + h <= 1) {
          if (triangles[triangle]) return positions[a] * (1 - f - h) + positions[a + 3] * f + positions[b] * h
        } else if (triangles[triangle + 1]) {
          return positions[b + 3] * (f + h - 1) + positions[a + 3] * (1 - h) + positions[b] * (1 - f)
        }
      })
    }
  }
  const [front, deckStart, deckEnd, back] = sections
  const [left, deckLeft, deckRight, right] = widths
  const s = Math.sin(dockYaw), c = Math.cos(dockYaw)
  return {
    deck, front, back, left, right, deckStart, deckEnd, deckLeft, deckRight,
    height(x: number, z: number, terrain: number) {
      const dx = x - dock.x, dz = z - dock.z
      const along = dx * s - dz * c, across = dx * c + dz * s
      if (along < front || along > back || across < left || across > right) return 0
      const row = along < deckStart ? 0 : along <= deckEnd ? 1 : 2
      const column = across < deckLeft ? 0 : across <= deckRight ? 1 : 2
      const surface = patches[row * 3 + column](along, across)
      return surface === undefined ? 0 : Math.max(0, deck + surface - terrain)
    },
    geometry() {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

export function buildAlcatrazDock(root: T.Group, assets: Assets, city: City, encounter: AlcatrazDock) {
  const stage = new T.Group()
  const landing = encounter.landing!
  const { deck, deckStart, deckEnd, deckLeft, deckRight } = landing
  stage.position.set(dock.x, deck, dock.z)
  stage.rotation.y = -dockYaw
  root.add(stage)
  const beam = buildIsland(root)
  const timber = new Scenery()
  const rail = '#21434b', brass = '#ba873d'
  const random = randomSource(493)
  timber.box([(deckLeft + deckRight) / 2, -0.085, -(deckStart + deckEnd) / 2],
    [deckRight - deckLeft, 0.17, deckEnd - deckStart], '#5a4432')
  for (let along = 0.15; along < deckLength; along += 0.3) {
    timber.box([0, -0.09, -along], [deckHalfWidth * 2, 0.18, 0.293],
      new T.Color('#9c7958').multiplyScalar(0.76 + random() * 0.38))
  }
  stage.add(new T.Mesh(landing.geometry(), new T.MeshStandardMaterial({ color: '#74736d', roughness: 0.94 })))
  for (const x of [-2.7, 2.7]) {
    for (const along of [0.55, 3.75, 7.1, 10.55]) {
      timber.box([x, -2.45, -along], [0.28, 6.95, 0.28], '#594638')
      timber.box([x, 1.035, -along], [0.32, 0.08, 0.32], brass)
    }
    timber.box([x, 0.93, -5.55], [0.14, 0.12, 10.2], rail)
    timber.box([x, 0.48, -5.55], [0.08, 0.075, 10.2], rail)
  }
  timber.box([0, 0.93, -10.55], [5.4, 0.12, 0.15], rail)
  timber.box([0, 0.48, -10.55], [5.4, 0.075, 0.08], rail)

  const pedestal = new Scenery()
  pedestal.cylinder([0, 0.07, 0], 0.34, 0.14, '#6c5635')
  pedestal.cylinder([0, 0.65, 0], 0.105, 1.22, brass)
  pedestal.cylinder([0, 1.25, 0], 0.19, 0.13, '#765a32')
  pedestal.box([0, 1.48, 0], [0.52, 0.32, 0.42], brass)
  for (const x of [-0.133, 0.133]) {
    pedestal.tube([x, 1.49, -0.32], [x, 1.49, 0.28], 0.118, '#d2a257')
    pedestal.tube([x, 1.49, -0.329], [x, 1.49, -0.324], 0.092, '#18383e')
    pedestal.tube([x, 1.49, 0.285], [x, 1.49, 0.295], 0.083, '#28312f')
  }
  const viewer = pedestal.build(new T.MeshStandardMaterial({ metalness: 0.38, roughness: 0.31 }))
  viewer.position.set(scope.x, deck, scope.z)
  viewer.rotation.y = -viewYaw
  root.add(viewer)

  timber.box([-2.17, 1.1, -6.95], [0.115, 2.2, 0.115], rail)
  timber.box([-1.42, 2.02, -6.95], [1.63, 0.84, 0.11], rail)
  const sign = label(1.58, 0.79, 768, (ctx, w, h) => {
    ctx.fillStyle = '#173b46'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#d6b379'
    ctx.lineWidth = 5
    ctx.strokeRect(15, 15, w - 30, h - 30)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f4e2bc'
    ctx.font = 'bold 98px Georgia'
    ctx.fillText('ALCATRAZ', w / 2, 146)
    ctx.font = '700 48px monospace'
    ctx.fillText('FERRY LANDING', w / 2, 224)
    ctx.font = '32px monospace'
    ctx.fillText('BAY VIEW  •  PIER 33', w / 2, 307)
  })
  sign.position.set(-1.42, 2.02, -6.89)
  stage.add(timber.build(), sign)

  const actor = new Actor(assets, 'kyle', undefined, speaker)
  actor.place(city, founder, bearing(founder, audience))
  root.add(actor.root)
  let last = 0
  return (time: number, point: Point) => {
    beam.rotation.y = time * 0.72
    const dt = Math.min(0.08, time - last)
    last = time
    actor.pose(encounter.speaking ? 'talk' : 'idle')
    actor.animate(dt, undefined, encounter.speaking ? point : audience)
  }
}
