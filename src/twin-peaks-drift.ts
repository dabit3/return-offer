import { recordKeys } from './player-history'
import * as T from 'three'
import type { Objective } from './assignment'
import type { City } from './city'
import { localStreet } from './directions'
import type { Site } from './landmarks'
import { angleDelta, distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import { hustlePay } from './wallet'

export const twinPeaksDriftId = 'twin-peaks-drift'
export const twinPeaksDriftTitle = 'Twin Peaks Sunset Drift'
export const twinPeaksDriftStart = { x: 327, z: 508.08, yaw: 1.917 }
export const twinPeaksDriftGates = [
  { x: 396.59, z: 490.83, yaw: 1.253 },
  { x: 418.2, z: 460.0, yaw: -0.204 },
  { x: 308.0, z: 437.8, yaw: -0.730 },
  { x: 253.75, z: 347.0, yaw: -0.529 },
  { x: 197.0, z: 286.55, yaw: -0.546 },
  { x: 153.29, z: 225.0, yaw: -0.469 },
] as const

export const twinPeaksDriftSite: Site = {
  name: twinPeaksDriftTitle, x: 284, z: 358, range: 325, models: [],
}

const limit = 32
const styleBonus = 2
const startRadius = 10
const ringRadius = 3.9
const saveKey = recordKeys.drift
const rivalTimes = [21, 25, 29]
const passenger = [
  'This is what blitzscaling feels like!',
  'Great pivot. Let’s call that a U-turn to profitability.',
  'Was that lateral G or just my rent going up again?',
  'Castro on the right. My risk tolerance is somewhere back there on the left.',
  'One ring left! The term sheet expressly excludes brake pads.',
]

export function outsideDriftRoad(city: City, car: Point & { radius: number }) {
  return !city.nearby(car, 20).some(block => block.streets.some(street =>
    localStreet(street) && street.closest(car).distance + car.radius <= street.halfWidth))
}

function loadBest() {
  try {
    const best = Number(localStorage.getItem(saveKey))
    if (best > 0 && best <= limit) return best
  } catch {
    // Keep the best time in memory when storage is unavailable.
  }
}

function ringCrossing(from: Point, to: Point, gate: typeof twinPeaksDriftGates[number]) {
  const fx = Math.sin(gate.yaw)
  const fz = -Math.cos(gate.yaw)
  const before = (from.x - gate.x) * fx + (from.z - gate.z) * fz
  const after = (to.x - gate.x) * fx + (to.z - gate.z) * fz
  if (before >= 0 || after < 0) return
  const t = -before / (after - before)
  const x = from.x + (to.x - from.x) * t - gate.x
  const z = from.z + (to.z - from.z) * t - gate.z
  if (Math.abs(z * fx - x * fz) < ringRadius) return t
}

interface DriftPose extends Point {
  yaw: number
}

export class TwinPeaksDrift {
  seconds?: number
  best = loadBest()
  checkpoint = 0
  result?: { text: string, failed: boolean, remaining: number, pay?: number }
  commentary?: { speaker: string, text: string, remaining: number }
  private clean = true
  private styled = false
  private slide = 0

  get rankLabel() {
    if (this.best === undefined) return
    const best = Number(this.best.toFixed(2))
    return '#' + (1 + rivalTimes.filter(time => time < best).length) + '/' + (rivalTimes.length + 1)
  }

  start(car: Point) {
    if (this.seconds !== undefined || distance(car, twinPeaksDriftStart) >= startRadius) return false
    this.cancel()
    this.seconds = limit
    this.speak('The Castro is downhill. So is our runway.')
    return true
  }

  cancel() {
    this.seconds = undefined
    this.checkpoint = 0
    this.result = undefined
    this.commentary = undefined
    this.clean = true
    this.styled = false
    this.slide = 0
  }

  private speak(text: string) {
    this.commentary = { speaker: 'Sunset Drift Passenger', text, remaining: 4 }
  }

  private fail(text: string) {
    this.cancel()
    this.result = { text, failed: true, remaining: 6 }
    return true
  }

  exitCar() {
    if (this.seconds !== undefined) return this.fail('Run abandoned  ·  Return to the Twin Peaks starting line')
  }

  tick(dt: number) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.commentary && (this.commentary.remaining -= dt) <= 0) this.commentary = undefined
    if (this.seconds === undefined) return false
    this.seconds -= dt
    return this.seconds <= 0 && this.fail('Sunset clock expired  ·  Try again at Twin Peaks')
  }

  advance(from: DriftPose, car: DriftPose & { speed: number }, slip: number, hit: boolean, dt = 0) {
    if (this.seconds === undefined) return
    if (hit) this.clean = false
    if (this.clean && !this.styled) {
      const turn = angleDelta(from.yaw, car.yaw)
      if (car.speed >= 12 && slip >= 0.045) {
        this.slide = Math.sign(turn) === Math.sign(this.slide) ? this.slide + turn : turn
        this.styled = Math.abs(this.slide) >= 0.24
      } else this.slide = 0
    }
    const crossing = ringCrossing(from, car, twinPeaksDriftGates[this.checkpoint])
    if (crossing === undefined) return
    const crossingTime = crossing * dt
    if (crossingTime > this.seconds) return
    const index = ++this.checkpoint
    if (index < twinPeaksDriftGates.length) {
      this.speak(passenger[index - 1])
      return { kind: 'checkpoint' as const, index }
    }

    const bonus = this.clean && this.styled ? styleBonus : 0
    const elapsed = Math.max(0.01, limit - (this.seconds - crossingTime) - bonus)
    const saved = loadBest()
    if (saved !== undefined && (this.best === undefined || saved < this.best)) this.best = saved
    const record = this.best === undefined || elapsed < this.best
    if (record) {
      this.best = elapsed
      try {
        localStorage.setItem(saveKey, String(elapsed))
      } catch {
        // The in-memory best still counts for this session.
      }
    }
    this.cancel()
    this.speak('Congratulations: our Series D is now a Series Descent.')
    this.result = {
      text: 'Descent cleared  ·  Course result ' + elapsed.toFixed(2) + ' s' + (bonus ? ' (−' + bonus + ' s for style)' : '') +
        (record ? '  ·  New best ' + this.rankLabel : ''),
      pay: hustlePay(elapsed, limit), failed: false,
      remaining: 8,
    }
    return { kind: 'finish' as const, index, elapsed, record, bonus }
  }

  objective(player: Point, driving: boolean, touch: boolean, driveLabel = 'F'): Objective | undefined {
    if (this.seconds !== undefined) {
      const finalRing = this.checkpoint === twinPeaksDriftGates.length - 1
      const style = !this.clean ? 'Style Bonus lost' : this.styled ? 'Style Bonus ready: −2 s' : 'Clean drift: −2 s'
      return {
        title: twinPeaksDriftTitle,
        goal: (finalRing ? 'Finish ring' : 'Ring ' + (this.checkpoint + 1) + '/' + twinPeaksDriftGates.length) + '  ·  ' + style,
        destination: twinPeaksDriftGates[this.checkpoint],
        lift: 2.2,
        direct: true,
        seconds: this.seconds,
        progress: this.seconds / limit,
      }
    }
    if (distance(player, twinPeaksDriftStart) < startRadius) {
      const standing = this.best === undefined ? 'Unranked' : 'Best ' + this.best.toFixed(2) + ' s  ·  ' + this.rankLabel
      return {
        title: twinPeaksDriftTitle,
        goal: '32 seconds  ·  ' + standing +
          (!driving ? (touch ? '  ·  Tap CAR to drive' : '  ·  ' + driveLabel + ' to drive') : touch ? '  ·  Tap HORN to start' : ''),
        prompt: driving && !touch ? 'Start Sunset Drift' : undefined,
      }
    }
  }
}

