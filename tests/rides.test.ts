import { Group, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import type { Vehicle } from '../src/actors'
import { riders } from '../src/riders'
import { quote, Rides, settle } from '../src/rides'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/actors', () => ({ Actor: class {
  root = new Group()
  position = new Vector3()
  yaw = 0
  place(_: unknown, p: { x: number, z: number }) { this.position.set(p.x, 0, p.z) }
  pose() {}
  animate() {}
} }))
vi.mock('../src/motorist', () => ({ Motorist: class { update() {} } }))

const perks = { tips: false, black: false }

function setup() {
  const rides = new Rides(new Group() as never, {} as never, { ground: () => 0 } as never, {} as never, { blocked: () => false }, [])
  const trip = {
    rider: riders[0], pickup: { x: 0, z: 0 }, dropoff: { x: 500, z: 0 },
    place: { id: 'castro', name: 'Castro', x: 510, z: 0 }, fare: 100, limit: 50,
  }
  rides['stand'](trip.rider, trip.pickup, 0)
  Object.assign(rides, { trip })
  const car = { x: 0, z: 0, yaw: 0, speed: 0 } as Vehicle
  return { rides, car }
}

it('pays more for time saved and for a clean ride', () => {
  const fast = settle(100, 40, 50, 0, 0), slow = settle(100, 10, 50, 0, 0), rough = settle(100, 40, 50, 3, 0)
  expect(fast.total).toBeGreaterThan(slow.total)
  expect(fast.total).toBeGreaterThan(rough.total)
  expect(settle(100, 0, 50, 0, 0)).toEqual({ tip: 0, bonus: 0, total: 100 })
  expect(settle(100, 40, 50, 0, 3).total).toBeGreaterThan(fast.total)
  expect(settle(100, 40, 50, 0, 50)).toEqual(settle(100, 40, 50, 0, 5))
  expect(settle(100, 40, 50, 0, 0, true).tip).toBeGreaterThan(fast.tip)
})

it('raises the fare with distance and the black car permit', () => {
  expect(quote(1000).fare).toBeGreaterThan(quote(400).fare)
  expect(quote(1000, true).fare).toBeGreaterThan(quote(1000).fare)
})

it('needs a stop and consent before a rider gets in, then pays once at the destination', () => {
  const { rides, car } = setup()
  expect(rides.update(.1, car, false, false, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 8 })
  expect(rides.update(.1, car, true, false, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 0 })
  expect(rides.update(.1, car, true, false, false, perks)).toEqual({ kind: 'pickup' })
  Object.assign(car, { x: 500, speed: 6 })
  expect(rides.update(10, car, false, false, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 0 })
  expect(rides.update(0, car, false, false, false, perks)).toEqual({ kind: 'finish', pay: settle(100, 40, 50, 0, 0).total })
  expect(rides.streak).toBe(1)
  expect(rides.update(0, car, false, false, false, perks)).toBeUndefined()
})

it('counts one bump per continuous contact and resets the streak', () => {
  const { rides, car } = setup()
  rides.streak = 2
  rides.update(0, car, true, false, false, perks)
  for (let i = 0; i < 40; i++) rides.update(.05, car, false, true, false, perks)
  Object.assign(car, { x: 500 })
  expect(rides.update(8, car, false, false, false, perks)).toEqual({ kind: 'finish', pay: settle(100, 40, 50, 1, 2).total })
  expect(rides.streak).toBe(0)
})

it('cancels without pay when the driver leaves the car', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, false, false, perks)
  expect(rides.update(.1, undefined, false, false, false, perks)).toBeUndefined()
  expect([rides.engaged, rides.result?.failed]).toEqual([false, true])
})
