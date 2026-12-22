import { Group, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import type { Progress } from '../src/career'
import { offset, type Point } from '../src/math'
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

vi.mock('../src/budget-windows', () => ({ HandProp: class { carry() {} remove() {} } }))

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

function keynote() {
  const station23 = station(TheKeynote)
  const { mission, controls, input } = station23
  const tape = () => input(undefined, .01, 'Space')
  const cue = () => mission.objective?.cue?.text ?? ''
  const pan = (amount: number, dt = .05) => {
    controls.steering = amount
    mission.step(dt, 0)
    controls.steering = 0
  }
  function loseShot() {
    const direction = cue().endsWith('LEFT') ? -1 : 1
    for (let i = 0; i < 15; i++) pan(direction)
    expect(cue()).toContain('ON TARGET')
    for (let i = 0; i < 90; i++) pan(0)
  }
  function track(number: number, fps = 30, drag = false) {
    const label = 'SHOT ' + number + '/4'
    expect(cue()).toContain(label)
    for (let i = 0; i < fps * 6 && cue().startsWith(label); i++) {
      const direction = cue().endsWith('LEFT') ? -1 : cue().endsWith('RIGHT') ? 1 : 0
      if (drag) controls.lookX = direction * 1.45 / fps
      pan(drag ? 0 : direction, 1 / fps)
      controls.lookX = 0
    }
    expect(cue()).not.toContain(label)
    expect(mission.status).toBe('running')
  }
  return { ...station23, tape, loseShot, track }
}

it.each([15, 30, 60])('requires four moving shots, not four taps, at %i fps', fps => {
  const { mission, sound, open, input, track, finish } = keynote()
  open()
  for (let i = 0; i < 4; i++) input(undefined, 2)
  expect(mission.objective?.timing).toBeUndefined()
  expect(mission.objective?.cue?.text).toContain('PAN LEFT')
  expect(mission.objective?.cue?.compact).toBe('LEFT')
  expect(mission.objective?.progress).toBe(0)
  for (let i = 1; i <= 4; i++) {
    track(i, fps, i % 2 === 0)
    if (i < 4) expect(mission.objective).toMatchObject({ monitor: true, tape: 'ready', progress: i / 4 })
  }
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ text: expect.stringContaining('Two offers') }))
  finish()
  expect(mission.result).toBe('Flagship keynote shipped')
})

it('labels the camera on approach and follows the active input while live', () => {
  const { mission, controls, runner, open } = keynote()
  runner.position = mission.objective!.destination!
  expect(mission.objective?.prompt).toBe('Operate live camera')
  open()
  controls.steering = -1
  mission.step(.75, 0)
  expect(mission.objective?.goal).toBe('A/D, ←/→ or drag. Gold only, 3s.')
  controls.gamepad = true
  expect(mission.objective?.goal).toBe('Left stick. Gold only, 3s.')
  expect(mission.objective?.detail).toMatch(/^X · TAPE ×1/)
  controls.gamepad = false
  controls.touch = true
  expect(mission.objective?.goal).toBe('Drag on WIDE. Gold only, 3s.')
  expect(mission.objective?.detail).toMatch(/^TAPE ×1/)
})

it('lets a finger follow gold down WIDE and waits for fresh input on the next take or retry', () => {
  const { mission, controls, open } = keynote()
  controls.touch = true
  open()
  controls.swipe = { id: 1, startX: .5, x: .5, startY: .5, y: .5 }
  for (let i = 0; i <= 100 && controls.swipe; i++) {
    controls.swipe.x = (136 + 115 * i / 30) / 768
    mission.step(1 / 30, 0)
  }
  expect(controls.swipe).toBeUndefined()
  expect(mission.objective?.progress).toBe(.25)
  controls.swipe = { id: 2, startX: .82, x: .82, startY: .5, y: .5 }
  mission.step(.05, 0)
  mission.step(4.5, 0)
  expect(controls.swipe).toBeUndefined()
  expect(mission.objective?.feedback).toContain('2 misses left')
})

