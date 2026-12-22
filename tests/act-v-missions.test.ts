import { Group, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Controls } from '../src/controls'
import type { Progress } from '../src/career'
import { bearing, type Point } from '../src/math'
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

it('says how to find Dev again after running away from him', () => {
  const { mission, runner, clearDialogue } = station(AcquiHireRumor)
  clearDialogue()
  mission.step(.1, 0)
  Object.assign(runner, { yawView: bearing(runner.position, mission.objective!.destination!) + 2 })
  mission.step(12, 0)
  mission.step(2, 0)
  expect(mission.failure).toBe('Dev left with Parallax. Keep the Dev marker in front of you. To turn, hold I / O or drag mouse.')
})

function shuttles() {
  const base = station(AcquiHireRumor)
  const { mission, runner, clearDialogue, input } = base
  const at = (name: string) => mission.site.getObjectByName(name)!.position
  const face = (name: string, angle = 0) => {
    Object.assign(runner, { yawView: bearing(runner.position, at(name)) - angle })
  }
  Object.assign(runner, { yawView: 0 })
  const reach = (name: string) => {
    runner.position = { x: at(name).x, z: at(name).z }
    mission.step(.1, 0)
  }
  const swing = () => { for (let i = 0; i < 9; i++) mission.step(.1, 0) }
  const pick = (name: string) => {
    const items = mission.objective!.choices!.items
    input(items.findIndex(item => item.startsWith(name)))
    swing()
  }
  const miss = () => {
    mission.step(mission.objective!.seconds!, 0)
    mission.step(2, 0)
    expect(mission.status).toBe('failed')
  }
  clearDialogue()
  mission.step(.1, 0)
  return { ...base, at, face, reach, swing, pick, miss }
}

it.each([['Toni', 'Kim'], ['Kim', 'Toni']])('can be won by running to %s and then %s', (first, last) => {
  const { mission, reach, swing, pick, finish, obstacles } = shuttles()
  reach('dev')
  expect(mission.objective?.choices?.items).toEqual(['Toni first  ·  safer', 'Kim first  ·  risky, scores more'])
  expect(mission.objective).toMatchObject({ prompt: 'Run to Toni first', progress: 1 / 3 })
  pick(first)
  expect(mission.objective?.goal).toBe(`Dev is holding ${last}  ·  +5s`)
  expect(mission.objective?.destination).toBe(mission.site.getObjectByName(first.toLowerCase())!.position)
  reach(first.toLowerCase())
  expect(mission.objective).toMatchObject({ progress: 2 / 3, cue: { text: 'NEXT: ' + last.toUpperCase() } })
  swing()
  reach(last.toLowerCase())
  finish()
  expect(mission.attempt.errors).toBe(0)
  expect(mission.result).toBe('Core team retained')
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('waits for Dev before anyone else can be caught', () => {
  const { mission, reach } = shuttles()
  for (const name of ['toni', 'kim']) {
    reach(name)
    expect(mission.objective).toMatchObject({ progress: 0 })
    expect(mission.objective?.choices).toBeUndefined()
  }
})

it('stops the clocks while the player chooses and while the camera turns', () => {
  const { mission, reach, input, swing } = shuttles()
  reach('dev')
  const { goal } = mission.objective!
  mission.step(30, 0)
  expect(mission.objective?.goal).toBe(goal)
  input(0)
  mission.step(.5, 0)
  expect(mission.objective?.seconds).toBeUndefined()
  swing()
  expect(mission.objective!.seconds!).toBeGreaterThan(13)
})

it('brings back the whole choice after losing the last teammate', () => {
  const { mission, runner, reach, swing, pick, miss, finish } = shuttles()
  reach('dev')
  const { goal, choices } = mission.objective!
  const spot = { x: runner.position.x, z: runner.position.z }
  for (const [first, last] of [['Kim', 'Toni'], ['Toni', 'Kim']]) {
    pick(first)
    reach(first.toLowerCase())
    swing()
    miss()
    expect(mission.failure).toContain(last + ' left with Parallax.')
    expect(mission.objective?.prompt).toBe('Choose again')
    expect(mission.retryCheckpoint()).toBe(true)
    expect(mission.objective).toMatchObject({ goal, choices, progress: 1 / 3 })
    expect(runner.position).toMatchObject(spot)
  }
  expect(mission.attempt.errors).toBe(2)
  pick('Kim')
  reach('kim')
  swing()
  reach('toni')
  finish()
})

it('names the person the player should be facing in the retry advice', () => {
  const { mission, runner, at, reach, face, pick, miss } = shuttles()
  reach('dev')
  pick('Kim')
  face('kim', 2)
  miss()
  expect(mission.failure).toBe('Toni left with Parallax. Keep the Kim marker in front of you. To turn, hold I / O or drag mouse.')
  mission.retryCheckpoint()
  pick('Kim')
  reach('kim')
  for (let i = 0; i < 9; i++) mission.step(.1, 0)
  runner.position = { x: (at('kim').x + at('toni').x) / 2, z: at('toni').z }
  face('toni')
  miss()
  expect(mission.failure).toBe('Toni left with Parallax. Sprint all the way, or take the safer route: Toni first.')
})

it.each([
  ['keyboard', 'HOLD O OR DRAG MOUSE'], ['gamepad', 'USE RIGHT STICK'], ['touch', 'USE RIGHT THUMB'],
])('teaches the %s turn if the player loses sight of the next person', (device, cue) => {
  const { mission, controls, reach, face, pick } = shuttles()
  Object.assign(controls, { [device]: true, sprint: true })
  reach('dev')
  pick('Toni')
  mission.step(3, 0)
  face('toni', 2.9)
  expect(mission.objective?.cue?.text).toBe('TURN RIGHT TO TONI: ' + cue)
  face('toni', -2.9)
  expect(mission.objective?.cue?.text).toContain('TURN LEFT TO TONI: ')
  face('toni')
  expect(mission.objective?.cue).toBeUndefined()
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
  expect(mission.objective?.prompt).toBe('Retry shot 2')
  expect(mission.camera(camera)).toBe(false)
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective).toMatchObject({ progress: .25, monitor: true })
  expect(mission.objective?.cue?.text).toContain('SHOT 2/4')
  expect(mission.attempt.errors).toBe(3)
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
