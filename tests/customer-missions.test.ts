import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { MorningAfter } from '../src/morning-after'
import { NotAFeature } from '../src/not-a-feature'
import { PaidPilot } from '../src/paid-pilot'
import { Renewal } from '../src/renewal'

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
    say: vi.fn(() => { sound.speaking = true }),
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
  const start = () => {
    mission.start({ completed: [], discovered: [] })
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

it('requires ranking the shrinking backlog before countering and resets on replay', () => {
  const { mission, input, endDialogue, start } = station(NotAFeature)
  input(0)
  expect(mission.objective?.goal).toContain('most crews')
  expect(mission.objective?.choices?.items).toHaveLength(3)
  input(1)
  expect(mission.objective?.choices?.items).toHaveLength(2)
  input(0)
  expect(mission.objective?.choices?.items).toHaveLength(1)
  input(0)
  expect(mission.objective?.prompt).toBe('Counter deal')
  input(0)
  expect(mission.objective?.prompt).toBe('Counter deal')
  input(1)
  endDialogue()
  expect(mission.status).toBe('done')
  mission.leave()
  start()
  expect(mission.objective?.choices?.items).toHaveLength(3)
})
