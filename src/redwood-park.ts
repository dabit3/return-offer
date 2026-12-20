import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, randomSource, smoothstep, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Transamerica Redwood Park'
const session = 'Walking 1:1 on Asynchronous Alignment'
const speaker = 'Walking VC'
const center = { x: 4205.5, z: -3928 }
const yaw = -0.16
const at = (along: number, across = 0) => offset(center, yaw, along, across)
const paceLength = 3
const paceRate = 0.44
const dialogue = [
  'Welcome to my Walking 1:1 on Asynchronous Alignment. We’ll walk in sync so we can align asynchronously.',
  'Keep your updates to three sentences. The trees are on a different vesting schedule.',
  'No action items today. Just take this offline, like the grove did in 1972.',
] as const

export const redwoodPark: Site = { name: title, ...center, range: 100, models: [] }

export function redwoodBirdMix(point: Point, indoors: boolean) {
  return (indoors ? 0.018 : 0.09) * (1 - smoothstep(7, 30, distance(point, center)))
}

export class RedwoodPark {
  readonly place: Place = {
    id: 'redwood-park', name: title, type: 'place', area: 'Financial District',
    keywords: 'transamerica pyramid VC walk and talk grove asynchronous alignment redwoods',
    ...at(-3.35, 1.2), yaw: yaw - 0.19, pitch: 0.12,
  }
  walker = center
  speaking = false
  private order = Shuffle.pitch(dialogue.length)

