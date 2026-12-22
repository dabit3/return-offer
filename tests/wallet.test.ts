import { expect, it } from 'vitest'
import { findersFee, fullTen, hustlePay, sideJobFee, upgrades, Wallet } from '../src/wallet'

function storage(value?: string) {
  const items = new Map(value === undefined ? [] : [['return-offer.wallet.v1', value]])
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, text: string) => void items.set(key, text) }
}

const paint = upgrades.find(item => item.paint !== undefined)!
const perk = upgrades.find(item => item.paint === undefined)!

it('pays faster hustle finishes more and never pays less than the floor', () => {
  expect(hustlePay(10, 25)).toBeGreaterThan(hustlePay(15, 25))
  expect(hustlePay(25, 25)).toBe(50)
  expect(hustlePay(40, 25)).toBe(50)
})

it('spends cash once, keeps purchases and toggles paint for free', () => {
  const saved = storage()
  const wallet = new Wallet(saved)
  expect(wallet.choose(paint.id)).toBe('short')
  wallet.earn(paint.price)
  expect(wallet.choose(paint.id)).toBe('bought')
  expect([wallet.cash, wallet.paint]).toEqual([0, paint.paint])
  expect(wallet.choose(paint.id)).toBe('removed')
  expect(wallet.paint).toBeUndefined()
  expect(wallet.choose(paint.id)).toBe('equipped')
  expect(wallet.choose(perk.id)).toBe('short')
  const next = new Wallet(saved)
  expect([next.cash, next.paint, next.owns(paint.id)]).toEqual([0, paint.paint, true])
})

it('keeps earnings made in another tab', () => {
  const saved = storage()
  const a = new Wallet(saved), b = new Wallet(saved)
  a.earn(100)
  b.completeRide(50)
  expect([b.cash, b.rides]).toEqual([150, 1])
})

it('keeps every payout while storage rejects writes', () => {
  const saved = storage('{"cash":100}')
  const wallet = new Wallet({ ...saved, setItem: () => { throw new Error('full') } })
  wallet.earn(50)
  wallet.earn(25)
  expect(wallet.cash).toBe(175)
})

it('keeps paint on when a stale buy button is pressed', () => {
  const saved = storage(JSON.stringify({ cash: paint.price }))
  const a = new Wallet(saved), b = new Wallet(saved)
  a.choose(paint.id)
  expect(b.choose(paint.id)).toBe('equipped')
  expect([b.cash, b.paint]).toEqual([0, paint.paint])
})

it('never restores an erased wallet from a tab that has not reloaded', () => {
  const saved = storage('{"cash":650}')
  const stale = new Wallet(saved)
  stale.choose(paint.id)
  saved.items.delete('return-offer.wallet.v1')
  saved.items.set('return-offer.history-version.v1', '1797896000000')
  stale.earn(50)
  stale.completeRide(50)
  expect(stale.choose(paint.id)).toBeUndefined()
  expect(stale.explore([{ id: 'a', x: 0, z: 0 }], { x: 0, z: 0 })).toBeUndefined()
  expect(saved.items.has('return-offer.wallet.v1')).toBe(false)
  const fresh = new Wallet(saved)
  fresh.earn(50)
  expect([fresh.cash, fresh.paint]).toEqual([50, undefined])
})

it('writes only its own save, never the campaign or score records', () => {
  const saved = storage()
  const wallet = new Wallet(saved)
  wallet.earn(1000)
  wallet.choose(paint.id)
  wallet.explore([{ id: 'a', x: 0, z: 0 }], { x: 0, z: 0 })
  expect([...saved.items.keys()]).toEqual(['return-offer.wallet.v1'])
})

it('pays each place once, with a bonus on every tenth', () => {
  const wallet = new Wallet(storage())
  const places = Array.from({ length: 10 }, (_, i) => ({ id: 'p' + i, x: i * 100, z: 0 }))
  const pays = places.map(place => wallet.explore(places, place)?.pay)
  expect(pays).toEqual([...Array(9).fill(findersFee), findersFee + fullTen])
  expect(wallet.explore(places, places[0])).toBeUndefined()
})

it('does not pay for fast travel until the player leaves and returns', () => {
  const wallet = new Wallet(storage())
  const places = [{ id: 'a', x: 0, z: 0 }]
  wallet.arrive('a', places[0])
  expect(wallet.explore(places, places[0])).toBeUndefined()
  expect(wallet.explore(places, { x: 80, z: 0 })).toBeUndefined()
  expect(wallet.explore(places, places[0])?.pay).toBe(findersFee)
})

it('pays for a neighbor of the landing spot after walking to it', () => {
  const wallet = new Wallet(storage())
  const places = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 30, z: 0 }]
  wallet.arrive('a', places[0])
  expect(wallet.explore(places, places[0])).toBeUndefined()
  expect(wallet.explore(places, { x: 28, z: 0 })?.place.id).toBe('b')
  expect(wallet.explore(places, places[0])).toBeUndefined()
})

