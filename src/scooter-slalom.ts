import { recordKeys } from './player-history'
import type { Objective } from './assignment'
import { roadPose, type City } from './city'
import type { Place } from './locations'
import { distance, type Point } from './math'
import { hustlePay } from './wallet'

export const slalomLimit = 20
export const slalomKey = recordKeys.slalom
const title = 'E-Scooter Slalom'
const startRadius = 2.1
const gateRadius = 1.05
const places = 3
const bestTimes = (times: unknown[]) => times.filter((time): time is number =>
  typeof time === 'number' && Number.isFinite(time) && time > 0 && time < slalomLimit)
  .sort((a, b) => a - b).slice(0, places)
const formatTime = (time: number) => time.toFixed(2) + 's'

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
type Gate = Point & { callout: string }
type Gates = readonly [Gate, ...Gate[]]

export function slalomCourse(city: City) {
  const street = city.streets.get('13066000')!
  const at = (s: number, side: number) => roadPose(street, s, side)
  const start = at(36, 9.5)
  const stops = [
    { s: 44, lane: 11.35, obstacle: 8.85, kind: 'scooter', callout: 'PARKED IN PRODUCTION' },
    { s: 54, lane: 8.75, obstacle: 11.5, kind: 'matcha', callout: 'MATCHA QUEUE BYPASSED' },
    { s: 64, lane: 11.35, obstacle: 8.85, kind: 'board', callout: 'YOU DODGED THE PIVOT' },
    { s: 74, lane: 9.85, obstacle: 11.5, kind: 'scooter', callout: 'SURGE PRICING EVADED' },
  ] as const
  const gate = (stop: typeof stops[number]) => ({ ...at(stop.s, stop.lane), callout: stop.callout })
  const [a, b, c, d] = stops
  const finish = { ...at(82, 9.65), callout: '' }
  const gates = [gate(a), gate(b), gate(c), gate(d), finish] satisfies Gates
  return { start, gates, obstacles: stops.map(stop => ({ ...at(stop.s, stop.obstacle), kind: stop.kind })) }
}

export class ScooterSlalom {
  readonly place: Place
  private scores: number[] = []
  private unsaved: number[] = []
  private run?: { elapsed: number, gate: number, cue: string }
  result?: { text: string, failed: boolean, remaining: number, pay?: number }

  constructor(start: Point & { yaw: number }, private gates: Gates, private storage?: StorageAccess) {
    this.place = {
      ...start, id: 'scooter-slalom', name: title, area: 'Valencia St · Side hustle', type: 'place',
      keywords: 'Mission District Valencia Street e-scooter race leaderboard', pitch: -0.16,
    }
    this.scores = this.readScores() ?? []
  }

  private readScores() {
    try {
      const text = this.storage?.getItem(slalomKey)
      if (text == null) return
      const saved: unknown = JSON.parse(text)
      if (Array.isArray(saved)) return bestTimes(saved)
    } catch {
      // Storage may be unavailable; scores still work for this visit.
    }
  }

  cancel() {
    this.run = this.result = undefined
  }

  get best() { return this.scores[0] }
  get running() { return !!this.run }

  start(point: Point) {
    if (this.run || distance(point, this.place) >= startRadius) return false
    this.result = undefined
    this.run = { elapsed: 0, gate: 0, cue: 'DODGE THE SCOOTERS' }
    return true
  }

  tick(dt: number, point?: Point) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    const run = this.run
    if (!run) return
    if (!point || (run.elapsed += dt) >= slalomLimit) {
      this.cancel()
      this.result = {
        text: point ? 'Time’s up · Try again at the start' : 'No rideshares · Try again on foot',
        failed: true, remaining: 6,
      }
      return 'failed'
    }
    const gate = this.gates[run.gate]
    if (distance(point, gate) >= gateRadius) return
    run.gate++
    if (run.gate < this.gates.length) {
      run.cue = gate.callout
      return 'gate'
    }
    const elapsed = run.elapsed
    const saved = this.readScores()
    const scores = saved ? bestTimes([...saved, ...this.unsaved]) : this.scores
    const record = scores[0] === undefined || elapsed < scores[0]
    this.scores = bestTimes([...scores, elapsed])
    try {
      this.storage?.setItem(slalomKey, JSON.stringify(this.scores))
      this.unsaved = []
    } catch {
      this.unsaved = bestTimes([...this.unsaved, elapsed])
    }
    this.cancel()
    this.result = {
      text: 'Valencia cleared · ' + formatTime(elapsed) + (record ? ' · New best!' : ''),
      pay: hustlePay(elapsed, slalomLimit), failed: false, remaining: 8,
    }
    return 'finished'
  }

  objective(point: Point, onFoot: boolean, speaking: boolean): Objective | undefined {
    const leaderboard = this.scores.map((time, i) => `${i + 1}. ${formatTime(time)}`).join('   /   ')
    if (this.run) {
      const { elapsed, gate, cue } = this.run
      return {
        title, goal: gate === this.gates.length - 1 ? 'Sprint through the finish' : `Hit the green markers · ${gate}/${this.gates.length - 1}`,
        cue: { text: cue }, seconds: slalomLimit - elapsed, progress: 1 - elapsed / slalomLimit,
        destination: this.gates[gate], lift: 0.75, direct: true,
      }
    }
    const atStart = onFoot && distance(point, this.place) < startRadius
    if (atStart || this.result && !this.result.failed) return {
      title, goal: leaderboard ? 'Best times · ' + leaderboard : '20 seconds · Hit the green markers',
      prompt: atStart && !speaking ? this.scores.length ? 'Run again' : 'Start sprint' : undefined,
    }
  }
}
