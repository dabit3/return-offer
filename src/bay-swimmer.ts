import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, randomSource, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = '6 AM Bay Swimmer Founder'
const goal = 'Aquatic Park · Hypothermic Product-Market Fit'
export const swimmerSite: Site = { name: title, x: 2446.8, z: -5271.4, range: 120, models: [] }
const audience = { x: 2448.5, z: -5268.3 }
const yaw = bearing(audience, swimmerSite)
const dialogue = [
  'Hypothermic Product-Market Fit. If they come back to the Bay at 6 AM, that’s retention.',
  'Our only KPI is time to first shiver. The orange buoy is our entire safety stack.',
  'We pitched a cold start. The investors asked for a warmer intro.',
]

export class BaySwimmer {
  readonly place: Place = {
    id: 'bay-swimmer', name: title, area: 'Aquatic Park · Maritime waterfront', type: 'place',
    keywords: 'Ghirardelli Square Dolphin Club open water cold swim cap buoy Hypothermic Product-Market Fit',
    ...audience, yaw, pitch: -.06,
  }
  private order = Shuffle.pitch(dialogue.length)
  speaking = false

  near(point: Point) {
    if (distance(point, audience) < 2.5) return { title, goal, prompt: 'Hear the swimmer’s pitch' }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    const text = dialogue[this.order.next()]
    return [spoken(title, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === title
  }
}

function dolphinSign() {
  const sign = new Scenery()
  for (const x of [-.97, .97]) {
    sign.box([x, .82, 0], [.14, 1.8, .14], 0x5b4837)
    for (const y of [1.23, 1.64]) sign.sphere([x, y, .132], [.022, .022, .011], 0x342b24)
  }
  sign.box([0, 1.43, .05], [2.36, .71, .14], 0x634636)
  const board = label(2.34, .7, 768, (ctx, w, h) => {
    const random = randomSource(1924)
    const colors = ['#745645', '#634936', '#6b4e3c']
    for (const [i, color] of colors.entries()) {
      ctx.fillStyle = color
      ctx.fillRect(0, i * h / 3, w, h / 3 - 2)
    }
    for (let i = 0; i < 280; i++) {
      ctx.fillStyle = i % 2 ? '#c2a48029' : '#29191335'
      ctx.fillRect(random() * w, random() * h, 9 + random() * 130, random() * 2.7)
    }
    ctx.strokeStyle = '#ac9370'
    ctx.lineWidth = 2
    ctx.strokeRect(19, 17, w - 38, h - 34)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f1dcad'
    ctx.font = 'bold 86px Georgia, serif'
    ctx.fillText('DOLPHIN CLUB', w / 2, h * .54, w - 85)
    ctx.font = 'bold 29px sans-serif'
    ctx.fillText('A Q U A T I C   P A R K   /   S A N   F R A N C I S C O', w / 2, h * .77, w - 98)
  })
  board.position.set(0, 1.43, .145)
  const reverse = board.clone()
  reverse.position.z = -.045
  reverse.rotation.y = Math.PI
  const assembly = sign.build()
  assembly.add(board, reverse)
  return assembly
}

export function buildBaySwimmer(root: T.Group, assets: Assets, city: City, encounter: BaySwimmer) {
  const swimmer = new Actor(assets, 'kyle', 0x233442, title)
  swimmer.place(city, swimmerSite, bearing(swimmerSite, audience))
  const head = swimmer.model.getObjectByName('Head')!
  const cap = new T.Mesh(new T.SphereGeometry(1, 20, 12, 0, 2 * Math.PI, 0, Math.PI * .55),
    new T.MeshStandardMaterial({ color: 0xff6234, roughness: .46 }))
  cap.scale.set(10.75, 10.6, 12.15)
  cap.position.set(-1.6, 18.6, .15)
  cap.rotation.x = .13
  head.add(cap)
  const goggles = new Scenery()
  for (const x of [-3.7, 3.7]) {
    goggles.sphere([x, 19.2, 11.07], [3.46, 1.83, 1.24], 0x122e40)
    goggles.sphere([x, 19.3, 12], [2.7, 1.24, .65], 0x7097a7)
  }
  goggles.box([0, 19.2, 11.4], [2.8, .58, .55], 0x2e3b41)
  head.add(goggles.build())
  const buoy = new Scenery()
  buoy.sphere([0, .31, 0], [.20, .316, .117], 0xff682f)
  for (const x of [-.10, .10]) buoy.box([x, .31, .102], [.036, .34, .021], 0xefb25b, 0, 0, -.12)
  buoy.tube([0, .02, 0], [.21, .037, .09], .016, 0x35474a)
  buoy.tube([.21, .037, .09], [.27, .033, .18], .016, 0x35474a)
  const float = buoy.build()
  const buoySpot = offset(swimmerSite, yaw, .07, -.63)
  float.position.set(buoySpot.x, city.ground(buoySpot), buoySpot.z)
  float.rotation.set(.08, -yaw, -.26)
  const sign = dolphinSign()
  const signSpot = offset(swimmerSite, yaw, 1.1, 1.45)
  sign.position.set(signSpot.x, city.ground(signSpot), signSpot.z)
  sign.rotation.y = -yaw
  root.add(swimmer.root, float, sign)

  swimmer.animate(.03)
  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(.08, Math.max(0, time - last))
    last = time
    if (distance(point, swimmerSite) > 24) return
    swimmer.pose(encounter.speaking ? 'talk' : 'idle')
    swimmer.animate(dt, undefined, point)
  }
}
