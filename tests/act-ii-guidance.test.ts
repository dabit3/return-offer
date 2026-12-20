import { PerspectiveCamera } from 'three'
import { expect, it, vi } from 'vitest'
import type { Objective } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'
import { PublicBeta } from '../src/public-beta'

function workstation<T extends BoardBudget | PublicBeta>(mission: { prototype: T }, state: object) {
  const controls = { pressed: (key: string) => key === 'KeyE', choice: 0 }
  const station = Object.assign(Object.create(mission.prototype), {
    crew: { controls, sound: { clear: vi.fn(), play: vi.fn() }, runner: { pose: vi.fn() } },
    status: 'running', hint: '', clock: 0, selected: 0, updateScreen: vi.fn(), ...state,
  }) as { work: Omit<Objective, 'title'>, interact(dt: number): void, clock: number, objective: Objective }
  return { controls, station }
}

it('keeps the launch instructions visible on a miss and updates the batch count on success', () => {
  const { station } = workstation(PublicBeta, { job: { name: 'Controlled Launch' }, batch: 0, misses: 0 })
  const goal = 'Release 3 batches. Wait for green.'
  const feedback = 'Last release missed green · 2 misses left until shutdown'
  expect(station.work).toMatchObject({ goal, detail: '0 / 3 batches released', prompt: 'Release batch', cue: { text: 'HOLD' } })
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '0 / 3 batches released', feedback })

  station.clock = 0.34 * 2.6
  expect(station.work.cue?.text).toBe('SEND NOW')
  expect(station.work.feedback).toBe(feedback)
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '1 / 3 batches released', feedback: '', progress: 1 / 3 })

  station.interact(0)
  expect(station.work.feedback).toBe('Last release missed green · 1 miss left until shutdown')
  station.interact(0)
  expect(station.objective).toMatchObject({ goal, prompt: 'Retry mission' })
})

it('keeps all funding targets and the balance visible after an invalid allocation', () => {
  const { station, controls } = workstation(BoardBudget, { allocation: 0, left: 6 })
  const goal = 'Reliability 2 · Support 2 · Growth 1 · Reserve 1'
  const detail = '6 credits left · Reliability needs 2'
  expect(station.work).toMatchObject({ goal, detail, prompt: 'Fund Reliability' })
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail, feedback: 'Too little for reliability.' })
  controls.choice = 2
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail, feedback: 'That would leave too few credits.' })
  controls.choice = 1
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '4 credits left · Support needs 2', feedback: '' })
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '2 credits left · Growth needs 1', prompt: 'Fund Growth' })
})

it('keeps the green launch cue clear of the timing bar and action prompt at 667×262 on touch', () => {
  vi.stubGlobal('innerWidth', 667)
  vi.stubGlobal('innerHeight', 262)
  vi.stubGlobal('devicePixelRatio', 1)
  try {
    const { station } = workstation(PublicBeta, { batch: 0, misses: 0 })
    station.interact(0)
    station.clock = 0.34 * 2.6
    const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch: true, actionOnly: true })
    const box = vi.fn<(x: number, y: number, w: number, h: number, color: string) => void>()
    const hud: Hud = Object.assign(Object.create(Hud.prototype), {
      controls, soundButton: { dataset: { state: 'on' } },
      canvas: { parentElement: { style: { setProperty: vi.fn() } } },
      c: {
        setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), scale: vi.fn(),
        createLinearGradient: () => ({ addColorStop: vi.fn() }), fillRect: vi.fn(),
        measureText: () => ({ width: 100 }),
      },
      radar: vi.fn(), box, text: vi.fn(),
    })
    hud['resize']()
    hud.draw({
      obscura: false, camera: new PerspectiveCamera(), person: { x: 0, z: 0 }, yaw: 0,
      route: [], ready: false, remaining: 0, title: '', street: '', district: '', time: 0,
      mood: 'golden-hour', sound: 'on', objective: { title: 'Controlled Launch', ...station.work },
    })
    expect(hud['text']).toHaveBeenCalledWith('SEND NOW', expect.any(Number), expect.any(Number),
      expect.any(String), expect.any(String), 'center', expect.any(Number))
    const [, cueTop] = box.mock.calls.find(([, , , h, color]) => h === 46 && color === '#89f5c7')!
    for (const height of [40, 48]) {
      const [, top] = box.mock.calls.find(([, , , h, color]) => h === height && color === 'rgba(13,17,18,0.84)')!
      expect(cueTop).toBeGreaterThan(top + height)
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
