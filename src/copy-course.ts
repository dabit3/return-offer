import { approach, clamp } from './math'

export const deadline = 30
export const dayWidth = 0.85
export const halfDepth = 2.85
export const backup = { name: '“Temp” backup', lane: 1.9, start: 18, expires: Infinity }
export const copies = [
  { name: 'Original', lane: -1.9, start: 0, expires: deadline },
  { name: 'Search index', lane: 0, start: 6, expires: 21 },
  backup,
]
export type Copy = typeof backup

export const sweepHalf = 1.45
const travel = halfDepth - sweepHalf
const thickness = 0.42, body = 0.25
export const pace = 4.8
const knockback = 1.15
const warning = 1.7

// The day-20 sweep guards only the way back to the backup's first day.
export const sweeps = [
  { day: 7, phase: 0, returning: false },
  { day: 14, phase: 2.1, returning: false },
  { day: 24, phase: 0.8, returning: false },
  { day: 27, phase: 0.8 + Math.PI, returning: false },
  { day: 20, phase: 1.7, returning: true },
]

const x = (day: number) => day * dayWidth

// Course metres: x runs along the days, y runs down the three lanes on screen.
export class CopyCourse {
  stage: 'trace' | 'rewind' | 'verify' = 'trace'
  readonly checked = new Set<Copy>()
  readonly position = { x: 0, y: 0 }
  private turn = 0
  private knock?: { x: number }
  private replay = 0

  get day() {
    if (this.stage === 'verify') return Math.min(deadline, backup.start + this.replay * 6)
    return clamp(this.position.x / dayWidth, 0, deadline)
  }

  get stunned() { return !!this.knock }

  expiry(copy: Copy) {
    return copy === backup && this.stage === 'verify' ? deadline : copy.expires
  }

  private get rate() { return this.stage === 'trace' ? 2 : 2.6 }

  get activeSweeps() { return sweeps.filter(sweep => !sweep.returning || this.stage === 'rewind') }

  sweepAt(sweep: typeof sweeps[number], ahead = 0) {
    return travel * Math.sin(this.turn + ahead * this.rate + sweep.phase)
  }

  private blocks(sweep: typeof sweeps[number], y: number, ahead = 0) {
    return Math.abs(y - this.sweepAt(sweep, ahead)) < sweepHalf + body
  }

  // Only the nearest sweep on the way to the target counts. Speed is Miles's own, along the days.
  hazard(speed = pace) {
    const { target } = this
    const heading = Math.sign(x(target.day) - this.position.x)
    const ahead = (sweep: typeof sweeps[number]) => (x(sweep.day) - this.position.x) * heading
    const [sweep] = this.activeSweeps
      .filter(item => ahead(item) > 0 && ahead(item) < warning && (x(target.day) - x(item.day)) * heading > 0)
      .sort((a, b) => ahead(a) - ahead(b))
    if (!sweep) return
    if (Math.abs(this.position.y) < 1.2) return 'around'
    const enter = Math.max(0, (ahead(sweep) - thickness) / speed - 0.05)
    const leave = (ahead(sweep) + thickness) / speed + 0.2
    for (let t = enter; t <= leave; t += 0.04) if (this.blocks(sweep, this.position.y, t)) return 'wait'
    return 'clear'
  }

  get detour() {
    return (this.target.copy.lane || this.position.y) > 0 ? 'DOWN' : 'UP'
  }

  get target() {
    if (this.stage !== 'trace') return { copy: backup, day: backup.start }
    const copy = [copies[1], copies[0], backup].find(item => !this.checked.has(item)) ?? backup
    return { copy, day: Math.min(deadline, copy.expires) }
  }

  get origin() {
    return copies.find(copy => Math.hypot(x(copy.start) - this.position.x, copy.lane - this.position.y) < 1)
  }

  get direction() {
    const { copy, day } = this.target
    const dx = x(day) - this.position.x, dy = copy.lane - this.position.y
    return [Math.abs(dy) > 0.5 ? dy > 0 ? 'DOWN' : 'UP' : '', Math.abs(dx) > 0.5 ? dx > 0 ? 'RIGHT' : 'LEFT' : '']
      .filter(Boolean).join(' + ')
  }

  constrain(px: number, py: number) {
    return { x: clamp(px, -0.5, x(deadline) + 0.3), y: clamp(py, 0.3 - halfDepth, halfDepth - 0.3) }
  }

  // The mission moves Miles between begin and settle.
  begin(dt: number) {
    this.turn += dt * this.rate
    if (!this.knock) return false
    this.position.x = approach(this.position.x, this.knock.x, dt * 5)
    if (this.position.x === this.knock.x) this.knock = undefined
    return true
  }

  settle(px: number, py: number): 'hit' | Copy | undefined {
    const from = this.position.x
    this.position.x = px
    this.position.y = py
    for (const sweep of this.activeSweeps) {
      const at = x(sweep.day)
      if (Math.abs(px - at) > thickness || !this.blocks(sweep, py)) continue
      this.knock = { x: this.constrain(at + (Math.sign(from - at) || 1) * knockback, py).x }
      return 'hit'
    }
    if (this.stage !== 'trace') return
    const copy = copies.find(item => !this.checked.has(item)
      && Math.hypot(x(Math.min(deadline, item.expires)) - px, item.lane - py) < 0.85)
    if (!copy) return
    this.checked.add(copy)
    if (this.checked.size === copies.length) this.stage = 'rewind'
    return copy
  }

  verify(time: number) {
    this.stage = 'verify'
    this.replay = time
  }
}
