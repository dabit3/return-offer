import { clamp } from './math'

// Metres on the floor: x runs right, y runs down the screen toward the camera.
export const halfWidth = 8
export const halfDepth = 3.8
export const pace = 6
export const limit = 9
const reach = 1, fuse = 11, spook = 2.4, flee = 3, stroll = 1.3
const padReach = 0.95
export const killTime = 0.8
const stun = 0.7, pause = 1.3

export interface Spot { x: number, y: number }
export interface Loose extends Spot { id: number, heading: number, left: number, spooked: boolean, born: number }
export interface Kept extends Spot { top: number, bottom: number, way: number, speed: number, dodged: number }
export interface Machine extends Spot { next: number, every: number, kill: number, off: boolean }

interface Wave { loose: Spot[], kept: Omit<Kept, 'y' | 'way' | 'dodged'>[], machines: { x: number, y: number, first: number, every: number }[] }
const patrol = (x: number, speed: number) => ({ x, top: 0.6 - halfDepth, bottom: halfDepth - 0.6, speed })
const wide = halfWidth - 1.3, tall = halfDepth - 0.9
export const waves: Wave[] = [
  { loose: [{ x: -1, y: -2.4 }, { x: 4, y: 1.6 }, { x: 6, y: -1.8 }], kept: [], machines: [] },
  { loose: [{ x: 1.4, y: 2.2 }, { x: -3.6, y: -2 }], kept: [patrol(0, 1.7)],
    machines: [{ x: -wide, y: -tall, first: 1.2, every: 4.8 }, { x: wide, y: tall, first: 2.4, every: 4.8 }] },
  { loose: [{ x: -2, y: 0.4 }, { x: 5, y: 0 }], kept: [patrol(-2.7, 2.1), patrol(2.7, 2.1)],
    machines: [{ x: wide, y: -tall, first: 1.2, every: 5.4 }, { x: -wide, y: tall, first: 3, every: 5.4 },
      { x: 0, y: -tall, first: 4.8, every: 5.4 }] },
]

export type ChaseEvent = 'shred' | 'split' | 'print' | 'kill' | 'bump' | 'leak' | 'wave' | 'done'

export class CopyChase {
  wave = 0
  loose: Loose[] = []
  kept: Kept[] = []
  machines: Machine[] = []
  readonly position: Spot = { x: 0, y: 0 }
  shredded = 0
  // Counts down before each wave, so its new pieces can be read first.
  ready = pause
  stunned = 0
  leaked = false
  finished = false
  private seed = 204
  private ids = 0
  private clock = 0
  private shove: Spot = { x: 0, y: 0 }

  constructor() { this.deal() }

  private random() {
    this.seed = Math.imul(this.seed, 48271) % 2147483647
    return (this.seed >>> 0) / 4294967296
  }

  private add(x: number, y: number, left: number, heading = this.random() * Math.PI * 2) {
    this.loose.push({ id: this.ids++, x, y, heading, left, spooked: false, born: this.clock })
  }

  private deal(shut: boolean[] = []) {
    const { loose, kept, machines } = waves[this.wave]
    this.loose = []
    loose.forEach(({ x, y }, i) => this.add(x, y, fuse - 1.6 + i * 1.5))
    this.kept = kept.map((item, i) => ({ ...item, y: i % 2 ? item.bottom : item.top, way: i % 2 ? -1 : 1, dodged: 0 }))
    this.machines = machines.map(({ first, ...item }, i) => ({ ...item, next: first, kill: 0, off: shut[i] ?? false }))
    this.ready = pause
  }

  get frozen() { return this.stunned > 0 }
  get day() {
    if (this.finished) return 30
    const { machines } = this
    const part = machines.length ? machines.filter(item => item.off).length / (machines.length + 1) : 0
    return Math.floor((this.wave + part) * 10)
  }

  constrain(x: number, y: number) {
    return { x: clamp(x, 0.35 - halfWidth, halfWidth - 0.35), y: clamp(y, 0.35 - halfDepth, halfDepth - 0.35) }
  }

