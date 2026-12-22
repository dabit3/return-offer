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

it('keeps part of the tip after several bumps, and always less than a cleaner ride', () => {
  const tips = [0, 1, 2, 5, 8].map(bumps => settle(300, 60, 150, bumps, 0).tip)
  expect(tips).toEqual([...new Set(tips)].sort((a, b) => b - a))
  expect(tips[3]).toBeGreaterThan(0)
})

it('gives city traffic room on the clock', () => {
  expect(quote(1100).seconds).toBe(163)
})

it('raises the fare with distance and the black car permit', () => {
  expect(quote(1000).fare).toBeGreaterThan(quote(400).fare)
  expect(quote(1000, true).fare).toBeGreaterThan(quote(1000).fare)
})

it('measures the route to the curb, not past it to the landmark', () => {
  const street = (x: number, length: number) => ({
    name: 'Test St', length, halfWidth: 5, grade: 4, sidewalk: 3, oneWay: false,
    points: [{ x, z: 0 }, { x: x + length, z: 0 }], lengths: [0, length],
    crosswalk: (end: number) => end ? length - 14 : 14,
    sample: (s: number) => ({ x: x + s, z: 0 }), closest: () => ({ s: 100, distance: 0 }),
  })
  const start = street(0, 400), goal = street(400, 400)
  const place = { id: 'castro', name: 'Castro', x: 795, z: 0 }
  const legs = [{ street: start, from: 100, to: 400 }, { street: goal, from: 0, to: 395 }]
  const rides = new Rides(new Group() as never, {} as never, {
    ground: () => 0, nearby: () => [{ streets: [start] }], closestStreet: () => ({ street: goal, s: 395 }),
  } as never, { find: (from: { x: number }) => from.x === 20 ? [{ street: start, from: 20, to: 100 }] : legs } as never, { blocked: () => false }, [place as never], () => .5)
  const trip = rides['plan']({ x: 20, z: 0, yaw: 0 }, false)!
  expect(trip.dropoff.x).toBeCloseTo(780, 0)
  expect(trip.limit).toBe(quote(680).seconds)
})

it('needs a stop and consent before a rider gets in, then pays once at the destination', () => {
  const { rides, car } = setup()
  expect(rides.update(.1, car, false, 0, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 8 })
  expect(rides.update(.1, car, true, 0, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 0 })
  expect(rides.update(.1, car, true, 0, false, perks)).toEqual({ kind: 'pickup' })
  Object.assign(car, { x: 500, speed: 6 })
  expect(rides.update(10, car, false, 0, false, perks)).toBeUndefined()
  Object.assign(car, { speed: 0 })
  expect(rides.update(0, car, false, 0, false, perks)).toEqual({ kind: 'finish', pay: settle(100, 40, 50, 0, 0).total })
  expect(rides.streak).toBe(1)
  expect(rides.update(0, car, false, 0, false, perks)).toBeUndefined()
})

it('counts one bump per continuous contact and resets the streak', () => {
  const { rides, car } = setup()
  rides.streak = 2
  rides.update(0, car, true, 0, false, perks)
  for (let i = 0; i < 40; i++) rides.update(.05, car, false, 8, false, perks)
  Object.assign(car, { x: 500 })
  expect(rides.update(8, car, false, 0, false, perks)).toEqual({ kind: 'finish', pay: settle(100, 40, 50, 1, 2).total })
  expect(rides.streak).toBe(0)
})

it('does not count contact at queue speed as a bump', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  for (let i = 0; i < 40; i++) rides.update(.05, car, false, 4.5, false, perks)
  Object.assign(car, { x: 500 })
  expect(rides.update(8, car, false, 0, false, perks)).toEqual({ kind: 'finish', pay: settle(100, 40, 50, 0, 0).total })
})

it('boards anywhere in the marked zone on duty, but keeps walk-up offers close', () => {
  const { rides, car } = setup()
  Object.assign(car, { x: 14 })
  expect(rides.update(.1, car, true, 0, false, perks)).toBeUndefined()
  expect(rides['ring']).toBeUndefined()
  rides.onDuty = true
  Object.assign(car, { speed: 3 })
  rides.update(.1, car, false, 0, false, perks)
  expect(rides['ring']!.visible).toBe(true)
  const { array } = rides['ring']!.geometry.getAttribute('position')
  expect(Math.max(...array)).toBeCloseTo(18)
  Object.assign(car, { speed: 0 })
  expect(rides.update(.1, car, false, 0, false, perks)).toEqual({ kind: 'pickup' })
  expect(rides['ringed']).toMatchObject({ x: 500 })
  rides.clear()
  expect(rides['ring']!.visible).toBe(false)
})