it('retries only the blown shot, drops the feed at three misses, and resets on restart', () => {
  const { mission, start, open, track, loseShot, obstacles } = keynote()
  const camera = new PerspectiveCamera()
  expect(mission.camera(camera)).toBe(false)
  open()
  expect(mission.camera(camera)).toBe(true)
  track(1)
  loseShot()
  expect(mission.objective).toMatchObject({ feedback: 'Gold cut off · 2 misses left', progress: .25 })
  mission.step(30, 0)
  expect(mission.objective?.cue?.text).toContain('SHOT 2/4')
  loseShot()
  expect(mission.objective?.feedback).toContain('1 miss left')
  loseShot()
  expect(mission.status).toBe('failed')
  expect(mission.attempt.errors).toBe(3)
  expect(mission.objective?.prompt).toBe('Retry mission')
  expect(mission.camera(camera)).toBe(false)
  mission.leave()
  expect(obstacles.size).toBe(0)
  start()
  open()
  expect(mission.objective).toMatchObject({ progress: 0, monitor: true, tape: 'ready' })
})

it.each([
  ['keyboard', 'A/D, ←/→ or drag to frame gold.', 'Space · TAPE ×1'],
  ['gamepad', 'Left stick to frame gold.', 'X · TAPE ×1'],
  ['touch', 'drag WIDE box to gold.', 'TAPE ×1'],
])('shows how to start, retry and spend the only tape on %s', (device, move, key) => {
  const { mission, controls, open, loseShot, tape } = keynote()
  controls.touch = device === 'touch'
  controls.gamepad = device === 'gamepad'
  open()
  expect(mission.objective?.goal).toBe('Start: ' + move)
  expect(mission.objective?.detail).toBe(key + ': skip shot. Air both robots & old date.')
  loseShot()
  expect(mission.objective?.goal).toBe('Retry: ' + move)
  expect(mission.objective?.detail).toBe(key + ': skip shot, erase 1 miss. Air both robots & old date.')
  tape()
  mission.step(3.2, 0)
  expect(mission.objective).toMatchObject({ goal: 'Start: ' + move, progress: .25, tape: 'spent', detail: 'Tape spent.' })
})

it('covers just the latest miss on this shot and ignores controls during the dated tape', () => {
  const { mission, open, tape, input, loseShot, controls } = keynote()
  open()
  loseShot()
  loseShot()
  expect(mission.objective?.detail).toContain('erase 1 miss')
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
  expect(mission.objective).toMatchObject({ progress: .25, monitor: true, tape: 'spent' })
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
  expect(mission.objective).toMatchObject({ progress: .75, monitor: true, tape: 'ready' })
  tape()
  expect(mission.objective?.goal).toContain('Shot covered')
  mission.step(3.2, 0)
  finish()
  mission.leave()
  start({ completed: [mission.job.id], discovered: [] })
  open()
  expect(mission.objective?.tape).toBe('ready')
})

const lawn = (p: Point) => {
  const { x, z, yaw = 0 } = { x: 256.2, z: -4807.5, yaw: -1.44 }
  const dx = p.x - x + Math.sin(yaw) * 2.3, dz = p.z - z - Math.cos(yaw) * 2.3
  return { side: dx * Math.cos(yaw) + dz * Math.sin(yaw), depth: dx * Math.sin(yaw) - dz * Math.cos(yaw), yaw }
}

