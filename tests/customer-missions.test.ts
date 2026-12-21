import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import type { Point } from '../src/math'
import type { RenewalDeal } from '../src/sprint'
import { buyer, launch, receipt } from '../src/sprint-flight'
import { Controls } from '../src/controls'
import { NotAFeature } from '../src/not-a-feature'
import { retakes } from '../src/retakes'
import type { Line } from '../src/sound'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
  },
}))

beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ({ fillRect: vi.fn(), fillText: vi.fn() }) }),
  })
})
afterEach(() => vi.unstubAllGlobals())

function station(fps: number, renewal?: RenewalDeal) {
  const sound = {
    speaking: false,
    say: vi.fn((..._lines: Line[]) => { sound.speaking = true }),
    clear: vi.fn(() => { sound.speaking = false }),
    score: vi.fn(), play: vi.fn(), loop: vi.fn(),
  }
  const runner = {
    position: { x: 0, z: 0 },
    travel: vi.fn((point) => { runner.position = point }),
    pose: vi.fn(), look: vi.fn(), move: vi.fn(), freeze: vi.fn(), carry: vi.fn(),
  }
  const listener = new EventTarget()
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const pad = { mapping: 'standard', connected: true, axes: [0, 0], buttons: [{ pressed: false }] }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const controls = new Controls(listener as unknown as HTMLCanvasElement)
  const crew = {
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: new Set() },
    assets: { object: () => new Group() },
  } as unknown as Crew
  const mission = new NotAFeature(crew)
  function fly(x = 0, z = 0, seconds = 0, act = false) {
    pad.axes = [x, z]
    pad.buttons[0].pressed = act
    for (let i = 0; i < Math.max(1, Math.round(fps * seconds)); i++) {
      controls.pollGamepad(1 / fps)
      mission.step(1 / fps, 0)
      controls.endFrame()
    }
  }
  function tap() {
    fly(0, 0, 0, true)
    fly()
  }
  function start() {
    mission.start({ completed: ['renewal'], discovered: [], renewal })
    expect(mission.objective?.prompt).toBeUndefined()
    runner.position = mission.objective!.destination!
    sound.clear()
    tap()
    expect(mission.objective?.choices).toBeUndefined()
    return mission.objective!.flight!
  }
  const run = start()
  const go = (point: Point) => {
    const move = (axis: 'x' | 'z') => {
      const delta = point[axis] - run.drone[axis]
      if (Math.abs(delta) < .5) return
      fly(axis === 'x' ? Math.sign(delta) : 0, axis === 'z' ? Math.sign(delta) : 0, Math.abs(delta) / 9)
      fly(0, 0, .45)
    }
    move('x')
    move('z')
    expect(run.near(point)).toBe(true)
  }
  function dispatch() {
    go(receipt)
    tap()
    expect(run.chase).toBeGreaterThan(0)
    const startZ = run.duplicate.z
    go(run.duplicate)
    expect(run.duplicate.z).toBeLessThan(startZ)
    tap()
    expect(run.slots.has('dispatch')).toBe(true)
  }
  function shift() {
    go(run.shift)
    fly(0, -1, 2.53, true)
    fly(0, 0, .5)
    expect(run.slots.has('shift')).toBe(true)
  }
  function demo() {
    go(buyer)
    fly(0, 0, 1.5, true)
    fly()
    expect(run.slots.has('buyer')).toBe(true)
  }
  function ship() {
    expect(mission.venture.sprint).toBeUndefined()
    go(launch)
    tap()
    sound.clear()
    fly()
    expect(mission.status).toBe('done')
    for (const [line] of sound.say.mock.calls) expect(retakes[line.audio]).toHaveLength(2)
  }
  return { mission, run, fly, go, tap, start, dispatch, shift, demo, ship }
}

it.each([15, 30, 60])('flies both fixes by gamepad, undoes the demo and resets at %i fps', fps => {
  const { mission, run, start, tap, dispatch, shift, demo, ship } = station(fps)
  tap()
  expect(run.slots.size).toBe(0)
  dispatch()
  demo()
  expect(run.result).toEqual({ buyer: true, deferred: 'shift', crews: 16 })
  tap()
  expect(run.full).toBe(false)
  shift()
  ship()
  expect(mission.venture.sprint).toEqual({ buyer: false })
  expect(mission.result).toContain('Buyer passed')
  mission.leave()
  expect(mission['crew'].collision.objects.size).toBe(0)
  expect(start().slots.size).toBe(0)
  expect(mission.venture.sprint).toBeUndefined()
})

it.each([
  [undefined, 'shift', 16],
  [{ days: 30, first: 'dispatch' }, 'shift', 28],
  [{ days: 30, first: 'shift' }, 'dispatch', 20],
  [{ days: 30, first: 'dispatch' }, 'dispatch', 8],
  [{ days: 90, first: 'shift' }, 'shift', 16],
] as const)('carries renewal %j into the deferred %s queue', (renewal, deferred, crews) => {
  const { mission, run, dispatch, shift, demo, ship } = station(30, renewal)
  if (renewal) expect(run.demand.note).toContain(renewal.days + '-day')
  demo()
  if (deferred === 'shift') dispatch()
  else shift()
  ship()
  expect(mission.venture.sprint).toEqual({ buyer: true, deferred, crews })
  expect(mission.result).toContain('+$120k')
})

it('requires motion for a handoff, stability for a demo and a fresh scan after timeout', () => {
  const { mission, go, fly, run, tap, dispatch, shift } = station(30)
  go(run.shift)
  fly(0, 0, 4, true)
  expect(run.relay).toBeGreaterThan(0)
  expect(run.relay).toBeLessThan(1)
  shift()
  go(buyer)
  fly(0, 0, 1, true)
  expect(run.feed).toBeGreaterThan(.5)
  fly(-1, 0, .3, true)
  expect(run.feed).toBe(0)
  go(receipt)
  tap()
  fly(0, 0, 6)
  go(run.duplicate)
  tap()
  expect([...run.slots]).toEqual(['shift'])
  dispatch()
  go(buyer)
  fly(0, 0, 2, true)
  expect(run.result).toEqual({ buyer: false })
  mission.leave()
  expect(mission.venture.sprint).toBeUndefined()
})
