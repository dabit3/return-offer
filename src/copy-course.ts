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

export const laneWidth = 1.9
export const pace = 4.8
export const lead = 6.5
const thickness = 0.35, slack = 0.85
const stun = 0.8
const laneHold = 0.45, brake = 1.2

export interface Gate { day: number, lane: number }
export const gates: Record<'trace' | 'rewind', Gate[]> = {
  trace: [[4, -1], [8, 1], [12, 0], [16, -1], [24, 1], [27, 0]].map(([day, lane]) => ({ day, lane: lane * laneWidth })),
  rewind: [[27, 0], [24, -1], [21, 1]].map(([day, lane]) => ({ day, lane: lane * laneWidth })),
}
// The purge stops short of each finish so reading a prompt there is safe.
const chase = { trace: { speed: 2.9, stop: 28 }, rewind: { speed: 2.6, stop: 20.2 } }

const x = (day: number) => day * dayWidth

// Course metres: x runs along the days, y runs down the three lanes on screen.
export class CopyCourse {
  stage: 'trace' | 'rewind' | 'verify' = 'trace'
  readonly checked = new Set<Copy>()
  readonly position = { x: 0, y: 0 }
  readonly passed = new Set<Gate>()
  front = -lead
  private started = false
  private hit?: { cause: 'gate' | 'purge', to: number, left: number }
  private held?: { lane: number, left: number }
  private replay = 0

  get day() {
    if (this.stage === 'verify') return Math.min(deadline, backup.start + this.replay * 6)
    return clamp(this.position.x / dayWidth, 0, deadline)
  }

  get stunned() { return this.hit?.cause }

  expiry(copy: Copy) {
    return copy === backup && this.stage === 'verify' ? deadline : copy.expires
  }

  get heading() { return this.stage === 'trace' ? 1 : -1 }

  get gates() { return this.stage === 'verify' ? [] : gates[this.stage] }

  private ahead(day: number) { return (x(day) - this.position.x) * this.heading }

  // Only position decides the next gate, so its prompt never changes while Miles stands still.
  get gate() {
    const goal = this.ahead(this.target.day)
    return this.gates.find(({ day }) => this.ahead(day) > -thickness && this.ahead(day) < goal)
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
    const { gate, target } = this
    const dx = x(gate?.day ?? target.day) - this.position.x
    const dy = (gate?.lane ?? target.copy.lane) - this.position.y
    const across = Math.abs(dy) > 0.5
    const along = Math.abs(dx) > (gate && across ? thickness + Math.abs(dy) + brake : 0.5) || (gate && !across)
    return [across ? dy > 0 ? 'DOWN' : 'UP' : '', along ? (gate ? this.heading : dx) > 0 ? 'RIGHT' : 'LEFT' : '']
      .filter(Boolean).join(' + ')
  }

  // Miles settles briefly in the open lane, so momentum or a late key release can't carry him past it.
  steer(px: number, py: number) {
    const from = this.position.y
    const lane = this.gate?.lane ?? this.target.copy.lane
    if (Math.abs(from - lane) > 0.01 && (from - lane) * (py - lane) < 0) this.held = { lane, left: laneHold }
    return this.constrain(px, this.held?.lane ?? py)
  }

  constrain(px: number, py: number) {
    return { x: clamp(px, -0.5, x(deadline) + 0.3), y: clamp(py, 0.3 - halfDepth, halfDepth - 0.3) }
  }

  private retreat(gap: number) {
    const back = this.position.x - gap * this.heading
    this.front = this.heading > 0 ? Math.min(this.front, back) : Math.max(this.front, back)
  }

  // The mission moves Miles between begin and settle.
  begin(dt: number) {
    if (this.held && (this.held.left -= dt) <= 0) this.held = undefined
    if (this.hit) {
      this.hit.left -= dt
      this.position.x = approach(this.position.x, this.hit.to, dt * 5)
      if (this.hit.left <= 0) this.hit = undefined
      return true
    }
    if (this.stage === 'verify') return false
    const { heading, stage } = this
    this.started ||= (this.position.x - (stage === 'trace' ? 0 : x(deadline))) * heading > 1.2
    if (this.started) {
      const { speed, stop } = chase[stage]
      const reach = Math.max(this.front * heading + speed * dt, this.position.x * heading - lead)
      // It backs off a copy Miles ran past, so he can always return for it.
      const missed = this.ahead(this.target.day) < -1 ? x(this.target.day) * heading - lead : Infinity
      this.front = heading * Math.min(reach, x(stop) * heading, missed)
    }
    return false
  }

  settle(px: number, py: number): 'gate' | 'purge' | Copy | undefined {
    const from = this.position.x
    this.position.x = px
    this.position.y = py
    // A passed gate stays down until Miles is back in front of it.
    for (const gate of this.gates) {
      if (this.ahead(gate.day) <= -thickness) this.passed.add(gate)
      else if (this.ahead(gate.day) >= thickness) this.passed.delete(gate)
    }
    const gate = this.gates.find(item => !this.passed.has(item)
      && Math.abs(this.ahead(item.day)) < thickness && Math.abs(py - item.lane) > slack)
    if (gate) {
      const side = Math.sign(from - x(gate.day)) || -this.heading
      this.hit = { cause: 'gate', to: this.constrain(x(gate.day) + side, py).x, left: stun }
      this.retreat(4.5)
      return 'gate'
    }
    if ((px - this.front) * this.heading < 0.3) {
      this.hit = { cause: 'purge', to: px, left: stun }
      this.retreat(5.5)
      return 'purge'
    }
    if (this.stage !== 'trace') return
    const copy = copies.find(item => !this.checked.has(item)
      && Math.hypot(x(Math.min(deadline, item.expires)) - px, item.lane - py) < 0.85)
    if (!copy) return
    this.checked.add(copy)
    if (this.checked.size === copies.length) {
      this.stage = 'rewind'
      this.started = false
      this.passed.clear()
      this.front = x(deadline) + lead
    } else this.retreat(lead)
    return copy
  }

  verify(time: number) {
    this.stage = 'verify'
    this.replay = time
  }
}
