import { readSprint, type Sprint } from './sprint'

export const plans = [
  { name: 'Quarter hire', monthly: 60 },
  { name: 'Flex cloud', monthly: 40 },
]
export const counters = ['Dispatch', 'Support', 'Shift'] as const
// Each person at a counter speaks for a group of field crews.
export const crewsPerGroup = 10
export const lineLimit = 3
export const walkoutLimit = 3
export const burstPrice = 40
export const helperLine = 1
export const patience = 11
const months = 3
const baseBurn = 40
export const reserve = baseBurn * 12
const serveSeconds = 0.6
const helperSeconds = 1.8
const burstSeconds = 1.2
const burstServe = 0.24
const lull = 0.9

type Arrival = readonly [at: number, line: number]
// Demand per month is 60, 120 and 50 crews. A cleared month starts the next one early.
export const quarter = [
  { name: 'Renewals', arrivals: [[0, 1], [0.5, 1], [2.2, 0], [2.7, 0], [4.6, 2], [5.1, 2]] },
  { name: 'Early launch', arrivals: [
    [0, 2], [0.4, 2], [1.2, 0], [1.6, 0], [2.6, 1], [3.2, 1], [3.8, 0], [4.3, 2], [5, 2], [5.8, 0], [6.3, 0], [6.8, 1],
  ] },
  { name: 'Rollout stalls', arrivals: [[0, 1], [0.5, 1], [1.4, 0], [2.4, 2], [2.9, 2]] },
] as const satisfies readonly { name: string, arrivals: readonly Arrival[] }[]
export const practiceLine = 0

export interface CrewEvents {
  joined(line: number, slot: number): void
  served(line: number, by: 'miles' | 'helper' | 'burst'): void
  walked(line: number): void
}

const none: CrewEvents = { joined() {}, served() {}, walked() {} }

// The quarter in groups of crews. Miles serves the counter he stands at.
export class CrewLines {
  readonly sprint?: Sprint
  readonly openingCash: number
  readonly lines: number[][] = [[], [], []]
  readonly work = [0, 0, 0]
  readonly slow?: { month: number, line: number, name: string }
  plan?: typeof plans[number]
  month = -1
  served = 0
  walkouts = 0
  burst = 0
  helperWork = 0
  private time = 0
  private arrived = 0
  private readonly held = [0, 0, 0]
  private spent = 0
  private rested = 0

  constructor(sprint?: Sprint, private events: CrewEvents = none) {
    this.sprint = readSprint(sprint)
    this.openingCash = this.sprint?.buyer ? 840 : 720
    if (this.sprint?.buyer) {
      this.slow = this.sprint.deferred === 'dispatch'
        ? { month: 1, line: 0, name: 'Dispatch jam' }
        : { month: 2, line: 2, name: 'Shift gap' }
    }
  }

  cashAfter(plan: typeof plans[number]) { return this.openingCash - plan.monthly * months }
  burstBudget(plan: typeof plans[number]) { return Math.floor((this.cashAfter(plan) - reserve) / burstPrice) }
  get cash() { return this.plan ? this.cashAfter(this.plan) - this.spent : this.openingCash }
  get bursts() { return this.plan && !this.helper ? Math.max(0, Math.floor((this.cash - reserve) / burstPrice)) : 0 }
  get helper() { return this.plan === plans[0] }
  // Mission 17's deferred crews are already in line at the counter it left unfixed.
  get backlog() { return this.sprint?.buyer ? Math.ceil(this.sprint.crews / crewsPerGroup) : 0 }
  get backlogLine() { return this.slow?.line ?? -1 }
  get total() { return this.backlog + quarter.reduce((sum, month) => sum + month.arrivals.length, 0) }
  get progress() { return this.plan ? (this.served + this.walkouts) / this.total : 0 }
  get queued() { return this.lines.reduce((sum, line) => sum + line.length, 0) }
  get done() { return this.month >= quarter.length }
  get monthName() { return quarter[Math.min(this.month, quarter.length - 1)]?.name ?? '' }
  get crews() {
    const arrived = this.served * crewsPerGroup
    // Report the exact sprint backlog rather than rounding it up to whole groups.
    return this.sprint?.buyer && this.served >= this.backlog
      ? arrived - this.backlog * crewsPerGroup + this.sprint.crews : arrived
  }

  slowed(line: number) { return !!this.slow && this.slow.month === this.month && this.slow.line === line }

  // The oldest group at the front of each line, as a fraction of its patience.
  strain(line: number) { return (this.lines[line][0] ?? 0) / patience }

  urgent(line: number) { return this.strain(line) > 0.5 }
  secondsLeft(line: number) { return Math.ceil(patience - (this.lines[line][0] ?? 0)) }

  get busiest() {
    let best = -1
    for (const [i, line] of this.lines.entries()) if (line.length && (best < 0 || line[0] > this.lines[best][0])) best = i
    return best
  }

  join(line: number) {
    if (this.lines[line].length >= lineLimit) return false
    this.lines[line].push(0)
    this.events.joined(line, this.lines[line].length - 1)
    return true
  }

  open(plan: typeof plans[number]) {
    this.plan = plan
    this.month = this.arrived = this.rested = 0
    // Leave a beat to reach the crews still waiting from the sprint.
    this.time = this.backlog ? -2 : -lull
    for (let i = 0; i < this.backlog; i++) this.join(this.backlogLine)
  }

  rent() {
    if (!this.bursts || !this.queued || this.burst > 0) return false
    this.spent += burstPrice
    this.burst = burstSeconds
    return true
  }

  private serve(line: number, by: 'miles' | 'helper' | 'burst') {
    this.lines[line].shift()
    this.work[line] = 0
    if (this.plan) this.served++
    this.events.served(line, by)
  }

  // Returns true when a group walks out.
  advance(dt: number, at: number) {
    let walked = false
    this.burst = Math.max(0, this.burst - dt)
    for (const [i, line] of this.lines.entries()) {
      if (this.plan) for (let j = 0; j < line.length; j++) line[j] += dt
      const seconds = this.burst ? burstServe : serveSeconds * (this.slowed(i) ? 1.6 : 1)
      if (!line.length || (i !== at && !this.burst)) this.work[i] = 0
      else {
        this.work[i] += dt / seconds
        if (this.work[i] >= 1) this.serve(i, this.burst ? 'burst' : 'miles')
      }
      if (line[0] >= patience) {
        line.shift()
        // One walkout buys the rest of the line time, so a full line never leaves together.
        for (let j = 0; j < line.length; j++) line[j] = Math.min(line[j], patience / 2)
        this.work[i] = 0
        this.walkouts++
        walked = true
        this.events.walked(i)
      }
    }
    if (!this.plan || this.done) return walked
    if (this.helper && this.lines[helperLine].length) {
      this.helperWork += dt / helperSeconds
      if (this.helperWork >= 1) {
        this.helperWork = 0
        this.serve(helperLine, 'helper')
      }
    } else this.helperWork = 0

    this.time += dt
    const { arrivals } = quarter[this.month]
    while (this.arrived < arrivals.length && this.time >= arrivals[this.arrived][0]) {
      this.held[arrivals[this.arrived++][1]]++
    }
    // A full line holds its own arrivals back until there is room.
    for (const i of this.held.keys()) while (this.held[i] && this.join(i)) this.held[i]--
    this.rested = this.arrived === arrivals.length && !this.queued ? this.rested + dt : 0
    if (this.rested && (this.rested >= lull || this.month === quarter.length - 1)) {
      this.month++
      this.time = this.arrived = this.rested = 0
    }
    return walked
  }
}
