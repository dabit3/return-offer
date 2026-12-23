import { recordKeys } from './player-history'
import * as T from 'three'
import type { Objective } from './assignment'
import type { City } from './city'
import type { Obstacle } from './collision'
import type { Site } from './landmarks'
import { distance, offset, type Point } from './math'
import { label } from './scenery'
import { hustlePay } from './wallet'

export const zeroDisengagementId = 'zero-disengagement'
export const zeroDisengagementTitle = 'Zero-Disengagement Demo Run'
export const demoStart = { x: 120, z: -4991.705, yaw: -1.74751 }
export const demoGates = [
  { x: 53, z: -4979.741, yaw: -1.74751 },
  { x: -25, z: -4966.526, yaw: -1.73059 },
  { x: -103, z: -4954.031, yaw: -1.7272 },
  { x: -181, z: -4941.784, yaw: -1.72573 },
  { x: -260, z: -4929.445, yaw: -1.72573 },
  { x: -350, z: -4915.063, yaw: -1.72931 },
] as const

export const demoTrialSite: Site = {
  name: zeroDisengagementTitle, x: -115, z: -4953, range: 365, models: [],
}

const limit = 30
const cleanBonus = 2
const halfGate = 4.5
const postWidth = 0.3
const postDepth = 0.44
const lightDepth = 0.5
const lightOffset = 0.03
const startRadius = 12
const saveKey = recordKeys.zeroDisengagement
const leaderboard = [15.5, 19.5, 24]
const passenger = [
  'Our safety driver is just a very expensive cup holder.',
  'The deck calls that a calibrated edge case.',
  'I told the board we were already in production.',
  'If anyone asks, this counts as recurring mileage.',
  'Last gate! Make the autonomy slide come true.',
]

function loadBest() {
  try {
    const seconds = Number(localStorage.getItem(saveKey))
    if (seconds > 0 && seconds < limit) return seconds
  } catch {
    // Keep the best time in memory if storage is unavailable.
  }
}

function gateCrossingOffset(from: Point, to: Point, gate: typeof demoGates[number]) {
  const fx = Math.sin(gate.yaw)
  const fz = -Math.cos(gate.yaw)
  const before = (from.x - gate.x) * fx + (from.z - gate.z) * fz
  const after = (to.x - gate.x) * fx + (to.z - gate.z) * fz
  if (before >= 0 || after < 0) return
  const t = -before / (after - before)
  const x = from.x + (to.x - from.x) * t - gate.x
  const z = from.z + (to.z - from.z) * t - gate.z
  return Math.abs(z * fx - x * fz)
}

function overlapsGatePost(car: Obstacle, gate: typeof demoGates[number]) {
  const dx = car.x - gate.x
  const dz = car.z - gate.z
  const range = halfGate + postWidth + car.halfLength + car.radius
  if (Math.abs(dx) > range || Math.abs(dz) > range) return false

  const fx = Math.sin(gate.yaw)
  const fz = -Math.cos(gate.yaw)
  const depth = lightDepth * 0.5
  const width = postWidth * 0.5
  const forward = dx * fx + dz * fz - lightOffset + depth
  const turn = car.yaw - gate.yaw
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  const cos = Math.abs(c)
  const sin = Math.abs(s)
  if (Math.abs(forward) > depth + car.halfLength * cos + car.radius * sin) return false

  const side = dz * fx - dx * fz
  for (const sign of [-1, 1]) {
    const across = side - sign * (halfGate + width)
    if (Math.abs(across) <= width + car.halfLength * sin + car.radius * cos &&
      Math.abs(forward * c + across * s) <= car.halfLength + depth * cos + width * sin &&
      Math.abs(across * c - forward * s) <= car.radius + width * cos + depth * sin) return true
  }
  return false
}

export class ZeroDisengagement {
  seconds?: number
  checkpoint = 0
  best = loadBest()
  clean = true
  result?: { text: string, failed: boolean, remaining: number, pay?: number }
  commentary?: { speaker: string, text: string, remaining: number }

  private get standing() {
    if (this.best === undefined) return 'Unranked'
    const score = Number(this.best.toFixed(2))
    const rank = 1 + leaderboard.filter(rival => rival < score).length
    return 'Best ' + this.best.toFixed(2) + ' s  ·  #' + rank + '/' + (leaderboard.length + 1)
  }

  start(car: Point) {
    if (this.seconds !== undefined || distance(car, demoStart) >= startRadius) return false
    this.cancel()
    this.seconds = limit
    this.speak("Don't touch the wheel, the board is watching!", 5)
    return true
  }

  cancel() {
    this.seconds = undefined
    this.checkpoint = 0
    this.clean = true
    this.result = undefined
    this.commentary = undefined
  }

  private speak(text: string, remaining = 3.8) {
    this.commentary = { speaker: 'VC Passenger', text, remaining }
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
    return this.seconds <= 0 && this.fail('Demo clock expired  ·  Try again at the starting line')
  }

