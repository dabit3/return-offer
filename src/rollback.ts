import { clamp, mix } from './math'

// Positions along the face of the incident rig, in metres.
export const brakeX = -2.18
export const rollbackX = 2.18
export const lastGoodX = -0.68
const gripRange = 0.24
const gap = 4.6
const burst = 1.6
const sweepTime = 0.68
const pullTime = 1.8
const brakeTime = 2.8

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
  get printing() { return !this.recovered && !this.stopped && this.untilBurst <= 0 }
  get clearRun() {
    return this.stopped || this.untilBurst >= this.pile * sweepTime + (1 - this.pull) * pullTime
  }

  step(dt: number, side: number, hold: boolean) {
    if (this.recovered || !this.left) return
    this.time += dt
    if (!this.left) return 'timeout'

    if (this.printing) this.pile = Math.min(1, this.pile + dt * 2)
    if (!hold) {
      this.jammed = this.gripping = false
      this.pull = 0
      if (!this.stopped) this.brake = 0
    }
    if (hold && !this.jammed && this.atBrake && !this.stopped) {
      this.x = brakeX
      this.brake = Math.min(1, this.brake + dt / brakeTime)
      if (this.stopped) return 'stopped'
      return
    }
    if (hold && !this.jammed && (this.atSwitch || this.gripping)) {
      if (this.printing) {
        // The spring returns the handle, not Miles. He can still run for the brake.
        this.pull = 0
        this.gripping = false
        this.jammed = true
        return 'jam'
      }
      const first = !this.gripping
      this.gripping = true
      if (this.pile > 0) {
        this.x = rollbackX
        this.pile = Math.max(0, this.pile - dt / sweepTime)
        if (first) return 'sweep'
        if (!this.pile) return 'grip'
        return
      }
      this.pull = clamp(this.pull - side * dt / pullTime, 0, 1)
      this.x = this.handleX
      if (this.recovered) return 'recovered'
      if (first) return 'grip'
      return
    }
    this.x = clamp(this.x + side * dt * 3.1, brakeX, rollbackX)
  }
}