  // The mission moves Miles first, unless he is stunned.
  step(dt: number, x: number, y: number): ChaseEvent[] {
    const events: ChaseEvent[] = []
    this.clock += dt
    if (this.stunned > 0) {
      this.stunned -= dt
      Object.assign(this.position, this.constrain(this.position.x + this.shove.x * dt, this.position.y + this.shove.y * dt))
      if (this.stunned <= 0 && this.leaked) {
        this.leaked = false
        this.deal(this.machines.map(item => item.off))
        return ['wave']
      }
      if (this.leaked) return events
    } else Object.assign(this.position, { x, y })
    if (this.finished) return events
    if (this.ready > 0) {
      this.ready -= dt
      return events
    }
    this.runKept(dt, events)
    this.runMachines(dt, events)
    this.runLoose(dt, events)
    if (this.loose.length >= limit) {
      this.leaked = true
      this.stunned = 1.8
      this.shove = { x: 0, y: 0 }
      events.push('leak')
    } else if (!this.loose.length && this.machines.every(item => item.off)) {
      if (this.wave === waves.length - 1) {
        this.finished = true
        events.push('done')
      } else {
        this.wave++
        this.deal()
        events.push('wave')
      }
    }
    return events
  }

  private runKept(dt: number, events: ChaseEvent[]) {
    for (const item of this.kept) {
      item.dodged -= dt
      item.y += item.way * item.speed * dt
      if (item.y > item.bottom || item.y < item.top) {
        item.y = clamp(item.y, item.top, item.bottom)
        item.way *= -1
      }
      const dx = this.position.x - item.x, dy = this.position.y - item.y
      if (this.stunned > 0 || item.dodged > 0 || Math.hypot(dx, dy) > 0.8) continue
      item.dodged = 1.6
      this.stunned = stun
      const side = Math.sign(dx) || 1
      this.shove = { x: side * 2.4, y: 0 }
      events.push('bump')
    }
  }

  private runMachines(dt: number, events: ChaseEvent[]) {
    for (const item of this.machines) {
      if (item.off) continue
      const on = this.stunned <= 0 && Math.hypot(this.position.x - item.x, this.position.y - item.y) < padReach
      item.kill = clamp(item.kill + (on ? dt : -dt * 0.35), 0, killTime)
      if (item.kill >= killTime) {
        item.off = true
        events.push('kill')
        continue
      }
      if (on) continue
      item.next -= dt
      if (item.next > 0) continue
      item.next += item.every
      const inward = Math.atan2(-item.y, -item.x) + (this.random() - 0.5) * 1.2
      this.add(item.x + Math.cos(inward), item.y + Math.sin(inward), fuse, inward)
      events.push('print')
    }
  }

  private runLoose(dt: number, events: ChaseEvent[]) {
    const { position } = this
    const born: Loose[] = []
    this.loose = this.loose.filter(item => {
      const dx = item.x - position.x, dy = item.y - position.y
      const gap = Math.hypot(dx, dy)
      if (gap < reach && this.stunned <= 0) {
        this.shredded++
        events.push('shred')
        return false
      }
      item.spooked = gap < spook
      let want = item.heading + (this.random() - 0.5) * 5 * dt
      if (item.spooked) want = Math.atan2(dy, dx)
      const delta = Math.atan2(Math.sin(want - item.heading), Math.cos(want - item.heading))
      item.heading += clamp(delta, -7 * dt, 7 * dt)
      const speed = item.spooked ? flee : stroll
      const nx = item.x + Math.cos(item.heading) * speed * dt, ny = item.y + Math.sin(item.heading) * speed * dt
      const edgeX = halfWidth - 0.5, edgeY = halfDepth - 0.5
      if (Math.abs(nx) > edgeX) item.heading = Math.PI - item.heading
      if (Math.abs(ny) > edgeY) item.heading = -item.heading
      item.x = clamp(nx, -edgeX, edgeX)
      item.y = clamp(ny, -edgeY, edgeY)
      item.left -= dt
      if (item.left <= 0) {
        item.left = fuse
        born.push({ ...item, id: this.ids++, heading: item.heading + 2.2, left: fuse + 0.7, born: this.clock })
        item.heading -= 0.9
        events.push('split')
      }
      return true
    })
    this.loose.push(...born)
  }
}
