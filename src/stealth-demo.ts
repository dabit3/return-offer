import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { parkPoint, parkYaw } from './south-park'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Stealth AI Demo Day'
const yaw = parkYaw + Math.PI / 2
const center = parkPoint(-62.5, 4.8)
const at = (x: number, z: number) => offset(center, yaw, -z, x)
const audience = at(0, 5.2)
const approach = { title, goal: 'SoMa · South Park outdoor stage', prompt: 'Roast the pitch' }

export const stealthDemo: Site = { name: title, ...center, range: 80, models: [] }

const pitches = [
  {
    topic: 'TRACTION', metric: '0 DAU / $80M', caption: 'We’ll have revenue once we have a user.',
    pitch: 'We’re worth eighty million, and we don’t have a single user. That’s why nobody’s ever churned.',
    investor: 'Maya · Seed VC', roast: 'So the retention chart is flat because the denominator is zero. That’s one way to avoid a down round.',
  },
  {
    topic: 'UNIT ECONOMICS', metric: '98% GPU BURN', caption: 'Adjusted for the cost of running the model.',
    pitch: 'Margins are ninety-eight percent if you exclude inference. We call that GPU-adjusted EBITDA.',
    investor: 'David · Growth VC', roast: 'The API resells a FAQ at a loss. Have you tried turning the FAQ back on?',
  },
  {
    topic: 'DEFENSIBILITY', metric: '4 PROMPTS DEEP', caption: 'Our moat is mostly indentation.',
    pitch: 'We have four nested system prompts. The fourth prompt tells the others they’re proprietary.',
    investor: 'Leah · Partner', roast: 'I’d ask for a demo, but you’ve apparently wrapped the NDA around the product too.',
  },
  {
    topic: 'RECURRING REVENUE', metric: '$3.65M ARR', caption: '1 customer  ×  $10,000 today  ×  365 days',
    pitch: 'We signed one customer for $10,000 today. Times 365, that’s $3.65M ARR.',
    investor: 'David · Growth VC', roast: 'I called her. She’s a little surprised about tomorrow.',
  },
] as const

export class StealthDemo {
  readonly place: Place = {
    id: 'stealth-demo', name: title, type: 'place', area: 'SoMa',
    keywords: 'SoMa SOMA South Park Stealth AI Demo Day startup pitch VC Patagonia roast ARR recurring revenue',
    ...audience, yaw, pitch: 0.09,
  }
  private order?: Shuffle
  private selected?: number
  private dialogue: Line[] = []

  near(point: Point) {
    if (distance(point, audience) < 3.15) return approach
  }

  slide(time: number) {
    return this.selected ?? Math.floor(time / 5) % pitches.length
  }

  interact(point: Point, time: number): Line[] {
    if (!this.near(point)) return []
    this.order ??= Shuffle.pitch(pitches.length, this.slide(time))
    this.selected = this.order.next()
    const pitch = pitches[this.selected]
    this.dialogue = [
      spoken('Stealth Founder', pitch.pitch),
      spoken(pitch.investor, pitch.roast),
    ]
    return this.dialogue
  }

  update(point: Point, line?: Line) {
    if (this.selected !== undefined && !this.near(point) && !this.dialogue.some(cue => cue.audio === line?.audio)) {
      this.selected = undefined
    }
  }
}

