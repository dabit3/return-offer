import type { Objective } from './assignment'
import { bearing, distance, type Point } from './math'
import { hustlePay } from './wallet'

export const coffeeRunId = 'coffeerun'
export const coffeePickup = { x: 4978.3, z: -3893.3 }
const handoff = { x: 4936.3, z: -3951.3 }
const radius = 4.5
const limit = 24
export const coffeeYaw = bearing(coffeePickup, handoff)

export class CoffeeRun {
  seconds?: number
  best?: number
  result?: { text: string, failed: boolean, remaining: number, pay?: number }

  cancel() {
    this.seconds = undefined
    this.result = undefined
  }

  tick(dt: number) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.seconds === undefined) return false
    this.seconds -= dt
    if (this.seconds > 0) return false
    this.cancel()
    this.result = { text: 'Coffee went cold  ·  Try again at the pickup', failed: true, remaining: 6 }
    return true
  }

  interact(player: Point) {
    if (this.seconds === undefined) {
      if (distance(player, coffeePickup) >= radius) return
      this.result = undefined
      this.seconds = limit
      return 'pickup'
    }
    if (distance(player, handoff) >= radius) return
    const elapsed = limit - this.seconds
    const record = this.best === undefined || elapsed < this.best
    if (record) this.best = elapsed
    this.cancel()
    this.result = {
      text: 'Coffee delivered  ·  ' + elapsed.toFixed(1) + ' s' + (record ? '  ·  New best' : ''),
      pay: hustlePay(elapsed, limit), failed: false, remaining: 8,
    }
    return { elapsed, record }
  }

  objective(player: Point, onFoot: boolean): Objective | undefined {
    const title = 'VC Coffee Run'
    if (this.seconds !== undefined) {
      const atHandoff = distance(player, handoff) < radius
      return {
        title, goal: 'Get the coffee to Ferry Plaza.',
        prompt: atHandoff && onFoot ? 'Hand off coffee' : undefined,
        destination: handoff, lift: 1.1, direct: true, seconds: this.seconds,
        progress: this.seconds / limit,
      }
    }
    if (onFoot && distance(player, coffeePickup) < radius) {
      return {
        title, goal: this.best === undefined ? 'Side hustle  ·  24 seconds' : 'Personal best  ·  ' + this.best.toFixed(1) + ' s',
        prompt: this.best === undefined ? 'Pick up coffee' : 'Run it again',
      }
    }
  }
}
