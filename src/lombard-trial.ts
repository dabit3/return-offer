import * as T from 'three'
import type { Objective } from './assignment'
import type { City } from './city'
import type { Site } from './landmarks'
import { distance, offset, randomSource, type Point } from './math'
import { label, Scenery } from './scenery'

export const lombardTrialId = 'lombard-trial'
export const lombardTrialTitle = 'Lombard Hairpin Time Trial'
export const lombardStart = { x: 2734.24, z: -4675.4 }
export const lombardStartYaw = 2.315
export const lombardCheckpoints = [
  { x: 2748.94, z: -4672.59, yaw: 0.53 },
  { x: 2765.0, z: -4676.87, yaw: 2.486 },
  { x: 2780.64, z: -4681.66, yaw: 0.512 },
  { x: 2796.57, z: -4677.31, yaw: 2.269 },
  { x: 2814.66, z: -4688.57, yaw: 1.256 },
] as const

export const lombardTrialSite: Site = {
  name: lombardTrialTitle,
  x: 2776,
  z: -4679,
  range: 185,
  models: [],
}

const startRadius = 8.5
const ringRadius = 6.8
const limit = 25
const saveKey = 'return-offer.lombard-trial.best.v1'
const leaderboard = [
  { name: 'Waymo Test Driver', seconds: 11.8 },
  { name: 'Russian Hill Valet', seconds: 15.6 },
  { name: 'Series B Drift Bro', seconds: 20.4 },
]
const ringCallouts = [
  'Hairpin 1/4 cleared. Three robotaxis behind you just entered a courtesy deadlock.',
  'Hairpin 2/4. Hydrangea damage is billed directly to your Series A.',
  'Hairpin 3/4. Tourists on the stairs are filming this for LinkedIn.',
  'Final bend! Straighten out for the Leavenworth finish arch.',
]
const clockCallouts = [
  { seconds: 10, text: '10s · The Russian Hill HOA just filed a restraining order against your tires.' },
  { seconds: 5, text: '5s · Five seconds left! Even a stalled robotaxi is faster.' },
]

function loadBest() {
  try {
    const raw = localStorage.getItem(saveKey)
    const best = raw === null ? NaN : Number(raw)
    if (Number.isFinite(best) && best > 0 && best < limit) return best
  } catch {
    // Keep records in memory when storage is unavailable.
  }
}

export type LombardAdvance =
  | { kind: 'checkpoint', index: number, total: number, callout: string }
  | { kind: 'finish', elapsed: number, record: boolean }

export class LombardTrial {
  seconds?: number
  checkpoint = 0
  best = loadBest()
  result?: { text: string, failed: boolean, remaining: number }

  get rank() {
    if (this.best === undefined) return
    const best = Number(this.best.toFixed(1))
    return 1 + leaderboard.filter(rival => rival.seconds < best).length
  }

  private get standing() {
    return this.best === undefined ? 'Unranked' : 'Best ' + this.best.toFixed(1) + ' s  ·  #' + this.rank + '/4'
  }

  get startCallout() {
    const rival = leaderboard[(this.rank ?? 4) - 2]
    return 'Hairpin timer live. ' + (rival
      ? 'Beat ' + rival.name + ' (' + rival.seconds.toFixed(1) + ' s) — and spare the hydrangeas.'
      : 'Defend #1 on the crooked brick switchbacks.')
  }

  cancel() {
    this.seconds = undefined
    this.checkpoint = 0
    this.result = undefined
  }