export function buildStealthDemo(root: T.Group, assets: Assets, city: City, collision: Collision, demo: StealthDemo, vest: (actor: Actor, color: string, trim: string) => void) {
  const stage = new T.Group()
  const y = Math.max(...[-3.5, 3.5].flatMap(x => [-2, 1.95].map(z => city.ground(at(x, z))))) + 0.39
  stage.position.set(center.x, y, center.z)
  stage.rotation.y = -yaw
  const details = new Scenery()
  const navy = '#101b29', teal = '#4cf5c1', aluminum = '#535c6c'
  details.box([0, -0.47, 0], [7.4, 0.93, 4.05], navy)
  details.box([0, -0.025, 0], [7.46, 0.05, 4.12], '#394656')
  details.box([0, -0.1, 2.056], [7.4, 0.045, 0.03], teal)
  details.box([0, -0.32, 2.18], [1.32, 0.26, 0.4], aluminum)
  collision.objects.add({ ...center, yaw, radius: 3.7, halfLength: 2.06, height: y - city.ground(center) })

  const screenWidth = 6.18, screenHeight = 2.78, screenY = 3.0
  details.box([0, screenY, -1.52], [screenWidth + 0.18, screenHeight + 0.18, 0.16], navy)
  details.beam([-3.53, 4.56, -1.52], [3.53, 4.56, -1.52], 0.14, aluminum)
  for (const x of [-3.48, 3.48]) {
    for (const dx of [-0.12, 0.12])
      details.tube([x + dx, 0, -1.52], [x + dx, 4.56, -1.52], 0.026, aluminum)
    for (let i = 0; i < 13; i++) {
      const side = i % 2 ? 1 : -1
      details.tube([x + side * 0.12, i * 0.35, -1.52], [x - side * 0.12, (i + 1) * 0.35, -1.52], 0.016, aluminum)
    }
    details.box([x, 0.49, -0.76], [0.44, 0.98, 0.39], '#17212a')
    for (const [height, size] of [[0.31, 0.15], [0.67, 0.12]])
      details.sphere([x, height, -0.563], [size, size, 0.015], '#080c10')
    details.box([x, 0.03, -1.52], [0.48, 0.06, 0.48], aluminum)
  }

  const slides = pitches.map((pitch, i) => {
    const screen = label(screenWidth, screenHeight, 1024, (ctx, w, h) => {
      ctx.fillStyle = '#142435'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = teal
      ctx.fillRect(0, 0, w, 8)
      ctx.font = '700 31px sans-serif'
      ctx.fillText('STEALTH AI DEMO DAY', 47, 61)
      ctx.textAlign = 'right'
      ctx.fillText('SOMA / DECK 0' + (i + 1), w - 49, 61)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#b0c8dc'
      ctx.font = '700 32px monospace'
      ctx.fillText(pitch.topic, 49, 155)
      ctx.fillStyle = '#f2fff7'
      ctx.font = '900 112px sans-serif'
      ctx.fillText(pitch.metric, 44, 278, w - 88)
      ctx.fillStyle = '#b0c8dc'
      ctx.font = '600 32px sans-serif'
      ctx.fillText(pitch.caption, 49, 349, w - 98)
      for (let j = 0; j < pitches.length; j++) {
        ctx.fillStyle = j === i ? teal : '#416073'
        ctx.fillRect(49 + j * 55, h - 49, 37, 7)
      }
    })
    screen.position.set(0, screenY, -1.432)
    screen.material.emissiveMap = screen.material.map
    screen.material.emissive.setScalar(0.68)
    screen.visible = i === 0
    stage.add(screen)
    return screen
  })

  details.box([0.65, 0.42, 0.42], [4.45, 0.84, 0.68], '#253649')
  details.box([0.65, 0.86, 0.42], [4.54, 0.07, 0.74], '#627387')
  const deskBanner = label(4.27, 0.56, 768, (ctx, w, h) => {
    ctx.fillStyle = navy
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = teal
    ctx.font = '700 36px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('VC PANEL  /  PARTNER TRACK', w / 2, h * 0.65)
  })
  deskBanner.position.set(0.65, 0.43, 0.767)
  stage.add(deskBanner)
  const founder = new Actor(assets, 'juno', undefined, 'Stealth Founder')
  const panel: Actor[] = []
  founder.place(city, at(-2.63, 1.01), yaw + Math.PI)
  founder.position.y = y
  founder.pose('talk', 0)
  founder.animate(0.1)
  root.add(founder.root)
  for (const [i, [name, color, trim]] of ([
    ['carmen', '#242c3b', '#ae7add'],
    ['gabe', '#43404c', '#5facff'],
    ['asha', '#314b4d', '#ffad5c'],
  ] as const).entries()) {
    const x = -0.74 + i * 1.38
    const actor = new Actor(assets, name, undefined, pitches[i].investor)
    panel.push(actor)
    actor.place(city, at(x, -0.22), yaw + Math.PI)
    actor.position.y = y
    actor.sit(assets, 0.45 + i * 0.93)
    actor.animate(0.08)
    vest(actor, color, trim)
    root.add(actor.root)
    details.box([x, 0.44, -0.22], [0.45, 0.04, 0.44], navy)
    details.box([x, 0.69, -0.44], [0.43, 0.46, 0.05], navy)
    details.cylinder([x, 0.905, 0.53], 0.072, 0.03, navy)
    details.tube([x, 0.91, 0.53], [x, 1.105, 0.38], 0.013, navy)
    details.sphere([x, 1.105, 0.38], [0.038, 0.032, 0.049], navy)
    details.cylinder([x + 0.28, 0.982, 0.27], 0.052, 0.16, '#ddddc8')
  }
  stage.add(details.build())
  root.add(stage)
  let last = 0, visible = 0
  return (time: number, point: Point) => {
    const next = demo.slide(time)
    if (next !== visible) {
      slides[visible].visible = false
      slides[next].visible = true
      visible = next
    }
    const dt = Math.min(0.08, Math.max(0, time - last))
    last = time
    if (distance(point, center) < 22) {
      founder.animate(dt)
      for (const investor of panel) investor.animate(dt)
    }
  }
}
