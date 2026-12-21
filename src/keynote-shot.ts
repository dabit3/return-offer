import { clamp, mix } from './math'
import { inFrame } from './viewfinder'

// Preview pixels. The live feed magnifies exactly the rectangle scored here.
export const routeWidth = 768
export const cropHalf = 116
export const robotHalf = 44
export const airTarget = 3
export const shotLimit = 4.5

// One position per second, mirrored on the return trips. The second courier
// closes the gap, then the last two shots make the operator reverse the pan.
export const shots = [
  { name: 'PICKUP', gold: [136, 244, 364, 478, 506], copy: [824, 752, 702, 668, 666] },
  { name: 'CROSSWALK', gold: [136, 282, 454, 498, 518], copy: [824, 710, 608, 632, 650] },
  { name: 'DETOUR', gold: [136, 304, 474, 338, 274], copy: [824, 732, 612, 554, 507] },
  { name: 'DROPOFF', gold: [136, 334, 484, 312, 478], copy: [824, 667, 616, 488, 610] },
]

export class KeynoteShot {
  pan = routeWidth / 2
  live = false
  seconds = 0
  air = 0
  private doubles = 0
  private panning = 0

  constructor(readonly index: number) {}

  private position(path: number[]) {
    const t = Math.min(path.length - 1, this.seconds)
    const i = Math.min(Math.floor(t), path.length - 2)
    const x = mix(path[i], path[i + 1], t - i)
    return this.index % 2 ? routeWidth - x : x
  }

  get gold() { return this.position(shots[this.index].gold) }
  get copy() { return this.position(shots[this.index].copy) }

  get issue() {
    const x = this.gold - this.pan
    if (Math.abs(x) >= cropHalf + robotHalf) return 'Gold cut off'
    if (Math.abs(this.copy - this.pan) < cropHalf + robotHalf) return 'Two robots'
    if (!inFrame((x - robotHalf) / cropHalf) || !inFrame((x + robotHalf) / cropHalf)) return 'Gold cut off'
    return ''
  }

  private get target() {
    const side = Math.sign(this.copy - this.gold)
    const room = cropHalf - robotHalf
    const radius = Math.min(room, Math.abs(this.copy - this.gold) / 2 - robotHalf)
    return { center: this.gold + side * (radius - room), radius }
  }

  get direction() {
    if (this.live && !this.issue && !this.panning) return 'OK'
    return this.target.center < this.pan ? 'LEFT' : 'RIGHT'
  }

  get guide() {
    const direction = this.direction
    if (direction === 'OK') return 'ON TARGET'
    const warning = this.live && this.issue ? this.issue.toUpperCase() + ' · ' : ''
    return warning + 'PAN ' + direction
  }

  get miss() {
    return this.doubles > (this.seconds - this.air) / 2 ? 'Two robots' : 'Gold cut off'
  }

  step(dt: number, steering: number, lookX: number) {
    this.pan = clamp(this.pan + steering * dt * 320 + lookX * 210, cropHalf, routeWidth - cropHalf)
    // A new shot waits for the operator, including after a missed take.
    if (!this.live) this.live = !this.issue
    else {
      const delta = Math.min(dt, shotLimit - this.seconds)
      this.seconds += delta
      const issue = this.issue
      if (!issue) this.air += delta
      else if (issue === 'Two robots') this.doubles += delta
    }
    // Hold each pan cue to the center rather than flickering at the boundary.
    const { center, radius } = this.target
    const distance = center - this.pan
    if (Math.abs(distance) > radius * .7) this.panning = Math.sign(distance)
    else if (distance * this.panning <= 0) this.panning = 0
  }
}