  tick(dt: number, callout: (text: string) => void) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.seconds === undefined) return false
    const previous = this.seconds
    this.seconds -= dt
    if (this.seconds <= 0) {
      this.cancel()
      this.result = { text: 'Hairpin clock expired  ·  Try again at the top of Lombard', failed: true, remaining: 6 }
      return true
    }
    for (const beat of clockCallouts) {
      if (previous > beat.seconds && this.seconds <= beat.seconds) callout(beat.text)
    }
    return false
  }

  interact(player: Point) {
    if (this.seconds !== undefined) return
    if (distance(player, lombardStart) >= startRadius) return
    this.result = undefined
    this.seconds = limit
    this.checkpoint = 0
    return 'start' as const
  }

  advance(player: Point): LombardAdvance | undefined {
    if (this.seconds === undefined) return
    const target = lombardCheckpoints[this.checkpoint]
    const isFinish = this.checkpoint === lombardCheckpoints.length - 1
    if (isFinish) {
      const dx = player.x - target.x
      const dz = player.z - target.z
      const fx = Math.sin(target.yaw)
      const fz = -Math.cos(target.yaw)
      const along = dx * fx + dz * fz
      const across = dx * -fz + dz * fx
      if (along < -1.4 || along > 4.5 || Math.abs(across) > 4.2) return
    } else if (distance(player, target) >= ringRadius) {
      return
    }
    if (!isFinish) {
      const callout = ringCallouts[this.checkpoint]
      this.checkpoint++
      return { kind: 'checkpoint', index: this.checkpoint, total: lombardCheckpoints.length, callout }
    }
    const elapsed = limit - this.seconds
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
    this.result = {
      text: 'Lombard cleared  ·  ' + elapsed.toFixed(1) + ' s  ·  ' + this.standing,
      failed: false,
      remaining: 8,
    }
    return { kind: 'finish', elapsed, record }
  }

  objective(player: Point, driving: boolean, canStart = true, driveLabel = 'F'): Objective | undefined {
    if (this.seconds !== undefined) {
      const isFinish = this.checkpoint === lombardCheckpoints.length - 1
      return {
        title: lombardTrialTitle,
        goal: isFinish
          ? 'Finish arch  ·  Cross at Leavenworth St'
          : 'Ring ' + (this.checkpoint + 1) + '/' + lombardCheckpoints.length + '  ·  Carve the brick switchbacks',
        destination: lombardCheckpoints[this.checkpoint],
        lift: 1.5,
        direct: true,
        seconds: this.seconds,
        progress: this.seconds / limit,
      }
    }
    if (distance(player, lombardStart) < startRadius) {
      return {
        title: lombardTrialTitle,
        goal: '25 seconds  ·  ' + this.standing + (!driving ? '  ·  ' + driveLabel + ' to drive' : canStart ? '' : '  ·  Exit car to start'),
        prompt: canStart ? (this.best === undefined ? 'Start Lombard Time Trial' : 'Run Lombard again') : undefined,
      }
    }
  }
}

function gantry(
  root: T.Group,
  city: City,
  center: Point,
  yaw: number,
  title: string,
  subtitle: string,
  checkered: boolean,
) {
  const posts = new Scenery()
  const left = offset(center, yaw, 0, -3.25)
  const right = offset(center, yaw, 0, 3.25)
  const ly = city.ground(left)
  const ry = city.ground(right)
  const topY = Math.max(ly, ry) + 3.15
  posts.cylinder([left.x, (ly + topY) / 2, left.z], 0.11, topY - ly + 0.4, '#243a34')
  posts.cylinder([right.x, (ry + topY) / 2, right.z], 0.11, topY - ry + 0.4, '#243a34')
  posts.beam([left.x, topY, left.z], [right.x, topY, right.z], 0.11, '#243a34')
  root.add(posts.build(undefined, false))

  const banner = label(5.6, 0.96, 1024, (ctx, w, h) => {
    ctx.fillStyle = checkered ? '#141920' : '#183730'
    ctx.fillRect(0, 0, w, h)
    if (checkered) {
      const sq = 22
      for (let y = 0; y < h; y += sq) {
        for (const x of [0, sq, w - sq * 2, w - sq]) {
          ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f6f2e8' : '#141920'
          ctx.fillRect(x, y, sq, sq)
        }
      }
    } else {
      ctx.strokeStyle = '#f2c15a'
      ctx.lineWidth = 6
      ctx.strokeRect(10, 10, w - 20, h - 20)
    }
    ctx.textAlign = 'center'
    ctx.fillStyle = checkered ? '#ffe184' : '#f8ecd0'
    ctx.font = '800 58px "Barlow Condensed", sans-serif'
    ctx.fillText(title, w / 2, 74)
    ctx.fillStyle = checkered ? '#c9f6ff' : '#8ce9d8'
    ctx.font = '600 28px "IBM Plex Mono", monospace'
    ctx.fillText(subtitle, w / 2, 134)
  })
  banner.position.set(center.x, topY + 0.56, center.z)
  banner.rotation.y = -yaw
  banner.material.side = T.DoubleSide
  banner.material.emissiveMap = banner.material.map
  banner.material.emissive.setScalar(0.45)
  root.add(banner)
}

