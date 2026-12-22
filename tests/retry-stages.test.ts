import { resolve } from 'node:path'
import { PerspectiveCamera, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Objective } from '../src/assignment'
import type { Controls } from '../src/controls'
import type { Progress } from '../src/career'
import '../server/replay/headless'
import { hurdles } from '../src/office'
import type { CableRun, WeightDrop } from '../src/release-trials'
import { lab } from '../src/research-floor'
import { angleDelta, bearing, clamp } from '../src/math'
import { batchSize, capture, tick } from '../src/story-input'
import { keynotePilot } from './keynote-pilot'

interface Input { forward?: number, side?: number, lookX?: number, press?: string, hold?: string, sprint?: boolean }

// The bundle that verifies campaigns: the real missions, city map and physics.
let worker: typeof import('../server/replay/worker')
beforeAll(async () => { worker = await import(resolve('.replay/worker.js')) }, 60_000)

// Play one mission through the same frames that a browser uploads, then let
// the verifier replay them.
function mission(index: number, failed: string[] = []) {
  const completed = ['localhost', ...Array.from({ length: index }, (_, i) => 'story' + i)]
  const progress = (): Progress => ({ completed: [...completed], discovered: [], failed: [...failed], company: 'SyncHole' })
  const run = worker.start(progress())
  const { crew, attempt, voice, input: controls } = run
  // Replays never draw the HUD, so only these tests need button names.
  Object.assign(controls, { label: (code: string) => code })
  const assignment = run.assignment!
  const batches: { action: 'begin' | 'play' | 'retry', frames: number[][] }[] = [{ action: 'begin', frames: [] }]
  let spoken = 0

  const step = ({ forward = 0, side = 0, lookX = 0, press = '', hold = '', sprint = false }: Input = {}) => {
    let cue = 0
    if (voice.line && spoken > voice.line.duration + .1) {
      cue = 1
      spoken = 0
    }
    const frame = capture({
      forward, side, lookX, lookY: 0, turn: 0, sprint,
      pressed: (...codes: string[]) => codes.includes(press), down: (...codes: string[]) => codes.includes(hold),
    } as unknown as Controls, cue, false)
    if (batches.at(-1)!.frames.length === batchSize) batches.push({ action: 'play', frames: [] })
    batches.at(-1)!.frames.push(frame)
    controls.read(frame)
    voice.sync(cue)
    const line = voice.line
    assignment.step(tick, 0)
    voice.tick(tick)
    spoken = voice.line && voice.line === line ? spoken + tick : 0
  }
  const until = (done: () => boolean, input: () => Input = () => ({}), seconds = 60) => {
    for (let i = 0; i < seconds * 60 && !done(); i++) step(input())
    expect(done(), JSON.stringify(assignment.objective?.goal)).toBe(true)
  }
  const goal = () => assignment.objective?.goal ?? ''
  const at = (text: string) => () => goal().includes(text)
  // Walk straight at the marker, like someone who has never seen the course.
  const toMarker = (): Input => {
    const { destination, prompt } = assignment.objective as Objective
    if (prompt || !destination) return { press: prompt ? 'KeyE' : '' }
    const turn = angleDelta(crew.runner.yawView, bearing(crew.runner.position, destination))
    return { forward: 1, lookX: clamp(turn, -.06, .06) }
  }
  const toCue = (): Input => {
    const way = assignment.objective?.cue?.text.split(' ')[0]
    return { side: way === 'LEFT' ? -1 : way === 'RIGHT' ? 1 : 0 }
  }
  const fail = (input?: () => Input) => until(() => assignment.status === 'failed', input, 120)
  const retry = () => {
    expect(assignment.retryCheckpoint()).toBe(true)
    batches.push({ action: 'retry', frames: [] })
    spoken = 0
  }
  const verify = () => {
    const id = 'test' + index
    let state = worker.replay({
      id, batch: { sequence: 0, ...batches[0] }, phase: 'ready',
      progress: progress(),
    })
    for (const [i, batch] of batches.entries()) {
      if (state === 'restart') throw new Error('Replay lost')
      if (i) state = worker.replay({ id, batch: { sequence: i, ...batch }, ...state })
    }
    if (state === 'restart') throw new Error('Replay lost')
    return state
  }
  return { assignment, attempt, crew, step, until, goal, at, toMarker, toCue, fail, retry, verify }
}

