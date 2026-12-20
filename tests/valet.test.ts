import { describe, expect, it } from 'vitest'
import { Street, type City } from '../src/city'
import { distance, type Point } from '../src/math'
import { canSummonValet, valetSpot } from '../src/valet'
import { lane } from '../src/vehicle-motion'

const road = (x: number, oneWay = false) =>
  new Street([String(x), 'Valet St', 'San Francisco', 3, 60, 25, Number(oneWay), x * 4, 200, x * 4, -200])
const car = { halfLength: 2.26, radius: 0.99 }
const player = { x: 8, z: 0 }
const city = (streets: Street[], terrain: { ground?: (p: Point) => number, waterLevel?: (p: Point) => number, tracks?: Street[] } = {}) => ({
  nearby: () => [{ streets, tracks: terrain.tracks ?? [] }] as ReturnType<City['nearby']>,
  ground: terrain.ground ?? (() => 2),
  waterLevel: terrain.waterLevel ?? (() => 0),
})

describe('valet', () => {
  it('requires a player on foot outside missions and blocked modes', () => {
    expect(canSummonValet({ onFoot: true, busy: false })).toBe(true)
    expect(canSummonValet({ onFoot: true, busy: true })).toBe(false)
    expect(canSummonValet({ onFoot: false, busy: false })).toBe(false)
  })

  it('selects the nearest clear lane across streets and never overlaps the player', () => {
    const [farther, closer] = [road(0), road(15)]
    const best = valetSpot(city([farther, closer]), player, car, () => true)!
    expect(best.street).toBe(closer)
    expect(best.x).toBeCloseTo(15 - lane(6))
    expect(best.yaw).toBe(Math.PI)
    expect(valetSpot(city([farther, closer]), player, car, p => p.street === farther)?.street).toBe(farther)
    expect(distance(valetSpot(city([closer]), { x: best.x, z: best.z }, car, () => true)!, best)).toBeGreaterThan(car.halfLength)
  })

  it('uses the legal heading on one-way streets and skips closed and reserved roads', () => {
    const [closed, reserved, oneWay] = [road(4), road(15), road(24, true)]
    reserved.reserved = true
    const best = valetSpot(city([closed, reserved, oneWay]), player, car, () => true, closed.id)!
    expect(best).toMatchObject({ x: 24, yaw: 0, street: oneWay })
  })

  it('does not place a car if wet under a wheel or collision checks reject the road', () => {
    const oneWay = road(0, true)
    expect(valetSpot(city([oneWay], { waterLevel: p => p.x > 0.9 ? 2 : 0 }), player, car, () => true)).toBeUndefined()
    expect(valetSpot(city([oneWay], { ground: () => -1 }), player, car, () => true)).toBeUndefined()
    expect(valetSpot(city([oneWay]), player, car, () => false)).toBeUndefined()
    expect(valetSpot(city([road(100)]), player, car, () => true)).toBeUndefined()
  })

  it('skips a lane that would block empty streetcar tracks on an unreserved street', () => {
    const street = road(0)
    const x = lane(street.halfWidth)
    const track = new Street(['rail-f', 'F', '', 7, 0, 0, 1, x * 4, 200, x * 4, -200])
    expect(valetSpot(city([street]), player, car, () => true)?.x).toBeCloseTo(x)
    expect(valetSpot(city([street], { tracks: [track] }), player, car, () => true)?.x).toBeCloseTo(-x)
  })

  it('skips a pose whose diagonal corner reaches the rail clearance', () => {
    const street = road(0, true)
    const track = new Street(['rail-f', 'F', '', 7, 0, 0, 1, -202, -120, 278, 120])
    const nearest = valetSpot(city([street]), player, car, () => true)!
    const clear = valetSpot(city([street], { tracks: [track] }), player, car, () => true)!
    expect(nearest.z).toBeCloseTo(0)
    expect(clear.z).toBeCloseTo(2)
  })
})
