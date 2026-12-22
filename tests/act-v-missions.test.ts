import { Group, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import type { Progress } from '../src/career'
import { offset, type Point } from '../src/math'
import { AcquiHireRumor } from '../src/acqui-hire-rumor'
import { TermSheetWar } from '../src/term-sheet-war'
import { shots } from '../src/keynote-shot'
import { TheKeynote } from '../src/the-keynote'
import { keynotePilot } from './keynote-pilot'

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

vi.mock('../src/courier', () => ({
  Courier: class {
    root = new Group()
    bag = new Group()
    signal() {}
    animate() {}
  },
}))

beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ({
      fillRect() {}, fillText() {}, drawImage() {}, save() {}, restore() {}, translate() {}, scale() {},
    }) }),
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
  const controls = {
    steering: 0, lookX: 0, choice: undefined as number | undefined, pressed: vi.fn(() => false),
    touch: false, gamepad: false, label: Controls.prototype.label, swipe: undefined as Controls['swipe'],
  }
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
  return { mission, runner, sound, controls, start, open, input, finish, obstacles, clearDialogue }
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
    prompt: 'Retry chase', goal: 'Dev left with Parallax. Sprint toward the shortest timer.',
  })
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective).toMatchObject({ seconds: 12, progress: 0 })
  expect(mission.attempt.errors).toBe(1)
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

function keynote() {
  const station23 = station(TheKeynote)
  const { mission, controls, runner, input } = station23
  const held = { side: 0, hold: false }
  Object.assign(controls, { down: () => held.hold, actionLabel: 'E' })
  Object.assign(runner, { yawView: 0 })
  runner.move.mockImplementation((dt: number, _controls: unknown, view?: { fixedYaw: number, constrain?: (x: number, z: number) => Point }) => {
    const heading = view?.fixedYaw ?? (runner as unknown as { yawView: number }).yawView
    const to = offset(runner.position, heading, 0, held.side * dt * 4.6)
    runner.position = view?.constrain?.(to.x, to.z) ?? to
  })
  const tape = () => input(undefined, .01, 'Space')
  const cue = () => mission.objective?.cue?.text ?? ''
  const shot = () => Number(mission.objective?.goal[5])
  const step = (side: number, hold: boolean, dt = 1 / 30) => {
    const press = hold && !held.hold
    Object.assign(held, { side, hold })
    controls.steering = side
    if (press) input(undefined, dt)
    else mission.step(dt, 0)
    controls.steering = 0
  }
  const kinds = ['pan', 'block', 'walk', 'cut'] as const
  function track(number: number, fps = 30) {
    expect(shot()).toBe(number)
    const pilot = keynotePilot(kinds[number - 1])
    for (let i = 0; i < fps * 40 && shot() === number; i++) {
      const { side, hold } = pilot(cue(), 1 / fps)
      step(side, hold, 1 / fps)
    }
    held.hold = false
    expect(shot()).not.toBe(number)
    expect(mission.status).toBe('running')
  }
  // Start the take, then stop directing.
  function loseShot() {
    const number = shot(), pilot = keynotePilot(kinds[number - 1])
    const misses = mission.attempt.errors
    let rolling = false
    for (let i = 0; i < 1500 && mission.attempt.errors === misses; i++) {
      rolling ||= mission.objective?.seconds !== undefined
      const { side, hold } = rolling ? { side: 0, hold: number === 4 } : pilot(cue(), 1 / 30)
      step(side, hold)
    }
    step(0, false, 0)
    expect(mission.attempt.errors).toBe(misses + 1)
  }
  return { ...station23, tape, loseShot, track, cue }
}

it.each([15, 30, 60])('clears four different physical shots from their cues at %i fps', fps => {
  const { mission, sound, runner, open, input, track, finish } = keynote()
  open()
  for (let i = 0; i < 4; i++) input(undefined, 2)
  expect(mission.objective).toMatchObject({ progress: 0, cue: { text: 'TURN LEFT' } })
  expect(mission.objective?.seconds).toBeUndefined()
  for (let i = 1; i <= 4; i++) {
    runner.move.mockClear()
    track(i, fps)
    expect(runner.move.mock.calls.length > 0).toBe(i === 2 || i === 3)
    if (i < 4) expect(mission.objective).toMatchObject({ monitor: true, tape: 'ready', progress: i / 4 })
  }
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ text: expect.stringContaining('Two offers') }))
  expect(mission.attempt.errors).toBe(0)
  finish()
  expect(mission.result).toBe('Flagship keynote shipped')
})

