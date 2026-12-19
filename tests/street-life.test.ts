import { describe, expect, it } from 'vitest'
import { overhearDistance, reactionDistance, StreetBanter } from '../src/street-banter'
import { curbside } from '../src/vehicle-motion'

const at = { x: 0, y: 0, z: 0 }
const car = { ...at, yaw: 0, speed: 10, radius: 0.95, halfLength: 2.2 }

describe('street banter', () => {
  it('requires a nearby pedestrian in the direction the player is looking', () => {
    expect(overhearDistance(at, 0, { x: 0, z: -5 })).toBe(5)
    expect(overhearDistance(at, 0, { x: 0, z: 5 })).toBe(Infinity)
    expect(overhearDistance(at, 0, { x: 0, z: -8 })).toBe(Infinity)
  })

  it('reacts to close passes in the direction of travel or to a nearby deliberate honk', () => {
    const nearby = { x: 1.6, z: -4 }
    expect(reactionDistance(car, nearby, false)).toBeCloseTo(4.31)
    expect(reactionDistance(car, { x: 4, z: -4 }, false)).toBe(Infinity)
    expect(reactionDistance(car, { x: 0, z: 4 }, false)).toBe(Infinity)
    expect(reactionDistance({ ...car, speed: -8 }, { x: 0, z: 4 }, false)).toBe(4)
    expect(reactionDistance({ ...car, speed: 1 }, nearby, false)).toBe(Infinity)
    expect(reactionDistance({ ...car, speed: 0 }, { x: 3, z: -7 }, true)).toBeCloseTo(7.62)
    expect(reactionDistance(car, { x: 0, z: -14 }, true)).toBe(Infinity)
  })

  it('interrupts chatter for one reaction, clears for dialogue, and observes both cooldowns', () => {
    const banter = new StreetBanter()
    expect(banter.show(1, 'pedestrian', at, false)).toBe(true)
    expect(banter.show(2, 'pedestrian', at, false)).toBe(false)
    expect(banter.show(2, 'scooter', at, true)).toBe(true)
    expect(banter.line).toMatchObject({ kind: 'scooter', reaction: true, at })
    expect(banter.show(3, 'driver', at, true)).toBe(false)
    banter.update(3, true)
    expect(banter.line).toBeUndefined()
    expect(banter.show(4, 'pedestrian', at, false)).toBe(false)
    expect(banter.show(7, 'driver', at, true)).toBe(true)
    banter.update(11, false)
    expect(banter.line).toBeUndefined()
    banter.clear(12)
    expect(banter.show(13, 'pedestrian', at, false)).toBe(false)
    expect(banter.show(14, 'pedestrian', at, false)).toBe(true)
  })
})

describe('curbside riders', () => {
  it('follows the marked bike lane and leaves room for curb parking on wide streets', () => {
    expect(curbside(7, 1, 1.76)).toBeCloseTo(6.12)
    expect(curbside(7, -1)).toBeCloseTo(-4.35)
    expect(curbside(4, 1)).toBeCloseTo(3.05)
  })
})
