import { Group, Vector2, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Collision, touches } from '../src/collision'
import { Controls } from '../src/controls'
import { distance, offset } from '../src/math'
import { circuits, gate, rail } from '../src/pager-deck'
import { Runner } from '../src/runner'
import { RunwayWeather } from '../src/runway-weather'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'
import { backup, copies } from '../src/receipt-review'
import { mouthTracks, VoiceDirector } from '../src/voice'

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
  const controls = { choice: undefined as number | undefined, pressed: vi.fn(() => false), down: vi.fn(() => false), forward: 0, steering: 0, lookX: 0 }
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
  return { mission, start, open, input, finish, obstacles, clearDialogue, runner, crew, controls, sound }
}

it('waits for the hire to be signed and released before counting boost time', () => {
  const { mission, open, input, controls, sound, finish } = station(RunwayWeather)
  open()
  mission.step(60, 0)
  expect(mission.objective?.detail).toBe('At 36 waiting, crews walk.')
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
  expect(mission.objective?.detail).toBe('Boost early. At 36 waiting, crews walk.')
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
  for (let i = 0; i < 3; i++) {
    controls.down.mockReturnValue(false)
    mission.step(2, 0)
    if (i === 2) {
      expect(mission.objective?.prompt).toBe('Boost now')
      expect(mission.objective?.runway?.warning).toContain('Shift gap')
    }
    controls.down.mockReturnValue(true)
    mission.step(2, 0)
  }
  controls.down.mockReturnValue(false)
  mission.step(2, 0)
  finish()
  expect(mission.result).toBe('Flex cloud · 238 crews served · $570k left')
  expect(mission.venture).toEqual({})
  for (const [line] of sound.say.mock.calls) expect(mouthTracks[line.audio]).toBeTruthy()
})

function handoff() {
  const drill = station(SecondShift)
  const { runner, mission, input } = drill
  const { spawn } = mission
  const approach = (x: number, nearRail: boolean) => {
    runner.position = offset(spawn, spawn.yaw, nearRail ? -1 : 1, x - circuits[0].post)
  }
  const post = (i: number) => approach(circuits[i].post, false)
  const box = (i: number) => approach(circuits[i].box, true)
  const take = (i: number) => {
    post(i)
    expect(mission.objective?.prompt).toBe('Unplug ' + circuits[i].owner)
    input()
    box(i)
    expect(mission.objective?.prompt).toBe('Take ' + circuits[i].alert + ' lead')
    input()
  }
  const patch = (i: number) => { post(i); input() }
  return { ...drill, post, box, take, patch }
}

function walkDeck(fps = 30) {
  const { mission, crew, finish } = handoff()
  const target = new EventTarget()
  vi.stubGlobal('window', target)
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const controls = crew.controls = new Controls(target as HTMLCanvasElement)
  const city = Object.assign(crew.city, { blocks: new Map(), nearby: () => [], waterLevel: () => 0 })
  const collision = new Collision(city)
  collision.objects = crew.collision.objects
  const { spawn } = mission
  Object.assign(crew.runner, {
    move: Runner.prototype.move, locomotion: vi.fn(), city, collision, sound: crew.sound,
    position: new Vector3(spawn.x, 2, spawn.z), yaw: spawn.yaw, yawView: spawn.yaw,
    velocity: new Vector2(), lift: 0, ascending: 0, speed: 0,
  })
  mission.step(4.6, 0)
  function hold(seconds: number, ...keys: string[]) {
    for (const code of keys) target.dispatchEvent(Object.assign(new Event('keydown'), { code }))
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      mission.step(1 / fps, 0)
      controls.endFrame()
    }
    for (const code of keys) target.dispatchEvent(Object.assign(new Event('keyup'), { code }))
  }
  function use(prompt: string) {
    expect(mission.objective?.prompt).toBe(prompt)
    hold(1 / fps, 'KeyE')
  }
  return { mission, hold, use, finish, position: crew.runner.position }
}

