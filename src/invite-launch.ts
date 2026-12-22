import { clamp } from './math'

// One new skill per cart: pull back, then steer, then lead a fast target.
export const lanes = [
  { range: 3.2, center: 0, swing: 0, speed: 1 },
  { range: 5.8, center: 2.35, swing: 1.1, speed: .75 },
  { range: 8.4, center: 0, swing: -3.25, speed: .92 },
]
export const tray = { width: 1.9, depth: 1.55 }
export const missLimit = 3

export function cartX(lane: typeof lanes[number], time: number) {
  return lane.center + lane.swing * Math.sin(time * lane.speed)
}

type Aim = { x: number, range: number }
type Impact = Aim & { time: number, result: 'hit' | 'miss' | 'overload', perfect?: boolean }
export type Step = 'pull' | 'ease' | 'aim' | 'lead' | 'launch'

export class InviteLaunch {
  time = 0
  misses = 0
  aim: Aim = { x: 0, range: 1.6 }
  dent?: Impact
  feedback = ''
  private fired?: number

  // Outline the touchdown spot on the fast cart, and on any cart after a miss.
  constructor(public landed = 0, public preview = landed === lanes.length - 1) {}

  get duration() { return .54 + this.aim.range * .055 }
  get flight() { return this.fired === undefined ? undefined : (this.time - this.fired) / this.duration }
  get landing() {
    return cartX(lanes[Math.min(this.landed, lanes.length - 1)], (this.fired ?? this.time) + this.duration)
  }
  get step(): Step {
    const { range } = lanes[Math.min(this.landed, lanes.length - 1)]
    if (this.aim.range < range - tray.depth * .4) return 'pull'
    if (this.aim.range > range + tray.depth * .4) return 'ease'
    if (Math.abs(this.aim.x - this.landing) < tray.width * .4) return 'launch'
    return this.landed === lanes.length - 1 ? 'lead' : 'aim'
  }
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
    // Slow down over the open cart's rails so a held stick doesn't overshoot.
    const over = Math.abs(this.aim.range - lanes[this.landed].range) <= tray.depth / 2
    this.aim.range = clamp(this.aim.range + pull * (over ? .4 : 1), 1.6, 9.4)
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
      this.dent.perfect = Math.hypot(x - cartX(target, time), range - target.range) < .36
      this.landed++
      this.preview = this.landed === lanes.length - 1
      return result
    }
    this.misses++
    this.preview = true
    if (result === 'overload') this.feedback = 'Overload! Aim for the next cart.'
    else if (caught >= 0) this.feedback = 'Not open yet. Aim for green.'
    else if (range < target.range - tray.depth / 2) this.feedback = 'Short. Pull farther back.'
    else if (range > target.range + tray.depth / 2) this.feedback = 'Long. Ease forward.'
    else this.feedback = x < cartX(target, time) ? 'Missed left. Aim right.' : 'Missed right. Aim left.'
    return result
  }
}
