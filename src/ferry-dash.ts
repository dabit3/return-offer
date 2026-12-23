import { recordKeys } from './player-history'
import * as T from 'three'
import type { Objective } from './assignment'
import type { City } from './city'
import type { Site } from './landmarks'
import { distance, type Point } from './math'
import { label } from './scenery'
import { hustlePay } from './wallet'

export const ferryDashId = 'ferry-dash'
export const ferryDashTitle = 'Embarcadero Ferry Dash'
export const ferryDashStart = { x: 5172.83, z: -3645.98, yaw: -.758 }
export const ferryDashGates = [
  { x: 5137.10, z: -3683.76, yaw: -.758 },
  { x: 5090.10, z: -3735.63, yaw: -.735 },
  { x: 5045.61, z: -3786.43, yaw: -.704 },
  { x: 4989.96, z: -3853.27, yaw: -.638 },
  { x: 4933.40, z: -3929.59, yaw: -.638 },
  { x: 4875.76, z: -4007.61, yaw: -.628 },
  { x: 4781.58, z: -4136.85, yaw: -.63 },
] as const
export const ferryDashSite: Site = { name: ferryDashTitle, x: 4977, z: -3891, range: 425, models: [] }

export const ferryDashLimit = 28
const cleanBonus = 2
const halfGate = 7.4
const startRadius = 15
const saveKey = recordKeys.ferryDash
const rivals = [18, 21, 24]
const passenger = [
  'Bay Lights. Finally, some infrastructure with visible unit economics.',
  'A streetcar with fixed routes? Investors love a predictable exit.',
  'Great, we made the waterfront. Put “coastal moat” in the deck.',
  'That’s the Ferry Building. A fund in there passed on us. Go faster.',
  'We’re past the Ferry Building and ahead of the fog. Put that in the investor update.',
  'One more arch. I told my LPs the sea lions were leading the round.',
]

function loadBest() {
  try {
    const best = Number(localStorage.getItem(saveKey))
    if (best > 0 && best < ferryDashLimit) return best
  } catch {
    // Session records still work with storage disabled.
  }
}

export class FerryDash {
  seconds?: number
  checkpoint = 0
  clean = true
  best = loadBest()
  commentary?: { speaker: string, text: string, remaining: number }
  result?: { text: string, failed: boolean, remaining: number, pay?: number }

  get rankLabel() {
    if (this.best === undefined) return
    const rounded = Number(this.best.toFixed(2))
    return '#' + (1 + rivals.filter(seconds => seconds < rounded).length) + '/' + (rivals.length + 1)
  }

  private get standing() {
    return this.best === undefined ? 'Unranked' : 'Best ' + this.best.toFixed(2) + ' s · ' + this.rankLabel
  }

  private speak(text: string) {
    this.commentary = { speaker: 'VC Passenger', text, remaining: 3.8 }
  }

  start(car: Point) {
    if (this.seconds !== undefined || distance(car, ferryDashStart) >= startRadius) return false
    this.cancel()
    this.seconds = ferryDashLimit
    this.speak('Pier 14 to the north waterfront. Pretend we’re late to our own IPO.')
    return true
  }

  cancel() {
    this.seconds = undefined
    this.checkpoint = 0
    this.clean = true
    this.commentary = undefined
    this.result = undefined
  }

  private fail(text: string) {
    this.cancel()
    this.result = { text, failed: true, remaining: 6 }
    return true
  }