function negotiation(pace: number) {
  const talks = station(TermSheetWar)
  const { mission, runner, input } = talks
  let heading = { side: 0, depth: 0 }
  runner.move.mockImplementation((dt: number, _: unknown, view: { constrain: (x: number, z: number) => Point }) => {
    const { yaw } = lawn(runner.position)
    const step = pace * dt / (Math.hypot(heading.side, heading.depth) || 1)
    const side = heading.side * step, depth = heading.depth * step
    runner.position = view.constrain(
      runner.position.x + Math.cos(yaw) * side + Math.sin(yaw) * depth,
      runner.position.z + Math.sin(yaw) * side - Math.cos(yaw) * depth,
    )
  })
  const go = (side: number, depth: number, until: () => boolean, limit = 20) => {
    heading = { side, depth }
    for (let t = 0; t < limit && !until(); t += 1 / 60) mission.step(1 / 60, 0)
    heading = { side: 0, depth: 0 }
    expect(until()).toBe(true)
  }
  const ready = () => !!mission.objective?.prompt
  const lawyers = ['otto', 'nik'].map(name => mission.site.getObjectByName(name)!.position)
  // Stop short of each lawyer, then cross on whichever side he has left open.
  const leg = (sign: number) => {
    const at = () => lawn(runner.position)
    const past = (side: number) => () => ready() || at().side * sign > side
    for (const side of [-3.6, 3.6]) {
      if (at().side * sign > side + 1.1 || /papers|Sign/.test(mission.objective!.goal)) continue
      const lawyer = () => lawn(lawyers[side * sign < 0 ? 0 : 1]).depth
      go(sign, 0, past(side - 1.5))
      if (ready()) break
      const open = lawyer() > -1 ? -3.3 : 1.4
      go(0, open - at().depth, () => Math.abs(at().depth - open) < .15)
      go(0, 0, () => Math.abs(lawyer() - open) > 3)
      go(sign, 0, past(side + 1.1))
    }
    go(sign, at().depth < 0 ? 1 : 0, ready)
    input()
  }
  const pick = (terms: 'founder' | 'team') => {
    go(terms === 'founder' ? -1 : 1, 1, ready)
    input()
  }
  // On the way back, step out of each red strip and carry on.
  const dodge = (sign: number) => {
    const strips = ['otto', 'nik'].map((_, i) => (mission as unknown as { lawyers: { windup: number, run: number }[] }).lawyers[i])
    let down = false
    for (let t = 0; t < 16 && !ready(); t += 1 / 60) {
      const live = strips.some(lawyer => lawyer.windup > 0 || lawyer.run > 0)
      const { side, depth } = lawn(runner.position)
      if (side * sign > 5) break
      if (!live) down = depth > -1
      heading = live ? { side: 0, depth: down ? -1 : 1 } : { side: sign, depth: 0 }
      mission.step(1 / 60, 0)
    }
    heading = { side: 0, depth: 0 }
    go(sign, lawn(runner.position).depth < 0 ? 1 : 0, ready)
    input()
  }
  const papers = () => {
    go(-Math.sign(lawn(runner.position).side), 0, ready)
    input()
  }
  const bid = () => { leg(-1); leg(1); dodge(-1) }
  return { ...talks, go, leg, pick, bid, papers, dodge, ready }
}

