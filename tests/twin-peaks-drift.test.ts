import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { City, Street, STRIDE } from '../src/city'
import { CoffeeRun } from '../src/coffee-run'
import { DeckDrop } from '../src/deck-drop'
import { arrival } from '../src/locations'
import { LombardTrial } from '../src/lombard-trial'
import { FerryDash } from '../src/ferry-dash'
import { FounderMode } from '../src/matcha-carts'
import { offset } from '../src/math'
import { ScooterSlalom } from '../src/scooter-slalom'
import { outsideDriftRoad, TwinPeaksDrift, twinPeaksDriftGates, twinPeaksDriftId, twinPeaksDriftStart, twinPeaksDriftTitle } from '../src/twin-peaks-drift'
import { ZeroDisengagement } from '../src/zero-disengagement'
import { Rides } from '../src/rides'
import { Wallet } from '../src/wallet'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

afterEach(() => vi.unstubAllGlobals())

const saveKey = 'return-offer.twin-peaks-drift.best.v1'
const poses = twinPeaksDriftGates.map(gate => ({
  from: { ...offset(gate, gate.yaw, -20), yaw: gate.yaw },
  to: { ...offset(gate, gate.yaw, 20), yaw: gate.yaw, speed: 22 },
}))

function finish(trial: TwinPeaksDrift) {
  let result
  for (const { from, to } of poses) {
    trial.tick(4)
    result = trial.advance(from, to, 0, false)
  }
  return result
}

