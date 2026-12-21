import type { Controls } from './controls'
import { clamp, mix } from './math'
import { inFrame } from './viewfinder'

// Preview pixels. The live feed magnifies exactly the rectangle scored here.
export const routeWidth = 768
export const previewHeight = 104
export const cropHalf = 116
export const robotHalf = 44
export const airTarget = 3
export const shotLimit = 4.5

type Layout = Pick<Controls, 'touch' | 'compactTouchLayout'>

export function keynoteFrame(aspect: number, controls: Layout, touchHeight = controls.touch ? innerHeight : 0) {
  const compact = controls.touch && controls.compactTouchLayout
  const rise = compact ? .23 : .10
  // Leave a 54px corner for TAPE, either beside WIDE or below it.
  const beside = 1.1 * touchHeight / Math.max(1, aspect * touchHeight - 2 * 54)
  const below = (rise + .55) * touchHeight / Math.max(1, touchHeight - 2 * 54)
  return { rise, halfHeight: Math.max(compact ? 1.08 : .82, 1.16 / aspect, Math.min(beside, below)) }
}

// The 2.2 × 1.1 monitor faces the lens squarely. Match its WIDE strip in CSS pixels.
export function keynoteStrip(width: number, height: number, controls: Layout) {
  const { rise, halfHeight } = keynoteFrame(width / height, controls, controls.touch ? height : 0)
  const scale = height / (2 * halfHeight)
  const span = 2.2 * scale
  const strip = span * previewHeight / routeWidth
  const bottom = height / 2 + (rise + .55) * scale
  // When the projected parcel would be under 26px, draw a native HUD strip
  // over the monitor. Its visible extent is also the drag coordinate system.
  if (controls.touch && span * 46 / routeWidth < 26) {
    const right = width - (height - bottom >= 54 ? 4 : 56)
    const w = Math.min(right - 4, height * 2)
    const x = Math.min(Math.round((width - w) / 2), right - w)
    const top = Math.floor(bottom - span / 2)
    const end = Math.min(Math.ceil(bottom), height - 19)
    const h = Math.max(44, Math.round(Math.min(w * .19, (end - top) * .52)))
    return { x, y: end - h, width: w, height: h, top }
  }
  const hit = Math.max(44, strip)
  return { x: (width - span) / 2, y: bottom - hit, width: span, height: hit }
}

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

  private position(path: number[], time = this.seconds) {
    const t = Math.min(path.length - 1, time)
    const i = Math.min(Math.floor(t), path.length - 2)
    const x = mix(path[i], path[i + 1], t - i)
    return this.index % 2 ? routeWidth - x : x
  }

  get gold() { return this.position(shots[this.index].gold) }
  get copy() { return this.position(shots[this.index].copy) }
  get travel() {
    const next = this.position(shots[this.index].gold, Math.floor(this.seconds) + 1)
    return Math.sign(next - this.gold)
  }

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

  step(dt: number, steering: number, lookX: number, pointer?: number) {
    const x = pointer === undefined ? this.pan + steering * dt * 320 + lookX * 210 : pointer * routeWidth
    this.pan = clamp(x, cropHalf, routeWidth - cropHalf)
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