type Run = ReturnType<typeof mission>

describe('Stealth Mode', () => {
  const index = 5
  // Resign, pick a name and hear out the tour.
  const toLaptop = (run: Run) => {
    run.step({ press: 'KeyE' })
    run.until(run.at('Name the company'))
    run.step({ press: 'KeyE' })
    run.until(run.at('Collect the production laptop'))
  }
  const toDrive = (run: Run) => {
    run.until(run.at('scooters'), run.toMarker)
  }
  const dodge = (run: Run) => (): Input => {
    const { at, side, nextHurdle } = run.assignment as unknown as { at: number, side: number, nextHurdle: number }
    const hurdle = hurdles[nextHurdle]
    const lane = !hurdle || hurdle.at - at > 14 ? side : hurdle.side > 3.5 ? 2 : 5
    return { forward: 1, side: clamp(lane - side, -1, 1) }
  }
  const seconds = (run: Run) => run.assignment.objective?.seconds ?? 0

  it('lets a first-timer walk straight at each marker', () => {
    const run = mission(index)
    toLaptop(run)
    run.until(run.at('robot'), run.toMarker, 8)
    run.until(run.at('Connect your work'), run.toMarker, 8)
  })

  it.each([[0, -1], [1, -1], [0, 1], [-1, 0]])('reaches the laptop after wandering off toward %i, %i', (forward, side) => {
    const run = mission(index)
    toLaptop(run)
    for (let i = 0; i < 90; i++) run.step({ forward, side })
    run.until(run.at('robot'), run.toMarker, 12)
  })

  it('gives the drive a full meter however slow the walk was', () => {
    const run = mission(index)
    toLaptop(run)
    run.until(() => seconds(run) < 5)
    run.until(run.at('robot'), run.toMarker, 5)
    expect(seconds(run)).toBeGreaterThan(29)
    run.until(() => seconds(run) < 5)
    toDrive(run)
    expect(seconds(run)).toBeGreaterThan(29)
    run.until(run.at('Listen for a question'), dodge(run), 14)
  })

  it('retries every failed stage in place, then verifies the time and errors', () => {
    const run = mission(index)
    const again = (prompt: string, stage: string) => {
      run.fail()
      expect(run.assignment.objective?.prompt).toBe(prompt)
      const { activeMs, errors } = run.attempt
      run.retry()
      expect(run.goal()).toContain(stage)
      expect(run.attempt).toMatchObject({ activeMs, errors })
    }
    toLaptop(run)
    again('Retry laptop pickup', 'Collect the production laptop')
    run.until(run.at('robot'), run.toMarker, 8)
    again('Retry installation', 'Carry the laptop to the robot')
    toDrive(run)
    again('Retry drive', 'scooters')
    expect(seconds(run)).toBe(30)
    run.until(run.at('Listen for a question'), dodge(run), 14)
    run.until(run.at('Respond before'))
    again('Retry call', 'Respond before Priya hangs up')
    run.step({ press: 'KeyE' })
    run.until(() => run.assignment.settled)
    expect(run.attempt.errors).toBe(4)
    expect(run.attempt.activeMs).toBeGreaterThan(97_000)
    const { phase, progress } = run.verify()
    expect(phase).toBe('ready')
    expect(progress.runs?.found).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 4 })
  })
})

