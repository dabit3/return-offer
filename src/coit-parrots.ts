import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { clamp, distance, offset, smoothstep, type Point } from './math'
import { label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Wild Parrots & Angel Investor Overlook'
const speaker = 'Angel Investor'
const center = { x: 3908, z: -4688 }
const yaw = -0.69
const at = (x: number, z: number) => offset(center, yaw, -z, x)
const audience = at(-0.27, 4.65)
const exchanges = [
  ['I don’t read decks up here. I grade founder aura. You’re a seven until the parrots tell me otherwise.',
    'That one’s on my investment committee. He’s never said yes, but he’s very clear about no.'],
  ['See the red mask? That’s a partner. Green plumage, red mask, no operational experience. Classic Sand Hill.',
    'I used to wear a fleece. The parrots said it didn’t signal enough conviction.'],
  ['Here’s my diligence process. I hold out a sunflower seed. If a parrot lands on you, you’re funded.',
    'A parrot can repeat the entire pitch. I’m still waiting for one that can explain the business model.'],
] as const

export const coitParrots: Site = { name: title, ...center, range: 75, models: [] }

export class CoitParrots {
  readonly place: Place = {
    id: 'coit-parrots', name: title, type: 'place', area: 'Telegraph Hill',
    keywords: 'Coit Tower Filbert Steps wild parrots red masked parakeet Patagonia founder aura',
    ...audience, yaw, pitch: 0.035,
  }
  private order = Shuffle.pitch(exchanges.length)
  speaking = false

  near(point: Point) {
    if (distance(point, audience) < 3.1) {
      return { title, goal: 'Coit Tower · Telegraph Hill steps', prompt: 'Ask for an aura grade' }
    }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    const lines = exchanges[this.order.next()]
    return lines.map(text => spoken(speaker, text))
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

function investorVest(actor: Actor) {
  const spine = actor.model.getObjectByName('Spine02')
  if (!spine) return
  const vest = new Scenery()
  const baffle = new RoundedBoxGeometry(1, 1, 1, 1, 0.15)
  for (let i = 0; i < 5; i++) {
    const width = i === 4 ? 0.35 : 0.402 - i * 0.007
    vest.solid(baffle, [0, i * 0.084 - 0.101, 0.025], [width, 0.089, 0.348], i % 2 ? '#365b69' : '#2d5365')
  }
  vest.cylinder([0, 0.267, 0.025], 0.111, 0.048, '#234451')
  vest.box([0, 0.067, 0.201], [0.013, 0.409, 0.009], '#9caeb6')
  for (const [i, color] of ['#f39e68', '#c57f9e', '#a6b9ce'].entries()) {
    vest.box([0.108, 0.179 - i * 0.007, 0.201], [0.062, 0.007, 0.013], color)
  }
  const jacket = vest.build(undefined, false)
  jacket.scale.setScalar(1 / spine.getWorldScale(new T.Vector3()).y)
  spine.add(jacket)
}

function flock(stage: T.Group, rail: number) {
  const material = new T.MeshStandardMaterial({ roughness: 0.82 })
  const ball = new T.SphereGeometry(1, 8, 5)
  const cone = new T.ConeGeometry(1, 1, 5)
  function part(base: T.BufferGeometry, position: XYZ, size: XYZ, color: string, pitch = 0, roll = 0) {
    const geometry = base.clone().scale(...size).rotateX(pitch).rotateZ(roll).translate(...position)
    const tint = new T.Color(color)
    const data = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < data.length; i += 3) tint.toArray(data, i)
    geometry.setAttribute('color', new T.BufferAttribute(data, 3))
    return geometry
  }
  const plumage = '#31b450', head = '#e63834', tail = '#127652'
  const bodyGeometry = mergeGeometries([
    part(ball, [0, 0.015, 0], [0.084, 0.094, 0.153], plumage, -0.43),
    part(ball, [0, -0.003, 0.058], [0.071, 0.082, 0.103], '#8bdc53'),
    part(ball, [0, 0.107, 0.105], [0.075, 0.082, 0.079], head),
    part(cone, [0, 0.069, 0.185], [0.042, 0.092, 0.044], '#ffd780', 2.37),
    part(ball, [0, -0.057, -0.214], [0.037, 0.027, 0.15], tail, -0.19),
    ...[-1, 1].flatMap(side => [
      part(ball, [side * 0.058, 0.123, 0.139], [0.017, 0.02, 0.02], '#f0e8bc'),
      part(ball, [side * 0.068, 0.123, 0.147], [0.011, 0.011, 0.012], '#22252a'),
      part(ball, [side * 0.041, -0.082, 0.024], [0.017, 0.017, 0.054], '#c2906a'),
    ]),
  ])
  const wingGeometry = (side: number) => mergeGeometries([
    part(ball, [side * 0.11, 0, 0], [0.145, 0.028, 0.077], '#229e56'),
    part(ball, [side * 0.244, 0, -0.057], [0.15, 0.017, 0.049], '#157e51'),
    part(ball, [side * 0.159, 0.021, 0.031], [0.132, 0.013, 0.04], '#59ca43'),
  ])
  material.vertexColors = true
  const perched = [[-2.08, 0.42], [-1.32, -0.29], [0.74, 0.37], [1.47, -0.53]] as const
  const flyers = 7
  const body = new T.InstancedMesh(bodyGeometry, material, flyers + perched.length)
  const wings = [-1, 1].map(side => new T.InstancedMesh(wingGeometry(side), material, body.count))
  const batches = [body, ...wings]
  for (const mesh of batches) {
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 2, -2), 10)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    stage.add(mesh)
  }
  const bird = new T.Object3D()
  const hinge = new T.Object3D()
  const matrix = new T.Matrix4()

  function pose(i: number, flap: number, perching: boolean) {
    bird.scale.setScalar(1.09 + (i % 3) * 0.075)
    bird.updateMatrix()
    body.setMatrixAt(i, bird.matrix)
    for (const [j, wing] of wings.entries()) {
      const side = j ? 1 : -1
      hinge.position.set(side * 0.052, 0.024, -0.015)
      hinge.rotation.set(0, side * (perching ? 1.32 : 0.24), side * flap)
      hinge.scale.set(1, 1, perching ? 0.81 : 1)
      hinge.updateMatrix()
      wing.setMatrixAt(i, matrix.multiplyMatrices(bird.matrix, hinge.matrix))
    }
  }

  function update(time: number) {
    for (let i = 0; i < flyers; i++) {
      const angle = time * 0.73 + i * 0.47 + (i > 3 ? 1.6 : 0)
      const radius = 5.2 + (i % 3) * 0.7
      bird.position.set(Math.cos(angle) * radius, 3.25 + (i % 4) * 0.42 + Math.sin(angle * 2 + i) * 0.37,
        Math.sin(angle) * radius * 0.72 - 3)
      bird.rotation.set(-0.13, Math.atan2(-Math.sin(angle), Math.cos(angle) * 0.72), -0.19, 'YXZ')
      const glide = 0.35 + 0.65 * Math.max(0, Math.sin(time * 2.4 + i * 0.35))
      pose(i, 0.12 + Math.sin(time * 35 + i * 3) * 0.85 * glide, false)
    }
    for (const [i, [x, rotation]] of perched.entries()) {
      const peck = Math.max(0, Math.sin(time * 2.05 + i * 0.84)) ** 6
      bird.position.set(x, rail + 0.122 - peck * 0.045, -1.55)
      bird.rotation.set(0.05 + peck * 0.66, rotation + 0.12 * Math.sin(time * 1.7 + i), 0, 'YXZ')
      pose(flyers + i, -0.19, true)
    }
    for (const mesh of batches) mesh.instanceMatrix.needsUpdate = true
  }
  update(0)
  return update
}

