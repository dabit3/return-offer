import { Group, Vector2, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Assignment, Crew } from '../src/assignment'
import { Collision, touches } from '../src/collision'
import { Controls } from '../src/controls'
import { distance, offset } from '../src/math'
import { circuits, gate, rail } from '../src/pager-deck'
import { Runner } from '../src/runner'
import { RunwayWeather, yardX } from '../src/runway-weather'
import { CrewLines, walkoutLimit, plans } from '../src/crew-lines'
import { CrewYard } from '../src/crew-yard'
import type { Sprint } from '../src/sprint'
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
    locomotion() {}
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
    say: vi.fn((_line: { audio: string, text: string }) => { sound.speaking = true }),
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
    sound, runner, controls, scene: new Group(), city: { ground: () => 2 }, collision: { objects: obstacles, railStops: new Set() },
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

function walkYard(sprint?: Sprint, fps = 30) {
  const drill = station(RunwayWeather)
  const { mission, crew, sound } = drill
  if (sprint) {
    mission.leave()
    mission.start({ completed: ['renewal', 'notafeature'], discovered: [], sprint })
  }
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
  sound.clear()
  mission.step(1 / fps, 0)
  function hold(seconds: number, ...keys: string[]) {
    for (const code of keys) target.dispatchEvent(Object.assign(new Event('keydown'), { code }))
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      mission.step(1 / fps, 0)
      controls.endFrame()
      if (mission.status !== 'running' || mission.objective?.dialogue) break
    }
    for (const code of keys) target.dispatchEvent(Object.assign(new Event('keyup'), { code }))
  }
  const details = new Set<string>()
  const tap = (code: string) => hold(1 / fps, code)
  // Play from the HUD alone: run the way the cue points, rent a burst when offered.
  function follow(left: string, right: string, bursts = false) {
    for (let i = 0; i < 120 * fps && mission.status === 'running' && !mission.objective?.dialogue; i++) {
      const task = mission.objective!
      if (task.choices) return task
      if (bursts && task.prompt?.startsWith('Cloud burst') && task.cue?.warning) tap('KeyE')
      if (task.detail) details.add(task.detail)
      const text = task.cue?.text ?? ''
      hold(1 / fps, ...text.startsWith('LEFT') ? [left] : text.startsWith('RIGHT') ? [right] : [])
    }
    return mission.objective
  }
  return { ...drill, controls, hold, tap, follow, details, position: crew.runner.position }
}

it('practices one crew, then plays a quarter from the cues with Quarter hire', () => {
  const { mission, follow, tap, finish, sound } = walkYard()
  expect(mission.objective).toMatchObject({ goal: 'Run to Dispatch. Stand there to serve the crew.', cue: { text: 'LEFT TO DISPATCH / HOLD A D OR ← →' } })
  const plan = follow('ArrowLeft', 'ArrowRight')!
  expect(plan.choices).toMatchObject({ items: ['Quarter hire · helper at Support', 'Flex cloud · 3 bursts'], selected: 0 })
  expect(mission.attempt.errors).toBe(0)
  tap('KeyE')
  expect(mission.objective?.goal).toBe('Month 1 of 3 · 0/3 walkouts')
  expect(mission.objective?.detail).toBe('Your hire runs Support. You run Dispatch and Shift.')
  expect(mission.objective?.prompt).toBeUndefined()
  follow('ArrowLeft', 'ArrowRight')
  finish()
  expect(mission.result).toBe('Quarter hire · 230 crews served · $540k left')
  expect(mission.attempt.errors).toBe(0)
  for (const [line] of sound.say.mock.calls) expect(mouthTracks[line.audio], line.text).toBeTruthy()
})

it.each([
  [{ buyer: true, deferred: 'shift', crews: 28 } as const, 'Shift gap', 'Flex cloud · 258 crews served · $'],
  [{ buyer: true, deferred: 'dispatch', crews: 8 } as const, 'Dispatch jam', 'Flex cloud · 238 crews served · $'],
])('keeps the mission 17 backlog and its slow counter, then clears with cloud bursts (%o)', (sprint, slow, result) => {
  const { mission, follow, tap, finish, sound, details } = walkYard(sprint)
  expect(sound.say.mock.lastCall![0].text).toContain('The buyer paid')
  follow('KeyA', 'KeyD')
  tap('KeyD')
  expect(mission.objective?.choices?.selected).toBe(1)
  tap('KeyE')
  const line = sprint.deferred === 'dispatch' ? 'Dispatch' : 'Shift'
  expect(mission.objective?.cue?.text).toContain(line.toUpperCase())
  expect(mission.objective?.prompt).toBe('Cloud burst · 6 left')
  follow('KeyA', 'KeyD', true)
  expect([...details]).toContain(slow + ' · Each ' + line + ' crew takes longer.')
  finish()
  expect(mission.result).toContain(result)
  expect(Number(mission.result.match(/\$(\d+)k/)![1])).toBeGreaterThanOrEqual(480)
})

