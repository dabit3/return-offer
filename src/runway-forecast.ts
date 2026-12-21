import { readSprint, type Sprint } from './sprint'

export const plans = [
  { name: 'Quarter hire', capacity: 72, monthly: 60 },
  { name: 'Flex cloud', capacity: 42, monthly: 40 },
]
export const months = ['Renewals', 'Early launch', 'Rollout stalls']
// Three readings per month, in crews/month. The monthly averages are 60, 110 and 40.
export const demand = [36, 96, 48, 132, 60, 138, 12, 84, 24]
const secondsPerReading = 2
const secondsPerMonth = secondsPerReading * demand.length / months.length
const duration = secondsPerReading * demand.length
const baseBurn = 40
export const reserve = baseBurn * 12
export const walkout = 36
export const boostCapacity = 132
export const boostPrice = 15
const epsilon = 1e-7

export class RunwayForecast {
  readonly sprint?: Sprint
  readonly openingCash: number
  readonly outage?: { reading: number, name: string }
  private queue: number
  private served = 0
  private time = 0
  private rented = 0
  plan?: typeof plans[number]
  boosting = false

  constructor(sprint?: Sprint) {
    this.sprint = readSprint(sprint)
    this.openingCash = this.sprint?.buyer ? 840 : 720
    this.queue = this.sprint?.buyer ? this.sprint.crews : 0
    if (this.sprint?.buyer) {
      this.outage = this.sprint.deferred === 'dispatch'
        ? { reading: 3, name: 'Dispatch jam' }
        : { reading: 7, name: 'Shift gap' }
    }
  }

  // Both contracts prepay three months. Only the boost can be switched off.
  boostBudget(plan: typeof plans[number]) {
    return (this.openingCash - plan.monthly * months.length - reserve) / boostPrice
  }

  get cash() {
    return this.openingCash - (this.plan?.monthly ?? 0) * months.length - this.rented * boostPrice
  }
  get cashK() { return Math.floor(this.cash + epsilon) }
  get boostLeft() { return Math.max(0, (this.cash - reserve) / boostPrice) }
  get runway() { return this.cash / baseBurn }
  get waiting() { return Math.max(0, Math.ceil(this.queue - epsilon)) }
  get deferred() {
    return this.sprint?.buyer ? Math.max(0, this.sprint.crews - Math.floor(this.served + epsilon)) : 0
  }
  get servedCrews() { return Math.floor(this.served + epsilon) }
  get progress() { return this.time / duration }
  get remaining() { return duration - this.time }
  get month() { return Math.min(months.length - 1, Math.floor(this.time / secondsPerMonth)) }
  get reading() { return Math.min(demand.length - 1, Math.floor(this.time / secondsPerReading)) }
  get stalled() { return this.reading === this.outage?.reading }
  get warning() {
    if (!this.outage || this.reading > this.outage.reading) return
    const { name, reading } = this.outage
    if (this.stalled) return name + (this.boosting ? ' · covered' : ' · boost now')
    return name + ' in ' + (reading * secondsPerReading - this.time).toFixed(1) + 's'
  }

  capacity(plan: typeof plans[number], reading = this.reading) {
    if (this.boosting) return boostCapacity
    return this.outage?.reading === reading ? 0 : plan.capacity
  }

  advance(dt: number, boosting: boolean) {
    if (!this.plan) return
    this.boosting = boosting
    const until = Math.min(duration, this.time + dt)
    // Split frames at the forecast boundaries. Spare capacity never banks for a later rush.
    while (this.time < until) {
      const next = Math.min(until, (this.reading + 1) * secondsPerReading)
      const step = next - this.time
      if (boosting) this.rented += step
      this.queue += demand[this.reading] * step / secondsPerMonth
      const served = Math.min(this.queue, this.capacity(this.plan) * step / secondsPerMonth)
      this.queue -= served
      this.served += served
      this.time = next
      if (this.cash < reserve - epsilon) return 'Under 12 months of runway. Release boost before the meter empties.'
      if (this.waiting >= walkout) return walkout + ' crews walked. Boost before the queue fills.'
    }
    if (this.remaining < epsilon) {
      this.time = duration
      if (this.waiting) return 'Quarter closed with ' + this.waiting + (this.waiting === 1 ? ' crew' : ' crews') +
        ' waiting. Save a boost for the end.'
    }
  }
}
