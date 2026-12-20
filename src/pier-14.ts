import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { gripBar } from './reach'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const yaw = 1.24
const origin = { x: 5168.62, z: -3668.27 }
const length = 77
const halfWidth = 3.45
const entryLength = 1
const entryHeight = (along: number) => Math.min(0, .16 * (along / entryLength - 1))
const railHeight = 1.16
const at = (along: number, across = 0) => offset(origin, yaw, along, across)
const founderSpot = at(length - 3.1, 2.93)
const signSpot = at(length - 4.9, 2.41)
const approach = at(length - 6, .44)
const speaker = 'Post-Pivot Web3-to-AI Founder'
const pitch = 'Decentralized AGI on the Bay Lights'
const dialogue = [
  'We pivoted from Web3 to AI. Same deck, but we replaced every use of “trustless” with “agentic.”',
  'Each Bay Lights LED is an independent inference node. When one blinks off, that’s our compute budget resetting.',
  'We don’t have product-market fit, but we do have a bridge. Our investors said to focus on infrastructure.',
]

export const pier14Site: Site = { name: 'Pier 14', ...at(length / 2), range: 225, models: [] }

export class Pier14Founder {
  readonly place: Place = {
    id: 'pier-14', name: pier14Site.name, area: 'Embarcadero · Pier 14', type: 'place',
    keywords: 'Bay Bridge Bay Lights waterfront post-pivot web3 AI founder decentralized AGI',
    ...approach, yaw: bearing(approach, founderSpot), pitch: -.035,
  }
  elevation?: number
  speaking = false
  private order = Shuffle.pitch(dialogue.length)

  near(point: Point & { y: number }) {
    if (this.elevation !== undefined && Math.abs(point.y - this.elevation) < 1 && distance(point, approach) < 2.7) {
      return { title: speaker, goal: 'Pier 14 · ' + pitch, prompt: 'Hear the Bay Lights pitch' }
    }
  }

  interact(point: Point & { y: number }): Line[] {
    if (!this.near(point)) return []
    const text = dialogue[this.order.next()]
    return [spoken(speaker, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

export function pier14Walk(city: City, collision: Collision, encounter: Pier14Founder) {
  const elevation = city.ground(origin) + .04
  encounter.elevation = elevation
  const corners = [at(0, -halfWidth), at(0, halfWidth), at(length, -halfWidth), at(length, halfWidth)]
  city.addSurface(Math.min(...corners.map(p => p.x)), Math.min(...corners.map(p => p.z)),
    Math.max(...corners.map(p => p.x)), Math.max(...corners.map(p => p.z)), {
      height(x, z, terrain) {
        const dx = x - origin.x, dz = z - origin.z
        const along = dx * Math.sin(yaw) - dz * Math.cos(yaw)
        const across = dx * Math.cos(yaw) + dz * Math.sin(yaw)
        return along >= 0 && along <= length && Math.abs(across) <= halfWidth
          ? Math.max(0, elevation + entryHeight(along) - terrain) : 0
      },
    })
  for (const side of [-1, 1]) {
    collision.objects.add({ ...at(length / 2, side * halfWidth), yaw, radius: .1, halfLength: length / 2, height: railHeight })
  }
  collision.objects.add({ ...at(length), yaw: yaw + Math.PI / 2, radius: .1, halfLength: halfWidth, height: railHeight })
  collision.objects.add({ ...founderSpot, yaw, radius: .27, halfLength: .25, height: 1.7 })
  collision.objects.add({ ...signSpot, yaw, radius: .58, halfLength: .34, height: 1.27 })
}

function pierSign() {
  const frame = new Scenery()
  for (const side of [-.59, .59]) {
    frame.beam([side, .01, .26], [side, 1.27, -.1], .07, '#434b52')
    frame.beam([side, .01, -.36], [side, 1.27, -.1], .07, '#434b52')
  }
  frame.box([0, .79, 0], [1.31, .88, .08], '#243742')
  const face = label(1.3, .87, 640, (ctx, w, h) => {
    ctx.fillStyle = '#102a39'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#92dfd6'
    ctx.lineWidth = 4
    ctx.strokeRect(16, 16, w - 32, h - 32)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#92dfd6'
    ctx.font = 'bold 28px monospace'
    ctx.fillText('PIER 14  /  LIVE DEMO', w / 2, h * .20)
    ctx.fillStyle = '#fff1cf'
    ctx.font = 'bold 54px sans-serif'
    ctx.fillText('Decentralized AGI', w / 2, h * .43, w * .89)
    ctx.fillText('on the Bay Lights', w / 2, h * .58, w * .89)
    ctx.fillStyle = '#92dfd6'
    ctx.font = 'bold 23px monospace'
    ctx.fillText('PITCH DECK →  ACTUAL DECK', w / 2, h * .82)
  })
  face.position.set(0, .79, .042)
  const sign = frame.build()
  sign.add(face)
  return sign
}

export function buildPier14(root: T.Group, assets: Assets, city: City, encounter: Pier14Founder) {
  const elevation = encounter.elevation!
  const stage = new T.Group()
  stage.position.set(origin.x, elevation, origin.z)
  stage.rotation.y = -yaw
  const structure = new Scenery()
  const rail = '#475c68'
  const paving = '#a8a19a'
  const ramp = new T.BoxGeometry(2 * halfWidth, .48, entryLength)
  const vertices = ramp.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, vertices.getY(i) + entryHeight(entryLength / 2 - vertices.getZ(i)))
  }
  ramp.computeVertexNormals()
  structure.solid(ramp, [0, -.24, -entryLength / 2], [1, 1, 1], paving)
  structure.box([0, -.24, -(length + entryLength) / 2], [2 * halfWidth, .48, length - entryLength], paving)
  for (let along = 0; along <= length; along += 3.5) {
    if (along > 0 && along < length) {
      structure.box([0, -.002, -along], [2 * halfWidth, .015, .035], '#777572')
    }
    for (const side of [-1, 1]) {
      structure.box([side * halfWidth, .58, -along], [.085, railHeight, .085], rail)
      if (along > 10 && along % 7 === 0) structure.box([side * 2.5, -4.35, -along], [.6, 8.3, .6], '#827e76')
    }
  }
  for (const height of [.14, .37, .61, .85, railHeight]) {
    const width = height === railHeight ? .09 : .032
    for (const side of [-1, 1]) {
      structure.beam([side * halfWidth, height, 0], [side * halfWidth, height, -length], width, rail)
    }
    structure.beam([-halfWidth, height, -length], [halfWidth, height, -length], width, rail)
  }
  structure.box([0, .58, -length], [.085, railHeight, .085], rail)
  stage.add(structure.build(undefined, false))
  root.add(stage)

  const founder = new Actor(assets, 'toni', 0x3b7475, speaker)
  founder.place(city, founderSpot, bearing(founderSpot, approach))
  founder.model.rotation.z = -.09
  const railGrip = new T.Object3D()
  railGrip.position.set(halfWidth - .02, railHeight, -(length - 3.23))
  railGrip.rotation.y = Math.PI / 2
  stage.add(railGrip)
  const grip = gripBar(founder.model, 'Left', new T.Vector3())
  founder.leftGrip = () => grip(railGrip)
  const sign = pierSign()
  sign.position.set(signSpot.x, elevation, signSpot.z)
  sign.rotation.y = Math.PI - bearing(signSpot, approach)
  root.add(founder.root, sign)
  founder.animate(.02, undefined, approach)
  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(.08, Math.max(0, time - last))
    last = time
    if (distance(point, founderSpot) > 28) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}