it.each([['KeyA', 'KeyD'], ['ArrowLeft', 'ArrowRight']])('moves along the counters with %s and %s alike', (left, right) => {
  const { mission, hold, position } = walkYard()
  const start = yardX(position)
  hold(0.5, right)
  expect(yardX(position)).toBeGreaterThan(start + 1.5)
  hold(1.5, left)
  expect(yardX(position)).toBeLessThan(start - 3)
  expect(mission.objective?.cue?.text).toBe('SERVING DISPATCH')
})

it('fails after three walkouts, counts each as an error and restarts with the sprint intact', () => {
  const sprint = { buyer: true, deferred: 'shift', crews: 16 } as const
  const { mission, follow, tap, hold } = walkYard(sprint)
  follow('KeyA', 'KeyD')
  tap('KeyE')
  let notice: string | undefined
  for (let i = 0; i < 60 && mission.status !== 'failed'; i++) {
    hold(0.5)
    if (mission.attempt.errors === 1) notice ??= mission.objective?.detail
  }
  expect(notice).toMatch(/^A (Dispatch|Support|Shift) crew walked out\.$/)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.goal).toBe('3 crews walked out. Run to the red countdown first.')
  expect(mission.attempt.errors).toBe(3)
  mission.leave()
  mission.start({ completed: [], discovered: [], sprint, failed: ['runwayweather'] })
  expect(mission.objective?.prompt).toBe('Skip intro')
})

it('keeps every waiting crew in view when a full line holds one back', () => {
  const yard = new CrewYard({} as never)
  const run = new CrewLines({ buyer: true, deferred: 'shift', crews: 28 }, {
    joined: line => yard.join(line),
    served: line => yard.leave(line, true),
    walked: line => yard.leave(line, false),
  })
  const inView = () => (yard as unknown as { queue: { actor: { root: Group } }[][] }).queue
    .map(line => line.filter(({ actor }) => actor.root.visible).length)
  run.open(plans[1])
  while (run.walkouts < walkoutLimit) {
    run.advance(1 / 30, -1)
    yard.update(1 / 30, 0, run, -1)
    expect(inView()).toEqual(run.lines.map(line => line.length))
  }
})

it.each([15, 30, 60])('plays the same quarter at %i fps', fps => {
  const { mission, follow, tap, finish } = walkYard({ buyer: true, deferred: 'shift', crews: 28 }, fps)
  follow('ArrowLeft', 'ArrowRight')
  tap('KeyE')
  follow('ArrowLeft', 'ArrowRight')
  finish()
  expect(mission.result).toBe('Quarter hire · 258 crews served · $660k left')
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
    expect(mission.objective?.prompt).toBe('Take ' + circuits[i].alert + ' cable')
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
    use('Take ' + alert + ' cable')
    hold(0.6, up)
    use('Patch ' + alert + ' to ' + circuits[(i + 1) % 3].owner)
  }
  finish()
})