it('names the controls for the active input on every shot', () => {
  const { mission, controls, runner, open, track } = keynote()
  runner.position = mission.objective!.destination!
  expect(mission.objective?.prompt).toBe('Direct the broadcast')
  open()
  const goals = (device?: 'touch' | 'gamepad') => {
    controls.touch = device === 'touch'
    controls.gamepad = device === 'gamepad'
    const { goal } = mission.objective!
    controls.touch = controls.gamepad = false
    return goal
  }
  expect([goals(), goals('gamepad'), goals('touch')]).toEqual([
    'Shot 1/4  A/D or ←/→ turns the camera. Follow gold.',
    'Shot 1/4  Left stick turns the camera. Follow gold.',
    'Shot 1/4  Stick or drag turns the camera. Follow gold.',
  ])
  track(1)
  expect(goals()).toContain('WASD or arrows: run and block the copy')
  track(2)
  expect(goals()).toContain('A/D or ←/→ circles gold')
  track(3)
  expect(goals()).toContain('Hold E while gold is alone')
  expect(mission.objective?.useAct).toBe(true)
})

it('follows gold with a drag as well as the stick', () => {
  const { mission, controls, open, cue } = keynote()
  open()
  for (let i = 0; i < 600 && !mission.objective?.goal.includes('2/4'); i++) {
    controls.lookX = cue().endsWith('LEFT') ? -.04 : cue().endsWith('RIGHT') ? .04 : 0
    mission.step(1 / 30, 0)
  }
  expect(mission.objective?.goal).toContain('Shot 2/4')
})

it('retries only the blown shot, drops the feed at three misses, and resets on restart', () => {
  const { mission, start, open, track, loseShot, obstacles } = keynote()
  const camera = new PerspectiveCamera()
  expect(mission.camera(camera)).toBe(false)
  open()
  expect(mission.camera(camera)).toBe(true)
  track(1)
  loseShot()
  expect(mission.objective).toMatchObject({ feedback: 'Two robots on air · 2 misses left', progress: .25 })
  mission.step(30, 0)
  expect(mission.objective?.goal).toContain('Shot 2/4')
  loseShot()
  expect(mission.objective?.feedback).toContain('1 miss left')
  loseShot()
  expect(mission.status).toBe('failed')
  expect(mission.attempt.errors).toBe(3)
  expect(mission.objective?.prompt).toBe('Retry shot 2')
  expect(mission.camera(camera)).toBe(false)
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective).toMatchObject({ progress: .25, monitor: true, tape: 'ready', feedback: '' })
  expect(mission.objective?.goal).toContain('Shot 2/4')
  expect(mission.objective?.seconds).toBeUndefined()
  expect(mission.attempt.errors).toBe(3)
  for (let i = 2; i <= 4; i++) track(i)
  expect(mission.attempt.errors).toBe(3)
  mission.leave()
  expect(obstacles.size).toBe(0)
  start()
  open()
  expect(mission.objective).toMatchObject({ progress: 0, monitor: true, tape: 'ready' })
})

it.each([2, 3, 4])('retries shot %i with fresh misses but never refunds the tape', count => {
  const { mission, open, tape, track, loseShot } = keynote()
  open()
  tape()
  mission.step(3.2, 0)
  for (let i = 2; i < count; i++) track(i)
  for (let i = 0; i < 3; i++) loseShot()
  expect(mission.objective?.prompt).toBe('Retry shot ' + count)
  const { activeMs } = mission.attempt
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.attempt).toMatchObject({ activeMs, errors: 3 })
  expect(mission.objective).toMatchObject({ tape: 'spent', detail: 'Backup tape used.' })
  tape()
  expect(mission.objective?.goal).toContain('Shot ' + count + '/4')
  loseShot()
  expect(mission.objective?.feedback).toContain('2 misses left')
  for (let i = count; i <= 4; i++) track(i)
  expect(mission.attempt.errors).toBe(4)
})

