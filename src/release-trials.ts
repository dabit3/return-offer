import { approach, clamp, type Point } from './math'

// Room coordinates in metres. The release board is toward negative Z.
export const aisle = 2.4
export const loadingLine = 3.4
// The cart rolls on the camera side, so the player never hides a landing.
export const cartOffset = -0.6
export const photoMark = -0.5
export const sneakPace = 1.2

const fallTime = 1.45
// The next wave starts sooner as the cart fills, until two are in the air at once.
const slowest = 1.45
const fastest = 1
const reach = 2
const guard = 0.8

// Each wave offers an easy small weight or a far big one. NaNs guard the big one, then both.
type Wave = 'small' | 'both' | 'guarded' | 'pinched'
const lesson: Wave[] = ['small', 'small', 'both']
const waves: Wave[] = ['guarded', 'guarded', 'pinched', 'both', 'guarded', 'pinched']

export interface Plate { x: number, size: number, bad: boolean, fall: number }

export class WeightDrop {
  readonly goal = 15
  stack: number[] = []
  feedback = ''
  // Plates of one wave sit together, oldest wave and small weight first.
  plates: Plate[] = []
  // What the last landing did, for the cart's reaction.
  last: { event: 'caught' | 'corrupt' | 'missed', ago: number, lost?: number } = { event: 'missed', ago: Infinity }
  private wave = 0
  private started = false
  private next = 0.4

  get loaded() { return this.stack.reduce((sum, size) => sum + size, 0) }
  get complete() { return this.loaded >= this.goal }

  private launch(cart: number) {
    const kind = lesson[this.wave] ?? waves[(this.wave - lesson.length) % waves.length]
    // The big weight goes where there is room. The small one lands on the other side, or on the way.
    const far = Math.abs(cart) < 0.3 ? (this.wave % 2 ? -1 : 1) : -Math.sign(cart)
    const split = Math.abs(cart - far * 1.15) <= reach
    const small = cart + (split ? -far : far) * 1.15
    const big = cart + far * (split ? 2.1 : 3.2)
    const add = (x: number, size: number) => this.plates.push({ x, size, bad: !size, fall: 0 })
    add(small, 1)
    if (kind !== 'small') add(big, 3)
    if (kind === 'guarded' || kind === 'pinched') add(big - far * guard, 0)
    if (kind === 'pinched') add(small - Math.sign(small - cart) * guard, 0)
    this.wave++
  }

  step(dt: number, cart: number) {
    this.last.ago += dt
    this.next -= dt
    if (this.next <= 0) {
      this.launch(cart)
      this.next += slowest + (fastest - slowest) * Math.min(1, this.loaded / this.goal)
    }
    for (const plate of this.plates) plate.fall += dt / fallTime
    const landed = this.plates.filter(plate => plate.fall >= 1)
    if (!landed.length) return
    this.plates = this.plates.filter(plate => plate.fall < 1)
    const under = landed.filter(plate => Math.abs(plate.x - cart) < (plate.bad ? 0.55 : 0.68))
    const caught = under.find(plate => !plate.bad)
    if (!caught && !this.started) {
      // Drops are free practice until the first catch.
      this.wave = this.plates.length ? 1 : 0
      this.feedback = 'Get under the green ring before the weight lands.'
      return
    }
    this.started = true
    if (under.some(plate => plate.bad)) {
      const lost = this.stack.pop()
      this.last = { event: 'corrupt', ago: 0, lost }
      this.feedback = lost ? 'NaN! It knocked off your top weight.' : 'That was a NaN. Dodge the red rings.'
    } else if (caught) {
      this.stack.push(caught.size)
      this.last = { event: 'caught', ago: 0 }
      this.feedback = ''
    } else {
      this.last = { event: 'missed', ago: 0 }
      this.feedback = 'Missed. Get under a green ring.'
    }
    return this.last.event
  }
}

export type Gaze = 'away' | 'waking' | 'watching'
const naps = [1, 1.4, 1.1, 1.6]
const wakeTime = 0.65
const watchTime = 1.35
const reaction = 0.3

// The model behaves only while it can see the tester.
export class EvalWatch {
  gaze: Gaze = 'watching'
  // The first look is a free demonstration.
  private left = 1.1
  private nap = 0
  private demo = true
  private knock = 0
  private watched = 0

  get knocked() { return this.knock > 0 }

  step(dt: number, speed: number) {
    this.knock = Math.max(0, this.knock - dt)
    this.left -= dt
    if (this.left <= 0) {
      if (this.gaze === 'watching') {
        this.gaze = 'away'
        this.left += naps[this.nap++ % naps.length]
        this.demo = false
      } else if (this.gaze === 'away') {
        this.gaze = 'waking'
        this.left += wakeTime
      } else {
        this.gaze = 'watching'
        this.left += watchTime
        this.watched = 0
      }
    }
    if (this.gaze !== 'watching') return false
    this.watched += dt
    if (this.demo || this.knocked || this.watched < reaction || speed < 0.45) return false
    this.knock = 0.8
    this.left = 1.3
    this.watched = -this.knock
    return true
  }
}

export const plug: Point = { x: 0, z: -1.5 }
export const relays: readonly Point[] = [{ x: 0, z: -4.9 }, { x: -1.75, z: -2.7 }, { x: 1.75, z: -3.3 }]
export const cableZone = { near: 1.2, far: -7.2 }
export const cableSegments = 260
const spacing = 0.22
const contactRadius = 0.75
// Reaches past the painted ring, so a player stopping at its edge still connects.
const relayRadius = 0.95

const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)

export function crosses(a: Point, b: Point, c: Point, d: Point) {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

const near = (a: Point, b: Point, radius = contactRadius) => Math.hypot(a.x - b.x, a.z - b.z) < radius

export class CableRun {
  points: Point[] = []
  linked = 0
  feedback = ''

  get attached() { return this.points.length > 0 }
  get complete() { return this.linked >= relays.length }
  get target() { return this.attached ? relays[Math.min(this.linked, relays.length - 1)] : plug }

  step(player: Point): 'attached' | 'linked' | 'short' | undefined {
    if (this.complete) return
    const p = { x: player.x, z: player.z }
    if (!this.attached) {
      if (!near(p, plug)) return
      this.points = [{ ...plug }]
      this.feedback = ''
      return 'attached'
    }
    const last = this.points.at(-1)!
    // Let the player walk past the plug before the first piece goes down.
    const gap = this.points.length > 1 ? spacing : contactRadius + 0.05
    if (Math.hypot(p.x - last.x, p.z - last.z) >= gap) {
      const { points } = this
      // The newest pieces are still in the player's hands, so turning on the spot is safe.
      for (let i = 1; i < points.length - 3; i++) {
        if (!crosses(last, p, points[i - 1], points[i])) continue
        return this.short('Cables crossed. Go back to the plug.')
      }
      if (points.length > cableSegments) return this.short('Out of cable. Go back to the plug.')
      points.push(p)
    }
    if (!near(p, this.target, relayRadius)) return
    this.linked++
    return 'linked'
  }

  private short(feedback: string) {
    this.points = []
    this.linked = 0
    this.feedback = feedback
    return 'short' as const
  }
}

// Slide onto a stage's track instead of turning the player to face it.
export function track(from: number, to: Point, dt: number, bounds: { x: number, near: number, far: number }): Point {
  const z = clamp(to.z, bounds.far, bounds.near)
  const outside = from > bounds.near + 0.01 || from < bounds.far - 0.01
  return { x: clamp(to.x, -bounds.x, bounds.x), z: outside ? approach(from, z, dt * 5) : z }
}
