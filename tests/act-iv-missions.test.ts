import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { RunwayWeather } from '../src/runway-weather'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'
import { backup, copies } from '../src/receipt-review'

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
  const controls = { choice: undefined as number | undefined, pressed: vi.fn(() => false), forward: 0, steering: 0 }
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
  function input(choice?: number, dt = 0.1, key = 'KeyE') {
    controls.choice = choice
    controls.pressed.mockImplementation((...codes: string[]) => codes.includes(key))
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
  return { mission, start, open, input, finish, obstacles, clearDialogue, controls }
}

it('balances hiring and infrastructure through three changing forecasts', () => {
  const { mission, open, input, finish } = station(RunwayWeather)
  open()
  mission.step(1, 0)
  expect(mission.objective?.progress).toBe(0)
  input(3)
  expect(mission.objective?.goal).toContain('Capacity falls short of 60')
  input(2)
  expect(mission.objective?.goal).toContain('Runway falls below 12 months')
  input(0)
  expect(mission.objective?.goal).toContain('A cheaper plan')
  expect(mission.objective?.progress).toBe(0)
  input(1)
  expect(mission.objective?.goal).toContain('110 crews')
  input(0)
  expect(mission.objective?.goal).toContain('40 crews')
  input(3)
  finish()
  expect(mission.result).toBe('Growth plan approved')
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

it('rejects exposed details, requires the surviving backup’s origin, then replays the corrected purge', () => {
  const { mission, start, open, input, finish, controls } = station(ShowYourWork)
  open()
  const review = mission.objective!.receipt!.review
  expect(mission.objective?.choices).toBeUndefined()
  input()
  expect(mission.objective?.feedback).toContain('NAME exposed · SIGNED hidden')
  const tap = (key: string) => input(undefined, 0.1, key)
  tap('ArrowRight')
  expect(mission.objective?.feedback).toContain('Blocked by mask 02')
  tap('ArrowDown')
  expect(mission.objective?.feedback).toContain('Edge of receipt')
  for (const key of ['KeyW', 'ArrowUp', 'Space', 'KeyA', 'Space', 'KeyS', 'KeyS', 'Space', 'Space', 'KeyA']) tap(key)
  expect(review.exposed).toEqual([])
  expect(review.hiddenProof).toEqual([])
  input()
  expect(review).toMatchObject({ stage: 'trace', day: 0 })
  input()
  expect(mission.objective?.feedback).toContain('Check day 30 first')
  controls.steering = 1
  mission.step(3, 0)
  controls.steering = 0
  expect(review).toMatchObject({ stage: 'rewind', day: 30 })
  expect(copies.filter(copy => review.expiry(copy) > review.day)).toEqual([backup])
  input()
  expect(mission.objective?.feedback).toContain('Rewind')
  controls.steering = -1
  mission.step(0.85, 0)
  controls.steering = 0
  expect(review.day).toBe(18)
  tap('Enter')
  expect(review.stage).toBe('verify')
  expect(review.expiry(backup)).toBe(30)
  mission.step(1.3, 0)
  expect(review.day).toBe(30)
  expect(copies.every(copy => review.expiry(copy) <= review.day)).toBe(true)
  mission.step(1.4, 0)
  finish()
  expect(mission.result).toBe('Enterprise readiness verified')
  mission.leave()
  start()
  open()
  const replay = mission.objective!.receipt!.review
  expect(replay).toMatchObject({ stage: 'mask', day: 0, selected: 0 })
  expect(replay.exposed.length).toBe(3)
  expect(replay.expiry(backup)).toBe(Infinity)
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
