import { clamp, damp, distance, type Point } from './math'
import { sprintDemand, sprintResult, type RenewalDeal, type Sprint } from './sprint'

export const launch = { x: 0, z: 5 }
export const receipt = { x: -9, z: 3 }
export const buyer = { x: 0, z: -6 }
export const radius = 2.3
// How far past a ring's edge the drone still counts, so an overlap on screen is a hit.
const overlap = 1
const departure = -4
const handoff = -6
const relaySpeed = 3.6
const feedSeconds = 1.4
const chaseSeconds = 5
const undoDelay = 1.25
const outOfRange = 'Out of range. Fly closer until the ring turns green.'
const shipped = 'Duplicate shipped: +1 error. Rescan the first boat.'
const fixes = ['dispatch', 'shift'] as const
export type Trial = typeof fixes[number] | 'buyer'

export class SprintFlight {
  readonly demand: ReturnType<typeof sprintDemand>
  readonly drone = { ...launch }
  readonly velocity = { x: 0, z: 0 }
  readonly duplicate = { x: receipt.x, z: departure }
  readonly shift = { x: 9, z: receipt.z }
  readonly slots = new Set<Trial>()
  chase = 0
  feed = 0
  private notice = ''
  private timer = 0
  private settled = 0
  private lost = false

  constructor(renewal?: RenewalDeal) {
    this.demand = sprintDemand(renewal)
  }

  get dispatch() { return this.chase || this.slots.has('dispatch') ? this.duplicate : receipt }
  get relay() { return (receipt.z - this.shift.z) / (receipt.z - handoff) }
  get stable() { return Math.hypot(this.velocity.x, this.velocity.z) < .65 }
  get full() { return this.slots.size === 2 }
  get result(): Sprint | undefined {
    if (!this.full) return
    const deferred = fixes.find(fix => !this.slots.has(fix))
    return deferred ? { buyer: true, deferred, crews: this.demand.crews[deferred] } : { buyer: false }
  }

  get impact() {
    const result = this.result
    if (result) return sprintResult(result)
    if (!this.slots.size) return this.demand.note
    if (this.slots.has('buyer')) return '+$120k secured · Choose which crew gets backup'
    const fix = this.slots.has('shift') ? 'dispatch' : 'shift'
    return 'Sell the last slot? ' + this.demand.crews[fix] + ' crews would wait on ' + fix + '.'
  }

  // The boat or pad that would respond to the action button.
  get locked(): Point | undefined {
    if (this.full && this.near(launch)) return launch
    const { target } = this
    if (!target || (this.full && !this.slots.has(target))) return
    return target === 'buyer' ? buyer : this[target]
  }

  near(point: Point) { return distance(this.drone, point) <= radius + overlap }

  get undoable() { return !!this.target && this.slots.has(this.target) && !this.settled }

  get target(): Trial | undefined {
    if (this.near(this.dispatch)) return 'dispatch'
    if (this.near(this.shift)) return 'shift'
    if (this.near(buyer)) return 'buyer'
  }

  get hint() {
    const target = this.target
    if (this.timer) return this.notice
    if (this.full && this.near(launch)) return 'Ship sprint'
    if (target && this.slots.has(target)) return this.full ? 'Fly to H to ship or undo this test' : 'Undo ' + target + ' test'
    if (this.full) return 'Return to the H pad to ship or undo a test'
    if (target === 'dispatch') return this.chase ? 'Cancel duplicate #204' : 'Scan #204, then catch its copy within ' + chaseSeconds + 's'
    if (target === 'shift') return 'Hold Test and fly forward with the shift boat'
    if (target === 'buyer') return this.stable ? 'Hold Test to stream the buyer demo' : 'Stop over the yacht to steady the feed'
    if (this.chase) return 'Catch the second #204 before it ships'
    if (this.relay && !this.slots.has('shift')) return 'Rejoin the shift boat to finish the handoff'
    if (this.lost) return shipped
    return this.slots.size ? 'Fly to one more boat' : 'Fly over two boats to test their fixes'
  }

  private notify(text: string, seconds = 1.25) {
    this.notice = text
    this.timer = seconds
  }

  advance(dt: number, right: number, forward: number, held: boolean, pressed: boolean) {
    const { drone, velocity, slots } = this
    this.timer = Math.max(0, this.timer - dt)
    this.settled = Math.max(0, this.settled - dt)
    const chasing = this.chase > 0
    if (chasing) {
      this.duplicate.z -= 1.2 * dt
      this.chase = Math.max(0, this.chase - dt)
    }
    const escort = held && this.near(this.shift) && !slots.has('shift') && !this.full
    const speed = (escort ? relaySpeed : 9) / Math.max(1, Math.hypot(right, forward))
    velocity.x = damp(velocity.x, speed * right, 9, dt)
    velocity.z = damp(velocity.z, -speed * forward, 9, dt)
    drone.x = clamp(drone.x + velocity.x * dt, -12, 12)
    drone.z = clamp(drone.z + velocity.z * dt, -9, 7)
    if (chasing && !this.chase) {
      this.lost = true
      this.notify(shipped, 3)
      return 'missed'
    }
    // Settle over a boat when the stick is released. The handoff still has to be flown.
    const { locked } = this
    if (locked && !escort && !right && !forward) {
      drone.x = damp(drone.x, locked.x, 3, dt)
      drone.z = damp(drone.z, locked.z, 3, dt)
    }

    const target = this.target
    if (target !== 'buyer' || !held || !this.stable) this.feed = 0
    if (this.full && this.near(launch) && pressed) return 'ship'
    if (target && this.notice === outOfRange) this.timer = 0
    if (!target) {
      if (pressed && !this.full && !this.lost && !this.timer) this.notify(outOfRange)
      return
    }
    if (slots.has(target)) {
      if (!pressed) return
      // A repeated tap right after a test must not throw it away.
      if (this.settled) {
        this.settled = undoDelay
        this.timer = Math.max(this.timer, undoDelay)
        return
      }
      slots.delete(target)
      if (target === 'shift') this.shift.z = receipt.z
      this.notify('Test undone. Its slot is free again.', 3)
      return 'undo'
    }
    if (this.full) {
      if (pressed) this.notify('Undo a tested boat first to free a slot.')
      return
    }
    if (target === 'dispatch') {
      if (!pressed) return
      if (!this.chase) {
        this.duplicate.z = departure
        this.chase = chaseSeconds
        this.timer = 0
        this.lost = false
        return 'scan'
      }
    } else if (target === 'shift') {
      if (!held) return
      this.shift.z = Math.max(handoff, this.shift.z - relaySpeed * dt)
      if (this.shift.z > handoff) return
    } else {
      if (!held || !this.stable) return
      this.feed = Math.min(1, this.feed + dt / feedSeconds)
      if (this.feed < 1) return
    }
    slots.add(target)
    this.settled = undoDelay
    this.lost = false
    const abandoned = this.full && target !== 'dispatch' && this.chase > 0
    if (target === 'dispatch' || this.full) this.chase = 0
    if (abandoned) {
      this.notify((target === 'buyer' ? 'Dashboard live' : 'Shift covered') + '  ·  Duplicate shipped: +1 error', 3)
      return 'missed'
    }
    this.notify(target === 'buyer' ? 'Dashboard live  ·  +$120k' :
      (target === 'shift' ? 'Shift covered' : 'Duplicate stopped') + '  ·  ' + this.demand.crews[target] + ' crews')
    return 'tested'
  }
}
