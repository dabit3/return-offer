import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, type Point } from './math'
import { freezeScenery, label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'McCovey Cove · IPO Splash Hit'
const speaker = 'Splash Hit Founder'
const overlook = { x: 5421.6, z: -1992 }
const board = { x: 5427, z: -1994.9 }
const cleat = { x: 5425.4, z: -1992.9 }
export const splashKayak = { x: 5430.1, z: -1987.2 }
export const mccoveyCove: Site = { name: title, ...overlook, range: 90, models: [] }

const dialogue = [
  'I’m waiting for an IPO Splash Hit. The glove’s for the ball. The vest is for the roadshow.',
  'Public markets are closed today, but I still made it to the water before the other VCs.',
  'If it hits the bay on the fly, it’s a splash hit. If it bounces off the wall, that’s a down round.',
]

export class McCoveyCove {
  readonly place: Place = {
    id: 'mccovey-cove', name: title, area: 'South Beach · Embarcadero', type: 'place',
    keywords: 'Oracle Park ballpark waterfront kayak kayaker Patagonia founder baseball glove splash hit',
    ...overlook, yaw: bearing(overlook, { x: 5428, z: -1990.5 }), pitch: -0.28,
  }
  private order = Shuffle.pitch(dialogue.length)
  speaking = false

  near(point: Point) {
    if (distance(point, overlook) < 3.3) {
      return { title, goal: 'South Beach · Waiting on a liquidity event', prompt: 'Talk to the kayaker' }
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

export function mccoveyObstacles(collision: Collision) {
  collision.objects.add({ ...board, yaw: bearing(board, overlook), radius: 1.38, halfLength: 0.13, height: 1.91 })
}

export function buildMcCoveyCove(root: T.Group, assets: Assets, city: City, encounter: McCoveyCove) {
  const water = city.waterLevel(splashKayak)
  const afloat = new T.Group()
  afloat.position.set(splashKayak.x, water, splashKayak.z)
  afloat.rotation.y = 1.4
  root.add(afloat)

  const kayak = new Scenery()
  const orange = '#ef5526', gold = '#ffab43', black = '#242829'
  kayak.sphere([0, 0.02, 0], [0.49, 0.27, 2.19], orange)
  kayak.sphere([0, 0.154, 0], [0.458, 0.18, 2.1], gold)
  kayak.sphere([0, 0.306, 0.12], [0.375, 0.054, 0.73], black)
  kayak.sphere([0, 0.34, 0.12], [0.31, 0.031, 0.626], '#101719')
  kayak.box([0, 0.398, -0.43], [0.48, 0.33, 0.12], black, 0, -0.12)
  for (const z of [-1.13, 1.1]) {
    kayak.beam([-0.26, 0.283, z], [0.26, 0.26, z + 0.44], 0.018, black)
    kayak.beam([0.26, 0.283, z], [-0.26, 0.26, z + 0.44], 0.018, black)
  }
  kayak.tube([0.4, 0.29, -1.1], [0.37, 0.3, 1.22], 0.019, '#d7d8d0')
  for (const side of [-1, 1]) {
    kayak.sphere([0.385, 0.303, side * 1.13], [0.075, 0.033, 0.275], black)
  }
  afloat.add(kayak.buildMerged())

  const founder = new Actor(assets, 'toni', 0xb1b9be, speaker)
  founder.yaw = bearing(splashKayak, overlook) + afloat.rotation.y
  founder.root.position.set(0, 0.27, 0)
  founder.shadow.visible = false
  founder.model.traverse(node => { node.castShadow = false })
  founder.sit(assets)
  founder.animate(0.001)
  afloat.add(founder.root)

  const vest = new Scenery()
  const nylon = '#203c5a'
  for (const side of [-1, 1]) {
    for (const y of [-12, -6.5, -1, 4.5, 10]) {
      vest.sphere([side * 8.4, y, 9], [10, 3.4, 11], nylon)
    }
    vest.sphere([side * 9.6, 13, 8], [7.1, 4.2, 10.9], nylon)
  }
  vest.box([0, 0, 20], [1, 28, 0.6], '#162133')
  const patch = label(6.4, 2.6, 192, (ctx, w, h) => {
    ctx.fillStyle = '#1a2636'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ef815c'
    ctx.fillRect(w * 0.05, h * 0.1, w * 0.9, h * 0.24)
    ctx.fillStyle = '#fff6df'
    ctx.font = 'bold 27px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('patagonia', w / 2, h * 0.8)
  })
  patch.position.set(9, 6, 20.2)
  const chest = founder.model.getObjectByName('Spine02')!
  chest.add(vest.buildMerged(), patch)

  const mitt = new Scenery()
  mitt.sphere([0, 5, 1.5], [9, 7.2, 4.3], '#824b2a')
  mitt.sphere([-1.2, 10.5, 3], [5.8, 7, 1.5], '#5a331f')
  for (let i = 0; i < 4; i++) {
    const x = -7.5 + i * 4
    mitt.sphere([x, 12.7 + Math.sin(i) * 1.5, 1.6], [2.7, 6.3, 3.7], '#b47740')
    mitt.beam([x, 10.2, 4.1], [x, 15.3, 4.5], 0.45, '#f1bb75')
  }
  mitt.sphere([7.5, 6.8, 2.5], [4.8, 5.5, 3.8], '#b47740')
  founder.model.getObjectByName('LeftHand')!.add(mitt.buildMerged())

  const sign = new T.Group()
  const signYaw = bearing(board, overlook)
  sign.position.set(board.x, city.ground(board), board.z)
  sign.rotation.y = Math.PI - signYaw
  const frame = new Scenery()
  for (const side of [-1, 1]) frame.box([side * 0.96, 0.68, 0], [0.115, 1.44, 0.11], '#313233')
  frame.box([0, 1.29, 0], [2.88, 1.27, 0.11], '#26282a')
  const scoreboard = label(2.78, 1.17, 768, (ctx, w, h) => {
    ctx.fillStyle = '#191e21'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f78c42'
    ctx.fillRect(0, 0, w, h * 0.14)
    ctx.fillStyle = '#222021'
    ctx.textAlign = 'center'
    ctx.font = 'bold 30px monospace'
    ctx.fillText('McCOVEY COVE  /  SPLASH COUNTER', w / 2, h * 0.101)
    ctx.fillStyle = '#ffe4b6'
    ctx.font = '900 84px sans-serif'
    ctx.fillText('IPO SPLASH HIT', w / 2, h * 0.46, w * 0.92)
    ctx.fillStyle = '#f9b95c'
    ctx.font = 'bold 45px monospace'
    ctx.fillText('IPOs 00    PIVOTS 09', w / 2, h * 0.72)
    ctx.font = 'bold 25px monospace'
    ctx.fillText('BOTTOM OF THE FUNDING ROUND', w / 2, h * 0.91)
  })
  scoreboard.position.set(0, 1.29, 0.057)
  sign.add(frame.buildMerged(), scoreboard)
  root.add(sign)
  freezeScenery(sign)

  const bollard = new Scenery()
  const cleatY = city.ground(cleat)
  bollard.cylinder([cleat.x, cleatY + 0.1, cleat.z], 0.085, 0.2, '#333634')
  bollard.box([cleat.x, cleatY + 0.2, cleat.z], [0.34, 0.075, 0.13], '#494842')
  const rope = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 1, 6), new T.MeshStandardMaterial({ color: '#dfc697' }))
  const mooring = bollard.buildMerged()
  root.add(mooring, rope)
  freezeScenery(mooring)
  const tether = new T.Vector3(cleat.x, cleatY + 0.21, cleat.z)
  const bow = new T.Vector3(), line = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  let last = 0
  return (time: number, point: Point) => {
    afloat.position.y = water + Math.sin(time * 1.64) * 0.071
    afloat.rotation.z = Math.sin(time * 1.3) * 0.042
    afloat.localToWorld(bow.set(0, 0.18, -2.01))
    line.subVectors(bow, tether)
    rope.position.copy(tether).lerp(bow, 0.5)
    rope.scale.y = line.length()
    rope.quaternion.setFromUnitVectors(up, line.normalize())
    const range = distance(point, overlook)
    if (range > 24) {
      last = time
      return
    }
    const elapsed = time - last
    if (!encounter.speaking && range > 7 && elapsed < 1 / 24) return
    const dt = Math.min(0.08, Math.max(0, elapsed))
    last = time
    founder.animate(dt * (encounter.speaking ? 1.7 : 1), undefined, point)
  }
}
