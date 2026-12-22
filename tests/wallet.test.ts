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
