import { afterEach, expect, it, vi } from 'vitest'
import { FerryDash, ferryDashGates, ferryDashLimit, ferryDashStart } from '../src/ferry-dash'
import { offset } from '../src/math'

afterEach(() => vi.unstubAllGlobals())

function cross(dash: FerryDash, index: number, side = 0, bumped = false) {
  const gate = ferryDashGates[index]
  return dash.advance(offset(gate, gate.yaw, -2, side), offset(gate, gate.yaw, 2, side), bumped)
}

it('requires all seven coral arches in order, forward and between the posts', () => {
  const dash = new FerryDash()
  expect(dash.start(ferryDashGates[0])).toBe(false)
  expect(dash.start(ferryDashStart)).toBe(true)
  expect(dash.seconds).toBe(28)
  expect(dash.commentary?.speaker).toBe('VC Passenger')
  const first = ferryDashGates[0]
  expect(dash.advance(offset(first, first.yaw, 2), offset(first, first.yaw, -2), false)).toBeUndefined()
  expect(cross(dash, 0, 8)).toBeUndefined()
  expect(cross(dash, 6)).toBeUndefined()
  expect(dash.checkpoint).toBe(0)
  dash.tick(22)
  for (let i = 0; i < 6; i++) expect(cross(dash, i)).toEqual({ kind: 'gate', index: i + 1 })
  expect(cross(dash, 6)).toEqual({ kind: 'finish', elapsed: 22, clean: true, score: 20, record: true })
  expect(dash.seconds).toBeUndefined()
})

it('stores the best scored time across retries and removes the clean bonus after a bump', () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key), setItem: (key: string, value: string) => storage.set(key, value) })
  const run = (dash: FerryDash, elapsed: number, bumped: boolean) => {
    dash.start(ferryDashStart)
    dash.tick(elapsed)
    for (let i = 0; i < 6; i++) cross(dash, i, 0, bumped && i === 1)
    return cross(dash, 6)
  }
  const dash = new FerryDash()
  expect(run(dash, 21, true)).toMatchObject({ clean: false, score: 21, record: true })
  expect(run(dash, 22, false)).toMatchObject({ clean: true, score: 20, record: true })
  expect(run(dash, 23, true)).toMatchObject({ clean: false, score: 23, record: false })
  expect(new FerryDash()).toMatchObject({ best: 20, rankLabel: '#2/4' })
})

it('allows replay after a timeout or leaving the car without recording either attempt', () => {
  const dash = new FerryDash()
  dash.start(ferryDashStart)
  expect(dash.tick(ferryDashLimit)).toBe(true)
  expect(dash.result?.failed).toBe(true)
  expect(dash.start(ferryDashStart)).toBe(true)
  expect(dash.exitCar()).toBe(true)
  expect(dash.best).toBeUndefined()
  expect(dash.start(ferryDashStart)).toBe(true)
  expect(dash.result).toBeUndefined()
})
