import { expect, it, vi } from 'vitest'
import type { Objective } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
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
  expect(station.work).toMatchObject({ goal, detail: '0 / 3 batches released', prompt: 'Release batch', cue: { text: 'HOLD' } })
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '0 / 3 batches released', feedback: 'Outside green · 2 misses until shutdown' })

  station.clock = 0.34 * 2.6
  expect(station.work.cue?.text).toBe('SEND NOW')
  station.interact(0)
  expect(station.work).toMatchObject({ goal, detail: '1 / 3 batches released', feedback: '', progress: 1 / 3 })

  station.interact(0)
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