export function buildCoitParrots(root: T.Group, assets: Assets, city: City, collision: Collision, encounter: CoitParrots) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = -yaw
  root.add(stage)

  const detail = new Scenery()
  const timber = '#a07855', stone = '#7b8075', steel = '#4e6659'
  const landing = 0.32, edge = 1.21, rail = landing + 1.09
  const stride = 0.47, drop = 0.12, steps = 7
  const borderSteps = steps - 2, borderWidth = 0.25, borderGap = 0.025
  const borderHeight = 0.51, borderSink = 0.13, borderSides = [-1, 1.72]
  const stepEnd = edge + steps * stride
  for (let x = 0; x < 14; x++) {
    const y = landing - 0.053
    detail.box([(x - 6.5) * 0.4, y, -0.28], [0.392, 0.106, 2.98], x % 3 ? timber : '#b08960')
  }
  for (const x of [-2.64, 2.64]) {
    const y = city.ground(at(x, -0.3)) - ground - 0.32
    detail.box([x, (landing + y) / 2 - 0.05, -0.28], [0.34, landing - y, 2.98], stone)
  }
  for (let i = 0; i < steps; i++) {
    const z = edge + (i + 0.5) * stride
    const top = landing - (i + 1) * drop
    detail.box([0.36, top - 0.49, z], [2.48, 0.84, stride], stone)
    detail.box([0.36, top - 0.035, z], [2.46, 0.07, stride - 0.01], i % 2 ? '#ad855d' : timber)
    if (i < borderSteps) for (const x of borderSides) {
      detail.box([x, top - borderSink, z], [borderWidth, borderHeight, stride - borderGap], '#979483')
    }
  }
  const borderSpan = borderSteps * stride
  for (const x of borderSides) {
    collision.objects.add({
      ...at(x, edge + borderSpan / 2), yaw, radius: borderWidth / 2,
      halfLength: (borderSpan - borderGap) / 2, height: borderHeight / 2 - borderSink,
    })
  }
  const runout = stepEnd + 0.8
  const corners = [at(-3, -1.8), at(3, -1.8), at(-3, runout), at(3, runout)]
  const c = Math.cos(yaw), s = Math.sin(yaw)
  city.addSurface(Math.min(...corners.map(p => p.x)), Math.min(...corners.map(p => p.z)),
    Math.max(...corners.map(p => p.x)), Math.max(...corners.map(p => p.z)), {
      height(x, z, terrain) {
        const dx = x - center.x, dz = z - center.z
        const cross = dx * c + dz * s, along = dz * c - dx * s
        if (Math.abs(cross) <= 2.8 && along >= -1.77 && along < edge) return ground + landing - terrain
        if (Math.abs(cross - 0.36) <= 1.23 && along >= edge && along <= runout) {
          const rise = ground + landing - (Math.min(along, stepEnd) - edge) * drop / stride - terrain
          return rise * (1 - smoothstep(stepEnd, runout, along))
        }
        return 0
      },
    })
  const railZ = -1.55
  for (let i = 0; i <= 14; i++) {
    const x = (i - 7) * 0.385
    const post = i % 7 === 0
    detail.box([x, landing + 0.51, railZ], [post ? 0.098 : 0.032, 1.02, post ? 0.098 : 0.04], steel)
  }
  detail.box([0, rail - 0.04, railZ], [5.48, 0.08, 0.12], '#405549')
  detail.box([0, landing + 0.18, railZ], [5.48, 0.04, 0.055], steel)
  collision.objects.add({ ...at(0, railZ), yaw: yaw + Math.PI / 2, radius: 0.08, halfLength: 2.74, height: 1.12 })
  for (const x of [-2.33, 2.37]) {
    detail.box([x, landing + 0.18, 0.55], [0.75, 0.36, 0.64], '#9b765e')
    detail.box([x, landing + 0.372, 0.55], [0.8, 0.05, 0.68], '#b98e69')
    detail.box([x, landing + 0.4, 0.55], [0.68, 0.014, 0.54], '#554238')
    for (let i = 0; i < 8; i++) {
      const angle = i * 2.4
      detail.sphere([x + Math.cos(angle) * 0.24, landing + 0.48 + 0.06 * (i % 3), 0.55 + Math.sin(angle) * 0.21],
        [0.17, 0.19, 0.18], i % 2 ? '#567d4f' : '#738f58')
    }
    collision.objects.add({ ...at(x, 0.55), yaw, radius: 0.39, halfLength: 0.35, height: 0.64 })
  }
  detail.box([-2.14, landing + 0.63, -1.13], [0.1, 1.26, 0.12], steel)
  detail.box([-2.14, landing + 1.27, -1.13], [1.37, 0.5, 0.095], steel)
  const sign = label(1.32, 0.45, 512, (ctx, w, h) => {
    ctx.fillStyle = '#24443b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e9ecd0'
    ctx.strokeStyle = '#c9b987'
    ctx.lineWidth = 3
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.font = '800 53px sans-serif'
    ctx.fillText('TELEGRAPH HILL', 27, 76)
    ctx.fillStyle = '#dbca91'
    ctx.font = '700 26px monospace'
    ctx.fillText('STEPS  /  PARROT OVERLOOK', 29, 128)
  })
  sign.position.set(-2.14, landing + 1.27, -1.081)
  stage.add(sign, detail.build(undefined, false))

  const buckets = new Scenery()
  buckets.cylinder([1.42, landing + 0.15, -0.85], 0.15, 0.29, '#ae946c')
  buckets.cylinder([1.42, landing + 0.3, -0.85], 0.154, 0.027, '#7e5e3c')
  const seed = new T.InstancedMesh(new T.SphereGeometry(1, 5, 3),
    new T.MeshStandardMaterial({ color: '#e9bd70' }), 7)
  seed.frustumCulled = false
  seed.instanceMatrix.setUsage(T.DynamicDrawUsage)
  seed.visible = false
  stage.add(buckets.build(undefined, false), seed)

  const investor = new Actor(assets, 'isaac', 0x767c8a, speaker)
  investor.place(city, at(1.02, -0.37), yaw + Math.PI - 0.67)
  investorVest(investor)
  investor.animate(0.12)
  root.add(investor.root)
  const updateFlock = flock(stage, rail)
  const seedNode = new T.Object3D()
  let previous = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, Math.max(0, time - previous))
    previous = time
    if (distance(point, center) > 40) return
    updateFlock(time)
    const cycle = time % 4.5
    investor.pose(encounter.speaking ? 'talk' : cycle < 0.8 ? 'wave' : 'idle')
    investor.animate(dt, undefined, encounter.speaking ? point : at(0.74, railZ))
    seed.visible = !encounter.speaking && cycle > 0.25 && cycle < 0.87
    if (!seed.visible) return
    seedNode.scale.set(0.014, 0.017, 0.013)
    for (let i = 0; i < seed.count; i++) {
      const f = clamp((cycle - 0.25 - i * 0.022) / 0.47, 0, 1)
      seedNode.position.set(1.39 + f * (i - 3) * 0.12, landing + 1.24 + 0.49 * f - 0.98 * f * f, -0.53 - f * 1.03)
      seedNode.updateMatrix()
      seed.setMatrixAt(i, seedNode.matrix)
    }
    seed.instanceMatrix.needsUpdate = true
  }
}