it('explains the tape as a trade and covers just the latest miss', () => {
  const { mission, open, tape, input, loseShot, controls } = keynote()
  open()
  expect(mission.objective?.detail).toBe('One backup tape (Space): skips this shot, but scores it as the full 9s and airs yesterday’s date.')
  loseShot()
  loseShot()
  expect(mission.objective?.detail).toBe('One backup tape (Space): skips this shot and a miss, but scores it as the full 9s and airs yesterday’s date.')
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(2027, 0, 1, 0, 15))
    tape()
    expect(mission.objective?.cue?.text).toBe('YESTERDAY · DEC 31, 2026')
  } finally {
    vi.useRealTimers()
  }
  expect(mission.objective?.goal).toContain('One miss erased')
  const liveMs = mission.attempt.activeMs
  controls.steering = 1
  input()
  tape()
  expect(mission.objective?.tape).toBe('playing')
  mission.step(3.2, 0)
  controls.steering = 0
  expect(mission.attempt.activeMs).toBe(liveMs)
  expect(mission.objective).toMatchObject({ progress: .25, tape: 'spent', detail: 'Backup tape used. Misses 1/3.' })
  tape()
  expect(mission.objective?.progress).toBe(.25)
  loseShot()
  expect(mission.objective?.feedback).toContain('1 miss left')
  loseShot()
  expect(mission.status).toBe('failed')
})

it('can recover live, save the tape for dropoff and replay with a fresh tape', () => {
  const { mission, open, tape, clearDialogue, loseShot, track, finish, start } = keynote()
  open(false)
  tape()
  clearDialogue()
  mission.step(.1, 0)
  loseShot()
  for (const i of [1, 2, 3]) track(i)
  expect(mission.objective).toMatchObject({ progress: .75, tape: 'ready' })
  tape()
  expect(mission.objective?.goal).toContain('Shot covered')
  mission.step(3.2, 0)
  finish()
  mission.leave()
  start({ completed: [mission.job.id], discovered: [] })
  open()
  expect(mission.objective?.tape).toBe('ready')
})

it('loads its own dodge cue, so a cold start is not silent', () => {
  const { mission, sound } = keynote()
  const load = vi.fn()
  Object.assign(sound, { load, loadMissionDialogue: vi.fn() })
  mission.preload()
  expect(load.mock.calls.flat(2)).toContain('relay')
})

function dodgeCues({ mission, sound }: ReturnType<typeof keynote>) {
  const state = mission as unknown as { shot: { dodging: boolean } }
  const flips: number[] = [], cues: number[] = [], step = mission.step.bind(mission)
  let time = 0, was = false
  mission.step = (dt, look) => {
    const heard = sound.play.mock.calls.length
    step(dt, look)
    time += dt
    const { dodging } = state.shot
    if (dodging && !was) flips.push(time)
    was = dodging
    if (sound.play.mock.calls.slice(heard).some(([name]) => name === 'relay')) cues.push(time)
  }
  // The first flip of each standoff, however long it hovers.
  return { flips, cues, encounters: () => flips.filter((at, i) => !i || at - flips[i - 1] > .5) }
}

it.each([15, 30, 60])('cues the backing-off copy once per standoff at %i fps', fps => {
  const run = keynote()
  run.open()
  run.track(1)
  const { flips, cues, encounters } = dodgeCues(run)
  run.track(2, fps)
  expect(flips.length).toBeGreaterThan(10)
  expect(cues).toHaveLength(2)
  expect(cues).toEqual(encounters())
})

it('cues the copy again on a retake, after a retry and on a replay', () => {
  const run = keynote()
  const { mission, open, track, loseShot, start } = run
  open()
  track(1)
  const { cues, encounters } = dodgeCues(run)
  for (let heard = 0, i = 0; i < 3; i++) {
    loseShot()
    expect(cues.length).toBeGreaterThan(heard)
    heard = cues.length
  }
  expect(mission.retryCheckpoint()).toBe(true)
  const failed = cues.length
  track(2)
  expect(cues.length).toBeGreaterThan(failed)
  mission.leave()
  start()
  open()
  track(1)
  const replayed = cues.length
  track(2)
  expect(cues.length).toBeGreaterThan(replayed)
  expect(cues).toEqual(encounters())
})

it.each([1, 2, 3, 4])('scores a taped shot %i below filming it cleanly', count => {
  const shot = count - 1
  const attempt = (taped: boolean) => {
    const { mission, open, tape, track } = keynote()
    open()
    for (let i = 1; i < count; i++) track(i)
    const before = mission.attempt.activeMs
    if (taped) {
      tape()
      mission.step(3.2, 0)
    } else track(count)
    expect(mission.attempt.errors).toBe(0)
    return mission.attempt.activeMs - before
  }
  const filmed = attempt(false), taped = attempt(true)
  expect(taped).toBeGreaterThanOrEqual(shots[shot].limit * 1000)
  expect(filmed).toBeLessThan(taped)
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