it('still withholds the landing fee after a reload', () => {
  const saved = storage()
  const places = [{ id: 'a', x: 0, z: 0 }]
  new Wallet(saved).arrive('a', places[0])
  const next = new Wallet(saved)
  expect(next.explore(places, { x: 13, z: 0 })).toBeUndefined()
  expect(next.explore(places, { x: 80, z: 0 })).toBeUndefined()
  expect(new Wallet(saved).explore(places, places[0])?.pay).toBe(findersFee)
})

it.each(['nope', '[]', '{"cash":-5,"owned":7,"paint":"paint-gold"}', '{"cash":1e99}'])('starts clean from a damaged save: %s', value => {
  const wallet = new Wallet(storage(value))
  expect([wallet.cash, wallet.paint, wallet.rides]).toEqual([0, undefined, 0])
})

it('pays each side job once, even after a reload or in another tab', () => {
  const saved = storage()
  const a = new Wallet(saved), b = new Wallet(saved)
  expect(a.owed('dinner')).toBe(sideJobFee)
  expect(a.completeJob('dinner')).toBe(sideJobFee)
  expect(b.completeJob('dinner')).toBe(0)
  expect(b.completeJob('theft')).toBe(sideJobFee)
  const next = new Wallet(saved)
  expect([next.cash, next.owed('dinner'), next.owed('theft')]).toEqual([2 * sideJobFee, 0, 0])
})

it('keeps a wallet saved before side jobs paid', () => {
  const wallet = new Wallet(storage(JSON.stringify({ cash: 75, rides: 2, owned: [], found: ['pier'] })))
  expect([wallet.cash, wallet.rides, wallet.owed('dinner')]).toEqual([75, 2, sideJobFee])
})

function flaky(value: object) {
  const saved = storage(JSON.stringify(value))
  const fault = { write: false, read: '' }
  return {
    fault, items: saved.items,
    getItem(key: string) {
      if (fault.read === key) throw new Error('unreadable')
      return saved.getItem(key)
    },
    setItem(key: string, text: string) {
      if (fault.write) throw new Error('quota')
      saved.setItem(key, text)
    },
  }
}
const walletKey = 'return-offer.wallet.v1', historyVersion = 'return-offer.history-version.v1'

it('adds unsaved earnings to a purchase another tab made after a failed write', () => {
  const saved = flaky({ cash: perk.price })
  const a = new Wallet(saved), b = new Wallet(saved)
  saved.fault.write = true
  a.completeRide(50)
  saved.fault.write = false
  expect(b.choose(perk.id)).toBe('bought')
  a.earn(10)
  const next = new Wallet(saved)
  expect([next.owns(perk.id), next.cash, next.rides]).toEqual([true, 60, 1])
})

it('pays a side job once when another tab finishes it after a failed write', () => {
  const saved = flaky({ cash: 0 })
  const a = new Wallet(saved), b = new Wallet(saved)
  saved.fault.write = true
  expect(a.completeJob('dinner')).toBe(sideJobFee)
  expect(a.completeJob('dinner')).toBe(0)
  saved.fault.write = false
  b.completeJob('dinner')
  a.earn(10)
  expect(new Wallet(saved).cash).toBe(sideJobFee + 10)
})

it('saves everything from failed writes once storage accepts them again', () => {
  const saved = flaky({ cash: perk.price, rides: 1 })
  const wallet = new Wallet(saved)
  saved.fault.write = true
  wallet.completeRide(50)
  expect(wallet.choose(perk.id)).toBe('bought')
  wallet.completeJob('dinner')
  saved.fault.write = false
  wallet.earn(10)
  const next = new Wallet(saved)
  expect([next.cash, next.rides, next.owns(perk.id), next.owed('dinner')]).toEqual([60 + sideJobFee, 2, true, 0])
})

it.each([walletKey, historyVersion])('keeps the stored wallet when %s cannot be read at first', key => {
  const saved = flaky({ cash: 900, rides: 1, found: ['pier'] })
  saved.fault.read = key
  const wallet = new Wallet(saved)
  wallet.earn(10)
  expect(wallet.cash).toBe(10)
  expect(JSON.parse(saved.items.get(walletKey)!).cash).toBe(900)
  saved.fault.read = ''
  wallet.completeRide(25)
  const next = new Wallet(saved)
  expect([next.cash, next.rides]).toEqual([935, 2])
})

it('never restores an erased wallet when the history version cannot be read', () => {
  const saved = flaky({ cash: 900 })
  const wallet = new Wallet(saved)
  saved.items.set(historyVersion, '1797896000000')
  saved.items.delete(walletKey)
  saved.fault.read = historyVersion
  wallet.earn(10)
  expect(saved.items.has(walletKey)).toBe(false)
  saved.fault.read = ''
  wallet.earn(10)
  expect(saved.items.has(walletKey)).toBe(false)
})