  exitCar() {
    return this.seconds !== undefined && this.fail('Demo aborted  ·  Stay in the car through all six gates')
  }

  advance(from: Point, car: Obstacle, bumped: boolean) {
    if (this.seconds === undefined) return
    const lostBonus = this.clean && (bumped || demoGates.some(gate => overlapsGatePost(car, gate)))
    if (lostBonus) {
      this.clean = false
      this.speak('That bump stays out of the board deck.')
    }
    const lateral = gateCrossingOffset(from, car, demoGates[this.checkpoint])
    if (lateral === undefined || lateral >= halfGate) return
    const callout = passenger[this.checkpoint]
    this.checkpoint++
    if (this.checkpoint < demoGates.length) {
      if (!lostBonus) this.speak(callout)
      return { kind: 'gate', index: this.checkpoint } as const
    }

    const elapsed = limit - this.seconds
    const clean = this.clean
    const score = Math.max(0.01, elapsed - (clean ? cleanBonus : 0))
    const saved = loadBest()
    if (saved !== undefined && (this.best === undefined || saved < this.best)) this.best = saved
    const record = this.best === undefined || score < this.best
    if (record) {
      this.best = score
      try {
        localStorage.setItem(saveKey, String(score))
      } catch {
        // The in-memory record still counts.
      }
    }
    this.cancel()
    this.result = {
      text: 'Demo cleared  ·  Course result ' + score.toFixed(2) + ' s' +
        (clean ? ' (−' + cleanBonus + ' s for zero bumps)' : '') + '  ·  ' + this.standing,
      pay: hustlePay(score, limit), failed: false, remaining: 8,
    }
    return { kind: 'finish', elapsed, score, clean, record } as const
  }

  objective(point: Point, driving: boolean, touch: boolean, driveLabel = 'F'): Objective | undefined {
    if (this.seconds !== undefined) return {
      title: zeroDisengagementTitle,
      goal: 'LiDAR gate ' + (this.checkpoint + 1) + '/' + demoGates.length + '  ·  ' +
        (this.clean ? 'Zero bumps' : 'Clean bonus lost'),
      destination: demoGates[this.checkpoint],
      direct: true,
      lift: 2,
      seconds: this.seconds,
      progress: this.seconds / limit,
    }
    if (distance(point, demoStart) < startRadius) return {
      title: zeroDisengagementTitle,
      goal: '30s · 6 gates · −2s clean bonus · ' + this.standing +
        (!driving ? (touch ? ' · Tap Car to drive' : ' · ' + driveLabel + ' to drive') : touch ? ' · Tap Horn to start' : ''),
      prompt: driving && !touch ? (this.best === undefined ? 'Start Demo Run' : 'Run Demo again') : undefined,
    }
  }
}

function arch(width: number, depth: number) {
  const trace = (radius: number, rise: number) => [
    [-radius, -0.35], [-radius, 2.7], [-radius + 0.9, 3.7 + rise],
    [radius - 0.9, 3.7 + rise], [radius, 2.7], [radius, -0.35],
  ]
  const outline = [...trace(halfGate + width, width), ...trace(halfGate, 0).reverse()]
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)))
  return new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
}

export function buildZeroDisengagement(root: T.Group, city: City) {
  const positions = [demoStart, ...demoGates]
  const housing = new T.InstancedMesh(arch(postWidth, postDepth),
    new T.MeshBasicMaterial({ color: 0x102c3b }), positions.length)
  const light = new T.InstancedMesh(arch(0.14, lightDepth),
    new T.MeshBasicMaterial({ color: 0x5cfcff, toneMapped: false }), positions.length)
  const matrix = new T.Matrix4()
  for (const [i, point] of positions.entries()) {
    const y = city.ground(point)
    matrix.makeRotationY(-point.yaw).setPosition(point.x, y, point.z)
    housing.setMatrixAt(i, matrix)
    const face = offset(point, point.yaw, lightOffset)
    light.setMatrixAt(i, matrix.setPosition(face.x, y, face.z))
  }
  root.add(housing, light)

  const sign = label(8.5, 1.15, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#102c3b'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#5cfcff'
    ctx.lineWidth = 6
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#edffff'
    ctx.font = '800 55px "Barlow Condensed", sans-serif'
    ctx.fillText(zeroDisengagementTitle.toUpperCase(), w / 2, 66)
    ctx.fillStyle = '#5cfcff'
    ctx.font = '600 23px "IBM Plex Mono", monospace'
    ctx.fillText('MARINA / CRISSY FIELD   ·   30 SECONDS   ·   6 LiDAR GATES', w / 2, 108)
  })
  sign.position.set(demoStart.x, city.ground(demoStart) + 4.54, demoStart.z)
  sign.rotation.y = -demoStart.yaw
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(0.55)
  root.add(sign)
}
