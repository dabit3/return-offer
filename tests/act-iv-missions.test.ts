import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { touches } from '../src/collision'
import { offset } from '../src/math'
import { RunwayWeather } from '../src/runway-weather'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
    animate() {}
  },
}))
vi.mock('../src/reach', () => ({ gripBar: () => () => {} }))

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
  const controls = { choice: undefined as number | undefined, pressed: vi.fn(() => false), steering: 0, lookX: 0 }
  const obstacles = new Set()
  const crew = {
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: obstacles },
  } as unknown as Crew
  const mission = new Mission(crew)
  const start = (failed: string[] = []) => mission.start({ completed: [], discovered: [], failed })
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

it('keeps pedestrians out of both projector sightlines without blocking the player', () => {
  const { mission, obstacles } = station(SeriesARoom)
  const yaw = mission.job.yaw!
  const projector = offset(mission.objective!.destination!, yaw, 1.25)
  const zone = mission.closedDriveway!
  for (const x of [-2.35, 2.35]) {
    expect(touches(offset(projector, yaw, 3.8, x), zone, 0.36)).toBe(true)
    expect(touches(offset(projector, yaw, 2, x / 2), zone, 0.36)).toBe(true)
  }
  expect(touches(offset(projector, yaw, 2, 5), zone, 0.36)).toBe(false)
  expect(obstacles.has(zone)).toBe(false)
})

it.each([-1, 1])('needs overlapping $4M bids, starting on side %i', side => {
  const { mission, open, controls, finish, obstacles } = station(SeriesARoom)
  const steer = (direction: number, frames: number) => {
    controls.steering = direction
    for (let i = 0; i < frames; i++) mission.step(1 / 60, 0)
  }
  open()
  expect(mission.objective?.choices).toBeUndefined()
  steer(side, 26)
  steer(0, 180)
  expect(mission.objective?.cue?.text).toContain(side < 0 ? 'LEFT BID' : 'RIGHT BID')
  expect(mission.objective?.progress).toBe(0.5)
  steer(-side, 52)
  steer(0, 180)
  expect(mission.objective?.cue?.text).toContain(side < 0 ? 'RIGHT BID' : 'LEFT BID')
  expect(mission.objective?.progress).toBeLessThan(1)
  expect(mission.status).toBe('running')
  steer(side, 52)
  steer(0, 90)
  finish()
  expect(mission.result).toBe('Series A term sheet signed')
  expect(mission.venture).toEqual({})
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('does not charge wide shots or run the clock during Casey’s briefing; resets on retry', () => {
  const { mission, open, input, controls, clearDialogue, start, obstacles } = station(SeriesARoom)
  open(false)
  mission.step(31, 0)
  expect(mission.objective?.dialogue).toBe(true)
  clearDialogue()
  expect(mission.objective?.seconds).toBe(30)
  controls.lookX = 1
  mission.step(0.1, 0)
  controls.lookX = 0
  input(0, 2)
  expect(mission.objective).toMatchObject({ progress: 0, cue: { warning: true } })
  controls.lookX = -0.33
  mission.step(0.1, 0)
  controls.lookX = 0
  mission.step(4, 0)
  expect(mission.objective?.progress).toBe(0.5)
  mission.step(24, 0)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')
  mission.leave()
  expect(obstacles.size).toBe(0)
  start(['seriesaroom'])
  expect(mission.objective?.prompt).toBe('Skip intro')
  input()
  open(false)
  expect(mission.objective).toMatchObject({ progress: 0, seconds: 30, cue: { warning: false } })
  mission.step(2, 0)
  expect(mission.objective?.progress).toBe(0)
})
