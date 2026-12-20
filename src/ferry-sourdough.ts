import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, randomSource, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Ferry Building Farmers Market · Sourdough Stand'
const speaker = 'Artisanal Baker'
const rotation = 2.22
export const ferrySourdough: Site = { name: title, x: 4964, z: -3909, range: 75, models: [] }
const at = (x: number, z: number) => offset(ferrySourdough, -rotation, -z, x)
const approach = at(0.2, 3.9)
const bakerSpot = at(0.15, -0.58)

const dialogue = [
  'That’s $22 Pre-Seed Sourdough. My starter is six years old. I feed it twice a day, even when it misses its numbers.',
  'The Seed-Stage Olive Oil is from one grove. I know every tree. We’re staying single-origin, even if it limits the addressable market.',
  'I used to ship on Fridays. Now I bake at four on Saturdays. Turns out bread has a much healthier relationship with deadlines.',
]

export class FerrySourdough {
  readonly place: Place = {
    id: 'ferry-sourdough', name: title, area: 'Ferry Plaza · Embarcadero', type: 'place',
    keywords: 'weekend canopy bread 22 pre-seed sourdough seed-stage olive oil artisanal baker',
    ...approach, yaw: bearing(approach, bakerSpot), pitch: -0.035,
  }
  private order = Shuffle.pitch(dialogue.length)
  speaking = false