  near(point: Point) {
    if (distance(point, this.walker) < 4.1) {
      return { title, goal: session, prompt: 'Join the walking 1:1' }
    }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    const text = dialogue[this.order.next()]
    return [spoken(speaker, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

export function buildRedwoodPark(root: T.Group, assets: Assets, city: City, collision: Collision, encounter: RedwoodPark) {
  const ground = city.ground(center)
  const stage = new T.Group()
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = -yaw
  root.add(stage)
  const height = (x: number, z: number) => city.ground(at(-z, x)) - ground
  const stone = new Scenery()
  const grove = new Scenery()
  const ferns = new Scenery()
  const random = randomSource(321)
  const trunk = new T.CylinderGeometry(0.42, 1, 1, 9)
  const bark = new T.CylinderGeometry(0.85, 1, 1, 5)
  const needles = new T.ConeGeometry(1, 1, 8)
  const leaf = new T.SphereGeometry(1, 7, 4)
  const green = ['#213f2d', '#365a37', '#466442', '#597346']
  const brick = ['#aa9079', '#b39a84', '#9b8473', '#b6a08c']
  for (let z = -13; z <= 13; z++) {
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.8
      stone.box([x, height(x, z) + 0.035, z], [0.793, 0.12, 0.993], brick[Math.floor(random() * brick.length)])
    }
  }
  for (const side of [-1, 1]) {
    for (let z = -12.5; z <= 12.5; z++) {
      const x = side * 3.12
      stone.box([x, height(x, z) + 0.09, z], [0.33, 0.28, 0.996], '#8a7a67')
      stone.box([side * 6.6, height(side * 6.6, z) - 0.055, z], [6.5, 0.18, 0.998], '#504334')
    }
  }
  for (const [x, z, tall, radius] of [
    [-5.8, 3.6, 23, 0.83], [5.1, 2, 20, 0.74], [-4.65, -3.5, 24, 0.91], [4.6, -4.8, 24.8, 0.84],
    [-7.8, -7.6, 17.5, 0.65], [7.8, -7.2, 25, 0.68], [-5.7, -12, 22, 0.79], [5.4, -12, 21, 0.76],
    [-8.1, 7.2, 20.5, 0.74], [7.8, 7.1, 24, 0.86], [4.6, 10.9, 20, 0.7],
  ]) {
    const y = height(x, z)
    grove.solid(trunk, [x, y + tall / 2, z], [radius, tall, radius], '#704433', random() * 2)
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      const dx = Math.cos(angle), dz = Math.sin(angle)
      grove.solid(bark, [x + dx * radius * 0.75, y + 3.9, z + dz * radius * 0.75],
        [radius * 0.25, 8.1, radius * 0.27], i % 2 ? '#8b5439' : '#513b2e', angle, dx * 0.039, dz * 0.039)
      grove.beam([x + dx * radius * 0.4, y + 0.49, z + dz * radius * 0.4],
        [x + dx * radius * 1.9, y + 0.03, z + dz * radius * 1.9], 0.17, '#6e4834', 0.21)
    }
    for (let tier = 0; tier < 7; tier++) {
      const width = (4.25 - tier * 0.53) * (0.89 + random() * 0.26)
      const level = y + tall * (0.49 + tier * 0.073)
      grove.solid(needles, [x, level, z], [width, tall * 0.3, width * 0.91], green[tier % 4], random() * 5)
      for (let branch = 0; branch < 4; branch++) {
        const angle = tier * 1.54 + branch * Math.PI / 2 + random() * 0.63
        const dx = Math.cos(angle) * width, dz = Math.sin(angle) * width
        if (tier < 4) grove.beam([x, level - 1.46, z], [x + dx * 0.85, level - 1.98, z + dz * 0.85], 0.14, '#513d31')
        grove.solid(leaf, [x + dx * 0.69, level - 1.9, z + dz * 0.69],
          [width * 0.54, 0.6 + random() * 0.5, width * 0.39], green[(tier + branch) % 4], -angle)
      }
    }
    collision.objects.add({ ...at(-z, x), yaw, radius, halfLength: radius, height: 5 })
  }
  for (let i = 0; i < 74; i++) {
    const x = (3.65 + random() * 5.6) * (i % 2 ? 1 : -1)
    const z = (random() - 0.5) * 24
    const y = height(x, z) + 0.08
    for (let j = 0; j < 5; j++) {
      const angle = i + j * 1.26, size = 0.49 + random() * 0.49
      ferns.solid(leaf, [x + Math.sin(angle) * size * 0.43, y + size * 0.29, z + Math.cos(angle) * size * 0.43],
        [size * 0.18, size * 0.085, size * 0.61], green[(i + j) % 4], angle, -0.53)
    }
  }
  for (const [x, z] of [[-3.72, -0.8], [3.75, -9.2]]) {
    const y = height(x, z)
    for (const dz of [-0.66, 0.66]) stone.box([x, y + 0.22, z + dz], [0.52, 0.44, 0.13], '#3c4c42')
    for (const dx of [-0.19, 0, 0.19]) stone.box([x + dx, y + 0.47, z], [0.16, 0.07, 1.72], '#9c6846')
    collision.objects.add({ ...at(-z, x), yaw, radius: 0.27, halfLength: 0.86, height: 0.51 })
  }
  const signX = -3.95, signZ = -5.7, signY = height(signX, signZ)
  stone.box([signX, signY + 0.83, signZ], [0.12, 1.66, 0.12], '#3b4f3c')
  stone.box([signX, signY + 1.59, signZ], [1.96, 0.68, 0.1], '#3b4f3c')
  const sign = label(1.88, 0.62, 768, (ctx, w, h) => {
    ctx.fillStyle = '#294a3b'
    ctx.fillRect(0, 0, w, h)
    ctx.lineWidth = 4
    ctx.strokeStyle = '#d2ba83'
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ede2cc'
    ctx.font = '700 52px Georgia'
    ctx.fillText('TRANSAMERICA', w / 2, 86)
    ctx.font = '700 75px Georgia'
    ctx.fillText('REDWOOD PARK', w / 2, 166)
    ctx.font = '28px monospace'
    ctx.fillText('A QUIET CORNER OF S.F.', w / 2, 218)
  })
  sign.position.set(signX, signY + 1.59, signZ + 0.052)
  stage.add(stone.build(), grove.build(), ferns.build(undefined, false), sign)

  const actor = new Actor(assets, 'joy', undefined, speaker)
  actor.place(city, center, yaw)
  root.add(actor.root)
  let last = 0, progress = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, time - last)
    last = time
    if (!encounter.speaking) progress += dt * paceRate
    const next = at(paceLength * Math.sin(progress))
    const forward = Math.cos(progress)
    actor.place(city, next, encounter.speaking ? bearing(next, point) : yaw + (forward < 0 ? Math.PI : 0))
    if (encounter.speaking) actor.pose('talk')
    else actor.locomotion(Math.abs(forward) * paceLength * paceRate)
    actor.animate(dt, undefined, encounter.speaking ? point : undefined)
    encounter.walker = next
  }
}
