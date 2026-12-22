import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { City, Street } from '../src/city'
import { arrival, neighborhoods } from '../src/locations'
import { distance, offset } from '../src/math'
import { demoGates, demoStart, ZeroDisengagement, zeroDisengagementId } from '../src/zero-disengagement'

afterEach(() => vi.unstubAllGlobals())

function carAt(gate: typeof demoStart, forward: number, right = 0, turn = 0) {
  return { ...offset(gate, gate.yaw, forward, right), yaw: gate.yaw + turn, radius: 1, halfLength: 2.2 }
}

function cross(trial: ZeroDisengagement, gate: typeof demoGates[number], right = 1.5, bumped = false) {
  return trial.advance(carAt(gate, -3, right), carAt(gate, 0.2, right), bumped)
}

it('puts all six gates on Mason Street and fast-travels to the start on the roadside', () => {
  const asset = new URL('../public/city/roads.gz', import.meta.url)
  const roads: ConstructorParameters<typeof Street>[0][] = JSON.parse(gunzipSync(readFileSync(asset)).toString())
  const city = new City(new Int16Array(), new Int16Array())
  for (const row of roads) city.streets.set(row[0], new Street(row))
  const route = ['19523000', '19523000', '19522000', '19521000', '19520000', '19520000', '19519000']
  for (const [i, point] of [demoStart, ...demoGates].entries()) {
    const street = city.streets.get(route[i])!
    expect(street.name).toBe('Mason St')
    expect(street.closest(point).distance).toBeLessThan(0.05)
  }
  const start = neighborhoods(city).find(place => place.id === zeroDisengagementId)!
  expect(start.area).toBe('Marina / Crissy Field')
  expect(arrival(start, city)).toBe(start)
  expect(distance(start, demoStart)).toBeLessThan(12)
  const trial = new ZeroDisengagement()
  expect(trial.objective(start, false, false)?.goal).toContain('F to drive')
  expect(trial.objective(start, true, true)?.goal).toContain('Tap Horn to start')
})

it('requires all six gates in order and saves a two-second clean-run bonus to the leaderboard', () => {
  let stored: string | null = null
  const setItem = vi.fn((_key: string, value: string) => { stored = value })
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
  const trial = new ZeroDisengagement()
  expect(trial.start(demoGates[0])).toBe(false)
  expect(trial.start(demoStart)).toBe(true)
  expect(trial.commentary).toMatchObject({ text: "Don't touch the wheel, the board is watching!" })
  expect(trial.objective(demoStart, true, false)).toMatchObject({ seconds: 30, destination: demoGates[0] })
  expect(cross(trial, demoGates[1])).toBeUndefined()
  expect(cross(trial, demoGates[0], 6)).toBeUndefined()
  const first = demoGates[0]
  expect(trial.advance(carAt(first, 3), carAt(first, -3), false)).toBeUndefined()
  for (const [i, gate] of demoGates.slice(0, -1).entries()) {
    trial.tick(3)
    expect(cross(trial, gate)).toMatchObject({ kind: 'gate', index: i + 1 })
  }
  trial.tick(3)
  expect(cross(trial, demoGates[5])).toEqual({ kind: 'finish', elapsed: 18, score: 16, clean: true, record: true })
  expect(trial.result?.text).toContain('(−2 s for zero bumps)')
  expect(new ZeroDisengagement().best).toBe(16)
  expect(setItem).toHaveBeenCalledOnce()

  expect(trial.start(demoStart)).toBe(true)
  trial.advance(demoStart, carAt(demoStart, 0), true)
  expect(trial.commentary?.text).toContain('bump')
  expect(trial.objective(demoStart, true, false)?.goal).toContain('Clean bonus lost')
  for (const gate of demoGates) {
    trial.tick(3)
    if (gate === demoGates[5])
      expect(cross(trial, gate)).toEqual({ kind: 'finish', elapsed: 18, score: 18, clean: false, record: false })
    else cross(trial, gate)
  }
  expect(setItem).toHaveBeenCalledOnce()
  expect(trial.best).toBe(16)
})

it('awards a gate but removes the clean bonus if the car clips a post on the way through', () => {
  const trial = new ZeroDisengagement()
  trial.start(demoStart)
  for (const gate of demoGates.slice(0, -1)) {
    trial.tick(3)
    cross(trial, gate, 3)
  }
  expect(trial.clean).toBe(true)
  trial.tick(3)
  expect(cross(trial, demoGates[5], -4)).toEqual({ kind: 'finish', elapsed: 18, score: 18, clean: false, record: true })
  expect(trial.result?.text).not.toContain('for zero bumps')
})

it('detects an angled front corner clipping before the center reaches the gate', () => {
  const trial = new ZeroDisengagement()
  const gate = demoGates[0]
  trial.start(demoStart)
  const angled = carAt(gate, -1.25, 3, Math.PI / 4)
  expect(trial.advance(carAt(gate, -3, 3), angled, false)).toBeUndefined()
  expect(trial.checkpoint).toBe(0)
  expect(trial.clean).toBe(false)
  const bump = trial.commentary
  expect(bump?.text).toContain('bump')
  trial.advance(angled, angled, false)
  expect(trial.commentary).toBe(bump)
  expect(trial.advance(angled, carAt(gate, 0.2, 3), false)).toMatchObject({ kind: 'gate', index: 1 })
})

it('times out or aborts on exit without recording, and can be replayed', () => {
  const trial = new ZeroDisengagement()
  trial.start(demoStart)
  expect(trial.tick(29.9)).toBe(false)
  expect(trial.commentary).toBeUndefined()
  expect(trial.start(demoStart)).toBe(false)
  expect(trial.tick(0.2)).toBe(true)
  expect(trial.result).toMatchObject({ text: expect.stringContaining('expired'), failed: true })
  expect(trial.best).toBeUndefined()
  expect(trial.start(demoStart)).toBe(true)
  expect(trial.exitCar()).toBe(true)
  expect(trial.result).toMatchObject({ text: expect.stringContaining('aborted'), failed: true })
  expect(trial.tick(6)).toBe(false)
  expect(trial.result).toBeUndefined()
})