export function buildTwinPeaksDrift(root: T.Group, city: City, trial: TwinPeaksDrift) {
  const { yaw } = twinPeaksDriftStart
  const line = offset(twinPeaksDriftStart, yaw, 6)
  const left = offset(line, yaw, 0, -6)
  const right = offset(line, yaw, 0, 6)
  const top = Math.max(city.ground(line) + 3.65, city.ground(left) + 2.5, city.ground(right) + 2.5)
  const gantry = new Scenery()
  for (const post of [left, right]) {
    const ground = city.ground(post)
    gantry.cylinder([post.x, (top + ground) / 2, post.z], 0.075, top - ground, '#524146')
  }
  gantry.beam([left.x, top, left.z], [right.x, top, right.z], 0.08, '#524146')
  root.add(gantry.build(undefined, false))

  const start = label(8.4, 1.35, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#27202a'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ffb54c'
    ctx.lineWidth = 8
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffdc83'
    ctx.font = '800 68px "Barlow Condensed", sans-serif'
    ctx.fillText(twinPeaksDriftTitle.toUpperCase(), w / 2, 76)
    ctx.font = '600 28px "IBM Plex Mono", monospace'
    ctx.fillText('TWIN PEAKS BLVD  /  32s  /  6 RINGS', w / 2, 130)
  })
  start.position.set(line.x, top + 0.6, line.z)
  start.rotation.y = -yaw
  start.material.side = T.DoubleSide
  start.material.emissiveMap = start.material.map
  start.material.emissive.setScalar(0.55)
  root.add(start)

  const hoop = new T.TorusGeometry(ringRadius, 0.10, 8, 48)
  const halo = new T.TorusGeometry(ringRadius, 0.3, 8, 48)
  const rings = twinPeaksDriftGates.map(gate => {
    const material = new T.MeshBasicMaterial({ color: 0xffc050, toneMapped: false })
    const glow = new T.MeshBasicMaterial({
      color: 0xff9930, transparent: true, opacity: 0.18, toneMapped: false,
      blending: T.AdditiveBlending, depthWrite: false,
    })
    const ring = new T.Mesh(hoop, material)
    ring.add(new T.Mesh(halo, glow))
    ring.position.set(gate.x, city.ground(gate) + 2.35, gate.z)
    ring.rotation.y = -gate.yaw
    root.add(ring)
    return { ring, material, glow }
  })

  return (time: number) => {
    const active = trial.seconds !== undefined
    for (const [index, { ring, material, glow }] of rings.entries()) {
      ring.visible = !active || index >= trial.checkpoint
      const next = active && index === trial.checkpoint
      glow.opacity = next ? 0.34 + 0.13 * Math.sin(time * 7) : 0.18
      material.color.setHex(next ? 0xffdc83 : 0xffb13b)
    }
  }
}