it('can finish by following only the displayed movement and action cues, including after a mistake', () => {
  const { mission, hold, finish } = walkDeck()
  const arrows = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' }
  let missed = false
  for (let i = 0; i < 180 && !mission.objective?.dialogue; i++) {
    const { prompt, cue } = mission.objective!
    if (prompt) {
      hold(1 / 30, 'KeyE')
      if (!missed) {
        hold(1, 'ArrowDown')
        hold(1 / 30, 'KeyE')
        missed = true
      }
    } else {
      const keys = Object.entries(arrows).filter(([word]) => cue!.text.includes(word)).map(([, key]) => key)
      expect(keys, cue!.text).not.toHaveLength(0)
      hold(0.2, ...keys)
    }
  }
  finish()
})

it.each([
  ['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'],
  ['KeyW', 'KeyS', 'KeyD', 'KeyA'],
])('walks all three backup routes from spawn using %s and its matching direction keys', (up, down, right, left) => {
  const { hold, use, finish } = walkDeck()
  hold(1 / 3, up)
  for (const [i, { owner, alert }] of circuits.entries()) {
    use('Unplug ' + owner)
    hold(0.6, down)
    hold(i === 2 ? 1.67 : 0.83, i === 2 ? left : right)
    use('Take ' + alert + ' lead')
    hold(0.6, up)
    use('Patch ' + alert + ' to ' + circuits[(i + 1) % 3].owner)
  }
  finish()
})

it.each([15, 30, 60])('slides diagonally along both rows and reverses at the gates at %i fps', fps => {
  const { mission, hold, use, finish, position } = walkDeck(fps)
  hold(1, 'KeyW')
  use('Unplug Kim')
  expect(mission.objective?.goal).toBe('Take the Jobs lead · bottom center')
  expect(mission.objective?.cue?.text).toBe('DOWN + RIGHT / TAKE JOBS')
  hold(1.33, 'KeyS', 'KeyD')
  expect(mission.objective?.prompt).toBe('Take Jobs lead')
  const atJobs = position.clone()
  hold(0.83, 'KeyS', 'KeyA')
  expect(distance(position, atJobs)).toBeGreaterThan(1.8)
  hold(1.2, 'KeyS', 'KeyA')
  expect(mission.objective?.prompt).toBeUndefined()
  hold(1.67, 'KeyS', 'KeyD')
  use('Take Jobs lead')
  expect(mission.objective?.goal).toContain('Toni or Dev')
  expect(mission.objective?.cue?.text).toContain('TO TONI')
  hold(2, 'KeyW', 'KeyD')
  expect(mission.objective?.prompt).toBe('Patch Jobs to Dev')
  hold(1.67, 'KeyW', 'KeyA')
  use('Patch Jobs to Toni')
  use('Unplug Toni')
  expect(mission.objective?.goal).toContain('Audit lead · bottom right')
  hold(2.2, 'KeyS', 'KeyD')
  use('Take Audit lead')
  hold(1, 'KeyW')
  use('Patch Audit to Dev')
  use('Unplug Dev')
  expect(mission.objective?.goal).toContain('Outage lead · bottom left')
  hold(3.7, 'KeyS', 'KeyA')
  use('Take Outage lead')
  hold(1, 'KeyW')
  use('Patch Outage to Kim')
  finish()
})

it('can press into the gaps beside Jobs and Toni then move sideways without backing out', () => {
  const { hold, use, position, mission } = walkDeck()
  hold(1, 'KeyW')
  use('Unplug Kim')
  hold(1, 'KeyS')
  hold(1 / 30, 'KeyE')
  expect(mission.objective?.cue?.text).toBe('NOT OUTAGE / RIGHT TO JOBS')
  for (const [side, toward] of [['KeyD', 'KeyS'], ['KeyA', 'KeyW']]) {
    hold(0.43, side)
    expect(mission.objective?.cue?.text).not.toContain('NOT OUTAGE')
    hold(1, toward)
    const gap = position.clone()
    hold(0.43, 'KeyD')
    expect(distance(position, gap)).toBeGreaterThan(1.4)
    use(toward === 'KeyS' ? 'Take Jobs lead' : 'Patch Jobs to Toni')
    hold(1, 'KeyW')
  }
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
})

