import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Biohacker Cold Plunge'
const overlook = { x: 255.8, z: -4782 }
const yaw = bearing(overlook, { x: 141, z: -4767 })
const center = offset(overlook, yaw, 3.6, 1)
const at = (x: number, z: number) => offset(center, yaw, -z, x)
const audience = at(0, 2.75)
const approach = { title, goal: 'Palace of Fine Arts · Longevity Protocol', prompt: 'Join longevity protocol' }

export const palaceLongevity: Site = { name: title, ...center, range: 90, models: [] }

const protocols = [
  {
    name: '01 / THERMAL SHOCK', metrics: ['BIOLOGICAL AGE: 19.4 YRS', 'COLD PLUNGE: 39°F'],
    pitch: 'My biological age is nineteen point four. My knees are forty-six, but they’re vesting on a separate schedule.',
    reply: 'That’s the tub thermometer, not your cap table. Please stop asking the ice for a second opinion.',
  },
  {
    name: '02 / PHOTON ROUND', metrics: ['HRV: 142 ms', 'VO2 MAX: 68'],
    pitch: 'Six-sixty red, eight-fifty near infrared. The first wavelength is free. Then we upsell your mitochondria.',
    reply: 'You’ve reinvented standing in the sun, but with a recurring charge and a founder vest.',
  },
  {
    name: '03 / DOPAMINE FAST', metrics: ['DOPAMINE: FASTING', 'SLEEP SCORE: 100/100'],
    pitch: 'I quit dopamine entirely. Then I got a perfect sleep score, posted it to LinkedIn, and relapsed.',
    reply: 'The Palace has been here since 1915. It has never once checked its sleep score.',
  },
] as const

export class PalaceLongevity {
  readonly place: Place = {
    id: 'palace-longevity', name: title, type: 'place', area: 'Marina',
    keywords: 'Palace of Fine Arts biohacker longevity cold plunge red light lagoon',
    ...audience, yaw, pitch: -0.04,
  }
  private order = Shuffle.pitch(protocols.length)
  private selected?: number
  private dialogue: Line[] = []

  near(point: Point) {
    if (distance(point, audience) < 3) return approach
  }

  slide(time: number) {
    return this.selected ?? Math.floor(time / 5) % protocols.length
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    this.selected = this.order.next()
    const protocol = protocols[this.selected]
    this.dialogue = [
      spoken('Longevity Founder', protocol.pitch),
      spoken('Protocol Coach', protocol.reply),
    ]
    return this.dialogue
  }

  update(point: Point, line?: Line) {
    if (!this.near(point) && !(line && this.dialogue.includes(line))) this.selected = undefined
  }
}