// Missions that time out when nobody acts. A retry skips what came before.
describe.each([
  { index: 0 }, { index: 1 }, { index: 3 }, { index: 4 }, { index: 7, walk: true }, { index: 8 },
  { index: 11 }, { index: 14, walk: true, idle: { forward: -1 } }, { index: 16, walk: true }, { index: 19, walk: true }, { index: 20 },
])('story $index', ({ index, walk, idle }) => {
  it('retries the failed stage and verifies', () => {
    const run = mission(index)
    let presses = 0, moves = 0
    run.fail(() => {
      const { prompt, seconds, goal, destination } = run.assignment.objective!
      // The pitch is untimed until the first move on the real board, so clear the warm-up and move once.
      if (/seat both bots/i.test(goal)) return { press: { 60: 'KeyD', 120: 'KeyS', 300: 'KeyD' }[++moves] }
      // Runway Weather has no marker: its practice cue says which way to run.
      if (run.assignment.job.id === 'runwayweather' && goal.startsWith('Run to')) return run.toCue()
      // The phones stay quiet until Miles moves.
      if (walk && !prompt) return destination ? run.toMarker() : idle ?? {}
      if (!prompt || seconds !== undefined || presses > 12) return {}
      presses++
      return { press: 'KeyE', hold: 'KeyE' }
    })
    const { prompt } = run.assignment.objective!
    const { activeMs, errors } = run.attempt
    run.retry()
    run.step()
    expect(prompt).not.toBe('Retry mission')
    expect(run.attempt.errors).toBe(errors)
    expect(run.attempt.activeMs).toBeGreaterThanOrEqual(activeMs)
    const { phase, progress } = run.verify()
    expect(phase).toBe('running')
    expect(progress.attempt).toMatchObject({ errors, activeMs: run.attempt.activeMs })
  })
})

