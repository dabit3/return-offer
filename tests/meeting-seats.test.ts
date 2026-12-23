import { expect, it, vi } from 'vitest'
import type { Controls } from '../src/controls'
import { MeetingDemo } from '../src/meeting-demo'
import { directions, floorPlan, MeetingSeats, replaySeats, type Direction } from '../src/meeting-seats'
import { Pitch } from '../src/pitch'

it('slides both bots together, then parks one against partitions while the other steers', () => {
  const game = new MeetingSeats()
  expect(game.preview('U')).toEqual([3, 1])
  expect(game.bots).toEqual([10, 29])
  expect(game.move('U')).toBe('demo')
  expect(game.move('R')).toBe('moved')
  expect(game.bots).toEqual([6, 5])
  expect(game.move('R')).toBe('blocked')
  expect(game.moves).toBe('UR')
  expect(game.move('D')).toBe('traction')
  expect(game.seated).toBe(1)
  game.move('L')
  game.move('D')
  expect(game.bots).toEqual([17, 19])
  expect(game.move('L')).toBe('model')
  expect(game.seated).toBe(2)
})

it('undo restores both positions without billing a second first seat', () => {
  const game = new MeetingSeats()
  expect(game.move('Z')).toBe('blocked')
  for (const slide of ['U', 'R', 'D', 'Z'] as const) game.move(slide)
  expect(game.bots).toEqual([6, 5])
  expect(game.seated).toBe(0)
  expect(game.move('D')).toBe('moved')
  expect(replaySeats(game.moves + 'LDL')).toBe('model')
  expect(replaySeats('URRDLDL')).toBeUndefined()
  expect(replaySeats('URDLDLZ')).toBeUndefined()
})

it('every reachable solution needs a one-seat invoice and at least six real slides', () => {
  const queue = [new MeetingSeats()]
  const seen = new Set<string>()
  let shortest = Infinity
  for (const game of queue) {
    const key = game.bots.join(',')
    if (seen.has(key)) continue
    seen.add(key)
    for (const dir of Object.keys(directions) as Direction[]) {
      const bots = game.preview(dir)
      expect(bots[0]).not.toBe(bots[1])
      for (const cell of bots) expect(floorPlan[cell]).toMatch(/[.ABS]/)
      const next = new MeetingSeats()
      next.bots = bots
      next.moves = game.moves + dir
      if (next.seated === 2) {
        expect(game.seated).toBe(1)
        shortest = Math.min(shortest, next.moves.length)
      } else if (next.moves.length === 1) expect(next.seated).toBe(0)
      if (next.seated !== 2) queue.push(next)
    }
  }
  expect(shortest).toBe(6)
})

function controls(key = '', steering = 0, forward = 0) {
  return { pressed: (...codes: string[]) => codes.includes(key), steering, forward } as Controls
}

it.each([
  ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowLeft'],
  ['KeyW', 'KeyD', 'KeyS', 'KeyA', 'KeyS', 'KeyA'],
])('requires directional inputs, not confirmations, starting with %s', (...keys) => {
  const demo = new MeetingDemo()
  expect(demo.update(.2, controls('KeyE'))).toBe('blocked')
  expect(demo.game.moves).toBe('')
  expect(keys.map(key => demo.update(.2, controls(key)))).toEqual([
    'demo', 'moved', 'traction', 'moved', 'moved', 'model',
  ])
  expect(demo.game.seated).toBe(2)
})

it('plays quick directional taps in order while both bots are sliding', () => {
  const demo = new MeetingDemo()
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA', 'KeyS', 'KeyA']) demo.update(.04, controls(key))
  for (let i = 0; i < 5; i++) demo.update(.2, controls())
  expect(demo.game.moves).toBe('URDLDL')
  expect(demo.game.seated).toBe(2)
})