it('reserves the pager lane for Miles without blocking pedestrians beyond the gates', () => {
  const { mission, obstacles } = handoff()
  const { spawn, closedDriveway } = mission
  const center = offset(spawn, spawn.yaw, 0, -circuits[0].post)
  for (const side of [-1, 1]) {
    for (const d of [-rail, 0, rail]) {
      expect(touches(offset(center, spawn.yaw, d, side * gate), closedDriveway!, 0.36)).toBe(true)
    }
    expect(touches(offset(center, spawn.yaw, 0, side * (gate + 1)), closedDriveway!, 0.36)).toBe(false)
  }
  expect(obstacles.has(closedDriveway)).toBe(false)
})

it('starts the clock at the first unplug, expires before a late patch, and resets the deck on retry', () => {
  const { mission, input, clearDialogue, obstacles, take, patch, post, finish } = handoff()
  mission.step(4, 0)
  expect(mission.objective?.seconds).toBeUndefined()
  mission.step(1, 0)
  expect(mission.objective?.seconds).toBe(45)
  clearDialogue()
  input(0, 60)
  expect(mission.objective).toMatchObject({ seconds: 45, progress: 0 })
  expect(mission.objective?.choices).toBeUndefined()
  take(0)
  patch(1)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  take(1)
  post(2)
  input(undefined, 45)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.prompt).toBe('Retry mission')
  expect(mission.objective?.goal).toContain('1 of 3')
  mission.leave()
  expect(obstacles.size).toBe(0)
  mission.start({ completed: [], discovered: [], failed: ['secondshift'] })
  expect(mission.objective?.prompt).toBe('Skip intro')
  input()
  expect(mission.objective).toMatchObject({ seconds: 45, progress: 0 })
  for (const i of [2, 1, 0]) {
    take(i)
    patch((i + 2) % 3)
  }
  finish()
  expect(mission.result).toBe('On-call handoff accepted')
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('requires the lost box and a different backup, and lets a player untangle a reciprocal pair', () => {
  const { mission, input, clearDialogue, take, patch, box, post, finish } = handoff()
  clearDialogue()
  mission.step(0.1, 0)
  post(0)
  input()
  box(2)
  expect(mission.objective?.prompt).toBeUndefined()
  input()
  expect(mission.objective?.cue?.text).toBe('NOT OUTAGE / RIGHT TO JOBS')
  mission.step(2, 0)
  expect(mission.objective?.cue?.text).toBe('NOT OUTAGE / RIGHT TO JOBS')
  box(1)
  input()
  expect(mission.objective?.cue?.text).toBe('NOT AUDIT / LEFT TO JOBS')
  expect(mission.objective?.goal).toBe('Take the Jobs lead · bottom center')
  box(0)
  input()
  patch(0)
  expect(mission.objective?.cue?.text).toBe('KIM OFFLINE / RIGHT TO TONI')
  expect(mission.objective?.progress).toBe(0)
  patch(1)
  patch(0)
  expect(mission.objective?.cue?.text).toBe('KIM COVERED / RIGHT TO TONI')
  take(1)
  patch(0)
  take(2)
  expect(mission.objective?.cue?.text).toContain('SWAP')
  post(1)
  expect(mission.objective?.prompt).toBe('Swap Jobs for Outage')
  input()
  expect(mission.objective?.progress).toBeCloseTo(2 / 3)
  expect(mission.objective?.goal).toContain('Run Jobs')
  expect(mission.objective?.prompt).toBeUndefined()
  expect(mission.objective?.cue?.text).toBe('TONI FULL / RIGHT TO DEV')
  input()
  expect(mission.objective?.goal).toBe('Run Jobs to Dev')
  patch(2)
  finish()
})

it('follows each recorded sentence through the last word of all three compact pager briefings', () => {
  const { mission, crew, sound, post, box, input } = handoff()
  Object.assign(crew.controls, { touch: true, shortScreen: true })
  const director = new VoiceDirector()
  const briefing = sound.say.mock.calls[0][0] as NonNullable<typeof crew.sound.line>
  mission.step(4.6, 0)
  const captionAt = (time: number) => {
    Object.assign(sound, { lineTime: time })
    return mission.objective?.cue?.caption
  }
  for (let i = 0; i < 3; i++) {
    const [{ line, sample }] = director.cast([briefing])
    crew.sound.line = line
    const [first, middle, last] = line.text.split(/(?<=\.) /)
    const finalStart = sample.endsWith('-3') ? 6.83 : sample.endsWith('-2') ? 6.48 : 6.28
    expect(captionAt(1)).toMatchObject({ heading: 'UNPLUG', text: 'Priya: ' + first })
    expect(captionAt(finalStart - .3)?.text).toBe(middle)
    expect(captionAt(finalStart)?.text).toBe(last)
    expect(captionAt(line.duration + .1)).toMatchObject({ text: last, progress: 1 })
  }
  post(0)
  input()
  expect(captionAt(5)?.heading).toBe('TRACE')
  box(0)
  input()
  expect(captionAt(6)?.heading).toBe('PATCH')
  crew.sound.line = undefined
  expect(captionAt(10)).toBeUndefined()
})

it('can unplug with gamepad A and pick up the lead with touch ACT', () => {
  const { mission, crew, clearDialogue, post, box } = handoff()
  const target = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  vi.stubGlobal('window', target)
  vi.stubGlobal('innerWidth', 844)
  vi.stubGlobal('innerHeight', 390)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('navigator', { getGamepads: () => [
    { mapping: 'standard', connected: true, axes: [], buttons: [{ pressed: true }] },
  ] })
  const controls = crew.controls = new Controls(target as unknown as HTMLCanvasElement)
  clearDialogue()
  mission.step(0.1, 0)
  post(2)
  controls.pollGamepad(0.1)
  mission.step(0.1, 0)
  controls.endFrame()
  expect(mission.objective?.cue?.text).toBe('DOWN + LEFT / TAKE OUTAGE')
  expect(mission.objective?.cue?.footer).toBe(false)
  vi.stubGlobal('innerWidth', 235)
  vi.stubGlobal('innerHeight', 235)
  expect(controls.gamepad).toBe(true)
  expect(controls.touch).toBe(false)
  expect(mission.objective?.cue?.footer).toBe(true)
  vi.stubGlobal('innerWidth', 480)
  vi.stubGlobal('innerHeight', 176)
  box(2)
  controls.actionOnly = !!mission.objective?.actionOnly
  target.dispatchEvent(Object.assign(new Event('pointerdown'), {
    clientX: 30, clientY: 90, pointerId: 2, pointerType: 'touch',
  }))
  target.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 2, pointerType: 'touch' }))
  expect(controls.touch).toBe(true)
  expect(mission.objective?.cue?.footer).toBe(true)
  const button = controls.touchLayout().get('KeyE')!
  expect(button.text).toBe('ACT')
  target.dispatchEvent(Object.assign(new Event('pointerdown'), {
    clientX: button.x, clientY: button.y, pointerId: 1, pointerType: 'touch',
  }))
  mission.step(0.1, 0)
  expect(mission.objective?.goal).toContain('Run Outage')
  expect(mission.objective?.cue?.footer).toBe(true)
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('innerHeight', 844)
  expect(mission.objective?.cue?.footer).toBe(false)
})

