import { Group, PerspectiveCamera } from 'three'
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

const liveTargets = [0.36 * 2.6, 0.66 * 2.25, 0.45 * 1.95, 0.58 * 1.7]

it('runs The Keynote through four escalating timed windows and crashes after three misses', () => {
  const { mission, start, open, input, finish } = station(TheKeynote)
  open()
  // Trigger three misses at cursor = 0 (outside green window 0.36 ± 0.125)
  input(undefined, 0.01)
  expect(mission.objective?.feedback).toContain('2 misses left')
  input(undefined, 0.01)
  expect(mission.objective?.feedback).toContain('1 miss left')
  input(undefined, 0.01)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')

  start()
  open()
  for (const [i, t] of liveTargets.entries()) {
    mission.step(t, 0)
    expect(mission.objective?.cue).toEqual({ text: 'SHIP LIVE', warning: false })
    expect(mission.objective?.progress).toBeCloseTo(i / 4)
    input(undefined, 0.01)
  }
  finish()
  expect(mission.result).toBe('Flagship keynote shipped')
})

it('covers just the last stutter, locks input during the tape and restores it on retry', () => {
  const { mission, open, input, start, obstacles } = station(TheKeynote)
  const camera = new PerspectiveCamera()
  const tape = () => input(undefined, 0.01, 'Space')
  expect(mission.camera(camera)).toBe(false)
  open()
  expect(mission.camera(camera)).toBe(true)
  input()
  input()
  expect(mission.objective?.detail).toContain('Erase miss')
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(2027, 0, 1, 0, 15))
    tape()
    expect(mission.objective?.cue?.text).toBe('YESTERDAY · DEC 31, 2026')
  } finally {
    vi.useRealTimers()
  }
  expect(mission.objective?.timing).toBeUndefined()
  expect(mission.objective?.goal).toContain('One miss erased')
  input()
  tape()
  mission.step(2.7, 0)
  expect(mission.objective).toMatchObject({ progress: 0.25, timing: { cursor: 0 } })
  expect(mission.objective?.timing?.secondary).toBeUndefined()
  tape()
  expect(mission.objective?.progress).toBe(0.25)
  input()
  expect(mission.objective?.feedback).toContain('1 miss left')
  input()
  expect(mission.status).toBe('failed')
  expect(mission.camera(camera)).toBe(false)
  mission.leave()
  expect(obstacles.size).toBe(0)
  start()
  open()
  expect(mission.objective).toMatchObject({ progress: 0, timing: { secondary: 'TAPE' } })
})

it('can retry live and save the only tape for launch, even outside green', () => {
  const { mission, open, input, clearDialogue, finish, start } = station(TheKeynote)
  open(false)
  input(undefined, 0.01, 'Space')
  clearDialogue()
  input()
  for (const t of liveTargets.slice(0, 3)) {
    mission.step(t, 0)
    input()
  }
  expect(mission.objective).toMatchObject({ progress: 0.75, cue: { warning: true }, timing: { secondary: 'TAPE' } })
  input(undefined, 0.01, 'Space')
  expect(mission.objective?.goal).toContain('Cue covered')
  expect(mission.objective?.dialogue).toBeFalsy()
  mission.step(3, 0)
  finish()
  expect(mission.result).toBe('Flagship keynote shipped')
  mission.leave()
  start({ completed: [mission.job.id], discovered: [] })
  open()
  expect(mission.objective?.timing?.secondary).toBe('TAPE')
})

it('navigates the three-way Term Sheet War gauntlet and supports both independent and strategic exit paths', () => {
  const { mission, start, open, input, finish } = station(TermSheetWar)
  open()
  input(1)
  expect(mission.objective?.goal).toContain('2x participating')
  input(0)
  input(0)
  expect(mission.objective?.goal).toContain('14 days')
  input(1)
  input(0)
  expect(mission.objective?.goal).toContain('team retention grants')
  input(2)
  expect(mission.objective?.prompt).toBe('Sign final deal')
  input(0)
  finish()
  expect(mission.alternate).toBe(false)
  expect(mission.result).toBe('Independent path chosen')

  // Replay and choose the strategic exit branch
  start()
  open()
  input(0)
  input(1)
  input(2)
  input(1)
  finish()
  expect(mission.alternate).toBe(true)
  expect(mission.result).toBe('Strategic exit accepted')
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
