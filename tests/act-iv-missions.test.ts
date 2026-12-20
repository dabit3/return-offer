import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { RunwayWeather } from '../src/runway-weather'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'
import { mouthTracks } from '../src/voice'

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

function station(Mission: new (crew: Crew) => Assignment) {
  const sound = {
    speaking: false,
    say: vi.fn((_line: { audio: string }) => { sound.speaking = true }),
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
  const controls = { choice: undefined as number | undefined, pressed: vi.fn(() => false), down: vi.fn(() => false) }
  const obstacles = new Set()
  const crew = {
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: obstacles },
  } as unknown as Crew
  const mission = new Mission(crew)
  const start = () => mission.start({ completed: [], discovered: [] })
  const clearDialogue = () => sound.clear()
  const open = (skipBriefing = true) => {
    runner.position = mission.objective!.destination!
    if (skipBriefing) clearDialogue()
    input()
  }
  function input(choice?: number, dt = 0.1) {
    controls.choice = choice
    controls.pressed.mockImplementation((...codes: string[]) => codes.includes('KeyE'))
    mission.step(dt, 0)
    controls.choice = undefined
    controls.pressed.mockImplementation(() => false)
  }
  const finish = () => {
    expect(mission.objective?.dialogue).toBe(true)
    sound.clear()
    mission.step(0.1, 0)
    expect(mission.status).toBe('done')
    expect(mission.objective).toBeUndefined()
  }
  start()
  return { mission, start, open, input, finish, obstacles, clearDialogue, controls, sound }
}

it('waits for the hire to be signed and released before counting boost time', () => {
  const { mission, open, input, controls, sound, finish } = station(RunwayWeather)
  open()
  mission.step(60, 0)
  expect(mission.objective?.runway).toMatchObject({ cash: 720, progress: 0, waiting: 0 })
  controls.down.mockReturnValue(true)
  input(0)
  mission.step(5, 0)
  expect(mission.objective?.runway).toMatchObject({ cash: 540, progress: 0, boostLeft: 4 })
  controls.down.mockReturnValue(false)
  mission.step(7, 0)
  expect(mission.objective?.runway).toMatchObject({ month: 1, waiting: 10 })
  controls.down.mockReturnValue(true)
  mission.step(2, 0)
  expect(mission.objective?.runway).toMatchObject({ boosting: true, boostLeft: 2, waiting: 0 })
  controls.down.mockReturnValue(false)
  mission.step(9, 0)
  finish()
  expect(mission.result).toBe('Quarter hire · 210 crews served · $510k left')
  for (const [line] of sound.say.mock.calls) expect(mouthTracks[line.audio]).toBeTruthy()
})

it('restores the sprint after a walkout and clears its backlog with cloud bursts', () => {
  const { mission, open, input, controls, sound, finish } = station(RunwayWeather)
  const sprint = { buyer: true, deferred: 'shift', crews: 28 } as const
  const save = { completed: ['renewal', 'notafeature'], discovered: [], sprint }
  mission.leave()
  mission.start(save)
  open()
  input(1)
  mission.step(4, 0)
  expect(mission.objective?.goal).toContain('crews walked')
  mission.leave()
  mission.start(save)
  open()
  expect(mission.objective).toMatchObject({ choices: { selected: 0 }, runway: { cash: 840, waiting: 28, deferred: 28 } })
  input(1)
  controls.down.mockReturnValue(true)
  mission.step(1, 0)
  expect(mission.objective?.runway).toMatchObject({ waiting: 12, deferred: 6 })
  mission.step(3, 0)
  for (const dt of [2, 2, 1.5]) {
    controls.down.mockReturnValue(false)
    mission.step(2, 0)
    controls.down.mockReturnValue(true)
    mission.step(dt, 0)
  }
  controls.down.mockReturnValue(false)
  mission.step(2.5, 0)
  finish()
  expect(mission.result).toBe('Flex cloud · 238 crews served · $577k left')
  expect(mission.venture).toEqual({})
  for (const [line] of sound.say.mock.calls) expect(mouthTracks[line.audio]).toBeTruthy()
})

it('gives players a full 45 seconds even when the desk opens during the briefing', () => {
  const { mission, open, input, clearDialogue } = station(SecondShift)
  open(false)
  expect(mission.objective).toMatchObject({ dialogue: true })
  input(2, 5)
  expect(mission.objective?.seconds).toBeUndefined()
  clearDialogue()
  expect(mission.objective).toMatchObject({ seconds: 45, progress: 0, prompt: 'Assign alert' })
  mission.step(2, 0)
  expect(mission.objective?.seconds).toBe(43)
})

it('starts the handoff clock at the desk, expires before accepting a late alert, and resets on retry', () => {
  const { mission, start, open, input, finish, obstacles } = station(SecondShift)
  mission.step(60, 0)
  expect(mission.status).toBe('running')
  expect(mission.objective?.seconds).toBeUndefined()
  open()
  expect(mission.objective?.seconds).toBe(45)
  mission.step(2, 0)
  expect(mission.objective?.progress).toBe(0)
  expect(mission.objective?.seconds).toBe(43)
  input(1)
  expect(mission.objective?.goal).toContain('Wrong owner or escalation')
  expect(mission.objective?.progress).toBe(0)
  input(2)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  input(0, 43)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')
  expect(mission.objective?.seconds).toBeUndefined()
  mission.leave()
  expect(obstacles.size).toBe(0)
  start()
  open()
  expect(mission.objective).toMatchObject({ seconds: 45, progress: 0, choices: { selected: 0 } })
  input(2)
  input(0)
  input(1)
  finish()
})

it('traces the sampled receipt and requires access and retention evidence', () => {
  const { mission, open, input, finish } = station(ShowYourWork)
  open()
  mission.step(1, 0)
  expect(mission.objective?.progress).toBe(0)
  input(0)
  expect(mission.objective?.goal).toContain('H-204')
  expect(mission.objective?.progress).toBe(0)
  input(1)
  input(1)
  expect(mission.objective?.goal).toContain('role that authorized it')
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  input(0)
  input(1)
  expect(mission.objective?.goal).toContain('both storage tiers')
  expect(mission.objective?.progress).toBeCloseTo(2 / 3)
  input(2)
  finish()
})

it('requires defensible unit economics, paid cohort retention and a shared roadmap before signing', () => {
  const { mission, open, input, finish } = station(SeriesARoom)
  open()
  mission.step(1, 0)
  expect(mission.objective?.progress).toBe(0)
  input(0)
  expect(mission.objective?.goal).toContain('both variable costs')
  expect(mission.objective?.progress).toBe(0)
  input(1)
  input(1)
  expect(mission.objective?.goal).toContain('renewal cohort')
  expect(mission.objective?.progress).toBe(0.25)
  input(2)
  input(1)
  expect(mission.objective?.goal).toContain('shared roadmap')
  expect(mission.objective?.progress).toBe(0.5)
  input(0)
  expect(mission.objective?.prompt).toBe('Sign term sheet')
  input(1)
  input(2)
  expect(mission.objective?.progress).toBe(0.75)
  expect(mission.status).toBe('running')
  input(0)
  finish()
  expect(mission.result).toBe('Series A term sheet signed')
  expect(mission.venture).toEqual({})
})