  tick(dt: number) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.commentary && (this.commentary.remaining -= dt) <= 0) this.commentary = undefined
    if (this.seconds === undefined) return false
    this.seconds -= dt
    return this.seconds <= 0 && this.fail('Ferry Dash clock expired · Try again at Pier 14')
  }

  exitCar() {
    return this.seconds !== undefined && this.fail('Ferry Dash aborted · Stay in the car through all seven arches')
  }

  advance(from: Point, to: Point, bumped: boolean) {
    if (this.seconds === undefined) return
    const lostBonus = this.clean && bumped
    if (lostBonus) {
      this.clean = false
      this.speak('That bump is not making it into the investor update.')
    }
    const gate = ferryDashGates[this.checkpoint]
    const fx = Math.sin(gate.yaw)
    const fz = -Math.cos(gate.yaw)
    const before = (from.x - gate.x) * fx + (from.z - gate.z) * fz
    const after = (to.x - gate.x) * fx + (to.z - gate.z) * fz
    if (before >= 0 || after < 0) return
    const t = -before / (after - before)
    const x = from.x + (to.x - from.x) * t - gate.x
    const z = from.z + (to.z - from.z) * t - gate.z
    if (Math.abs(z * fx - x * fz) >= halfGate) return

    if (++this.checkpoint < ferryDashGates.length) {
      if (!lostBonus) this.speak(passenger[this.checkpoint - 1])
      return { kind: 'gate', index: this.checkpoint } as const
    }
    const elapsed = ferryDashLimit - this.seconds
    const clean = this.clean
    const score = Math.max(.01, elapsed - (clean ? cleanBonus : 0))
    const saved = loadBest()
    if (saved !== undefined && (this.best === undefined || saved < this.best)) this.best = saved
    const record = this.best === undefined || score < this.best
    if (record) {
      this.best = score
      try {
        localStorage.setItem(saveKey, String(score))
      } catch {
        // Keep the in-memory record.
      }
    }
    this.cancel()
    this.result = {
      text: 'Ferry Dash cleared · Course result ' + score.toFixed(2) + ' s' + (clean ? ' (−' + cleanBonus + ' s for a clean run)' : '') +
        ' · ' + this.standing,
      pay: hustlePay(score, ferryDashLimit), failed: false, remaining: 8,
    }
    this.speak('You beat the ferry. I’m calling it a liquidity event.')
    return { kind: 'finish', elapsed, clean, score, record } as const
  }

  objective(point: Point, driving: boolean, touch: boolean, driveLabel = 'F'): Objective | undefined {
    if (this.seconds !== undefined) return {
      title: ferryDashTitle,
      goal: 'Coral arch ' + (this.checkpoint + 1) + '/' + ferryDashGates.length + ' · ' +
        (this.clean ? 'Clean run −2s' : 'Clean bonus lost'),
      destination: ferryDashGates[this.checkpoint], lift: 2.6, direct: true,
      seconds: this.seconds, progress: this.seconds / ferryDashLimit,
    }
    if (distance(point, ferryDashStart) < startRadius) return {
      title: ferryDashTitle,
      goal: '28s · 7 arches · ' + this.standing +
        (!driving ? (touch ? ' · Tap Car to drive' : ' · ' + driveLabel + ' to drive') : touch ? ' · Tap Horn to start' : ''),
      prompt: driving && !touch ? 'Start Ferry Dash' : undefined,
    }
  }
}

export function buildFerryDash(root: T.Group, city: City) {
  const trace = (width: number, extra: number) => [
    [-width, -.55], [-width, 3.8], [-width + 1.2, 5.2 + extra],
    [width - 1.2, 5.2 + extra], [width, 3.8], [width, -.55],
  ]
  const arch = (inner: number, thickness: number, depth: number, color: number) => {
    const outline = [...trace(inner + thickness, thickness), ...trace(inner, 0).reverse()]
    const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)))
    const geometry = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2)
    const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color, toneMapped: false }), ferryDashGates.length)
    const matrix = new T.Matrix4()
    for (const [i, gate] of ferryDashGates.entries()) {
      matrix.makeRotationY(-gate.yaw).setPosition(gate.x, city.ground(gate), gate.z)
      mesh.setMatrixAt(i, matrix)
    }
    root.add(mesh)
  }
  arch(halfGate, .42, .52, 0x712c3f)
  arch(halfGate + .07, .22, .56, 0xff6f61)
  arch(halfGate + .13, .085, .58, 0xffc2a3)
  const sign = label(8.9, 1.3, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#442438'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ff846c'
    ctx.lineWidth = 6
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffe2cb'
    ctx.font = '800 54px "Barlow Condensed", sans-serif'
    ctx.fillText(ferryDashTitle.toUpperCase(), w / 2, 72)
    ctx.fillStyle = '#ff9c81'
    ctx.font = '600 23px "IBM Plex Mono", monospace'
    ctx.fillText('PIER 14  /  28 SECONDS  /  7 CORAL ARCHES', w / 2, 115)
  })
  const first = ferryDashGates[0]
  sign.position.set(first.x, city.ground(first) + 6.18, first.z)
  sign.rotation.y = -first.yaw
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(.65)
  root.add(sign)
}