it('counts each blocked receipt drag once, not every preview frame', () => {
  const { mission, open, crew } = station(ShowYourWork)
  open()
  for (const id of [1, 2]) {
    crew.controls.swipe = { id, startX: .1, startY: .85, x: .45, y: .85 }
    mission.step(.1, 0)
    mission.step(.1, 0)
    expect(mission.objective?.feedback).toContain('Blocked by mask 02')
    crew.controls.swipe.ended = true
    mission.step(.1, 0)
    expect(mission.attempt.errors).toBe(id)
  }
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
  tap('ArrowRight')
  expect(mission.attempt.errors).toBe(3)
  controls.steering = 1
  mission.step(.35, 0)
  controls.steering = 0
  expect(mission.attempt.errors).toBe(3)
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
  expect(mission.objective?.prompt).toBeUndefined()
  expect(copies.filter(copy => review.expiry(copy) > review.day)).toEqual([backup])
  input()
  expect(mission.objective?.feedback).toContain('Rewind')
  expect(review).toMatchObject({ stage: 'rewind', day: 30 })
  expect(review.expiry(backup)).toBe(Infinity)
  controls.steering = -1
  mission.step(0.85, 0)
  controls.steering = 0
  expect(review.day).toBe(18)
  expect(mission.objective?.prompt).toBe('Stamp expiry')
  tap('KeyA')
  tap('KeyA')
  expect(review.day).toBeLessThan(backup.start)
  expect(mission.objective?.prompt).toBeUndefined()
  input()
  expect(mission.objective?.feedback).toContain('forward')
  tap('KeyD')
  expect(mission.objective?.prompt).toBe('Stamp expiry')
  tap('Enter')
  expect(review.stage).toBe('verify')
  expect(mission.objective?.prompt).toBeUndefined()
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

type Pitch = ReturnType<typeof station>

// Plays from the banner alone, reacting late like a person.
function followCues({ mission, controls }: Pitch, until: () => boolean, analog = 1, drag = false, reaction = 15) {
  const seen = new Set<string>()
  const delayed: number[] = Array(reaction).fill(0)
  for (let i = 0; i < 60 * 90 && !until(); i++) {
    const text = mission.objective?.cue?.text ?? ''
    seen.add(text)
    const side = /(?:SWING|NUDGE|NOW THE) (LEFT|RIGHT)|(LEFT|RIGHT) IS /.exec(text)?.slice(1).find(Boolean)
    delayed.push(side ? side === 'LEFT' ? -1 : 1 : 0)
    const move = delayed.shift()! * analog
    controls.steering = drag ? 0 : move
    controls.lookX = drag ? move * 0.018 : 0
    mission.step(1 / 60, 0)
  }
  controls.steering = controls.lookX = 0
  return seen
}

it('names each correction while aiming', () => {
  const { mission, open, controls } = station(SeriesARoom)
  open()
  const steer = (direction: number, count: number) => {
    controls.steering = direction
    for (let i = 0; i < count; i++) mission.step(1 / 60, 0)
  }
  expect(mission.objective?.cue?.text).toBe('SWING LEFT OR RIGHT')
  steer(-1, 18)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  STOP HERE')
  steer(-1, 40)
  expect(mission.objective?.cue).toEqual({ text: 'TOO FAR  /  NUDGE RIGHT', warning: true })
  steer(1, 6)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  STOP HERE')
  steer(0, 1)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  HOLD STEADY')
  steer(0, 90)
  expect(mission.objective?.cue?.text).toBe('LEFT BID  /  SWING RIGHT')
})

it.each([9, 18, 27].flatMap(frames => [
  ['full steering', 1, false, frames], ['a half-pushed stick', 0.5, false, frames], ['touch drags', 1, true, frames],
] as const))('is cleared by following the banner with %s, without an error (%#)', (_name, analog, drag, reaction) => {
  const pitch = station(SeriesARoom)
  const { mission, open, finish, obstacles } = pitch
  open()
  // The opening cue offers either table, so the player picks one.
  pitch.controls.steering = -1
  for (let i = 0; i < 6; i++) mission.step(1 / 60, 0)
  const seen = [...followCues(pitch, () => !!mission.objective?.dialogue, analog, drag, reaction)]
  expect(seen).toEqual(expect.arrayContaining([
    'BOTH IN  /  NOW ASK FOR $6M', 'LEFT  /  STAY IN THE FRAME', 'BOTH IN  /  NOW ASK FOR $8M', 'SIGNING  /  KEEP BOTH UP',
  ]))
  expect(seen.some(text => text.endsWith('IS ON THE PHONE'))).toBe(true)
  expect(mission.attempt.errors).toBe(0)
  expect(mission.attempt.activeMs).toBeLessThan(60_000)
  finish()
  expect(mission.result).toBe('Series A term sheet signed')
  expect(mission.venture).toEqual({})
  mission.leave()
  expect(obstacles.size).toBe(0)
})

it('slides the second frames off a parked beam and drops a neglected final bid', () => {
  const pitch = station(SeriesARoom)
  const { mission, open } = pitch
  const goal = () => mission.objective?.goal ?? ''
  open()
  pitch.controls.steering = 1
  for (let i = 0; i < 26; i++) mission.step(1 / 60, 0)
  followCues(pitch, () => goal().startsWith('Ask 2/3'))
  followCues(pitch, () => !!mission.objective?.cue?.text.includes('STAY IN THE FRAME'))
  let slipped = false
  for (let i = 0; i < 180; i++) {
    mission.step(1 / 60, 0)
    slipped ||= !!mission.objective?.cue?.text.includes('NUDGE')
  }
  expect(slipped).toBe(true)
  followCues(pitch, () => goal().startsWith('Ask 3/3'))
  followCues(pitch, () => !!mission.objective?.cue?.text.includes('FADING'))
  expect(mission.attempt.errors).toBe(0)
  for (let i = 0; i < 300; i++) mission.step(1 / 60, 0)
  expect(mission.attempt.errors).toBeGreaterThan(0)
  expect(mission.status).toBe('running')
  followCues(pitch, () => !!mission.objective?.dialogue)
  expect(mission.objective?.dialogue).toBe(true)
})

it('has an investor pick up a phone while the other holds the beam, and lets the beam win them back', () => {
  const pitch = station(SeriesARoom)
  const { mission, open } = pitch
  const cue = () => mission.objective?.cue
  open()
  pitch.controls.steering = -1
  for (let i = 0; i < 6; i++) mission.step(1 / 60, 0)
  followCues(pitch, () => !!cue()?.text.endsWith('IS ON THE PHONE'))
  expect(cue()?.warning).toBe(true)
  followCues(pitch, () => cue()?.text === 'SIGNING  /  KEEP BOTH UP')
  expect(mission.attempt.errors).toBe(0)
  followCues(pitch, () => !!cue()?.text.endsWith('IS ON THE PHONE'))
  for (let i = 0; i < 60 * 4; i++) mission.step(1 / 60, 0)
  expect(mission.attempt.errors).toBe(1)
  // After a dropped bid, the banner names every move again.
  expect(cue()?.text).toMatch(/SWING|NUDGE/)
})

it('retries the ask that ran out of time instead of the whole pitch', () => {
  const pitch = station(SeriesARoom)
  const { mission, open } = pitch
  open()
  expect(mission.retryCheckpoint!()).toBe(false)
  pitch.controls.steering = -1
  for (let i = 0; i < 6; i++) mission.step(1 / 60, 0)
  followCues(pitch, () => !!mission.objective?.goal.startsWith('Ask 2/3'))
  mission.step(2, 0)
  mission.step(31, 0)
  expect(mission.objective).toMatchObject({ prompt: 'Retry the $6M ask' })
  const { errors, activeMs } = mission.attempt
  expect(errors).toBe(1)
  expect(mission.retryCheckpoint!()).toBe(true)
  expect(mission.objective).toMatchObject({ seconds: 22, progress: 1 / 3 })
  expect(mission.attempt).toEqual({ errors, activeMs })
})

it('does not charge wide shots or run the clock during Casey’s briefing; resets on retry', () => {
  const { mission, open, input, controls, clearDialogue, start, obstacles } = station(SeriesARoom)
  open(false)
  mission.step(31, 0)
  expect(mission.objective?.dialogue).toBe(true)
  clearDialogue()
  expect(mission.objective?.seconds).toBe(25)
  controls.lookX = 1
  mission.step(0.1, 0)
  controls.lookX = 0
  input(0, 2)
  expect(mission.objective).toMatchObject({ progress: 0, cue: { warning: true } })
  controls.lookX = -0.33
  mission.step(0.1, 0)
  controls.lookX = 0
  expect(mission.objective?.cue?.text).toBe('RIGHT  /  HOLD STEADY')
  expect(mission.attempt.errors).toBe(0)
  mission.step(25, 0)
  expect(mission.status).toBe('failed')
  expect(mission.objective).toMatchObject({ prompt: 'Retry the $4M ask', goal: expect.stringContaining('swing to the other table') })
  mission.leave()
  expect(obstacles.size).toBe(0)
  start(['seriesaroom'])
  expect(mission.objective?.prompt).toBe('Skip intro')
  input()
  open(false)
  expect(mission.objective).toMatchObject({ progress: 0, seconds: 25 })
})