export function buildPalaceLongevity(root: T.Group, assets: Assets, city: City, collision: Collision, protocol: PalaceLongevity) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = -yaw
  root.add(stage)
  const details = new Scenery()
  const sandstone = '#d4ad81', coping = '#edd0a2', bronze = '#524034'
  const slate = '#263039', cedar = '#825139', ice = '#bcf4ff', mint = '#a4ffe5'
  const railZ = -2.6
  const railY = city.ground(at(0, railZ)) - ground
  for (const x of [-3.8, -1.9, 0, 1.9, 3.8]) {
    details.box([x, railY + 0.39, railZ], [0.31, 0.94, 0.37], sandstone)
    details.box([x, railY + 0.9, railZ], [0.41, 0.13, 0.46], coping)
    if (x === 0) continue
    for (const side of [-0.29, 0.29]) {
      const baluster = x - Math.sign(x) * 0.95 + side
      details.cylinder([baluster, railY + 0.45, railZ], 0.07, 0.61, sandstone)
      details.sphere([baluster, railY + 0.43, railZ], [0.105, 0.2, 0.105], coping)
    }
  }
  details.box([0, railY + 0.05, railZ], [7.8, 0.38, 0.36], sandstone)
  details.box([0, railY + 0.81, railZ], [7.8, 0.12, 0.3], coping)
  for (const x of [-3.8, 3.8]) {
    details.cylinder([x, railY + 1.04, railZ], 0.17, 0.17, sandstone)
    details.sphere([x, railY + 1.25, railZ], [0.3, 0.26, 0.3], sandstone)
    details.cylinder([x, railY + 1.44, railZ], 0.26, 0.09, coping)
    for (const side of [-1, 1]) {
      details.sphere([x + side * 0.29, railY + 1.31, railZ], [0.09, 0.12, 0.1], coping)
      details.sphere([x + side * 0.1, railY + 1.53, railZ], [0.18, 0.17, 0.18], '#64805a')
    }
  }
  const lights = new Scenery()
  for (const x of [-1.9, 1.9]) {
    details.cylinder([x, railY + 1.06, railZ], 0.11, 0.2, bronze)
    details.box([x, railY + 1.18, railZ], [0.25, 0.07, 0.25], bronze)
    details.box([x, railY + 1.45, railZ], [0.28, 0.09, 0.28], bronze)
    details.sphere([x, railY + 1.52, railZ], [0.055, 0.07, 0.055], bronze)
    for (const dx of [-0.094, 0.094]) for (const dz of [-0.094, 0.094])
      details.box([x + dx, railY + 1.31, railZ + dz], [0.025, 0.28, 0.025], bronze)
    lights.box([x, railY + 1.31, railZ], [0.178, 0.2, 0.178], '#ffc282')
  }

  const tubX = -1.62, tubZ = 0.26
  details.box([tubX, 0.12, tubZ], [2.46, 0.24, 1.39], slate)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) details.box([tubX + (i - 7.5) * 0.15, 0.47, tubZ + side * 0.65], [0.144, 0.68, 0.12], i % 3 ? cedar : '#996044')
    details.box([tubX + side * 1.18, 0.47, tubZ], [0.13, 0.69, 1.23], cedar)
    details.box([tubX, 0.82, tubZ + side * 0.65], [2.52, 0.12, 0.18], slate)
    details.box([tubX + side * 1.18, 0.82, tubZ], [0.16, 0.12, 1.17], slate)
  }
  details.box([tubX, 0.729, tubZ], [2.23, 0.04, 1.17], '#6babc6')
  const floes = new Scenery()
  for (let i = 0; i < 9; i++) {
    const x = tubX + (i % 5 - 2) * 0.37 + Math.sin(i * 3) * 0.1
    const z = tubZ + (i < 5 ? -0.25 : 0.21) + Math.cos(i * 4) * 0.07
    floes.box([x, 0.775, z], [0.135, 0.095, 0.132], ice, i * 1.4, i * 0.17)
    lights.box([x, 0.759, z + 0.13], [0.22, 0.009, 0.014], '#a8e8ff', 0.14)
  }
  const floatingIce = floes.build(undefined, false)
  stage.add(floatingIce)

  const panelX = 2.72
  details.box([panelX, 0.06, 0.18], [1.03, 0.12, 0.72], slate)
  details.box([panelX, 0.48, 0.18], [0.15, 0.82, 0.15], '#171b20')
  details.box([panelX, 1.38, 0.2], [0.84, 1.22, 0.15], '#171b20')
  details.box([panelX, 1.38, 0.28], [0.71, 1.04, 0.022], '#3b1623')
  for (let x = 0; x < 8; x++) for (let y = 0; y < 12; y++) {
    lights.box([panelX + (x - 3.5) * 0.081, 1.35 + (y - 5.5) * 0.075, 0.302],
      [0.039, 0.039, 0.012], (x + y) % 3 ? '#ff214d' : '#ff786e')
  }
  const tag = (x: number, y: number, z: number, width: number, text: string, color: string) => {
    const sign = label(width, 0.175, 384, (ctx, w, h) => {
      ctx.fillStyle = '#18222c'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = color
      ctx.font = '700 37px monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h / 2, w - 18)
    })
    sign.position.set(x, y, z)
    stage.add(sign)
  }
  tag(tubX, 0.69, tubZ + 0.726, 1.56, '39°F / 3.8°C', ice)
  tag(panelX, 1.91, 0.311, 0.79, '660nm / 850nm NIR', '#ff8988')

  for (const x of [-1.28, 1.28]) {
    const y = city.ground(at(x, -1.4)) - ground
    details.box([x, y + 0.065, -1.4], [0.52, 0.13, 0.47], slate)
    details.box([x, 1.16 + y / 2, -1.4], [0.13, 2.2 - y, 0.14], slate)
  }
  details.box([0, 1.96, -1.4], [3.26, 1.62, 0.17], slate)
  const slides = protocols.map(({ name, metrics }, i) => {
    const board = label(3.12, 1.48, 768, (ctx, w, h) => {
      ctx.fillStyle = '#10212a'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = mint
      ctx.fillRect(0, 0, w, 7)
      ctx.font = '700 35px sans-serif'
      ctx.fillText('LONGEVITY PROTOCOL', 31, 56)
      ctx.font = '600 21px monospace'
      ctx.fillStyle = '#9bb8c1'
      ctx.fillText('PALACE OF FINE ARTS  /  LIVE BIOMETRICS', 32, 96)
      ctx.fillText(name, 32, 147)
      ctx.fillStyle = mint
      ctx.font = '700 46px monospace'
      metrics.forEach((metric, j) => ctx.fillText(metric, 31, 218 + j * 61, w - 62))
      ctx.font = '600 22px monospace'
      ctx.fillText('NOT AUDITED BY ANYONE', 32, h - 23)
    })
    board.position.set(0, 1.96, -1.309)
    board.visible = i === 0
    stage.add(board)
    return board
  })

  const foam = label(2.18, 1.11, 256, (ctx, w, h) => {
    for (let i = 0; i < 5; i++) {
      const x = w * (0.18 + i * 0.15), y = h * (0.42 + 0.22 * Math.sin(i * 2))
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, 25)
      gradient.addColorStop(0, '#e2faffc0')
      gradient.addColorStop(1, '#e2faff00')
      ctx.fillStyle = gradient
      ctx.fillRect(x - 25, y - 25, 50, 50)
    }
  })
  foam.rotation.x = -Math.PI / 2
  foam.material.transparent = true
  foam.material.alphaTest = 0
  foam.material.depthWrite = false
  foam.position.set(tubX, 0.77, tubZ)
  stage.add(foam, details.build(undefined, false), lights.build(new T.MeshBasicMaterial(), false))

  for (const [x, z, radius, halfLength] of [
    [tubX, tubZ, 1.25, 0.73], [panelX, 0.2, 0.49, 0.33], [0, -1.4, 1.62, 0.23], [0, railZ, 3.9, 0.24],
  ]) collision.objects.add({ ...at(x, z), yaw, radius, halfLength, height: 0.87 })
  const cast = [['juno', 0.12, 0.63], ['carmen', 1.39, -0.39]] as const
  const actors = cast.map(([name, x, z], i) => {
    const actor = new Actor(assets, name, undefined, i ? 'Protocol Coach' : 'Longevity Founder')
    actor.place(city, at(x, z), yaw + Math.PI + (i ? 0.26 : -0.14))
    actor.pose(i ? 'phone' : 'idle', 0)
    actor.animate(0.12)
    root.add(actor.root)
    return actor
  })
  let previousTime = 0, visible = 0
  return (time: number, point: Point) => {
    const next = protocol.slide(time)
    if (next !== visible) {
      slides[visible].visible = false
      slides[next].visible = true
      visible = next
    }
    const dt = Math.min(0.08, Math.max(0, time - previousTime))
    previousTime = time
    if (distance(point, center) > 22) return
    for (const actor of actors) actor.animate(dt)
    floatingIce.position.y = Math.sin(time * 2.1) * 0.016
    foam.position.x = tubX + Math.sin(time * 1.3) * 0.056
    foam.material.opacity = 0.65 + Math.sin(time * 1.9) * 0.25
  }
}
