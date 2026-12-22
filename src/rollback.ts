import { clamp, mix } from './math'

// Positions along the face of the incident rig, in metres.
export const brakeX = -2.18
export const rollbackX = 2.18
export const lastGoodX = -0.68
const gripRange = 0.24
export const gap = 4.6
export const burst = 1.6
const sweepTime = 0.68
const pullTime = 1.8
const brakeTime = 2.8
const epsilon = 1e-9

export class Rollback {
  time = 0
  x = 0
  brake = 0
  pile = 1
  pull = 0
  gripping = false
  jammed = false

  get left() { return Math.max(0, 24 - this.time) }
  get recovered() { return this.pull === 1 }
  get stopped() { return this.brake === 1 }
  get atBrake() { return this.x <= brakeX + gripRange }
  get atSwitch() { return this.x >= rollbackX - gripRange }
  get handleX() { return mix(rollbackX, lastGoodX, this.pull) }
  get untilBurst() { return gap - this.time % (gap + burst) }
  get printing() { return !this.recovered && !this.stopped && this.untilBurst <= epsilon }
  get timeNeeded() { return this.pile * sweepTime + (1 - this.pull) * pullTime }
  get clearRun() {
    return this.stopped || this.untilBurst + epsilon >= this.timeNeeded
  }

  private drag(dt: number, side: number) {
    const first = !this.gripping
    this.gripping = true
    // A frame can finish sweeping and start pulling.
    const sweep = this.pile * sweepTime
    this.pile = sweep > dt + epsilon ? (sweep - dt) / sweepTime : 0
    const remaining = (1 - this.pull) * pullTime + side * Math.max(0, dt - sweep)
    this.pull = remaining <= epsilon ? 1 : Math.max(0, 1 - remaining / pullTime)
    this.x = this.handleX
    if (this.recovered) return 'recovered'
    if (first && this.pile > 0) return 'sweep'
    if (!this.pile && (first || sweep > 0)) return 'grip'
  }

  step(dt: number, side: number, hold: boolean) {
    if (this.recovered || !this.left) return
    const available = this.stopped ? dt : clamp(this.untilBurst, 0, dt)
    this.time += dt
    if (!this.left) return 'timeout'

    if (!hold) {
      this.jammed = this.gripping = false
      this.pull = 0
      if (!this.stopped) this.brake = 0
    }
    if (hold && !this.jammed && (this.atSwitch || this.gripping)) {
      // Resolve the part of the frame before the burst, including a finish at the deadline.
      const event = this.drag(available, side)
      if (!this.printing) return event
    }
    if (this.printing) {
      this.pile = Math.min(1, this.pile + (dt - available) * 2)
      if (this.gripping) {
        // The spring returns the handle, not Miles. He can still run for the brake.
        this.pull = 0
        this.gripping = false
        this.jammed = true
        return 'jam'
      }
    }
    if (hold && !this.jammed && this.atBrake && !this.stopped) {
      this.x = brakeX
      this.brake = Math.min(1, this.brake + dt / brakeTime)
      if (this.stopped) return 'stopped'
      return
    }
    this.x = clamp(this.x + side * dt * 3.1, brakeX, rollbackX)
  }
}