  near(point: Point) {
    if (distance(point, approach) < 2.35) {
      return { title, goal: 'Ferry Plaza · Weekend farmers market', prompt: 'Talk to the baker' }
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

export function sourdoughObstacles(collision: Collision) {
  collision.objects.add({ ...at(0, 0.79), yaw: -rotation, radius: 1.57, halfLength: 0.42, height: 1 })
  for (const x of [-1.72, 1.72]) {
    for (const z of [-1.3, 1.24]) {
      collision.objects.add({ ...at(x, z), yaw: -rotation, radius: 0.11, halfLength: 0.11, height: 2.53 })
    }
  }
  collision.objects.add({ ...bakerSpot, yaw: 0, radius: 0.27, halfLength: 0.25, height: 1.7 })
}

export function buildFerrySourdough(root: T.Group, assets: Assets, city: City, encounter: FerrySourdough) {
  const stage = new T.Group()
  const ground = city.ground(ferrySourdough)
  stage.position.set(ferrySourdough.x, ground, ferrySourdough.z)
  stage.rotation.y = rotation
  root.add(stage)

  const stall = new Scenery()
  const green = '#315d4d', cream = '#ead7ad', wood = '#a46d44', steel = '#726b58'
  for (const x of [-1.72, 1.72]) {
    for (const z of [-1.3, 1.24]) {
      const floor = city.ground(at(x, z)) - ground
      stall.beam([x, floor, z], [x, 2.53, z], 0.065, steel)
      stall.box([x, floor + 0.06, z], [0.22, 0.13, 0.22], '#767571')
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 0.31
    const cloth = i % 2 === 0 ? cream : green
    for (const side of [-1, 1]) {
      stall.beam([x, 2.53, side * 1.44], [x, 3.05, 0], 0.313, cloth, 0.044)
      stall.box([x, 2.43, side * 1.42], [0.312, 0.215, 0.047], cloth)
    }
  }
  stall.box([0, 0.94, 0.79], [3.1, 0.115, 0.79], wood)
  stall.box([0, 0.54, 1.11], [3.02, 0.78, 0.12], '#b98855')
  stall.box([0, 0.32, 0.74], [2.89, 0.065, 0.7], wood)
  for (const x of [-1.44, -0.48, 0.48, 1.44]) {
    stall.box([x, 0.47, 0.77], [0.084, 0.94, 0.71], '#765039')
  }
  for (const x of [-1.07, -0.88, -0.15, 0.63]) {
    stall.box([x, 1.0, 0.78], [0.6, 0.026, 0.7], '#ca9965')
  }
  const random = randomSource(269)
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 5; i++) {
      const x = -1.22 + i * 0.265 + random() * 0.035
      const z = 0.62 + row * 0.27
      const y = 1.08 + row * 0.035
      stall.sphere([x, y, z], [0.12, 0.085, 0.108], i % 2 ? '#a95e28' : '#ca873c')
      for (const d of [-0.045, 0, 0.045]) {
        stall.beam([x - 0.048, y + 0.074, z + d - 0.017], [x + 0.048, y + 0.074, z + d + 0.017], 0.014, '#e8bc78', 0.011)
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = 0.55 + i % 3 * 0.23
    const z = 0.56 + Math.floor(i / 3) * 0.24
    stall.cylinder([x, 1.123, z], 0.063, 0.245, '#4d542c')
    stall.sphere([x, 1.237, z], [0.064, 0.04, 0.064], '#4d542c')
    stall.cylinder([x, 1.275, z], 0.025, 0.075, '#383d24')
    stall.cylinder([x, 1.315, z], 0.031, 0.034, '#bc9754')
    stall.box([x, 1.136, z + 0.062], [0.087, 0.091, 0.012], '#e2d5a9')
  }
  for (const x of [-1.02, 1.04]) {
    for (let i = 0; i < 4; i++) {
      stall.box([x, 0.07 + i * 0.07, -1.03], [0.56, 0.057, 0.44], i % 2 ? '#be9366' : '#9f714d')
    }
  }
  stage.add(stall.build(undefined, false))

  const header = label(3.43, 0.37, 768, (ctx, w, h) => {
    ctx.fillStyle = green
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = cream
    ctx.lineWidth = 3
    ctx.strokeRect(7, 7, w - 14, h - 14)
    ctx.fillStyle = cream
    ctx.textAlign = 'center'
    ctx.font = 'bold 40px Georgia, serif'
    ctx.fillText('S T A R T E R   &   S E E D', w / 2, h * 0.57)
    ctx.font = 'bold 15px monospace'
    ctx.fillText('FERRY PLAZA  /  WEEKEND BAKE', w / 2, h * 0.82)
  })
  header.position.set(0, 2.43, 1.46)
  const menu = label(2.98, 0.53, 768, (ctx, w, h) => {
    ctx.fillStyle = '#29352e'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#b79266'
    ctx.lineWidth = 8
    ctx.strokeRect(0, 0, w, h)
    ctx.fillStyle = '#f8e5b7'
    ctx.textAlign = 'center'
    ctx.font = 'bold 42px Georgia, serif'
    ctx.fillText('$22 Pre-Seed Sourdough', w / 2, h * 0.42, w * 0.93)
    ctx.font = 'italic 35px Georgia, serif'
    ctx.fillStyle = '#e2eab7'
    ctx.fillText('Seed-Stage Olive Oil', w / 2, h * 0.8, w * 0.93)
  })
  menu.position.set(0, 0.62, 1.176)
  stage.add(header, menu)

  const baker = new Actor(assets, 'carmen', 0x9b5d50, speaker)
  baker.place(city, bakerSpot, bearing(bakerSpot, approach))
  const apron = label(26, 30, 192, (ctx, w, h) => {
    ctx.fillStyle = '#c6b194'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e5d4b2'
    ctx.lineWidth = 3
    ctx.strokeRect(6, 6, w - 12, h - 12)
    ctx.fillStyle = '#5a5941'
    ctx.textAlign = 'center'
    ctx.font = 'bold 21px Georgia, serif'
    ctx.fillText('STARTER', w / 2, h * 0.45)
    ctx.fillText('& SEED', w / 2, h * 0.6)
  })
  apron.position.set(0, -7, 13.7)
  baker.model.getObjectByName('Spine02')!.add(apron)
  baker.animate(0.01)
  root.add(baker.root)

  const shopperSpot = at(1.28, 2.16)
  const shopper = new Actor(assets, 'kyle', 0x6d8a74)
  shopper.place(city, shopperSpot, bearing(shopperSpot, at(0.82, 0.65)))
  shopper.animate(0.03)
  for (const actor of [baker, shopper]) {
    actor.model.traverse(mesh => { mesh.castShadow = false })
  }
  root.add(shopper.root)

  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, Math.max(0, time - last))
    last = time
    if (distance(point, ferrySourdough) > 22) return
    baker.pose(encounter.speaking ? 'talk' : 'idle')
    baker.animate(dt, undefined, point)
    shopper.animate(dt)
  }
}