describe('later stages', () => {
  it('gives the whiteboard its last burst again and still lets a late sprinter catch it', () => {
    const run = mission(0)
    const board = run.assignment as unknown as { gust: number, gap: number }
    const chase = () => ({ ...run.toMarker(), sprint: true })
    run.until(run.at('Sprint after the whiteboard'))
    const fresh = board.gust
    run.until(() => board.gust <= 0, () => ({ ...chase(), press: '' }))
    run.fail()
    expect(run.assignment.objective?.prompt).toBe('Retry chase')

    run.retry()
    expect(run.goal()).toBe('Sprint after the whiteboard!')
    expect(board.gust).toBe(fresh)
    for (let i = 0; i < 180; i++) run.step()
    run.until(run.at('Flip when the pointer hits green'), chase)
    expect(board.gust).toBeLessThan(fresh)
    run.until(run.at('Optimizing'), () => {
      const { cursor, center } = run.assignment.objective!.timing!
      return { press: Math.abs(cursor - center) < .1 ? 'KeyE' : '' }
    })
    run.until(() => run.assignment.settled)
    const { progress, phase } = run.verify()
    expect(phase).toBe('ready')
    expect(progress.runs!.whiteboard).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: 1 })
  })

  const finishes = (run: Run, prompt: string, act: () => Input, extra = 0) => {
    const { activeMs, errors } = run.attempt
    expect(run.assignment.objective?.prompt).toBe(prompt)
    run.retry()
    expect(run.attempt).toMatchObject({ activeMs, errors })
    run.until(() => run.assignment.settled, act, 180)
    expect(run.attempt.errors).toBe(errors + extra)
    const { phase, progress } = run.verify()
    expect(phase).toBe('ready')
    expect(progress.runs?.[run.assignment.job.id]).toEqual({ activeMs: Math.round(run.attempt.activeMs), errors: run.attempt.errors })
  }

  it('cools the third rack after timing out there', () => {
    const run = mission(1)
    const act = (): Input => {
      const { prompt } = run.assignment.objective!
      return prompt ? { hold: 'KeyE' } : { forward: 1 }
    }
    run.until(run.at('2 / 3'), act)
    run.fail()
    finishes(run, 'Retry rack 3', act)
  })

  it('stops at the second box after running out of time there', () => {
    const run = mission(3)
    const act = (): Input => {
      const { prompt, goal } = run.assignment.objective!
      if (prompt) return { press: 'KeyE' }
      return goal.startsWith('Hold') ? { hold: 'Space' } : { forward: goal.startsWith('W ') ? 1 : 0 }
    }
    run.until(run.at('Yield'), act)
    run.fail()
    finishes(run, 'Retry second stop', act)
  })

  it.each([
    ['The investor called another car.', {}],
    ['You missed the stop. Brake at the signal.', { forward: 1 }],
    ['Stay on the test route.', { forward: 1, side: 1 }],
    ['Stay on the test route.', { forward: 1, side: -1 }],
  ])('puts Miles beside the robotaxi: %s', (reason, input) => {
    const run = mission(3)
    run.until(run.at('W to drive'), () => ({ press: run.assignment.objective!.prompt ? 'KeyE' : '' }))
    run.fail(() => input)
    expect(run.assignment.failure).toBe(reason)

    const { runner, collision } = run.crew
    expect(collision.blocked(runner.position)).toBe(false)
    const crowded = runner.camera(new PerspectiveCamera(), 1 / 60, false)
    expect(crowded).toBe(false)

    // The result card and its button end about 53% of the way down the screen,
    // and the button reaches about 20% of the way from the centre to the side on a wide one.
    for (const aspect of [390 / 844, 667 / 375, 16 / 9, 844 / 390]) {
      const cam = new PerspectiveCamera(44, aspect)
      expect(run.assignment.camera(cam)).toBe(true)
      cam.updateMatrixWorld()
      const on = (p: { x: number, z: number }, y: number) => new Vector3(p.x, runner.position.y + y, p.z).project(cam)
      const head = on(runner.position, 1.85), feet = on(runner.position, 0)
      if (aspect < 1) expect(head.y).toBeLessThan(-.04)
      else expect(Math.abs(head.x)).toBeGreaterThan(.2)
      expect(head.y).toBeLessThan(.2)
      // The subtitle reaches 36% of the way to the side on a landscape phone.
      if (aspect > 2) expect(Math.abs(feet.x)).toBeGreaterThan(.42)
      expect(feet.y).toBeGreaterThan(-.95)
      expect(Math.abs(head.x)).toBeLessThan(.9)
      expect(collision.blocked(cam.position)).toBe(false)
    }

    run.retry()
    expect(run.crew.driving.active).toBeDefined()
    expect(run.goal()).toContain('W to drive')
  })

  it('routes the cable again after timing out with it half laid', () => {
    const run = mission(4)
    const { position } = run.crew.runner
    const trial = run.assignment as unknown as { online: number, drop: WeightDrop, run: CableRun, clock: number }
    const near = (from: number, to: number) => Math.abs(to - from) < .12 ? 0 : Math.sign(to - from)
    const route = [[0, -1.5], [0, -6.2], [-1.75, -6.2], [-1.75, .2], [1.75, .2], [1.75, -3.3]]
    let leg = 0, pressed = false
    const act = (): Input => {
      const { goal, cue, prompt } = run.assignment.objective!
      const x = position.x - lab.x, z = position.z - lab.z
      if (goal.startsWith('Catch')) {
        const plate = trial.drop.plates.find(plate => !plate.bad)
        return plate ? { side: near(x, plate.x) } : {}
      }
      if (goal.startsWith('Sneak')) return { forward: Number(cue?.text === 'GO') }
      if (goal.startsWith('Photograph')) {
        pressed = !pressed && cue?.text === 'CHEATING' && trial.clock > .5
        return pressed ? { press: 'KeyE' } : {}
      }
      if (/plug|relay/.test(goal)) {
        const [side, forward] = [near(x, route[leg][0]), -near(z, route[leg][1])]
        if (!side && !forward && leg < route.length - 1) leg++
        return { side, forward }
      }
      return prompt ? { press: 'KeyE' } : {}
    }
    run.until(() => trial.run.linked === 2, act)
    run.fail()
    leg = 0
    finishes(run, 'Retry relays', act)
    expect(trial.run.linked).toBe(3)
  })

  it('reopens the quarter at the plan choice after three walkouts', () => {
    const run = mission(16)
    const act = (): Input => run.at('Pick how')() ? { press: 'KeyE' } : run.toCue()
    run.step({ press: 'KeyE' })
    run.until(run.at('Month 1'), act)
    run.fail()
    expect(run.attempt.errors).toBe(3)
    finishes(run, 'Retry quarter', act)
  })

  it('retakes the second photo after two bad shots', () => {
    const run = mission(2)
    const { assignment } = run
    const shot = () => (assignment as unknown as { shot: number }).shot
    const shoot = (good: boolean) => (): Input => {
      const { choices, prompt } = assignment.objective!
      if (!choices) return prompt ? { press: 'KeyE' } : run.toMarker()
      return (choices.selected === Number(shot() === 1)) === good ? { press: 'KeyE' } : { press: 'KeyD' }
    }
    run.until(() => shot() === 1, shoot(true))
    run.fail(shoot(false))
    finishes(run, 'Retry photo 2', shoot(true))
  })

  it('reshoots the last live shot of the Keynote without refunding the backup tape', () => {
    const run = mission(21)
    const shot = () => Number(run.goal()[5])
    const held = { hold: '' }
    let pilot = keynotePilot('pan'), taped = false
    const direct = (upTo: number) => (): Input => {
      const { cue, prompt, destination } = run.assignment.objective!
      if (!cue) return prompt || !destination ? { press: prompt ? 'KeyE' : '' } : run.toMarker()
      if (!taped) {
        taped = true
        return { press: 'Space' }
      }
      if (shot() > upTo) return {}
      const { side, hold } = pilot(cue.text, tick)
      const press = hold && !held.hold ? 'KeyE' : ''
      held.hold = hold ? 'KeyE' : ''
      return { side, press, hold: held.hold }
    }
    for (const [i, kind] of (['pan', 'block', 'walk'] as const).entries()) {
      pilot = keynotePilot(kind)
      run.until(() => shot() === i + 2, direct(i + 1))
    }
    pilot = keynotePilot('cut')
    // Stay live while the copy walks in.
    let frames = 0
    run.fail(() => ++frames % 60 ? { hold: 'KeyE' } : { press: 'KeyE', hold: 'KeyE' })
    expect(run.attempt.errors).toBe(3)
    finishes(run, 'Retry shot 4', direct(4))
    expect((run.assignment as unknown as { tape: string }).tape).toBe('spent')
  })
})

describe('Everything Is Fine', () => {
  it('shows the time of the winning try after a timeout', () => {
    const run = mission(11)
    expect(run.assignment.job.id).toBe('incidentreview')
    run.fail()
    const failedMs = run.attempt.activeMs
    run.retry()
    const prompt = (text: string) => () => run.assignment.objective?.prompt === text
    run.until(prompt('Hold to stop feed'), () => ({ side: -1 }), 5)
    run.until(run.at('Move right'), () => ({ hold: 'KeyE' }), 5)
    run.until(prompt('Hold and move left'), () => ({ side: 1 }), 5)
    run.until(() => run.assignment.status === 'done', () => ({ side: -1, hold: 'KeyE' }), 30)
    const seconds = run.assignment.result.match(/^Service restored {2}· {2}Feed stopped {2}· {2}This\u00a0try\u00a0([\d.]+)\u00a0s$/)?.[1]
    expect(Number(seconds)).toBeCloseTo((run.attempt.activeMs - failedMs) / 1000, 1)
    expect(run.attempt.errors).toBe(1)
  })
})