it.each([15, 30, 60])('slides diagonally along both rows and reverses at the gates at %i fps', fps => {
  const { mission, hold, use, finish, position } = walkDeck(fps)
  hold(1, 'KeyW')
  use('Unplug Kim')
  expect(mission.objective?.goal).toBe('Take the Jobs cable · bottom center')
  expect(mission.objective?.cue?.text).toBe('DOWN + RIGHT / TAKE JOBS')
  hold(1.33, 'KeyS', 'KeyD')
  expect(mission.objective?.prompt).toBe('Take Jobs cable')
  const atJobs = position.clone()
  hold(0.83, 'KeyS', 'KeyA')
  expect(distance(position, atJobs)).toBeGreaterThan(1.8)
  hold(1.2, 'KeyS', 'KeyA')
  expect(mission.objective?.prompt).toBeUndefined()
  hold(1.67, 'KeyS', 'KeyD')
  use('Take Jobs cable')
  expect(mission.objective?.goal).toContain('Toni or Dev')
  expect(mission.objective?.cue?.text).toContain('TO TONI')
  hold(2, 'KeyW', 'KeyD')
  expect(mission.objective?.prompt).toBe('Patch Jobs to Dev')
  hold(1.67, 'KeyW', 'KeyA')
  use('Patch Jobs to Toni')
  use('Unplug Toni')
  expect(mission.objective?.goal).toContain('Audit cable · bottom right')
  hold(2.2, 'KeyS', 'KeyD')
  use('Take Audit cable')
  hold(1, 'KeyW')
  use('Patch Audit to Dev')
  use('Unplug Dev')
  expect(mission.objective?.goal).toContain('Outage cable · bottom left')
  hold(3.7, 'KeyS', 'KeyA')
  use('Take Outage cable')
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
    use(toward === 'KeyS' ? 'Take Jobs cable' : 'Patch Jobs to Toni')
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
  expect(mission.objective?.prompt).toBe('Retry alert 2')
  expect(mission.objective?.goal).toContain('1 of 3')
  const { errors } = mission.attempt
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective?.progress).toBeCloseTo(1 / 3)
  expect(mission.objective?.seconds).toBeGreaterThanOrEqual(30)
  expect(mission.attempt.errors).toBe(errors)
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
  expect(mission.objective?.goal).toBe('Take the Jobs cable · bottom center')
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
  Object.assign(crew.controls, { touch: true, lowScreen: true })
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
    const sentences = line.text.split(/(?<=\.) /)
    // End of the last word and start of the next in the recorded alignment.
    const gaps = sample.endsWith('-3') ? [[3.28, 3.76], [4.88, 5.52], [11.04, 11.48]]
      : sample.endsWith('-2') ? [[1.92, 2.4], [6.72, 7.2], [9.92, 10.4]]
        : [[1.92, 2.24], [3.84, 4.4], [9.76, 10.24]]
    sentences[0] = 'Priya: ' + sentences[0]
    expect(captionAt(1)).toMatchObject({ heading: 'UNPLUG', text: sentences[0] })
    for (const [index, [end, start]] of gaps.entries()) {
      expect(captionAt(end)?.text).toBe(sentences[index])
      expect(captionAt(start)?.text).toBe(sentences[index + 1])
    }
    expect(captionAt(line.duration + .1)).toMatchObject({ text: sentences.at(-1), progress: 1 })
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

it('can unplug with gamepad A and pick up the cable with touch ACT', () => {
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
  expect(mission.objective?.cue?.footer).toBe(true)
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

it('walks Miles up beside the review screen, never in front of its title', () => {
  const { mission } = station(ShowYourWork)
  const { spawn, objective, job } = mission
  const screen = offset(job, job.yaw!, 0, -1.3)
  const desk = objective!.destination!
  for (const point of [spawn, desk]) {
    const side = (point.x - screen.x) * Math.cos(job.yaw!) + (point.z - screen.z) * Math.sin(job.yaw!)
    expect(side).toBeLessThan(-1.1)
  }
})

it('holds streetcars clear of the review desk without blocking anyone on foot', () => {
  const { mission, crew, start } = station(ShowYourWork)
  mission.leave()
  const streets = crew.collision.railStops
  // A verified run hands the crew its own collisions, while the streetcars keep the city's.
  const course = { objects: new Set(), railStops: new Set() }
  crew.collision = course as unknown as Crew['collision']
  start()
  expect(streets.size).toBe(2)
  expect(course.railStops.size).toBe(0)
  for (const stop of streets) expect(course.objects.has(stop)).toBe(false)
  mission.leave()
  expect(streets.size).toBe(0)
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

it('calls for release before holding and a short correction after overshooting Margin', () => {
  const { mission, open, controls } = station(SeriesARoom)
  open()
  controls.steering = -1
  const frames = (count: number) => {
    for (let i = 0; i < count; i++) mission.step(1 / 60, 0)
  }
  frames(18)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  RELEASE NOW')
  frames(21)
  expect(mission.objective?.cue).toEqual({ text: 'TOO FAR  /  NUDGE RIGHT', warning: true })
  controls.steering = 1
  frames(6)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  RELEASE NOW')
  controls.steering = 0
  frames(1)
  expect(mission.objective?.cue?.text).toBe('LEFT  /  HOLD STEADY')
  frames(180)
  expect(mission.objective?.cue?.text).toBe('LEFT BID  /  SWING RIGHT')
  expect(mission.objective?.goal).toContain('Swing back')
  expect(mission.objective?.progress).toBe(0.5)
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
  expect(mission.objective?.cue?.text).toBe('RIGHT  /  RELEASE NOW')
  controls.lookX = 0
  expect(mission.objective?.cue?.text).toBe('RIGHT  /  HOLD STEADY')
  mission.step(4, 0)
  expect(mission.objective?.progress).toBe(0.5)
  mission.step(24, 0)
  expect(mission.status).toBe('failed')
  expect(mission.objective?.goal).toContain('swing back to refill the first')
  expect(mission.objective?.prompt).toBe('Retry at desk')
  expect(mission.retryCheckpoint()).toBe(true)
  expect(mission.objective).toMatchObject({ progress: 0, seconds: 30 })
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
