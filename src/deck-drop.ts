import { recordKeys } from './player-history'
import type { Objective } from './assignment'
import { bearing, distance, type Point } from './math'
import { hustlePay } from './wallet'

export const deckDropId = 'deck-drop'
export const deckDropTitle = 'Stealth Deck Drop'
export const deckPickup = { x: 2679.67, z: -4692.26 }
export const deckHandoff = { x: 2631.18, z: -4949.77 }
export const deckYaw = bearing(deckPickup, deckHandoff)
const pickupRadius = 4.5
const dropRadius = 11
const limit = 35
const saveKey = recordKeys.deckDrop
const leaderboard = [
  { name: 'Series A Intern', seconds: 18.4 },
  { name: 'Stealth CTO', seconds: 24.0 },
  { name: 'Sand Hill Scooter', seconds: 29.5 },
]
const checkpoints = [
  { seconds: 25, text: '25s · The deck is 4.2 GB of Figma screenshots. Nobody’s going to read it.' },
  { seconds: 15, text: '15s · The term sheet expires at the bottom of the hill.' },
  { seconds: 5, text: '5s · If anyone asks, you found that USB on the ground.' },
]

function loadBest() {
  try {
    const raw = localStorage.getItem(saveKey)
    const best = raw === null ? NaN : Number(raw)
    if (Number.isFinite(best) && best > 0 && best < limit) return best
  } catch {
    // Keep records in memory when storage is unavailable.
  }
}

export class DeckDrop {
  seconds?: number
  best = loadBest()
  result?: { text: string, failed: boolean, remaining: number, pay?: number }

  get rank() {
    if (this.best === undefined) return
    const best = Number(this.best.toFixed(1))
    return 1 + leaderboard.filter(rival => rival.seconds < best).length
  }

  private get standing() {
    return this.best === undefined ? 'Unranked' : 'Best ' + this.best.toFixed(1) + ' s  ·  #' + this.rank + '/4'
  }

  get pickupCallout() {
    const rival = leaderboard[(this.rank ?? 4) - 2]
    return 'Unencrypted USB on board. ' + (rival
      ? 'Beat ' + rival.name + ' (' + rival.seconds.toFixed(1) + ' s).'
      : 'Try not to leak your own record.')
  }

  cancel() {
    this.seconds = undefined
    this.result = undefined
  }

  tick(dt: number, callout: (text: string) => void) {
    if (this.result && (this.result.remaining -= dt) <= 0) this.result = undefined
    if (this.seconds === undefined) return false
    const previous = this.seconds
    this.seconds -= dt
    if (this.seconds <= 0) {
      this.cancel()
      this.result = { text: 'Term sheet expired  ·  Try again at pickup', failed: true, remaining: 6 }
      return true
    }
    for (const checkpoint of checkpoints) {
      if (previous > checkpoint.seconds && this.seconds <= checkpoint.seconds) callout(checkpoint.text)
    }
    return false
  }

  interact(player: Point) {
    if (this.seconds !== undefined) return this.deliver(player)
    if (distance(player, deckPickup) >= pickupRadius) return
    this.result = undefined
    this.seconds = limit
    return 'pickup'
  }

  deliver(player: Point) {
    if (this.seconds === undefined || distance(player, deckHandoff) >= dropRadius) return
    const elapsed = limit - this.seconds
    const saved = loadBest()
    if (saved !== undefined && (this.best === undefined || saved < this.best)) this.best = saved
    const record = this.best === undefined || elapsed < this.best
    if (record) {
      this.best = elapsed
      try {
        localStorage.setItem(saveKey, String(elapsed))
      } catch {
        // The in-memory best still counts for this session.
      }
    }
    this.cancel()
    this.result = {
      text: 'Deck dropped  ·  ' + elapsed.toFixed(1) + ' s  ·  ' + this.standing,
      pay: hustlePay(elapsed, limit), failed: false, remaining: 8,
    }
    return { elapsed, record }
  }

  objective(player: Point, onFoot: boolean): Objective | undefined {
    if (this.seconds !== undefined) return {
      title: deckDropTitle, goal: 'Sprint or drive down Hyde St. to drop the deck.',
      prompt: onFoot && distance(player, deckHandoff) < dropRadius ? 'Drop off USB pitch deck' : undefined,
      destination: deckHandoff, lift: 1.1, direct: true, seconds: this.seconds, progress: this.seconds / limit,
    }
    if (onFoot && distance(player, deckPickup) < pickupRadius) return {
      title: deckDropTitle, goal: '35 seconds  ·  ' + this.standing,
      prompt: this.best === undefined ? 'Pick up USB pitch deck' : 'Run it again',
    }
  }
}
