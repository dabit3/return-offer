import { describe, expect, it, vi } from 'vitest'
import { overhearDistance, reactionDistance, StreetBanter, streetReplies } from '../src/street-banter'
import { curbside, lane } from '../src/vehicle-motion'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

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

  it('does not warn on ordinary oncoming traffic, but reacts to encroachment or honking', async () => {
    const { Game } = await import('../src/game')
    const side = lane(3.25)
    const active = { ...car, x: side, root: { position: { ...at, x: side } } }
    const opposite = { x: -side, y: 0, z: -4 }
    const driver = { car: { radius: 0.98, halfLength: 5.22 / 2, yaw: Math.PI, root: { position: opposite } } }
    const warningHorn = vi.fn()
    const makeGame = (honked: boolean) => {
      const streetBanter = new StreetBanter()
      const game: InstanceType<typeof Game> = Object.assign(Object.create(Game.prototype), {
        time: 5, streetBanter, runner: { yawView: 0 }, driving: { active, honked },
        streetRiders: { nearest: () => undefined }, pedestrians: { nearbySpeaker: () => undefined },
        traffic: {
          nearbyDriver: (weight: (other: typeof driver.car) => number) =>
            Number.isFinite(weight(driver.car)) ? driver : undefined,
          warningHorn,
        },
      })
      game['updateStreetBanter'](false)
      return streetBanter
    }

    expect(makeGame(false).line).toBeUndefined()
    expect(warningHorn).not.toHaveBeenCalled()
    expect(makeGame(true).line?.kind).toBe('driver')
    opposite.x += 0.9
    expect(makeGame(false).line?.kind).toBe('driver')
    expect(warningHorn).toHaveBeenCalledTimes(2)

    opposite.x = side - 4.2
    driver.car.yaw = Math.PI / 2
    expect(makeGame(false).line).toBeUndefined()
    opposite.x = side - 3.4
    expect(makeGame(false).line?.kind).toBe('driver')
    expect(warningHorn).toHaveBeenCalledTimes(3)
  })

  it('cycles through 100+ distinct driving reactions and spaces repeats across refills and travel', () => {
    const lines = Object.values(streetReplies).flat()
    expect(new Set(lines).size).toBe(lines.length)
    expect(lines.length).toBeGreaterThanOrEqual(100)
    const banter = new StreetBanter()
    let time = 0
    for (const kind of Object.keys(streetReplies) as (keyof typeof streetReplies)[]) {
      const replies = streetReplies[kind]
      const recent: string[] = []
      for (let round = 0; round < 4; round++) {
        banter.clear(time)
        const heard = new Set<string>()
        for (let i = 0; i < replies.length; i++) {
          expect(banter.show(time, kind, at, true)).toBe(true)
          const { text, until } = banter.line!
          expect(recent).not.toContain(text)
          heard.add(text)
          recent.push(text)
          if (recent.length > Math.floor(replies.length * .75)) recent.shift()
          time = until + 2
          banter.update(time, false)
        }
        expect(heard).toEqual(new Set(replies))
      }
    }
  })

  it('keeps 18 finished clips between audible repeats despite radio, travel and interruptions', () => {
    const banter = new StreetBanter()
    const heard = new Map<string, number>()
    let finished = 0
    for (let i = 0; i < 400; i++) {
      const voiced = i % 7 < 4
      banter.clear(i)
      banter.show(i, 'cyclist', at, true, voiced)
      if (!voiced) continue
      const line = banter.line!
      const last = heard.get(line.text)
      if (last !== undefined) expect(finished - last).toBeGreaterThanOrEqual(18)
      const complete = i % 13 !== 0
      banter.played(line, complete)
      if (complete) finished++
      heard.set(line.text, finished)
    }
    expect(heard.size).toBe(streetReplies.cyclist.length)
  })

  it('still finds a reply after a whole deck of interrupted clips', () => {
    const banter = new StreetBanter()
    const lines = new Set<string>()
    for (let i = 0; i <= streetReplies.scooter.length; i++) {
      banter.show(i * 10, 'scooter', at, true)
      lines.add(banter.line!.text)
      banter.played(banter.line!, false)
    }
    expect(lines.size).toBe(streetReplies.scooter.length)
  })

  it('interrupts chatter for one reaction, clears for dialogue, and observes both cooldowns', () => {
    const banter = new StreetBanter()
    expect(banter.show(1, 'pedestrian', at, false)).toBe(true)
    expect(banter.show(2, 'pedestrian', at, false)).toBe(false)
    expect(banter.show(2, 'scooter', at, true)).toBe(true)
    expect(banter.line).toMatchObject({ kind: 'scooter', reaction: true, at })
    const next = banter.line!.until + 1.8
    expect(banter.show(3, 'driver', at, true)).toBe(false)
    banter.update(3, true)
    expect(banter.line).toBeUndefined()
    expect(banter.show(4, 'pedestrian', at, false)).toBe(false)
    expect(banter.show(next - .01, 'driver', at, true)).toBe(false)
    expect(banter.show(next, 'driver', at, true)).toBe(true)
    banter.update(banter.line!.until, false)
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
