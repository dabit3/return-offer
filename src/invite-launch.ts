import { clamp } from './math'

export const lanes = [
  { range: 3.2, center: -2.35, swing: -1.3, speed: 1.25 },
  { range: 5.8, center: 2.35, swing: 1.3, speed: 1.55 },
  { range: 8.4, center: 0, swing: -3.25, speed: .92 },
]
export const tray = { width: 1.9, depth: 1.55 }
export const missLimit = 3

export function cartX(lane: typeof lanes[number], time: number) {
  return lane.center + lane.swing * Math.sin(time * lane.speed)
}

type Aim = { x: number, range: number }
type Impact = Aim & { time: number, result: 'hit' | 'miss' | 'overload' }

export class InviteLaunch {
  time = 0
  misses = 0
  aim: Aim = { x: 0, range: 1.6 }
  dent?: Impact
  feedback = ''
  private fired?: number

  constructor(public landed = 0) {}

  get duration() { return .54 + this.aim.range * .055 }
  get flight() { return this.fired === undefined ? undefined : (this.time - this.fired) / this.duration }
  get complete() { return this.landed === lanes.length }
  get failed() { return this.misses === missLimit }

  advance(dt: number, across: number, pull: number, fire: boolean) {
    this.time += dt
    if (this.complete || this.failed) return
    if (this.fired !== undefined) {
      // Check the cart at touchdown, not at takeoff or at the end of a long frame.
      const arrival = this.fired + this.duration
      if (this.time < arrival) return
      this.fired = undefined
      return this.land(arrival)
    }
    this.aim.x = clamp(this.aim.x + across, -4.2, 4.2)
    this.aim.range = clamp(this.aim.range + pull, 1.6, 9.4)
    if (fire) {
      this.fired = this.time
      this.feedback = ''
      return 'fire'
    }
  }

  private land(time: number) {
    const { x, range } = this.aim
    const target = lanes[this.landed]
    const caught = lanes.findIndex(lane => Math.abs(range - lane.range) <= tray.depth / 2 &&
      Math.abs(x - cartX(lane, time)) <= tray.width / 2)
    const result = caught === this.landed ? 'hit' : caught >= 0 && caught < this.landed ? 'overload' : 'miss'
    this.dent = { x, range, time, result }
    if (result === 'hit') {
      this.landed++
      return result
    }
    this.misses++
    if (result === 'overload') this.feedback = 'Overload! Aim for the next cart.'
    else if (caught >= 0) this.feedback = 'Not open yet. Aim for green.'
    else if (range < target.range - tray.depth / 2) this.feedback = 'Short. Pull farther back.'
    else if (range > target.range + tray.depth / 2) this.feedback = 'Long. Ease forward.'
    else this.feedback = x < cartX(target, time) ? 'Missed left. Aim right.' : 'Missed right. Aim left.'
    return result
  }
}
