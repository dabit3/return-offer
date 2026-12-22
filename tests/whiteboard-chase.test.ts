import { afterEach, expect, it, vi } from 'vitest'
import { Replay } from '../server/replay/client'
import type { ReplayState } from '../server/replay/protocol'
import { Controls } from '../src/controls'
import { Interview } from '../src/interview'
import { batchSize, capture, tick } from '../src/story-input'

vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))

afterEach(() => vi.unstubAllGlobals())

type Emit = (type: string, event: object) => void

function player() {
  const handlers = new Map<string, (event: object) => void>()
  const target = {
    addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
    setPointerCapture: vi.fn(),
  }
  const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })) }
  vi.stubGlobal('window', target)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('HTMLButtonElement', class {})
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  vi.stubGlobal('innerWidth', 960)
  vi.stubGlobal('innerHeight', 540)
  const controls = new Controls(target as unknown as HTMLCanvasElement)
  const emit: Emit = (type, event) => handlers.get(type)!(event)
  return { controls, pad, emit }
}

const key = (emit: Emit, code: string, on = true) => emit(on ? 'keydown' : 'keyup', { code, preventDefault() {} })
const finger = (id: number, clientX: number, clientY: number) => ({ pointerType: 'touch', pointerId: id, clientX, clientY })
const keyboard = (forward: string, side?: string) => ({
  run({ emit }: ReturnType<typeof player>) {
    key(emit, forward)
    key(emit, 'ShiftLeft')
  },
  steer: side && (({ emit }: ReturnType<typeof player>, on: boolean) => key(emit, side, on)),
  act({ emit }: ReturnType<typeof player>, on: boolean) { key(emit, 'KeyE', on) },
})

const devices = {
  WASD: keyboard('KeyW', 'KeyD'),
  arrows: keyboard('ArrowUp', 'ArrowRight'),
  gamepad: {
    run({ pad }: ReturnType<typeof player>) {
      pad.axes[1] = -1
      pad.buttons[5].pressed = true
    },
    steer: undefined,
    act({ pad }: ReturnType<typeof player>, on: boolean) { pad.buttons[0].pressed = on },
  },
  touch: {
    run({ emit }: ReturnType<typeof player>) {
      emit('pointerdown', finger(1, 120, 400))
      emit('pointermove', finger(1, 120, 330))
    },
    steer: undefined,
    act({ emit, controls }: ReturnType<typeof player>, on: boolean) {
      const { x, y } = controls.touchLayout().get('KeyE')!
      emit(on ? 'pointerdown' : 'pointerup', finger(2, x, y))
    },
  },
}

// The briefing hands over control at 3.34 seconds. Voice lines end every seven.
async function play(device: keyof typeof devices, start: number) {
  const user = player()
  const { controls } = user
  const { run, steer, act } = devices[device]
  const server = new Replay()
  let sent = 0
  let state: ReplayState = { progress: { completed: ['localhost'], discovered: [] } as unknown as ReplayState['progress'], phase: 'ready' }
  try {
    for (let sequence = 0; sequence < 25 && (!sequence || state.phase === 'running'); sequence++) {
      const batch: number[][] = []
      for (let i = sequence * batchSize; i < (sequence + 1) * batchSize; i++) {
        const time = i * tick
        if (i === Math.round(start / tick)) run(user)
        if (steer && i === Math.round((start + 1) / tick)) steer(user, true)
        if (steer && i === Math.round((start + 1.3) / tick)) steer(user, false)
        if (time > start && i % 33 === 0) act(user, true)
        if (time > start && i % 33 === 3) act(user, false)
        controls.pollGamepad(tick)
        const line = i && i % 420 === 0 && i <= 8 * 420
        batch.push(capture(controls, Number(!!line), false))
        controls.endFrame()
      }
      // The client stops recording on the last frame of a mission. Find that
      // frame by letting the server play the final batch one step at a time.
      const steps = sequence < 18 ? [batch] : batch.map(frame => [frame])
      for (const step of steps) {
        if (sequence && state.phase !== 'running') break
        const result = await server.play({ ...state, id: device, batch: {
          action: sent ? 'play' : 'begin', sequence: sent, frames: step,
        } })
        if (result === 'restart') throw new Error('Replay lost the mission')
        state = result
        sent++
      }
    }
  } finally { server.close() }
  return state
}

