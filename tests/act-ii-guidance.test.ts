import { PerspectiveCamera } from 'three'
import { expect, it, vi } from 'vitest'
import type { Objective } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'
import { InviteLaunch } from '../src/invite-launch'
import { PublicBeta } from '../src/public-beta'

function workstation<T extends BoardBudget | PublicBeta>(mission: { prototype: T }, state: object) {
  const controls: Controls = Object.assign(Object.create(Controls.prototype), {
    pressed: (key: string) => key === 'KeyE', choice: 0,
  })
  const station = Object.assign(Object.create(mission.prototype), {
    crew: { controls, sound: { clear: vi.fn(), play: vi.fn() }, runner: { pose: vi.fn() } },
    status: 'running', hint: '', clock: 0, selected: 0, updateScreen: vi.fn(), ...state,
  }) as { work: Omit<Objective, 'title'>, interact(dt: number): void, clock: number, objective: Objective }
  return { controls, station }
}

it('keeps the launcher controls and target visible alongside a miss correction', () => {
  const run = new InviteLaunch()
  const { station } = workstation(PublicBeta, { run })
  const goal = 'Aim ahead of green cart 01.'
  const cue = station.work.cue
  expect(cue?.text).toContain('S pull back')
  expect(station.work.timing).toBeUndefined()
  run.advance(0, 0, 0, true)
  expect(station.work.cue?.text).toBe('INVITES IN FLIGHT')
  run.advance(1, 0, 0, false)
  expect(station.work).toMatchObject({ goal, cue, detail: '0 / 3 landed · 1 / 3 misses', feedback: 'Short. Pull farther back.' })
})

it('redirects a staffed window to the nearest line without hiding the timer or reserve', () => {
  const attempt = { activeMs: 0, errors: 0 }
  const { station } = workstation(BoardBudget, { attempt, stage: 'rush', wave: 2, hired: [0, 1], queue: [5, 4, 8],
    progress: [0, 0, 0], started: true, remaining: 14, serving: 0, backup: false, kit: { tokens: [0, 0, 0] },
    crew: { runner: { position: { x: 255.18, z: -4767.5 }, move() {} }, controls: { pressed: () => true }, sound: { play() {} } },
  })
  const guidance = {
    goal: 'Rush 3/3 · Serve every line', prompt: 'Already staffed', seconds: 14,
    cue: { text: 'RIGHT TO REFUNDS', warning: true }, detail: '17 customers waiting · 1 credit in reserve',
  }
  expect(station.work).toMatchObject(guidance)
  station.interact(0)
  expect(attempt.errors).toBe(1)
  expect(station.work).toMatchObject({ ...guidance, feedback: 'Staffed. Follow the gold rings.' })
})

it('keeps the aim and pull instructions between the touch controls at 667×262', () => {
  vi.stubGlobal('innerWidth', 667)
  vi.stubGlobal('innerHeight', 262)
  vi.stubGlobal('devicePixelRatio', 1)
  try {
    const { station, controls: input } = workstation(PublicBeta, { run: new InviteLaunch() })
    Object.assign(input, { touch: true })
    const objective = { title: 'Controlled Launch', ...station.work }
    const controls: Controls = Object.assign(Object.create(Controls.prototype), {
      touch: true, actionOnly: objective.actionOnly, monitor: objective.monitor,
    })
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
      mood: 'golden-hour', sound: 'on', objective,
    })
    expect(hud['text']).toHaveBeenCalledWith('Stick: aim & pull back   ·   ACT launch', expect.any(Number), expect.any(Number),
      expect.any(String), expect.any(String), 'center', expect.any(Number))
    const [left, top, width] = box.mock.calls.find(([, , , h, color]) => h > 24 && color === '#89f5c7')!
    const act = controls.touchLayout().get('KeyE')!
    expect(act?.text).toBe('ACT')
    expect((left + width) * hud['scale']).toBeLessThan(act.x - act.radius)
    expect(top * hud['scale']).toBeGreaterThan(innerHeight * .9)
    expect(hud['radar']).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
