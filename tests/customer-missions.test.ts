import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import type { Progress } from '../src/career'
import { Controls } from '../src/controls'
import { MorningAfter } from '../src/morning-after'
import { NotAFeature } from '../src/not-a-feature'
import { PaidPilot } from '../src/paid-pilot'
import { Renewal } from '../src/renewal'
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

function station<T extends Assignment>(Mission: new (crew: Crew) => T) {
  const sound = {
    speaking: false,
    say: vi.fn((..._lines: Line[]) => { sound.speaking = true }),
    clear: vi.fn(() => { sound.speaking = false }),
    score: vi.fn(),
    play: vi.fn(),
    loop: vi.fn(),
  }
  const runner = {
    position: { x: 0, z: 0 },
    travel: vi.fn((point) => { runner.position = point }),
    pose: vi.fn(), look: vi.fn(), move: vi.fn(), freeze: vi.fn(), carry: vi.fn(),
  }
  const controls = { choice: undefined as number | undefined, pressed: vi.fn(() => false) }
  const crew = {
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: new Set() },
  } as unknown as Crew
  const mission = new Mission(crew)
  const start = (progress: Progress = { completed: [], discovered: [] }) => {
    mission.start(progress)
    expect(mission.objective?.prompt).toBeUndefined()
    runner.position = mission.objective!.destination!
    sound.clear()
    input()
  }
  function input(choice?: number) {
    controls.choice = choice
    controls.pressed.mockImplementation((...codes: string[]) => codes.includes('KeyE'))
    mission.step(0.1, 0)
    controls.choice = undefined
    controls.pressed.mockImplementation(() => false)
  }
  const endDialogue = () => {
    sound.clear()
    mission.step(0.1, 0)
  }
  start()
  return { mission, start, input, endDialogue, sound }
}

it('reconstructs three distinct reports without counting a misfiled or unsubmitted report', () => {
  const { mission, input, endDialogue } = station(MorningAfter)
  expect(mission.objective?.progress).toBe(0)
  mission.step(1, 0)
  expect(mission.objective?.progress).toBe(0)
  input(0)
  expect(mission.objective?.cue?.text).toBe('Log the impact on the crew')
  expect(mission.objective?.progress).toBe(0)
  input(1)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  input(0)
  expect(mission.objective?.progress).toBeCloseTo(2 / 3)
  input(2)
  endDialogue()
  expect(mission.status).toBe('done')
})

it('holds scoping until after the live handoff and rejects unaffordable or unpaid pilot offers', () => {
  const { mission, input, endDialogue, sound } = station(PaidPilot)
  expect(sound.say.mock.lastCall).toHaveLength(3)
  input(1)
  expect(mission.objective?.dialogue).toBe(true)
  endDialogue()
  expect(mission.objective?.goal).toContain('3 slots left')
  input(0)
  expect(mission.objective?.goal).toContain('too few slots')
  input(2)
  expect(mission.objective?.goal).toContain('named owner')
  input(1)
  expect(mission.objective?.goal).toContain('1 slot left')
  input(0)
  expect(mission.objective?.goal).toContain('too few slots')
  input(1)
  expect(mission.objective?.goal).toContain('free trial')
  input(2)
  endDialogue()
  expect(mission.status).toBe('done')
})

it.each([
  [[1, 2, 0], 2, 'Quarterly renewal agreed'],
  [[0, 0, 1], 0, '30-day bridge agreed'],
] as const)('negotiates from the call outcomes %j', (answers, offer, result) => {
  const { mission, input, endDialogue } = station(Renewal)
  for (const answer of answers) {
    expect(mission.objective?.dialogue).toBe(true)
    endDialogue()
    expect(mission.objective?.prompt).toBe('Route call')
    input(answer)
  }
  endDialogue()
  expect(mission.objective?.goal).toContain(offer ? '3/3 resolved live' : '0/3 resolved live')
  input(offer === 2 ? 0 : 2)
  expect(mission.objective?.prompt).toBe('Offer renewal')
  input(offer)
  endDialogue()
  expect(mission.result).toBe(result)
  expect(mission.status).toBe('done')
})

it('requires two different cards, lets the player swap one and resets the sprint on replay', () => {
  const { mission, input, endDialogue, start } = station(NotAFeature)
  input(3)
  expect(mission.objective?.feedback).toMatch(/Fill both/)
  input(0)
  input(3)
  expect(mission.venture.sprint).toBeUndefined()
  input(2)
  expect(mission.objective?.detail).toContain('16 crews waiting')
  input(1)
  expect(mission.objective?.feedback).toMatch(/Remove a card/)
  expect(mission.objective?.choices?.sprint?.slots).toEqual([0, 2])
  input(2)
  expect(mission.objective?.progress).toBe(0.5)
  input(1)
  expect(mission.objective?.detail).toMatch(/No crews waiting/)
  expect(mission.objective?.prompt).toBe('Ship sprint')
  expect(mission.venture.sprint).toBeUndefined()
  input()
  endDialogue()
  expect(mission.status).toBe('done')
  expect(mission.venture.sprint).toEqual({ buyer: false })
  expect(mission.result).toContain('Buyer passed')
  mission.leave()
  start()
  expect(mission.objective?.choices?.sprint?.slots).toEqual([])
  expect(mission.venture.sprint).toBeUndefined()
})

it.each([
  [undefined, 0, 'shift', 16],
  [{ days: 30, first: 'dispatch' }, 0, 'shift', 28],
  [{ days: 30, first: 'shift' }, 1, 'dispatch', 20],
  [{ days: 30, first: 'dispatch' }, 1, 'dispatch', 8],
  [{ days: 90, first: 'shift' }, 0, 'shift', 16],
] as const)('defers the remaining queue after renewal %j and fix %i', (renewal, fix, deferred, crews) => {
  const { mission, start, input, endDialogue, sound } = station(NotAFeature)
  mission.leave()
  const progress = { completed: ['renewal'], discovered: [], renewal }
  start(progress)
  const board = mission.objective!.choices!.sprint!
  expect(board.crews[1 - fix]).toBe(crews)
  if (renewal) expect(board.note).toContain(renewal.days + '-day')
  input(2)
  input(fix)
  expect(mission.objective?.detail).toContain(crews + ' crews waiting on ' + deferred)
  input(3)
  endDialogue()
  expect(mission.status).toBe('done')
  expect(mission.venture.sprint).toEqual({ buyer: true, deferred, crews })
  expect(mission.result).toContain('+$120k')
  for (const [line] of sound.say.mock.calls) expect(retakes[line.audio]).toHaveLength(2)
})

it('can ship an entire sprint with gamepad X to cycle and A to confirm', () => {
  const { mission, endDialogue } = station(NotAFeature)
  const listener = { addEventListener: vi.fn() }
  vi.stubGlobal('window', listener)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false }))
  vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', connected: true, axes: [], buttons }] })
  const controls = mission['crew'].controls = new Controls(listener as unknown as HTMLCanvasElement)
  for (const index of [0, 2, 2, 0, 0]) {
    buttons[index].pressed = true
    controls.pollGamepad(0.016)
    mission.step(0.016, 0)
    controls.endFrame()
    buttons[index].pressed = false
    controls.pollGamepad(0.016)
  }
  endDialogue()
  expect(mission.venture.sprint).toEqual({ buyer: true, deferred: 'shift', crews: 16 })
})