it.each([
  ['independent', 'founder', 'Independent Series B  ·  You $800,000  ·  Team $1,200,000 in 90 days'],
  ['independent', 'team', 'Independent Series B  ·  You $500,000  ·  Team $1,500,000 today'],
  ['acquired', 'founder', 'Apex acquisition  ·  You $3,000,000  ·  Team $7,000,000 in 90 days'],
  ['acquired', 'team', 'Apex acquisition  ·  You $2,000,000  ·  Team $8,000,000 today'],
] as const)('negotiates the %s deal on %s terms at a walk without a mistake', (outcome, terms, receipt) => {
  const { mission, pick, bid, papers, dodge, finish, obstacles } = negotiation(4.32)
  pick(terms)
  bid()
  expect(mission.objective?.goal).toBe('Compare both deals, then meet Mei.')
  expect(mission.venture).toEqual({})
  papers()
  expect(mission.objective?.seconds).toBeGreaterThan(0)
  dodge(outcome === 'acquired' ? 1 : -1)
  expect(mission.attempt.errors).toBe(0)
  finish()
  expect(mission.alternate).toBe(outcome === 'acquired')
  expect(mission.venture).toEqual({ terms })
  expect(mission.result).toBe(receipt)
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('costs one mistake and a second to hit a lawyer, then lets Miles past', () => {
  const { mission, runner, pick, go } = negotiation(7.92)
  pick('founder')
  go(-1, 0, () => lawn(runner.position).side < -3.5)
  go(0, 0, () => !!mission.attempt.errors)
  expect(mission.objective).toMatchObject({ goal: 'A lawyer stopped you.', detail: 'He has billed you. Now run right past him.' })
  go(-1, 0, () => mission.objective?.prompt === 'Show Series B your terms')
  expect(mission.attempt.errors).toBe(1)
})

it('gives Miles a break while Mei brings the papers, then sends both lawyers at once', () => {
  const { mission, runner, pick, bid, papers, go } = negotiation(7.92)
  pick('team')
  bid()
  const { errors } = mission.attempt
  const { side } = lawn(runner.position)
  for (let t = 0; t < 6; t += .1) mission.step(.1, 0)
  expect(mission.attempt.errors).toBe(errors)
  papers()
  expect(lawn(runner.position).side * side).toBeGreaterThan(0)
  mission.step(.3, 0)
  expect(mission.objective?.detail).toContain('Both lawyers charge at once.')
  go(0, 0, () => mission.attempt.errors > errors)
  expect(mission.objective?.goal).toBe('A lawyer stopped you.')
  go(0, 0, () => mission.objective?.goal === 'Both bidders walked out.')
  expect(mission.attempt.errors).toBe(errors + 2)
})

it.each([['isaac', -1], ['kyle', 1]] as const)('makes %s run from Miles until he is caught', (name, sign) => {
  const { mission, pick, bid, papers, dodge } = negotiation(7.92)
  const at = () => lawn(mission.site.getObjectByName(name)!.position).side * sign
  pick('team')
  bid()
  papers()
  const from = at()
  const seen: number[] = []
  const step = mission.step.bind(mission)
  mission.step = (dt, time) => {
    step(dt, time)
    seen.push(at())
  }
  dodge(sign)
  expect(Math.max(...seen)).toBeGreaterThan(from + 1)
  expect(mission.attempt.errors).toBe(0)
  expect(mission.objective?.dialogue).toBe(true)
})

it.each([4 / 3, 16 / 9, 844 / 390, 9 / 16])('fits the boards in frame while Miles compares the deals at aspect %f', aspect => {
  for (const first of [-1, 1]) {
    const { mission, runner, pick, leg, dodge } = negotiation(7.92)
    pick('team')
    leg(first)
    leg(-first)
    dodge(first)
    expect(mission.objective?.goal).toBe('Compare both deals, then meet Mei.')
    for (let t = 0; t < 1; t += .1) mission.step(.1, 0)
    const camera = new PerspectiveCamera(50, aspect)
    mission.camera(camera)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const miles = lawn(runner.position).side
    const middle = offset({ x: 256.2, z: -4807.5 }, -1.44, -2.3)
    for (const sign of aspect < 1 ? [Math.sign(miles)] : [-1, 1]) for (const edge of [-1.83, 1.83]) for (const y of [1.28, 3.63]) {
      const p = offset(middle, -1.44, 2.9, sign * 7.4 + edge)
      const view = new Vector3(p.x, y, p.z).project(camera)
      expect(Math.abs(view.x)).toBeLessThan(1)
      expect(Math.abs(view.y)).toBeLessThan(1)
    }
    const { x, z } = runner.position
    expect(Math.abs(new Vector3(x, 1, z).project(camera).x)).toBeLessThan(1)
  }
})

it.each([0, .5, -1.1])('keeps the lawyers apart after they both charge at %f', side => {
  const { mission, runner, pick, bid, papers, go } = negotiation(7.92)
  const { lawyers } = mission as unknown as { lawyers: { windup: number, run: number, actor: { position: Point } }[] }
  pick('team')
  bid()
  papers()
  go(Math.sign(side - lawn(runner.position).side), 0, () => Math.abs(lawn(runner.position).side - side) < .15)
  for (let t = 0; t < 1; t += 1 / 60) mission.step(1 / 60, 0)
  go(0, -1, () => lawn(runner.position).depth < -3)
  go(0, 0, () => lawyers.every(lawyer => lawyer.windup <= 0 && lawyer.run <= 0))
  const [a, b] = lawyers.map(lawyer => lawyer.actor.position)
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(.9)
})

it('says what to do after a lawyer has stopped Miles on the way back', () => {
  const { mission, runner, pick, leg, go } = negotiation(7.92)
  pick('team')
  leg(-1)
  leg(1)
  const { errors } = mission.attempt
  expect(mission.objective?.detail).toContain('The lawyers charge now.')
  go(0, 0, () => mission.attempt.errors > errors)
  go(0, 0, () => mission.objective?.goal !== 'A lawyer stopped you.')
  expect(mission.objective?.detail).toBe('He has billed you. Now run right past him.')
  go(-1, -1, () => lawn(runner.position).side < -5)
  expect(mission.objective?.detail).toBe('You are past the lawyers. Get to Series B.')
})

it('sends the lawyers charging down a straight line on the way back', () => {
  const { mission, runner, pick, leg, go, dodge } = negotiation(7.92)
  pick('team')
  leg(-1)
  leg(1)
  const { errors } = mission.attempt
  go(0, 0, () => mission.attempt.errors > errors)
  expect(mission.objective?.goal).toBe('A lawyer stopped you.')
  dodge(-1)
  expect(mission.attempt.errors).toBe(errors + 1)
  expect(lawn(runner.position).side).toBeLessThan(0)
})

it.each([4 / 3, 16 / 9, 9 / 16])('keeps Miles in frame along the whole chase at aspect %f', aspect => {
  const { mission, runner, pick, bid, papers, go } = negotiation(7.92)
  pick('team')
  bid()
  papers()
  const camera = new PerspectiveCamera(50, aspect)
  for (const sign of [-1, 1]) {
    go(0, -1, () => lawn(runner.position).depth < -3)
    go(sign, 0, () => lawn(runner.position).side * sign > 10)
    mission.camera(camera)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const { x, z } = runner.position
    expect(Math.abs(new Vector3(x, 3, z).project(camera).x)).toBeLessThan(.95)
  }
})

it('lets the bidders leave if Miles does not chase either one', () => {
  const { mission, pick, bid, papers, dodge, input, finish } = negotiation(7.92)
  pick('team')
  bid()
  papers()
  for (let t = 0; t < 11.2; t += .1) mission.step(.1, 0)
  expect(mission.objective).toMatchObject({ goal: 'Both bidders walked out.', prompt: 'Call them back' })
  input()
  dodge(1)
  finish()
  expect(mission.alternate).toBe(true)
  expect(mission.venture.terms).toBe('team')
})

it('keeps earlier bids when a bidder walks out', () => {
  const { mission, pick, leg, input } = negotiation(7.92)
  pick('team')
  leg(-1)
  expect(mission.objective).toMatchObject({ goal: 'Run the Series B bid to Apex.', progress: .25 })
  mission.step(21, 0)
  mission.step(.1, 0)
  expect(mission.objective).toMatchObject({ goal: 'Apex walked out.', prompt: 'Call them back' })
  expect(mission.attempt.errors).toBe(1)
  input()
  expect(mission.objective).toMatchObject({ goal: 'Run the Series B bid to Apex.', progress: .25 })
  expect(mission.status).toBe('running')
})

it('starts a replay with no extension, bids or signature', () => {
  const { mission, start, pick, bid, leg, papers, dodge, finish } = negotiation(7.92)
  const play = (terms: 'founder' | 'team', sign: number) => {
    pick(terms)
    bid()
    papers()
    dodge(sign)
    finish()
  }
  pick('team')
  leg(-1)
  mission.leave()
  start()
  expect(mission.objective?.goal).toBe('Pick one extension. It goes in both deals.')
  play('founder', 1)
  mission.leave()
  start({ completed: [mission.job.id], discovered: [], outcome: 'acquired', terms: 'founder' })
  expect(mission.venture).toEqual({})
  expect(mission.alternate).toBe(false)
  play('team', -1)
  expect(mission.venture.terms).toBe('team')
  expect(mission.alternate).toBe(false)
})
