import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import type { Progress } from '../src/career'
import { AcquiHireRumor } from '../src/acqui-hire-rumor'
import { ReturnOffer } from '../src/return-offer'
import { TermSheetWar } from '../src/term-sheet-war'
import { TheKeynote } from '../src/the-keynote'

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

function station(Mission: new (crew: Crew) => Assignment, progress: Progress = { completed: [], discovered: [] }) {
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
  const obstacles = new Set()
  const crew = {
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: obstacles },
  } as unknown as Crew
  const mission = new Mission(crew)
  const start = (nextProgress = progress) => mission.start(nextProgress)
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
  return { mission, sound, start, open, input, finish, obstacles, clearDialogue }
}

it('only skips a failed mission’s intro and never sends a choice with the same press', () => {
  const { mission, sound, start, open, input } = station(AcquiHireRumor, {
    completed: [], discovered: [], failed: ['publicbeta'],
  })
  expect(mission.objective?.prompt).toBeUndefined()
  input()
  expect(sound.speaking).toBe(true)
  open()
  input(0, 51)
  expect(mission.status).toBe('failed')
  const retry = { completed: [], discovered: [], failed: [mission.job.id] }
  mission.leave()
  start(retry)
  expect(mission.objective?.prompt).toBe('Skip intro')
  input()
  expect(sound.speaking).toBe(false)
  expect(mission.objective?.destination).toBeDefined()
  expect(mission.objective?.prompt).toBeUndefined()

  mission.leave()
  start(retry)
  open(false)
  expect(mission.objective).toMatchObject({ dialogue: true, prompt: 'Skip intro' })
  mission.step(4, 0)
  expect(sound.speaking).toBe(true)
  input(1)
  expect(mission.objective).toMatchObject({ seconds: 50, progress: 0, prompt: 'Send counter-offer' })
  input(1)
  input(0)
  input(2)
  expect(mission.objective?.prompt).toBeUndefined()
  input()
  expect(sound.speaking).toBe(true)
})

it('starts the acqui-hire rumor clock after the briefing, fails on timeout, and retains all three engineers', () => {
  const { mission, start, open, input, finish, obstacles, clearDialogue } = station(AcquiHireRumor)
  open(false)
  expect(mission.objective).toMatchObject({ dialogue: true })
  input(1, 6)
  expect(mission.objective?.seconds).toBeUndefined()
  clearDialogue()
  expect(mission.objective).toMatchObject({ seconds: 50, progress: 0, prompt: 'Send counter-offer' })
  input(0)
  expect(mission.objective?.goal).toContain('real refresh equity')
  input(1)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  input(1, 50)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')
  mission.leave()
  expect(obstacles.size).toBe(0)
  start()
  open()
  expect(mission.objective).toMatchObject({ seconds: 50, progress: 0 })
  input(1)
  input(0)
  input(2)
  finish()
  expect(mission.result).toBe('Core team retained')
})

it('runs The Keynote through four escalating timed windows and crashes after three misses', () => {
  const { mission, start, open, input, finish } = station(TheKeynote)
  open()
  // Trigger three misses at cursor = 0 (outside green window 0.36 ± 0.125)
  input(undefined, 0.01)
  expect(mission.objective?.goal).toContain('2 misses left')
  input(undefined, 0.01)
  expect(mission.objective?.goal).toContain('1 misses left')
  input(undefined, 0.01)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')

  start()
  open()
  const targets = [0.36 * 2.6, 0.66 * 2.25, 0.45 * 1.95, 0.58 * 1.7]
  for (const [i, t] of targets.entries()) {
    mission.step(t, 0)
    expect(mission.objective?.cue).toEqual({ text: 'SHIP LIVE', warning: false })
    expect(mission.objective?.progress).toBeCloseTo(i / 4)
    input(undefined, 0.01)
  }
  finish()
  expect(mission.result).toBe('Flagship keynote shipped')
})

it.each([
  [0, 0, 'founder', 'Independent Series B  ·  You $800,000  ·  Team $1,200,000 in 90 days'],
  [1, 0, 'team', 'Independent Series B  ·  You $500,000  ·  Team $1,500,000 today'],
  [0, 1, 'founder', 'Apex acquisition  ·  You $3,000,000  ·  Team $7,000,000 in 90 days'],
  [1, 1, 'team', 'Apex acquisition  ·  You $2,000,000  ·  Team $8,000,000 today'],
] as const)('locks extension %i before signing ending %i', (extension, ending, terms, receipt) => {
  const { mission, open, input, finish } = station(TermSheetWar)
  open()
  expect(mission.objective?.choices?.deal).toEqual({ terms: 'founder', locked: false })
  input(extension)
  expect(mission.objective?.choices).toMatchObject({ selected: 0, deal: { terms, locked: true } })
  expect(mission.objective?.prompt).toBe('Sign final deal')
  expect(mission.venture.terms).toBeUndefined()
  input(ending)
  finish()
  expect(mission.alternate).toBe(ending === 1)
  expect(mission.venture).toEqual({ terms })
  expect(mission.result).toBe(receipt)
})

it('restores the extension on abort and replay without carrying over a signature', () => {
  const { mission, start, open, input, finish } = station(TermSheetWar)
  open()
  input(1)
  mission.leave()
  start()
  open()
  expect(mission.objective?.prompt).toBe('Spend extension')
  input(0)
  input(1)
  finish()
  mission.leave()
  start({ completed: [mission.job.id], discovered: [], outcome: 'acquired', terms: 'founder' })
  open()
  expect(mission.objective?.choices?.deal?.locked).toBe(false)
  expect(mission.venture).toEqual({})
  input(1)
  input(0)
  finish()
  expect(mission.venture.terms).toBe('team')
  expect(mission.alternate).toBe(false)
})

it('closes out the founder arc in Return Offer, reflects the Term Sheet War outcome, and rings the ceremonial bell', () => {
  const { mission, sound, open, input, finish } = station(ReturnOffer, {
    completed: ['termsheetwar'], discovered: [], outcome: 'acquired',
  })
  expect(sound.say).toHaveBeenCalledWith(expect.objectContaining({
    text: expect.stringContaining('strategic exit'),
  }))
  open()
  input(1)
  expect(mission.objective?.goal).toContain('real users')
  input(0)
  input(2)
  expect(mission.objective?.goal).toContain('real ownership')
  input(0)
  expect(mission.objective?.prompt).toBe('Ring ceremonial bell')
  input(0)
  expect(sound.play).toHaveBeenCalledWith('ipoBell', 0.85)
  finish()
  expect(mission.result).toBe('Return offer delivered')
})