it('keeps the same rider through a detour, and says so when they leave', () => {
  const { rides, car } = setup()
  rides.onDuty = true
  Object.assign(car, { x: 600, speed: 10 })
  expect(rides.update(.1, car, false, 0, false, perks)).toBeUndefined()
  rides.update(.1, car, false, 0, true, perks)
  expect(rides.objective(car, false)!.title).toBe('Pick up ' + riders[0].name)
  Object.assign(car, { x: 720 })
  expect(rides.update(.1, car, false, 0, false, perks)).toEqual({ kind: 'lost', name: riders[0].name })
  expect(rides.objective(car, false)!.goal).toContain('Finding a rider')
})

it('measures to the ring itself while still routing by road', () => {
  const { rides, car } = setup()
  rides.onDuty = true
  Object.assign(car, { x: 90 })
  const pickup = rides.objective(car, false)!
  expect(pickup).toMatchObject({ beeline: true, destination: { x: 0, z: 0 } })
  expect(pickup.direct).toBeUndefined()
  Object.assign(car, { x: 0 })
  rides.update(.1, car, false, 0, false, perks)
  expect(rides.objective(car, false)).toMatchObject({ beeline: true, destination: { x: 500, z: 0 } })
})

it('reports a ride dropped by map travel', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  expect(rides.riding).toBe(true)
  rides.clear()
  rides.canceled()
  expect([rides.riding, rides.engaged, rides.result?.headline]).toEqual([false, false, 'RIDE CANCELED'])
})

it('cancels without pay when the driver leaves the car', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  expect(rides.update(.1, undefined, false, 0, false, perks)).toBeUndefined()
  expect([rides.engaged, rides.result?.failed]).toEqual([false, true])
})

it('drops off anywhere near the marker, and says why the tip is small or missing', () => {
  const ride = (seconds: number, impact: number) => {
    const { rides, car } = setup()
    rides.update(0, car, true, 0, false, perks)
    if (impact) rides.update(0, car, false, impact, false, perks)
    Object.assign(car, { x: 486 })
    expect(rides.update(seconds, car, false, 0, false, perks)?.kind).toBe('finish')
    return rides.result!.text
  }
  expect(ride(8, 0)).toMatch(/tip$/)
  expect(ride(8, 8)).toContain('1 bump cut the tip')
  expect(ride(60, 0)).toContain('Late, no tip')
})

it('shows the tip shrinking with time and bumps until it is gone', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  const tip = () => Number(/\+ \$(\d+) tip/.exec(rides.objective(car, false)!.goal)?.[1] ?? 0)
  const start = tip()
  rides.update(10, car, false, 0, false, perks)
  const later = tip()
  rides.update(0, car, false, 8, false, perks)
  const bumped = tip()
  expect([start > later, later > bumped, bumped > 0]).toEqual([true, true, true])
  rides.update(60, car, false, 0, false, perks)
  expect(rides.objective(car, false)!.goal).toContain('no tip')
})

it('keeps the fare, tip and bumps on screen at the drop-off', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  expect(rides.objective(car, false)!.detail).toContain('tip shrinks')
  rides.update(15, car, false, 8, false, perks)
  expect(rides.objective(car, false)!.detail).toBeUndefined()
  Object.assign(car, { x: 470 })
  expect(rides.objective(car, false)!.goal).toMatch(/^Stop inside the ring · \$\d+ \+ \$\d+ tip · 1 bump$/)
})

it('reports each counted bump with the tip that is left', () => {
  const { rides, car } = setup()
  rides.update(0, car, true, 0, false, perks)
  expect(rides.update(.05, car, false, 4, false, perks)).toBeUndefined()
  rides.update(2, car, false, 0, false, perks)
  const bump = rides.update(0, car, false, 8, false, perks)
  expect(bump).toEqual({ kind: 'bump', tip: settle(100, 47.95, 50, 1, 0).tip })
  expect(rides.update(.05, car, false, 8, false, perks)).toBeUndefined()
})