it.each(['write', 'read'] as const)('never buys an upgrade later after saying the player is short (failed %s)', kind => {
  const saved = flaky({ cash: perk.price - 100 })
  const a = new Wallet(saved), b = new Wallet(saved)
  if (kind === 'write') saved.fault.write = true
  else saved.fault.read = walletKey
  expect(a.choose(perk.id)).toBe('short')
  Object.assign(saved.fault, { write: false, read: '' })
  b.earn(500)
  a.earn(10)
  const next = new Wallet(saved)
  expect([next.owns(perk.id), next.cash]).toEqual([false, perk.price + 410])
})

it('drops an unsaved purchase for good once another tab has spent the cash', () => {
  const saved = flaky({ cash: paint.price })
  const a = new Wallet(saved), b = new Wallet(saved)
  saved.fault.write = true
  expect(a.choose(paint.id)).toBe('bought')
  expect(a.choose(paint.id)).toBe('removed')
  expect(a.choose(paint.id)).toBe('equipped')
  saved.fault.write = false
  const other = upgrades.find(item => item.paint !== undefined && item.id !== paint.id)!
  b.earn(other.price - paint.price)
  expect(b.choose(other.id)).toBe('bought')
  a.earn(10)
  expect([a.owns(paint.id), a.cash, a.paint]).toEqual([false, 10, other.paint])
  b.earn(5000)
  a.earn(10)
  const next = new Wallet(saved)
  expect([next.owns(paint.id), next.cash, next.paint]).toEqual([false, 5020, other.paint])
})

it.each([-1000, 0, 1000])('saves nothing from before an erase it could not see, with the clock %i ms off', offset => {
  const saved = flaky({ cash: 900, rides: 1 })
  saved.fault.read = historyVersion
  const wallet = new Wallet(saved)
  wallet.completeRide(perk.price)
  expect(wallet.choose(perk.id)).toBe('bought')
  saved.items.set(historyVersion, String(Date.now() + offset))
  saved.items.delete(walletKey)
  saved.fault.read = ''
  wallet.earn(10)
  wallet.earn(10)
  expect(saved.items.has(walletKey)).toBe(false)
  expect([wallet.cash, wallet.owns(perk.id)]).toEqual([20, true])
})

it('saves nothing from before an erase when only the wallet could not be read', () => {
  const saved = flaky({ cash: 900, rides: 1 })
  saved.fault.read = walletKey
  const wallet = new Wallet(saved)
  wallet.completeRide(35)
  saved.items.set(historyVersion, '1797896000000')
  saved.items.delete(walletKey)
  saved.fault.read = ''
  wallet.earn(10)
  expect(saved.items.has(walletKey)).toBe(false)
})

it('uses the stored wallet after an old erase when nothing was earned before it could be read', () => {
  const saved = flaky({ cash: 900 })
  saved.items.set(historyVersion, '1797896000000')
  saved.fault.read = historyVersion
  const wallet = new Wallet(saved)
  saved.fault.read = ''
  wallet.earn(10)
  expect(new Wallet(saved).cash).toBe(910)
})

it('never buys an upgrade later when an out-of-date Garage button was refused', () => {
  const [fog, black] = ['paint-fog', 'black'].map(id => upgrades.find(item => item.id === id)!)
  const saved = flaky({ cash: black.price })
  const a = new Wallet(saved), b = new Wallet(saved)
  expect(b.choose(fog.id)).toBe('bought')
  expect(a.cash).toBe(black.price)
  saved.fault.write = true
  expect(a.choose(black.id)).toBe('short')
  saved.fault.write = false
  b.earn(fog.price)
  a.earn(10)
  const next = new Wallet(saved)
  expect([next.owns(black.id), next.owns(fog.id), next.cash]).toEqual([false, true, black.price + 10])
})

it('knows when cash is only kept for this session', () => {
  const saved = flaky({ cash: 50 })
  const wallet = new Wallet(saved)
  expect(wallet.stored).toBe(true)
  for (const fault of [{ write: true }, { read: walletKey }, { read: historyVersion }]) {
    Object.assign(saved.fault, fault)
    wallet.earn(10)
    expect(wallet.stored).toBe(false)
    Object.assign(saved.fault, { write: false, read: '' })
    wallet.earn(10)
    expect(wallet.stored).toBe(true)
  }
  expect(new Wallet().stored).toBe(false)
})

it('stays marked unsaved after an earlier erase was unreadable at first', () => {
  const saved = flaky({ cash: 50 })
  saved.items.set(historyVersion, '1797896000000')
  saved.fault.read = historyVersion
  const wallet = new Wallet(saved)
  expect(wallet.stored).toBe(false)
  wallet.earn(50)
  saved.fault.read = ''
  wallet.earn(50)
  expect([wallet.cash, wallet.stored, new Wallet(saved).cash]).toEqual([100, false, 50])
})