function buildHydrangeas(city: City) {
  const street = city.streets.get('8448000')
  if (!street) return new T.Group()
  const beds = new Scenery()
  const rand = randomSource(8448)
  const bloom = new T.IcosahedronGeometry(1, 0)
  const hues = [0x6f8fe8, 0x9b7ee0, 0xd87ca8, 0x7c63cc, 0x89b4f2, 0xe8dff0]
  const foliage = [0x2f5a3c, 0x3f6e46, 0x264b33]
  for (let s = 8; s <= street.length - 8; s += 4.2) {
    const p = street.sample(s)
    const a = street.sample(Math.max(0, s - 0.8))
    const b = street.sample(Math.min(street.length, s + 0.8))
    const yaw = Math.atan2(b.x - a.x, a.z - b.z)
    for (const side of [-1, 1]) {
      for (const band of [1.55, 2.35]) {
        const spot = offset(p, yaw, (rand() - 0.5) * 1.6, side * (street.halfWidth + band + rand() * 0.45))
        if (street.closest(spot).distance < street.halfWidth + 1.15) continue
        const y = city.ground(spot)
        const r = 0.42 + rand() * 0.24
        beds.solid(bloom, [spot.x, y + r * 0.58, spot.z], [r * 1.38, r * 0.86, r * 1.24], foliage[Math.floor(rand() * foliage.length)])
        const color = hues[Math.floor(rand() * hues.length)]
        for (let k = 0; k < 4; k++) {
          const theta = rand() * Math.PI * 2
          const d = 0.14 + rand() * (r * 0.65)
          const bx = spot.x + Math.cos(theta) * d
          const bz = spot.z + Math.sin(theta) * d
          const br = 0.16 + rand() * 0.1
          beds.solid(bloom, [bx, y + r * 0.92 + rand() * 0.22, bz], [br, br * 0.9, br], color)
        }
      }
    }
  }
  return beds.build(undefined, false)
}

export function buildLombardTrial(root: T.Group, city: City, trial: LombardTrial) {
  const group = new T.Group()
  root.add(group)

  gantry(group, city, lombardStart, lombardStartYaw, 'LOMBARD HAIRPIN TIME TRIAL', '25s TIMED RUN  ·  PRESS E TO START', false)
  const finish = lombardCheckpoints[lombardCheckpoints.length - 1]
  gantry(group, city, finish, finish.yaw, 'LOMBARD FINISH', 'LEAVENWORTH ST  ·  CLOCK STOPS HERE', true)
  group.add(buildHydrangeas(city))

  const ringGeo = new T.TorusGeometry(2.55, 0.11, 10, 32)
  const pylons = new Scenery()
  const rings: { mesh: T.Mesh, material: T.MeshBasicMaterial, baseY: number }[] = []

  for (const [i, cp] of lombardCheckpoints.entries()) {
    const isFinish = i === lombardCheckpoints.length - 1
    const y = city.ground(cp)
    const baseY = y + 2.55
    const material = new T.MeshBasicMaterial({
      color: isFinish ? 0xffd35e : 0x45f0df,
      transparent: true,
      opacity: 0.78,
      toneMapped: false,
    })
    const mesh = new T.Mesh(ringGeo, material)
    mesh.position.set(cp.x, baseY, cp.z)
    mesh.rotation.y = -cp.yaw
    group.add(mesh)
    rings.push({ mesh, material, baseY })

    for (const side of [-1, 1]) {
      const post = offset(cp, cp.yaw, 0, side * 3.15)
      const py = city.ground(post)
      pylons.cylinder([post.x, py + 0.68, post.z], 0.08, 1.36, isFinish ? '#f5c542' : '#2d4b4a')
      pylons.sphere([post.x, py + 1.4, post.z], [0.14, 0.14, 0.14], isFinish ? '#ffe38c' : '#57f2e3')
    }
  }
  group.add(pylons.build(undefined, false))

  return (time: number, point: Point) => {
    if (distance(point, lombardTrialSite) > lombardTrialSite.range) return
    const active = trial.seconds !== undefined
    for (const [i, ring] of rings.entries()) {
      const isFinish = i === rings.length - 1
      if (!active) {
        ring.mesh.position.y = ring.baseY + Math.sin(time * 2.4 + i * 0.9) * 0.08
        ring.material.color.setHex(isFinish ? 0xffd35e : 0x45f0df)
        ring.material.opacity = 0.58 + 0.18 * Math.sin(time * 3 + i)
      } else if (i < trial.checkpoint) {
        ring.mesh.position.y = ring.baseY
        ring.material.color.setHex(0x52e088)
        ring.material.opacity = 0.2
      } else if (i === trial.checkpoint) {
        ring.mesh.position.y = ring.baseY + Math.sin(time * 6.5) * 0.14
        ring.material.color.setHex(isFinish ? 0xffe066 : 0x62fff0)
        ring.material.opacity = 0.88 + 0.12 * Math.sin(time * 8)
      } else {
        ring.mesh.position.y = ring.baseY
        ring.material.color.setHex(0xf2a94b)
        ring.material.opacity = 0.34
      }
    }
  }
}
