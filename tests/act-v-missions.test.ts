import { Group, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import type { Progress } from '../src/career'
import type { Point } from '../src/math'
import { AcquiHireRumor } from '../src/acqui-hire-rumor'
import { TermSheetWar } from '../src/term-sheet-war'
import { TheKeynote } from '../src/the-keynote'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    constructor(_assets: unknown, readonly name: string) { this.root.name = name }
    get position() { return this.root.position }
    place(_city: unknown, p: Point) { this.position.set(p.x, 2, p.z) }
    pose() {}
    animate() {}
    locomotion() {}
  },
  Vehicle: class {
    root = new Group()
    constructor() { this.root.name = 'van' }
    get x() { return this.root.position.x }
    get z() { return this.root.position.z }
    place(_city: unknown, p: Point) { this.root.position.set(p.x, 2, p.z) }
    brake() {}
    roll() {}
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
  const road = { length: 200, sample: (s: number) => ({ x: -s, z: 0 }) }
  const crew = {
    sound, runner, controls, scene: new Group(), collision: { objects: obstacles },
    city: { ground: () => 2, streets: new Map([['1061000', road]]) },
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
  return { mission, runner, sound, start, open, input, finish, obstacles, clearDialogue }
}

it('starts the shuttle clocks after the briefing and only lets a failed player skip it', () => {
  const { mission, sound, start, input, clearDialogue, obstacles } = station(AcquiHireRumor, {
    completed: [], discovered: [], failed: ['publicbeta'],
  })
  expect(mission.objective?.prompt).toBeUndefined()
  input(undefined, 15)
  expect(sound.speaking).toBe(true)
  expect(mission.objective?.seconds).toBeUndefined()
  clearDialogue()
  mission.step(.1, 0)
  expect(mission.objective).toMatchObject({ seconds: 12, progress: 0 })
  const dev = mission.objective!.destination!
  const startZ = dev.z
  input(undefined, 4)
  expect(dev.z).toBeGreaterThan(startZ)
  expect(mission.objective?.progress).toBe(0)
  expect(mission.objective?.choices).toBeUndefined()
  mission.step(8, 0)
  expect(mission.site.getObjectByName('dev')!.visible).toBe(false)
  const van = mission.site.getObjectByName('van')!
  const parked = van.position.clone()
  mission.step(2, 0)
  expect(parked.distanceTo(van.position)).toBeGreaterThan(5)
  expect(mission.status).toBe('failed')
  expect(mission.objective).toMatchObject({
    prompt: 'Retry mission', goal: 'Dev left with Parallax. Sprint toward the shortest timer.',
  })
  mission.leave()
  expect(obstacles.size).toBe(0)

  start({ completed: [], discovered: [], failed: [mission.job.id] })
  expect(mission.objective).toMatchObject({ dialogue: true, prompt: 'Skip intro' })
  input()
  expect(sound.speaking).toBe(false)
  expect(mission.objective).toMatchObject({ seconds: 12, progress: 0 })
  expect(dev.z).toBe(startZ)
  expect(mission.site.getObjectByName('dev')!.visible).toBe(true)
  expect(obstacles.size).toBe(3)
})

it('lets the player cut across the park and stall a more urgent shuttle by intercepting Toni first', () => {
  const { mission, runner, clearDialogue, finish, obstacles } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  const dev = mission.objective!.destination!
  const toni = mission.site.getObjectByName('toni')!.position
  const intercept = (point: Point) => {
    runner.position = { x: point.x, z: point.z }
    mission.step(.1, 0)
  }
  intercept(toni)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  expect(mission.objective?.goal).toBe('Toni stayed  ·  Dev +6s')
  expect(mission.objective?.cue?.text).toBe('CATCH KIM NEXT')
  expect(mission.objective?.detail).toContain('Kim leaves next')
  expect(mission.objective?.destination).toBe(mission.site.getObjectByName('kim')!.position)
  const waiting = dev.z
  mission.step(5, 0)
  expect(dev.z).toBeCloseTo(waiting)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  mission.step(7, 0)
  expect(dev.z).toBeGreaterThan(waiting)
  expect(mission.status).toBe('running')
  intercept(mission.objective!.destination!)
  expect(mission.objective?.goal).toBe('Kim stayed  ·  Dev +6s')
  expect(mission.objective?.cue?.text).toBe('CATCH DEV NEXT')
  expect(mission.objective?.detail).toContain('Dev leaves next')
  expect(mission.objective?.seconds).toBeCloseTo(11.8)
  expect(mission.objective?.progress).toBeCloseTo(2 / 3)
  intercept(dev)
  finish()
  expect(mission.result).toBe('Core team retained')
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('does not count a late intercept or carry any saved teammates into a retry', () => {
  const { mission, runner, clearDialogue, start } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  runner.position = { ...mission.objective!.destination! }
  mission.step(.1, 0)
  expect(mission.objective?.goal).toBe('Dev stayed  ·  Toni +6s')
  expect(mission.objective?.cue?.text).toBe('CATCH KIM NEXT')
  expect(mission.objective?.detail).toContain('Kim leaves next')
  expect(mission.objective?.destination).toBe(mission.site.getObjectByName('kim')!.position)
  expect(mission.objective?.seconds).toBeCloseTo(16.9)
  mission.step(16.8, 0)
  expect(mission.objective?.cue).toBeUndefined()
  expect(mission.objective?.goal).toContain('in any order')
  expect(mission.objective?.detail).toContain('Kim leaves next')
  runner.position = { ...mission.objective!.destination! }
  mission.step(.1, 0)
  mission.step(2, 0)
  expect(mission.failure).toBe('Kim left with Parallax. After Dev, try Kim before Toni.')
  mission.leave()
  start()
  clearDialogue()
  mission.step(.1, 0)
  expect(mission.objective).toMatchObject({ seconds: 12, progress: 0 })
  expect(mission.objective?.detail).toContain('Dev leaves next')
  expect(mission.objective?.cue).toBeUndefined()
})

it.each([
  { saved: 1, failure: 'Toni left with Parallax. After Kim, try Toni before Dev.' },
  { saved: 2, failure: 'Dev left with Parallax. Sprint to the last marker.' },
])('adapts retry advice after starting with Kim and saving $saved', ({ saved, failure }) => {
  const { mission, runner, clearDialogue } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  runner.position = { ...mission.site.getObjectByName('kim')!.position }
  mission.step(.1, 0)
  expect(mission.objective?.goal).toBe('Kim stayed  ·  Dev +6s')
  expect(mission.objective?.cue?.text).toBe('CATCH TONI NEXT')
  expect(mission.objective?.seconds).toBeCloseTo(13.9)
  if (saved === 2) {
    runner.position = { ...mission.objective!.destination! }
    mission.step(.1, 0)
    expect(mission.objective?.cue?.text).toBe('CATCH DEV NEXT')
    expect(mission.objective?.seconds).toBeCloseTo(23.8)
  }
  mission.step(mission.objective!.seconds!, 0)
  mission.step(2, 0)
  expect(mission.failure).toBe(failure)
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

function dealStation() {
  const station24 = station(TermSheetWar)
  const trace = (keys: string) => {
    for (const key of keys) station24.input(undefined, .04, 'Key' + key)
  }
  const settle = () => {
    expect(station24.mission.objective?.wires?.active).toBeUndefined()
    station24.mission.step(1.3, 0)
    station24.finish()
  }
  return { ...station24, trace, settle }
}

it.each([
  [0, 0, 'founder', 'DSDDWDD', 'WDDSDWDDS', 'Independent Series B  ·  You $800,000  ·  Team $1,200,000 in 90 days'],
  [1, 0, 'team', 'WDDDDDS', 'DSDDWDD', 'Independent Series B  ·  You $500,000  ·  Team $1,500,000 today'],
  [0, 1, 'founder', 'DDWDSDDW', 'SSDDWDDSD', 'Apex acquisition  ·  You $3,000,000  ·  Team $7,000,000 in 90 days'],
  [1, 1, 'team', 'SSDDWDDDS', 'DDWDSDDW', 'Apex acquisition  ·  You $2,000,000  ·  Team $8,000,000 today'],
] as const)('routes both wires after extension %i and ending %i', (extension, ending, terms, first, second, receipt) => {
  const { mission, open, input, trace, settle } = dealStation()
  open()
  expect(mission.objective?.choices?.deal).toEqual({ terms: 'founder', locked: false })
  input(extension)
  expect(mission.objective?.choices).toMatchObject({ selected: 0, deal: { terms, locked: true } })
  expect(mission.objective?.prompt).toBe('Sign final deal')
  expect(mission.venture.terms).toBeUndefined()
  input(ending)
  const wires = mission.objective!.wires!
  expect(wires.active?.payee).toBe(extension ? 'Team' : 'You')
  const founder = wires.routes.find(route => route.payee === 'You')!
  const team = wires.routes.find(route => route.payee === 'Team')!
  expect([founder.bank, team.bank]).toEqual(ending ? ['Apex', 'Apex'] : ['Redwood', 'Harbor'])
  expect(founder.via >= 0).toBe(ending === 1)
  expect(team.via >= 0).toBe(terms === 'founder')
  mission.step(30, 0)
  input()
  expect(mission.status).toBe('running')
  expect(wires.active?.path).toHaveLength(1)
  trace(first)
  expect(wires.active?.payee).toBe(extension ? 'You' : 'Team')
  expect(mission.venture).toEqual({})
  expect(mission.result).toBe(mission.job.result)
  trace(second)
  expect(wires.routes[0].path.slice(1).some(cell => wires.routes[1].path.includes(cell))).toBe(false)
  settle()
  expect(mission.alternate).toBe(ending === 1)
  expect(mission.venture).toEqual({ terms })
  expect(mission.result).toBe(receipt)
})

it('rejects direct payroll on premium terms and lets Miles backtrack into escrow', () => {
  const { mission, open, input, trace, settle } = dealStation()
  open()
  input(0)
  input(0)
  trace('DSDDWDD')
  trace('WDDDDDS')
  expect(mission.objective?.feedback).toBe('Route through Escrow first')
  trace('S')
  expect(mission.attempt.errors).toBe(2)
  expect(mission.venture).toEqual({})
  trace('AAASDWDDS')
  settle()
})

it('prevents an Apex exit without handing over the keys, even on team terms', () => {
  const { mission, open, input, trace, settle } = dealStation()
  open()
  input(1)
  input(1)
  trace('SSDDWDDDS')
  trace('DDDDDW')
  expect(mission.objective?.feedback).toBe('Route through Keys first')
  expect(mission.venture).toEqual({})
  trace('AAAWDSDDW')
  settle()
})

it('blocks crossing an earlier wire and can reopen it without renegotiating', () => {
  const { mission, open, input, trace, settle } = dealStation()
  open()
  input(1)
  input(0)
  trace('WWDDDSDDS')
  expect(mission.objective?.wires?.active?.bank).toBe('Redwood')
  trace('DS')
  expect(mission.objective?.feedback).toMatch(/cannot cross/)
  trace('EE')
  expect(mission.objective?.wires?.active?.bank).toBe('Harbor')
  trace('EEEEEEE')
  trace('DDDDDS')
  trace('DSDDWDD')
  settle()
  expect(mission.venture.terms).toBe('team')
})

it('restores the extension on abort and replay without carrying over a signature', () => {
  const { mission, start, open, input, trace, settle } = dealStation()
  open()
  input(1)
  input(0)
  trace('WDDDDDS')
  mission.leave()
  start()
  open()
  expect(mission.objective?.wires).toBeUndefined()
  expect(mission.objective?.prompt).toBe('Spend extension')
  input(0)
  input(1)
  trace('DDWDSDDWSSDDWDDSD')
  settle()
  mission.leave()
  start({ completed: [mission.job.id], discovered: [], outcome: 'acquired', terms: 'founder' })
  open()
  expect(mission.objective?.choices?.deal?.locked).toBe(false)
  expect(mission.venture).toEqual({})
  input(1)
  input(0)
  trace('WDDDDDSDSDDWDD')
  settle()
  expect(mission.venture.terms).toBe('team')
  expect(mission.alternate).toBe(false)
})