it('counts only parked bots during travel, including when undoing a slide onto or off a seat', () => {
  const demo = new MeetingDemo()
  const slide = (key: string) => demo.update(.2, controls(key))
  slide('KeyW')
  slide('KeyD')
  expect(slide('KeyS')).toBe('traction')
  expect(demo.parked).toEqual([false, false])
  demo.update(.09, controls())
  expect(demo.parked).toEqual([false, false])
  demo.update(.09, controls())
  expect(demo.parked).toEqual([false, true])
  slide('KeyE')
  expect(demo.parked).toEqual([false, true])
  demo.update(.09, controls())
  expect(demo.parked).toEqual([false, false])
  slide('KeyS')
  slide('KeyW')
  slide('KeyE')
  demo.update(.09, controls())
  expect(demo.parked).toEqual([false, false])
  demo.update(.09, controls())
  expect(demo.parked).toEqual([false, true])
})

it('verifies the winning input immediately but shows the win only on arrival, even at the deadline', () => {
  const demo = new MeetingDemo()
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA', 'KeyS']) demo.update(.2, controls(key))
  demo.update(.2, controls())
  const crew = { controls: controls('KeyA'), sound: { play: vi.fn() } }
  const raise = { play: vi.fn() }
  const say = vi.fn()
  const pitch: Pitch = Object.assign(Object.create(Pitch.prototype), {
    crew, demo, raise, say, present: vi.fn(), phase: 'demo', remaining: .02,
  })
  pitch['play'](.01)
  expect(raise.play).toHaveBeenCalledWith('model', 'URDLDL')
  crew.controls = controls()
  for (const dt of [0, .09, .08]) {
    pitch['play'](dt)
    expect(pitch['task'].goal).toBe('Seat both bots')
    expect(demo.parked).toEqual([false, true])
    expect(say).not.toHaveBeenCalled()
  }
  pitch['play'](.02)
  expect(pitch['task'].goal).toBe('Seat both bots. You can bill for both.')
  expect(demo.parked).toEqual([true, true])
  expect(say).toHaveBeenCalledWith(17, 18)
  expect(raise.play).toHaveBeenCalledTimes(1)
})

it('undo cancels a queued winning slide before it can finish the pitch', () => {
  const demo = new MeetingDemo()
  for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA', 'KeyS']) demo.update(.2, controls(key))
  demo.update(.04, controls('KeyA'))
  demo.update(.04, controls('KeyE'))
  demo.update(.2, controls())
  expect(demo.game.moves).toBe('URDLD')
  expect(demo.game.seated).toBe(1)
  expect(demo.update(.2, controls('KeyA'))).toBe('model')
})

it('previews a swipe before release, undoes by action and debounces a held stick', () => {
  const demo = new MeetingDemo()
  const touch = controls()
  touch.dragArea = { x: 0, y: 0, width: 300, height: 220 }
  touch.swipe = { id: 0, startX: .5, startY: .5, x: .56, y: .2 }
  expect(demo.update(.2, touch)).toBeUndefined()
  expect(demo.aiming).toBe('U')
  touch.swipe.ended = true
  expect(demo.update(.2, touch)).toBe('demo')
  demo.update(.2, controls('KeyE'))
  expect(demo.game.canUndo).toBe(false)
  expect(demo.update(.2, controls('', .12, 1))).toBe('moved')
  expect(demo.update(.2, controls('', .12, 1))).toBeUndefined()
  expect(demo.update(.2, controls('', 1, 0))).toBe('moved')
  expect(demo.game.bots).toEqual([6, 5])
})

it('teaches the shared slide, then parking one bot, in a two-move warm-up nobody can get stuck in', () => {
  const demo = new MeetingDemo({ warmup: true })
  expect(demo.update(.2, controls('KeyS'))).toBe('blocked')
  demo.update(.2, controls())
  expect(demo.nudge).toBe('R')
  const [a, b] = demo.game.bots
  demo.update(.2, controls('ArrowRight'))
  expect(demo.game.bots[0]).not.toBe(a)
  expect(demo.game.bots[1]).not.toBe(b)
  expect(demo.game.seated).toBe(1)
  demo.update(.2, controls())
  expect(demo.nudge).toBe('D')
  const parked = demo.game.bots[0]
  demo.update(.2, controls('ArrowDown'))
  expect(demo.game.bots[0]).toBe(parked)
  expect(demo.game.seated).toBe(2)
})

