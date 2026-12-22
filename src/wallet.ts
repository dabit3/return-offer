import { distance, type Point } from './math'
import { currentVersion, walletKey } from './player-history'

// Spending money for free roam. It never touches career earnings, mission
// points or the verified score, so editing it can't change a shared result.
export interface Upgrade {
  id: string
  name: string
  detail: string
  price: number
  paint?: number
}

export const upgrades: readonly Upgrade[] = [
  { id: 'paint-fog', name: 'Karl the Fog', detail: 'Coupe paint · You won’t see it coming, or at all', price: 300, paint: 0xaebdc4 },
  { id: 'paint-ocean', name: 'Blue Ocean Strategy', detail: 'Coupe paint · Nobody else wants this market', price: 600, paint: 0x1f6fb5 },
  { id: 'water', name: 'Cold water & aux cord', detail: 'Rider tips +25%', price: 900 },
  { id: 'paint-matcha', name: 'Ceremonial Matcha', detail: 'Coupe paint · Notes of grass and dilution', price: 1200, paint: 0x6f9f45 },
  { id: 'black', name: 'Black car permit', detail: 'Longer rides · Base fares +50%', price: 2500 },
  { id: 'paint-gold', name: 'Exit Liquidity Gold', detail: 'Coupe paint · Tell everyone. Nobody asked', price: 6000, paint: 0xd9a32c },
]

export const findersFee = 50
export const sideJobFee = 250
export const fullTen = 500
const reach = 36
const walkIn = 60

// A route's length sets its price; the time left on the clock multiplies it.
export function hustlePay(elapsed: number, limit: number) {
  return Math.round(limit * (2 + 8 * Math.max(0, 1 - elapsed / limit)) / 5) * 5
}

interface Landing extends Point { id: string }

interface Saved {
  cash: number
  rides: number
  owned: string[]
  found: string[]
  jobs: string[]
  paint?: string
  landing?: Landing
}

const texts = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
const amount = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0 ? value as number : 0

function landed(value: unknown) {
  const { id, x, z } = (value ?? {}) as Partial<Landing>
  return typeof id === 'string' && Number.isFinite(x) && Number.isFinite(z) ? { id, x: x!, z: z! } : undefined
}

const empty = (): Saved => ({ cash: 0, rides: 0, owned: [], found: [], jobs: [] })

function parse(raw: string | null): Saved {
  try {
    const saved = JSON.parse(raw ?? 'null')
    if (!saved || typeof saved !== 'object') return empty()
    const owned = texts(saved.owned)
    return {
      cash: amount(saved.cash), rides: amount(saved.rides), owned, found: texts(saved.found), jobs: texts(saved.jobs),
      paint: owned.includes(saved.paint) ? saved.paint : undefined, landing: landed(saved.landing),
    }
  } catch {
    return empty()
  }
}

// Applies one change, or returns false when it no longer makes sense.
type Edit = (state: Saved) => boolean

export class Wallet {
  private state = empty()
  // The save this balance is built on, and the history it belongs to.
  // Undefined until storage has been read.
  private base?: string | null
  private version?: string | null
  // Edits made since then that storage hasn't accepted.
  private pending: Edit[] = []

  constructor(private storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    this.sync()
  }

  get cash() { return this.state.cash }
  get rides() { return this.state.rides }
  get paint() { return upgrades.find(item => item.id === this.state.paint)?.paint }

  get stored() { return !!this.storage && this.base !== undefined && !this.pending.length }

  owns(id: string) { return this.state.owned.includes(id) }
  equipped(id: string) { return this.state.paint === id }

