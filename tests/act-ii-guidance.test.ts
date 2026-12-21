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

it('keeps the budget and dispatch goal visible when the selected customer is already covered', () => {
  const { station, controls } = workstation(BoardBudget, { stage: 'fund', credits: [1, 1, 1], wave: 0, dispatches: [] })
  expect(station.work).toMatchObject({ goal: 'Place 2 extra credits', prompt: 'Fund Reliability' })
  station.interact(0)
  expect(station.work.goal).toBe('Place 1 more credit')
  station.interact(0)
  const goal = 'Send Miles to one open order'
  expect(station.work).toMatchObject({ goal, prompt: 'Already covered', seconds: 8 })
  station.interact(0)
  expect(station.work).toMatchObject({ goal, feedback: 'Switch to an open order.', seconds: 8 })
  expect(station.work.choices?.budget?.lanes.map(lane => lane.credits)).toEqual([3, 1, 1])
  controls.choice = 1
  station.interact(0)
  expect(station.work).toMatchObject({ goal: 'Miles is helping Pier Deli', detail: 'Waiting: Surf Club' })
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
    const cue = vi.mocked(hud['text']).mock.calls.find(([label]) => label === 'SEND NOW')!
    const action = vi.mocked(hud['text']).mock.calls.find(([label]) => label === 'Release batch')!
    const [x, top, w, h] = box.mock.calls.find(([, y, , , color]) => color === '#89f5c7' && y > hud['missionBottom'])!
    const [, meterTop] = box.mock.calls.find(([, , , , color]) => color === '#445463')!
    expect(cue[1]).toBeCloseTo(x + w / 2)
    expect(action[1]).toBeGreaterThan(x + w)
    expect(action[2]).toBeCloseTo(cue[2])
    expect(top + h).toBeLessThan(meterTop)
    expect(top).toBeGreaterThan(hud['missionBottom'])
  } finally {
    vi.unstubAllGlobals()
  }
})