it('hints one useful slide only after a spell without progress, then sooner if the player is still stuck', () => {
  const demo = new MeetingDemo()
  demo.update(11.9, controls())
  expect(demo.nudge).toBeUndefined()
  demo.update(.2, controls())
  expect(demo.nudge).toBe('U')
  demo.update(.2, controls('KeyW'))
  expect(demo.nudge).toBeUndefined()
  demo.update(5.9, controls())
  expect(demo.nudge).toBeUndefined()
  demo.update(.2, controls())
  expect(demo.nudge).toBe('R')
})

it('leads from every reachable position to both seats', () => {
  const queue = [new MeetingSeats()]
  const seen = new Set<string>()
  for (const game of queue) {
    if (seen.has(game.bots.join()) || game.seated === 2) continue
    seen.add(game.bots.join())
    const { steps, first } = game.route
    for (const dir of Object.keys(directions) as Direction[]) {
      const next = new MeetingSeats()
      next.bots = game.preview(dir)
      if (dir === first) expect(next.route.steps).toBe(steps - 1)
      queue.push(next)
    }
  }
})

function mission(failedBefore = false) {
  const crew = { controls: controls(), sound: { play: vi.fn(), speaking: false } }
  const raise = { play: vi.fn() }
  const attempt = { activeMs: 0, errors: 0 }
  const pitch: Pitch = Object.assign(Object.create(Pitch.prototype), {
    crew, raise, attempt, failedBefore, say: vi.fn(), present: vi.fn(), phase: 'intro', remaining: 60, clock: 0,
    status: 'running', elapsed: 0,
  })
  const step = (dt: number, input = controls()) => {
    crew.controls = input
    pitch.step(dt, 0)
  }
  step(.1)
  return { pitch, raise, attempt, step }
}

it.each(['keys', 'stick', 'swipe'])('keeps the warm-up out of the clock, the score and the receipt with %s', input => {
  const { pitch, raise, attempt, step } = mission()
  const move = (key: string, x: number, y: number) => {
    if (input === 'keys') return controls(key)
    if (input === 'stick') return controls('', x, -y)
    return Object.assign(controls(), {
      dragArea: { x: 0, y: 0, width: 300, height: 220 },
      swipe: { id: 0, startX: .5, startY: .5, x: .5 + x * .3, y: .5 + y * .3, ended: true },
    })
  }
  expect(pitch['task']).toEqual(expect.not.objectContaining({ seconds: expect.anything() }))
  expect(pitch['task'].goal).toBe('Warm-up: seat both bots')
  step(30)
  step(.2, move('KeyA', -1, 0))
  step(.2)
  step(.2, move('KeyD', 1, 0))
  step(.2)
  step(.2, move('KeyS', 0, 1))
  // Keep holding a stick through the handover: it must not slide the real board.
  const held = input === 'stick' ? move('', 0, 1) : controls()
  for (let i = 0; i < 12; i++) step(.2, held)
  expect(pitch['task']).toMatchObject({ goal: 'Seat both bots', seconds: 60 })
  expect(attempt.errors).toBe(0)
  expect(raise.play).not.toHaveBeenCalled()
  const { activeMs } = attempt
  expect(activeMs).toBeLessThan(1000)
  step(5, held)
  expect(pitch['task'].seconds).toBe(60)
  expect(attempt.activeMs).toBeCloseTo(activeMs + 5000)
  step(.2)
  step(.2, move('KeyW', 0, -1))
  expect(raise.play).toHaveBeenCalledWith('demo', 'U')
  step(1)
  expect(pitch['task'].seconds).toBeCloseTo(59)
})

it('skips the warm-up on a retry', () => {
  expect(mission(true).pitch['task'].goal).toBe('Seat both bots')
})
