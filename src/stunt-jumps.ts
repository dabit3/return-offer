import { recordKeys } from './player-history'
import type { StuntCrest } from './locations'
import { clamp, distance, mix, type Point } from './math'

export const stuntSaveKey = recordKeys.jumps
const gravity = 9.81
const landingWindow = 0.16

export interface JumpTelemetry {
  readonly crest: StuntCrest
  readonly seconds: number
  readonly meters: number
}

interface Position extends Point {
  y: number
}

interface Pose extends Position {
  yaw: number
}

export function crossedCrest(crests: readonly StuntCrest[], from: Pose, to: Pose, speed: number) {
  if (speed < 13) return
  for (const crest of crests) {
    const dx = from.x - crest.x, dz = from.z - crest.z
    if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue
    const sin = Math.sin(crest.yaw), cos = Math.cos(crest.yaw)
    const start = dx * sin - dz * cos
    const end = (to.x - crest.x) * sin - (to.z - crest.z) * cos
    if (start >= 0 || end < 0 || Math.cos(to.yaw - crest.yaw) < 0.94) continue
    const t = -start / (end - start)
    const x = mix(from.x, to.x, t), z = mix(from.z, to.z, t)
    if (Math.abs((x - crest.x) * cos + (z - crest.z) * sin) <= crest.halfWidth) return crest
  }
}

export class StuntFlight {
  private elapsed = 0
  private distance = 0
  private landing?: JumpTelemetry
  private settling = 0
  private readonly lift: number

  constructor(readonly crest: StuntCrest, private readonly origin: Position, speed: number) {
    this.lift = clamp(speed * 0.17, 2.3, 6.8)
  }

  get telemetry(): JumpTelemetry | undefined {
    if (!this.airborne) return
    return { crest: this.crest, seconds: this.elapsed, meters: this.distance }
  }

  get airborne() { return this.elapsed > 0 && !this.landing }

  poseAt(dt: number) {
    const elapsed = this.elapsed + dt
    return {
      y: this.origin.y + elapsed * (this.lift - gravity * elapsed / 2),
      pitch: Math.atan2(this.lift - gravity * elapsed, 25),
    }
  }

  advance(ground: Position, dt: number, bumped: boolean): {
    y?: number
    pitch?: number
    finished?: boolean
    clean?: JumpTelemetry
  } {
    if (bumped) return { finished: true }
    if (this.landing) {
      this.settling += dt
      return this.settling < landingWindow ? {} : { finished: true, clean: this.landing }
    }
    const pose = this.poseAt(dt)
    this.elapsed += dt
    this.distance = distance(this.origin, ground)
    if (pose.y > ground.y) return pose
    if (this.elapsed < 0.28 || this.distance < 5) return { finished: true }
    this.landing = { crest: this.crest, seconds: this.elapsed, meters: this.distance }
    return {}
  }
}

type JumpStorage = Pick<Storage, 'getItem' | 'setItem'>

export class StuntProgress {
  private bests = new Map<string, number>()
  private completed = 0

  constructor(private readonly storage: JumpStorage, private readonly crests: readonly StuntCrest[]) {
    this.mergeSaved()
  }

  private mergeSaved() {
    try {
      const saved = JSON.parse(this.storage.getItem(stuntSaveKey) ?? 'null')
      if (!saved) return
      for (const { approach } of this.crests) {
        const best = saved.bests?.[approach.id]
        if (Number.isFinite(best) && best > (this.best(approach.id) ?? 0)) this.bests.set(approach.id, best)
      }
      this.completed = Math.max(this.completed, this.bests.size, Number.isSafeInteger(saved.total) ? saved.total : 0)
    } catch {
      // Storage can be unavailable or contain an invalid save.
    }
  }

  get total() { return this.completed }

  best(id: string) { return this.bests.get(id) }

  record(jump: JumpTelemetry) {
    this.mergeSaved()
    const id = jump.crest.approach.id
    this.bests.set(id, Math.max(this.best(id) ?? 0, jump.meters))
    this.completed++
    try {
      this.storage.setItem(stuntSaveKey, JSON.stringify({ total: this.total, bests: Object.fromEntries(this.bests) }))
    } catch {
      // Keep session progress if storage is unavailable.
    }
  }
}