  // Brings in what other tabs saved and redoes this tab's unsaved edits on top.
  private sync(): 'ready' | 'unreadable' | 'erased' {
    if (!this.storage) return 'unreadable'
    let raw: string | null, version: string | null
    try {
      if (this.version === undefined) {
        const first = currentVersion(this.storage)
        // This tab's edits may be older than that erase, so they stay in memory.
        if (first !== null && this.pending.length) {
          this.storage = undefined
          return 'unreadable'
        }
        this.version = first
      }
      // Erasing changes the version before it removes the wallet, so read the version last.
      raw = this.storage.getItem(walletKey)
      version = currentVersion(this.storage)
    } catch {
      return 'unreadable'
    }
    if (version !== this.version) return 'erased'
    if (raw !== this.base) {
      this.base = raw
      this.state = parse(raw)
      this.pending = this.pending.filter(edit => edit(this.state))
    }
    return 'ready'
  }

  private change(edit: Edit) {
    const status = this.sync()
    // Another tab erased this browser's history. This tab is about to reload,
    // and writing now would bring the old wallet back.
    if (status === 'erased') return
    const changed = edit(this.state)
    if (!this.storage) return
    if (changed) this.pending.push(edit)
    if (status === 'unreadable' || !this.pending.length) return
    try {
      const raw = JSON.stringify(this.state)
      this.storage.setItem(walletKey, raw)
      this.base = raw
      this.pending = []
    } catch {
      // The edit stays pending, and the balance still works for this session.
    }
  }

  earn(cash: number) {
    const pay = amount(Math.round(cash))
    this.change(state => {
      state.cash += pay
      return pay > 0
    })
  }

  owed(id: string) { return this.state.jobs.includes(id) ? 0 : sideJobFee }

  // Each side job pays once, however often it's replayed.
  completeJob(id: string) {
    let pay = 0
    this.change(state => {
      if (state.jobs.includes(id)) return false
      state.jobs.push(id)
      state.cash += pay = sideJobFee
      return true
    })
    return pay
  }

  completeRide(cash: number) {
    this.change(state => {
      state.cash += amount(Math.round(cash))
      state.rides++
      return true
    })
  }

  // Buys an upgrade, or switches an owned paint on and off.
  choose(id: string) {
    const item = upgrades.find(upgrade => upgrade.id === id)
    if (!item) return
    // Another tab may have changed the paint since this tab's button was drawn.
    const shown = this.equipped(id)
    let outcome: 'bought' | 'equipped' | 'removed' | 'short' | undefined
    this.change(state => {
      if (state.owned.includes(id)) {
        if (item.paint === undefined) return false
        outcome ??= shown ? 'removed' : 'equipped'
        state.paint = outcome === 'removed' ? undefined : id
        return true
      }
      // Switching a paint never buys it, even if its purchase fell through.
      if (outcome && outcome !== 'bought') return false
      if (state.cash < item.price) {
        outcome ??= 'short'
        return false
      }
      state.cash -= item.price
      state.owned.push(id)
      if (item.paint !== undefined) state.paint = id
      outcome = 'bought'
      return true
    })
    return outcome
  }

  // Fast travel is free, so the place you land on doesn't pay until you
  // leave and come back. Its neighbors pay once you walk toward them. It's
  // saved so a reload doesn't lift the wait.
  arrive(id: string, at: Point) {
    this.change(state => {
      state.landing = { id, x: at.x, z: at.z }
      return true
    })
  }

  explore<P extends Point & { id: string }>(places: readonly P[], at: Point) {
    if (this.state.landing && distance(this.state.landing, at) >= walkIn) {
      this.change(state => {
        state.landing = undefined
        return true
      })
    }
    const { landing } = this.state
    const place = places.find(item => {
      if (item.id === landing?.id || this.state.found.includes(item.id)) return false
      return distance(item, at) < Math.min(reach, landing ? distance(item, landing) / 2 : reach)
    })
    if (!place) return
    let pay = 0
    this.change(state => {
      if (state.found.includes(place.id)) return false
      state.found.push(place.id)
      pay = findersFee + (state.found.length % 10 ? 0 : fullTen)
      state.cash += pay
      return true
    })
    return pay ? { place, pay, count: this.state.found.length } : undefined
  }
}
