import { approach, smoothstep } from './math'

export class Twilight {
  readonly amount = { value: 0 }
  enabled = false
  private progress = 0

  update(dt: number) {
    this.progress = approach(this.progress, this.enabled ? 1 : 0, dt / 3.2)
    return this.amount.value = smoothstep(0, 1, this.progress)
  }
}
