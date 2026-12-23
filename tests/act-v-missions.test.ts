import { Group, Mesh, Object3D, PerspectiveCamera, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import type { Progress } from '../src/career'
import { bearing, offset, type Point } from '../src/math'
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
  expect(mission.objective?.cue?.text).toBe('HOLD SHIFT TO SPRINT')
  expect(mission.objective?.goal).toBe('Run to whoever leaves next')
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
  expect(mission.objective?.cue?.text).toBe('HOLD SHIFT TO SPRINT')
})

it.each([
  ['keyboard', 'HOLD SHIFT TO SPRINT'], ['gamepad', 'HOLD RB TO SPRINT'], ['touch', 'PUSH STICK FULLY TO SPRINT'],
])('teaches the %s sprint until the player uses it', (device, text) => {
  const { mission, controls, clearDialogue } = station(AcquiHireRumor)
  Object.assign(controls, { [device]: true, sprint: false })
  expect(mission.objective?.cue).toBeUndefined()
  clearDialogue()
  mission.step(.1, 0)
  expect(mission.objective?.cue?.text).toBe(text)
  Object.assign(controls, { sprint: true })
  mission.step(.1, 0)
  expect(mission.objective?.cue).toBeUndefined()
  Object.assign(controls, { sprint: false })
  mission.step(.3, 0)
  expect(mission.objective?.cue).toBeUndefined()
  mission.step(.2, 0)
  expect(mission.objective?.cue?.text).toBe(text)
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

it.each([
  ['keyboard', 'HOLD O OR DRAG MOUSE', 'hold O or drag mouse'],
  ['gamepad', 'USE RIGHT STICK', 'use right stick'],
  ['touch', 'USE RIGHT THUMB', 'use right thumb'],
])('teaches the %s turn until the player has faced the next marker', (device, cue, advice) => {
  const { mission, runner, controls, clearDialogue } = station(AcquiHireRumor)
  Object.assign(controls, { [device]: true, sprint: true })
  const face = (actor: string, angle: number) => {
    Object.assign(runner, { yawView: bearing(runner.position, mission.site.getObjectByName(actor)!.position) - angle })
  }
  clearDialogue()
  mission.step(.1, 0)
  face('dev', 0)
  controls.lookX = .1
  mission.step(.1, 0)
  controls.lookX = 0
  expect(mission.objective?.cue).toBeUndefined()
  runner.position = { ...mission.objective!.destination! }
  mission.step(.1, 0)
  face('kim', 1.5)
  mission.step(.1, 0)
  expect(mission.objective?.cue?.text).toBe('TURN RIGHT TO KIM: ' + cue)
  face('kim', -1.5)
  mission.step(3, 0)
  expect(mission.objective?.cue?.text).toContain('TURN LEFT TO KIM: ')
  face('kim', 2.9)
  mission.step(.1, 0)
  expect(mission.objective?.cue?.text).toBe('TURN RIGHT TO KIM: ' + cue)
  face('kim', -2.9)
  mission.step(.1, 0)
  controls.lookX = .1
  mission.step(.1, 0)
  controls.lookX = 0
  expect(mission.objective?.cue?.text).toContain('TURN LEFT TO KIM: ')
  face('kim', .3)
  mission.step(.1, 0)
  expect(mission.objective?.cue?.text).toBe('CATCH KIM NEXT')
  mission.step(1.5, 0)
  expect(mission.objective?.cue).toBeUndefined()
  face('kim', 2.2)
  mission.step(.1, 0)
  expect(mission.objective?.cue).toBeUndefined()
  mission.step(mission.objective!.seconds!, 0)
  mission.step(2, 0)
  expect(mission.failure).toMatch(/^Kim left with Parallax. After Dev, turn (left|right) to face Kim: /)
  expect(mission.failure.replace('hold I', 'hold O')).toContain(advice)
})

it('points to whoever leaves next right after a save, not to the teammate just delayed', () => {
  const { mission, runner, clearDialogue } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  const at = (name: string) => mission.site.getObjectByName(name)!.position
  runner.position = { ...mission.objective!.destination! }
  const facing = bearing(runner.position, at('kim')) - Math.PI / 2
  Object.assign(runner, { yawView: facing - .8 })
  mission.step(.1, 0)
  expect(mission.objective?.goal).toBe('Dev stayed  ·  Toni +6s')
  expect(mission.objective?.cue?.text).toBe('TURN RIGHT TO KIM: HOLD O OR DRAG MOUSE')
  mission.step(mission.objective!.seconds!, 0)
  mission.step(2, 0)
  expect(mission.failure).toBe('Kim left with Parallax. After Dev, turn right to face Kim: hold O or drag mouse.')
})

it('says how to find Dev again after running away from him', () => {
  const { mission, runner, clearDialogue } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  Object.assign(runner, { yawView: bearing(runner.position, mission.objective!.destination!) + 2 })
  mission.step(12, 0)
  mission.step(2, 0)
  expect(mission.failure).toBe('Dev left with Parallax. Keep the Dev marker in front of you. To turn, hold I / O or drag mouse.')
})

it('names the turn and its key again for Toni once the player has already turned to Kim', () => {
  const { mission, runner, controls, clearDialogue } = station(AcquiHireRumor)
  const position = (name: string) => mission.site.getObjectByName(name)!.position
  clearDialogue()
  mission.step(.1, 0)
  runner.position = { ...position('dev') }
  mission.step(.1, 0)
  Object.assign(runner, { yawView: bearing(runner.position, position('kim')) - 1.5 })
  controls.lookX = .1
  mission.step(.1, 0)
  controls.lookX = 0
  Object.assign(runner, { yawView: bearing(runner.position, position('kim')) })
  mission.step(.1, 0)
  runner.position = { ...position('kim') }
  mission.step(.1, 0)
  for (const [angle, cue] of [[2.5, 'TURN RIGHT TO TONI: HOLD O'], [-2.5, 'TURN LEFT TO TONI: HOLD I']] as const) {
    Object.assign(runner, { yawView: bearing(runner.position, position('toni')) - angle })
    expect(mission.objective?.cue?.text).toBe(cue + ' OR DRAG MOUSE')
  }
})

function rescue() {
  const { mission, runner, controls, clearDialogue, start } = station(AcquiHireRumor)
  Object.assign(controls, { touch: true, sprint: true })
  const position = (name: string) => mission.site.getObjectByName(name)!.position
  const catchNext = () => {
    runner.position = { ...mission.objective!.destination! }
    mission.step(1 / 60, 0)
  }
  const begin = () => {
    clearDialogue()
    mission.step(1 / 60, 0)
    catchNext()
  }
  // Holds a view, in radians off the marker, and counts the frames each cue is drawn for.
  const look = (name: string, angle: number, seconds: number) => {
    const shown: Record<string, number> = {}
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      Object.assign(runner, { yawView: bearing(runner.position, position(name)) - angle })
      mission.step(1 / 60, 0)
      const text = mission.objective?.cue?.text ?? 'none'
      shown[text] = (shown[text] ?? 0) + 1
    }
    return shown
  }
  begin()
  return { mission, runner, controls, look, catchNext, start, begin }
}
const turnTo = (name: string) => `TURN RIGHT TO ${name}: USE RIGHT THUMB`

it.each([0, .5, 1.9, 2.1, 2.19, 2.3, 4])('gives time to read who to catch when the player turns %d seconds after a save', wait => {
  const { look } = rescue()
  if (wait) expect(look('kim', 1.5, wait)).toEqual({ [turnTo('KIM')]: Math.round(wait * 60) })
  const shown = look('kim', .5, 4)
  expect(Object.keys(shown)).toEqual(['CATCH KIM NEXT', 'none'])
  expect(shown['CATCH KIM NEXT'] / 60).toBeGreaterThan(1.4)
  expect(shown['CATCH KIM NEXT'] / 60).toBeLessThan(2.3)
})

it('shows the turn again whenever the player looks away before reading who to catch', () => {
  const { look } = rescue()
  look('kim', 1.5, 2.5)
  expect(look('kim', .5, .5)).toEqual({ 'CATCH KIM NEXT': 30 })
  expect(look('kim', 1.5, 1)).toEqual({ [turnTo('KIM')]: 60 })
  const shown = look('kim', .5, 2)
  expect(shown['CATCH KIM NEXT'] / 60).toBeCloseTo(1, 1)
  expect(shown.none).toBeGreaterThan(0)
  expect(look('kim', .5, 1)).toEqual({ none: 60 })
})

it.each([['kim', 0], ['toni', 1]] as const)('shows the turn again when the player runs past %s after turning', (name, caught) => {
  const { mission, runner, controls, look, catchNext, start, begin } = rescue()
  const turnTo = (name: string) => {
    controls.lookX = .1
    look(name, 1.5, .5)
    controls.lookX = 0
    look(name, 0, 2)
  }
  if (caught) {
    turnTo('kim')
    catchNext()
  }
  const cue = () => mission.objective?.cue?.text
  const target = mission.site.getObjectByName(name)!.position
  turnTo(name)
  expect(cue()).toBeUndefined()

  // Runs by 3 m to the side, just out of reach, without turning.
  const run = (ahead: number) => {
    runner.position = { x: target.x + 3, z: target.z - ahead }
    Object.assign(runner, { yawView: bearing({ x: 0, z: 1 }, { x: 0, z: 0 }) })
    mission.step(1 / 60, 0)
  }
  for (let ahead = -8; ahead < 2; ahead += .1) {
    run(ahead)
    expect(cue()).toBeUndefined()
  }
  for (let ahead = 4; ahead < 12; ahead += .1) {
    run(ahead)
    expect(cue()).toMatch(new RegExp(`^TURN (LEFT|RIGHT) TO ${name.toUpperCase()}: USE RIGHT THUMB$`))
  }
  expect(look(name, 0, .5)).toEqual({ none: 30 })
  expect(look(name, 2, .5)).toEqual({ none: 30 })

  run(4)
  run(12)
  expect(cue()).toMatch(/^TURN/)
  // Running back toward them still facing away keeps the cue up.
  run(4)
  expect(cue()).toMatch(/^TURN/)
  catchNext()
  expect(cue() ?? '').not.toContain(name.toUpperCase())
  mission.leave()
  start()
  begin()
  look('kim', 0, .5)
  expect(look('kim', 0, 3)).toEqual({ 'CATCH KIM NEXT': expect.any(Number), none: expect.any(Number) })
})

it('holds the turn cue steady straight behind the player and at the edge of view', () => {
  const { mission, look } = rescue()
  const cue = () => mission.objective?.cue?.text
  look('kim', 3, .1)
  const first = cue()
  for (const angle of [3.1, -3.1, 3.05, -3.05]) expect(look('kim', angle, .1)).toEqual({ [first!]: 6 })
  look('kim', -2, .1)
  expect(cue()).toBe('TURN LEFT TO KIM: USE RIGHT THUMB')
  for (const angle of [-.74, -.7, -.74, -.65]) expect(look('kim', angle, .1)).toEqual({ [cue()!]: 6 })
  for (const angle of [-.55, -.7, -.65]) expect(look('kim', angle, .1)).toEqual({ 'CATCH KIM NEXT': 6 })
  look('kim', -.8, 1 / 60)
  const shown = look('kim', -.5, .6)
  expect(shown['TURN LEFT TO KIM: USE RIGHT THUMB'] / 60).toBeCloseTo(.4, 1)
  expect(shown['CATCH KIM NEXT']).toBeGreaterThan(0)
})

it('keeps a turn cue that starts on the frame of a save up long enough to read', () => {
  const { mission, runner, look, catchNext } = rescue()
  look('kim', 0, 2)
  const at = (name: string) => mission.site.getObjectByName(name)!.position
  Object.assign(runner, { yawView: bearing(at('kim'), at('toni')) - .8 })
  catchNext()
  expect(mission.objective?.cue?.text).toBe(turnTo('TONI'))
  expect(look('toni', .5, .3)).toEqual({ [turnTo('TONI')]: 18 })
})

it('starts over for each new teammate and each retry', () => {
  const { mission, look, catchNext, start, begin } = rescue()
  look('kim', .5, 3)
  catchNext()
  expect(look('toni', 1.5, 3)).toEqual({ [turnTo('TONI')]: 180 })
  const shown = look('toni', .5, 2)
  expect(Object.keys(shown)).toEqual(['CATCH TONI NEXT', 'none'])
  expect(shown['CATCH TONI NEXT'] / 60).toBeGreaterThan(1.4)

  mission.leave()
  start()
  begin()
  expect(look('kim', 1.5, 3)).toEqual({ [turnTo('KIM')]: 180 })
  expect(look('kim', .5, 1)).toEqual({ 'CATCH KIM NEXT': 60 })
})

it('keeps the next name clear of saved teammates', () => {
  const { mission, runner, clearDialogue } = station(AcquiHireRumor)
  const tags = () => {
    const found: { visible: boolean, renderOrder: number }[] = []
    mission.site.traverse(o => { if ('isSprite' in o) found.push(o) })
    return found
  }
  clearDialogue()
  mission.step(.1, 0)
  runner.position = { ...mission.objective!.destination! }
  mission.step(.1, 0)
  mission.step(.1, 0)
  expect(tags().map(t => t.renderOrder)).toEqual([0, 1, 2])
  expect(tags().every(t => t.visible)).toBe(true)
  mission.step(2.2, 0)
  expect(tags().map(t => t.visible)).toEqual([false, true, true])
  runner.position = { ...mission.objective!.destination! }
  mission.step(.1, 0)
  mission.step(.1, 0)
  expect(tags().map(t => t.visible)).toEqual([false, true, true])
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
  expect(sound.say).toHaveBeenLastCalledWith(expect.objectContaining({ text: expect.stringContaining('two offers') }))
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

it.each([320 / 720, 360 / 800, 390 / 844, 9 / 16])('fits every corner of the nearer board on a narrow screen at aspect %f', aspect => {
  const { mission, runner, pick, bid } = negotiation(7.92)
  const { bidders } = mission as unknown as { bidders: { board: { root: Object3D } }[] }
  pick('team')
  bid()
  for (const sign of [-1, 1]) for (const side of [5, 5.8, 6.6]) {
    runner.position = offset(offset({ x: 256.2, z: -4807.5 }, -1.44, -2.3), -1.44, -.6, sign * side)
    for (let t = 0; t < 1; t += .1) mission.step(.1, 0)
    const camera = new PerspectiveCamera(50, aspect)
    mission.camera(camera)
    camera.updateMatrixWorld()
    const { root } = bidders[sign < 0 ? 0 : 1].board
    root.updateWorldMatrix(true, true)
    let edge = 0, top = -1
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return
      const { position } = mesh.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        const corner = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera)
        edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y))
        top = Math.max(top, corner.y)
      }
    })
    expect(edge, 'side ' + sign * side).toBeLessThan(.97)
    // The mission card reaches this far down a 320 x 720 screen.
    expect(top, 'top at side ' + sign * side).toBeLessThan(.44)
    expect(mission.objective?.cue).toBeUndefined()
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
  expect(mission.objective?.goal).toBe('Pick one thing to add. It goes in both deals.')
  play('founder', 1)
  mission.leave()
  start({ completed: [mission.job.id], discovered: [], outcome: 'acquired', terms: 'founder' })
  expect(mission.venture).toEqual({})
  expect(mission.alternate).toBe(false)
  play('team', -1)
  expect(mission.venture.terms).toBe('team')
  expect(mission.alternate).toBe(false)
})