it.each(['WASD', 'arrows', 'gamepad', 'touch'] as const)('verifies a clear with %s after three seconds of hesitation', async device => {
  const { progress, phase } = await play(device, 6.4)
  expect(phase).toBe('ready')
  expect(progress.completed).toEqual(['localhost', 'whiteboard'])
  expect(progress.runs!.whiteboard.activeMs).toBeLessThan(25_000)
}, 60_000)

it('verifies the same score for the arrow keys as for WASD', async () => {
  const [letters, arrows] = [await play('WASD', 5), await play('arrows', 5)]
  expect(arrows.progress.runs).toEqual(letters.progress.runs)
}, 60_000)

function chase(state: object, controls: object) {
  return Object.assign(Object.create(Interview.prototype), {
    phase: 'rolling', status: 'running', job: { name: 'Whiteboard Interview' }, at: 50, pace: 5, gust: 1.5,
    crew: {
      runner: { position: { x: 0, z: 0 }, speed: 0 },
      controls: Object.assign(Object.create(Controls.prototype), {
        held: new Set(), touchKeys: new Set(), padHeld: new Set(), padForward: 0, padSide: 0, ...controls,
      }),
    },
    board: { frame: { position: { x: 0, z: 12 } } }, ...state,
  }) as Interview
}

it('asks for a sprint on every device and always shows the gap', () => {
  expect(chase({}, {}).objective).toMatchObject({
    detail: 'Board 12 m ahead  ·  83 m of hill left', cue: { text: 'HOLD SHIFT + W / ↑ TO SPRINT', warning: true },
  })
  expect(chase({}, { gamepad: true }).objective!.cue!.text).toBe('HOLD RB + STICK UP TO SPRINT')
  expect(chase({}, { touch: true }).objective!.cue!.text).toBe('PUSH STICK FULLY UP TO SPRINT')
  const held = new Set(['ArrowUp', 'ShiftLeft'])
  expect(chase({}, { held }).objective!.cue).toEqual({ text: '12 m  /  KEEP SPRINTING', warning: true })
  expect(chase({ pace: -1 }, { held }).objective!.cue).toEqual({ text: '12 m  /  GAINING' })
  expect(chase({ phase: 'brief', clock: 2 }, {}).objective!.cue!.text).toBe('HOLD SHIFT + W / ↑ TO SPRINT')
  const near = chase({ board: { frame: { position: { x: 0, z: 3 } } } }, { held }).objective!
  expect(near).toMatchObject({ prompt: 'Grab the whiteboard', cue: { text: 'GRAB IT!' }, progress: 1 })
})

it('keeps the board on the pavement between bumps and hops it over each lip', () => {
  const position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }) } }
  const road = { halfWidth: 5, length: 200, sample: (s: number) => ({ x: s, z: 0 }) }
  const rotation = { set: vi.fn() }
  const mission = chase({ road, board: { frame: { position, rotation, rotateY() {} } } }, {})
  Object.assign(mission['crew'], { city: { ground: () => 3 } })
  const heights = Array.from({ length: 1100 }, (_, i) => {
    mission['at'] = 21.7 + i / 10
    mission['roll']()
    return position.y
  })
  expect(heights.every(y => y >= 3 && y < 3.2)).toBe(true)
  expect(Math.max(...heights)).toBeGreaterThan(3.05)
  expect(heights[0]).toBe(3)
  expect(rotation.set.mock.calls.flat().filter(value => typeof value === 'number').every(Number.isFinite)).toBe(true)
})