describe('Twin Peaks Sunset Drift', () => {
  it('does not count a curb hit within the Twin Peaks Blvd lane alongside Raccoon Drive', () => {
    const rows: ConstructorParameters<typeof Street>[0][] = JSON.parse(
      gunzipSync(readFileSync(new URL('../public/city/roads.gz', import.meta.url))).toString(),
    )
    const city = new City(new Int16Array(), new Int16Array())
    const car = { x: 163.305, z: 235.928, radius: 1.2 }
    city.addPole(car)
    const [block] = city.nearby(car, 20)
    block.streets.push(...rows.filter(row => row[0] === '12763000' || row[0] === '10885000').map(row => new Street(row)))
    const nearest = city.closestStreet(car)!
    expect(nearest.street.name).toBe('Raccoon Dr')
    expect(nearest.distance + car.radius).toBeGreaterThan(nearest.street.halfWidth)
    expect(outsideDriftRoad(city, car)).toBe(false)
    expect(outsideDriftRoad(city, { ...car, z: car.z + 12 })).toBe(true)
  })

  it('places six rings along the downhill Twin Peaks Boulevard toward the Castro and travels directly to the start', () => {
    const asset = (name: string) => gunzipSync(readFileSync(new URL('../public/city/' + name + '.gz', import.meta.url)))
    const rows: ConstructorParameters<typeof Street>[0][] = JSON.parse(asset('roads').toString())
    const roads = rows.filter(row => row[1] === 'Twin Peaks Blvd').map(row => new Street(row))
    const course = [twinPeaksDriftStart, ...twinPeaksDriftGates]
    expect(twinPeaksDriftGates).toHaveLength(6)
    for (const point of course) {
      expect(roads.some(road => road.closest(point).distance < 1)).toBe(true)
    }
    const encoded = asset('ground')
    const heights = new Int16Array(encoded.buffer, encoded.byteOffset, encoded.byteLength / 2)
    const groundRows = new Set<number>()
    for (const { z } of course) {
      const row = Math.floor((z + 8192) / 4) * STRIDE
      groundRows.add(row).add(row + STRIDE)
    }
    for (const row of groundRows) {
      for (let i = row + 1; i < row + STRIDE; i++) heights[i] += heights[i - 1]
    }
    const city = new City(heights, new Int16Array())
    expect(city.ground(course[0]) - city.ground(course[6])).toBeGreaterThan(40)
    expect(course.every((point, i) => !i || city.ground(point) < city.ground(course[i - 1]))).toBe(true)
    const place = { ...twinPeaksDriftStart, id: twinPeaksDriftId, name: twinPeaksDriftTitle, type: 'gig', area: 'Twin Peaks' } as const
    expect(arrival(place, city)).toBe(place)
  })

  it('starts at 32 seconds and only scores in-order, forward crossings within the ring', () => {
    const trial = new TwinPeaksDrift()
    const gate = twinPeaksDriftGates[0]
    const { from, to } = poses[0]
    expect(trial.start(gate)).toBe(false)
    expect(trial.objective(twinPeaksDriftStart, false, false)?.prompt).toBeUndefined()
    expect(trial.objective(twinPeaksDriftStart, false, false, 'Y')?.goal).toContain('Y to drive')
    expect(trial.objective(twinPeaksDriftStart, true, true)?.goal).toContain('Tap HORN')
    expect(trial.start(twinPeaksDriftStart)).toBe(true)
    expect(trial.start(twinPeaksDriftStart)).toBe(false)
    expect(trial.objective(twinPeaksDriftStart, true, false)).toMatchObject({ seconds: 32, destination: gate, direct: true })
    expect(trial.advance(poses[3].from, poses[3].to, 0, false)).toBeUndefined()
    expect(trial.advance(to, { ...from, speed: 22 }, 0, false)).toBeUndefined()
    expect(trial.advance({ ...from, ...offset(from, gate.yaw, 0, 4.1) }, { ...to, ...offset(to, gate.yaw, 0, 4.1) }, 0, false)).toBeUndefined()
    expect(trial.advance(from, to, 0, false)).toEqual({ kind: 'checkpoint', index: 1 })
    expect(trial.commentary?.text).toBe('This is what blitzscaling feels like!')
    expect(trial.tick(32)).toBe(true)
    expect(trial.result?.failed).toBe(true)
    expect(trial.best).toBeUndefined()
    expect(trial.start(twinPeaksDriftStart)).toBe(true)
    expect(trial.exitCar()).toBe(true)
    expect(trial.result?.failed).toBe(true)
  })

  it.each([
    { remaining: 1 / 32, expected: 31.984375 },
    { remaining: 1 / 64, expected: 32 },
    { remaining: 1 / 128, expected: undefined },
  ])('scores a last-frame crossing only if the ring is reached by the deadline ($remaining s left)', async ({ remaining, expected }) => {
    const { Game } = await import('../src/game')
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key), setItem: (key: string, value: string) => store.set(key, value) })
    const trial = new TwinPeaksDrift()
    trial.start(twinPeaksDriftStart)
    for (const { from, to } of poses.slice(0, -1)) trial.advance(from, to, 0, false)
    trial.tick(32 - remaining)
    const ring = twinPeaksDriftGates.at(-1)!
    const car = { ...offset(ring, ring.yaw, -0.25), yaw: ring.yaw, radius: 1.2, speed: 16 }
    const play = vi.fn()
    const game = Object.assign(Object.create(Game.prototype), {
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
      city: new City(new Int16Array(), new Int16Array()),
      world: { twinPeaksDrift: trial, zeroDisengagement: new ZeroDisengagement(), lombardTrial: new LombardTrial(), ferryDash: new FerryDash() },
      founderMode: new FounderMode(),
      coffee: new CoffeeRun(),
      deckDrop: new DeckDrop(),
      slalom: new ScooterSlalom(twinPeaksDriftStart, [{ ...twinPeaksDriftStart, callout: '' }]),
      career: { state: {}, discover: vi.fn() },
      controls: { pressed: () => false },
      driving: { active: car, slip: 0, bumped: false, update: () => Object.assign(car, offset(ring, ring.yaw, 0.25)) },
      runner: { position: car },
      sound: { play },
      triggerHeat: vi.fn(),
    })
    game.updateRoam(1 / 32)

    expect(trial.seconds).toBeUndefined()
    expect(trial.result?.failed).toBe(expected === undefined)
    if (expected === undefined) {
      expect(store.has(saveKey)).toBe(false)
      expect(play).toHaveBeenCalledWith('fail', 0.42)
    } else {
      expect(new TwinPeaksDrift().best).toBeCloseTo(expected, 10)
      expect(play).toHaveBeenCalledWith('ipoBell', 0.62)
      expect(play).not.toHaveBeenCalledWith('fail', 0.42)
    }
  })

  it('subtracts a clean, sustained drift once and never replaces a faster stored time', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key), setItem: (key: string, value: string) => store.set(key, value) })
    const trial = new TwinPeaksDrift()
    const slide = () => {
      for (let i = 0; i < 5; i++) {
        trial.advance({ ...twinPeaksDriftStart, yaw: 1 + 0.06 * i }, {
          ...offset(twinPeaksDriftStart, 1, 0.5), yaw: 1 + 0.06 * (i + 1), speed: 17,
        }, 0.08, false)
      }
    }
    trial.start(twinPeaksDriftStart)
    slide()
    expect(trial.objective(twinPeaksDriftStart, true, false)?.goal).toContain('Style Bonus ready')
    expect(finish(trial)).toEqual({ kind: 'finish', index: 6, elapsed: 22, record: true, bonus: 2 })
    expect(store.get(saveKey)).toBe('22')
    expect(trial.rankLabel).toBe('#2/4')
    expect(new TwinPeaksDrift().best).toBe(22)

    trial.start(twinPeaksDriftStart)
    slide()
    trial.advance(twinPeaksDriftStart, { ...twinPeaksDriftStart, speed: 17 }, 0, true)
    expect(trial.objective(twinPeaksDriftStart, true, false)?.goal).toContain('Style Bonus lost')
    store.set(saveKey, '19')
    expect(finish(trial)).toEqual({ kind: 'finish', index: 6, elapsed: 24, record: false, bonus: 0 })
    expect(trial.best).toBe(19)
    expect(store.get(saveKey)).toBe('19')

    trial.start(twinPeaksDriftStart)
    expect(finish(trial)).toMatchObject({ elapsed: 24, bonus: 0 })
  })
})
