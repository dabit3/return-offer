import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { distance, offset, randomSource, type Point } from './math'
import { label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Playa Tech Art Car & Onewheel Founder'
const center = { x: 5067, z: -3886 }
const yaw = -1
const at = (x: number, z: number) => offset(center, yaw, -z, x)
const audience = at(0.12, 7.1)
const speaker = 'Onewheel Founder'
const exchanges = [
  ['Welcome to Decompression-as-a-Service. We turn your post-playa existential dread into a monthly subscription.',
    'The Onewheel is our runway. It’s got about eleven percent left.'],
  ['The free tier is just standing here with dust in your socks. We call that organic acquisition.',
    'Premium gives you a push notification whenever you’re being present.'],
  ['Our mutant vehicle runs on two batteries and a SAFE note. Only one of those things is street legal.',
    'We’d pivot, but have you tried turning a giant anglerfish around?'],
] as const

export const playaArtCar: Site = { name: title, ...center, range: 85, models: [] }

export class PlayaArtCar {
  readonly place: Place = {
    id: 'playa-art-car', name: title, type: 'place', area: 'Embarcadero',
    keywords: 'Ferry Building waterfront Burning Man mutant vehicle neon Decompression-as-a-Service',
    ...audience, yaw, pitch: -0.06,
  }
  private order = Shuffle.pitch(exchanges.length)
  speaking = false

  near(point: Point) {
    if (distance(point, audience) < 3.2) {
      return { title, goal: 'Embarcadero · A little dust on the waterfront', prompt: 'Hear the playa pitch' }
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

export function buildPlayaArtCar(root: T.Group, assets: Assets, city: City, collision: Collision, encounter: PlayaArtCar) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = -yaw
  root.add(stage)

  const body = new Scenery()
  const led = new Scenery()
  const chase = new Scenery()
  const rubber = '#201f26', steel = '#45475a', dust = '#bba082'
  const shell = '#562959', panel = '#843e73', pink = '#ff509d', cyan = '#41e9ef', amber = '#ffbb5a'
  const wheel = (x: number, y: number, z: number, radius: number, width: number) =>
    body.tube([x, y, z - width / 2], [x, y, z + width / 2], radius, rubber)

  const shade = contact(8.4, 3.8, 0.61)
  stage.add(shade)
  body.box([0, 0.68, 0], [6.7, 0.68, 2.5], steel)
  body.box([0, 1.13, 0], [6.95, 0.33, 2.73], panel)
  body.sphere([-0.12, 1.73, 0], [3.37, 1.02, 1.29], shell)

  for (const side of [-1, 1]) {
    const z = side * 1.24
    for (const x of [-2.4, 2.02]) {
      wheel(x, 0.53, z, 0.55, 0.47)
      const hub = z + side * 0.238
      body.tube([x, 0.53, hub], [x, 0.53, hub + side * 0.045], 0.31, dust)
      led.tube([x, 0.53, hub + side * 0.045], [x, 0.53, hub + side * 0.065], 0.15, cyan)
    }
    led.box([0, 0.77, side * 1.31], [6.66, 0.067, 0.035], cyan)
    led.box([0, 1.14, side * 1.372], [6.91, 0.045, 0.035], pink)
    for (let i = 0; i < 10; i++) {
      const x = -2.87 + i * 0.62
      const bulge = Math.sqrt(Math.max(0.08, 1 - ((x + 0.12) / 3.37) ** 2))
      const a: XYZ = [x + 0.27, 1.25, z * bulge * 1.03]
      const b: XYZ = [x, 1.73, z * bulge * 1.08]
      const c: XYZ = [x - 0.3, 1.73 + bulge * 0.81, z * bulge * 0.69]
      led.beam(a, b, 0.038, i % 2 ? cyan : pink)
      chase.beam(b, c, 0.047, i % 3 ? pink : amber)
    }
    for (const x of [-2.66, -1.86]) {
      body.box([x, 2.61, side * 0.38], [0.68, 1.07, 0.86], rubber, 0, 0, -0.09)
      for (const [y, r] of [[2.37, 0.24], [2.86, 0.15]]) {
        body.tube([x, y, side * 0.808], [x, y, side * 0.845], r, steel)
        led.tube([x, y, side * 0.844], [x, y, side * 0.856], r * 0.69, '#6a5deb')
        body.tube([x, y, side * 0.855], [x, y, side * 0.869], r * 0.52, rubber)
      }
    }
    for (let i = 0; i < 7; i++) {
      const x = 1.35 + i * 0.34
      const y = 1.39 - 0.035 * i
      body.beam([x, y, side * (1.16 - i * 0.075)], [x + 0.1, y - 0.26, side * (1.17 - i * 0.075)], 0.082, '#f8d5ae')
    }
    body.sphere([2.43, 2.05, side * 0.77], [0.38, 0.37, 0.27], steel)
    led.sphere([2.46, 2.08, side * 0.978], [0.26, 0.25, 0.1], amber)
    body.sphere([2.52, 2.09, side * 1.055], [0.08, 0.17, 0.025], rubber)
  }
  const spine: XYZ[] = [[0.64, 2.49, 0], [1.03, 3.64, 0], [1.95, 4.42, 0], [2.96, 4.37, 0], [3.63, 3.71, 0]]
  for (let i = 1; i < spine.length; i++) {
    const [ax, ay] = spine[i - 1]
    const [bx, by] = spine[i]
    body.tube(spine[i - 1], spine[i], 0.082, steel)
    chase.beam([ax, ay, 0.08], [bx, by, 0.08], 0.046, cyan)
  }
  chase.sphere([3.63, 3.69, 0], [0.27, 0.31, 0.27], amber)
  for (const side of [-1, 1]) {
    body.beam([-3.04, 1.58, 0], [-4.48, 2.27, side * 0.85], 0.17, panel, 0.28)
    led.beam([-3.06, 1.73, 0], [-4.48, 2.43, side * 0.85], 0.049, pink)
  }

  const sign = label(2.85, 0.68, 512, (ctx, w, h) => {
    ctx.fillStyle = '#22172b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = cyan
    ctx.font = '900 55px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('BASS ANGLER', w / 2, 64)
    ctx.fillStyle = '#ffd99e'
    ctx.font = '700 19px monospace'
    ctx.fillText('BLACK ROCK CITY  /  MUTANT VEHICLE', w / 2, 101)
  })
  sign.position.set(-0.66, 1.62, 1.35)
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(0.58)
  stage.add(sign)

  const board = at(-2.15, 3.42)
  const boardY = city.ground(board) - ground
  body.tube([-2.15, boardY + 0.17, 3.31], [-2.15, boardY + 0.17, 3.53], 0.17, rubber)
  for (const side of [-1, 1]) {
    body.box([-2.15 + side * 0.239, boardY + 0.174, 3.42], [0.3, 0.047, 0.255], dust)
    body.box([-2.15 + side * 0.24, boardY + 0.2, 3.42], [0.25, 0.01, 0.19], rubber)
  }
  led.box([-1.753, boardY + 0.17, 3.42], [0.018, 0.023, 0.19], cyan)
  const grit = randomSource(701)
  for (let i = 0; i < 26; i++) {
    const x = (grit() - 0.5) * 6.6
    const size = 0.023 + grit() * 0.11
    body.box([x, 0.87 + grit() * 0.2, 1.372], [size, size * 0.35, 0.012], dust)
  }
  const steady = new T.MeshBasicMaterial({ toneMapped: false })
  const pulsing = new T.MeshBasicMaterial({ toneMapped: false })
  stage.add(body.build(undefined, false), led.build(steady, false), chase.build(pulsing, false))
  collision.objects.add({ ...center, yaw: yaw + Math.PI / 2, radius: 1.48, halfLength: 3.37, height: 2.72 })

  const founder = new Actor(assets, 'toni', 0xc6a887, speaker)
  founder.place(city, at(-1.45, 3.02), yaw + Math.PI + 0.22)
  founder.animate(0.12)
  root.add(founder.root)

  let previous = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, Math.max(0, time - previous))
    previous = time
    pulsing.color.setHSL(0.84 + 0.12 * Math.sin(time * 1.3), 0.72, 0.53 + 0.25 * Math.sin(time * 5.9))
    if (distance(point, center) > 23) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}
