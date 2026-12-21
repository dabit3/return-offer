import { expect, it } from 'vitest'
import { readProgress } from '../src/career'
import { plans, reserve, RunwayForecast } from '../src/runway-forecast'
import { sprintDemand } from '../src/sprint'

it.each([undefined, { buyer: false }, { buyer: true, deferred: 'dispatch', crews: 28 }])(
  'starts without a buyer bonus or backlog for %j', sprint => {
    const progress = readProgress(JSON.stringify({ completed: ['notafeature'], sprint }))
    const run = new RunwayForecast(progress.sprint)
    expect(run).toMatchObject({ openingCash: 720, waiting: 0, deferred: 0 })
    expect(run.outage).toBeUndefined()
    expect(plans.map(plan => run.boostBudget(plan))).toEqual([4, 8])
  },
)

it.each(['dispatch', 'shift'] as const)('honors the shipped %s count, including a missed pilot fix', deferred => {
  const first = deferred === 'dispatch' ? 'shift' : 'dispatch'
  for (const days of [30, 90] as const) {
    const crews = sprintDemand({ days, first }).crews[deferred]
    const run = new RunwayForecast({ buyer: true, deferred, crews })
    expect(run).toMatchObject({ openingCash: 840, waiting: crews, deferred: crews })
    expect(plans.map(plan => run.boostBudget(plan))).toEqual([12, 16])
  }
})

it.each([
  ['dispatch', 20, 6, 'Dispatch jam'],
  ['shift', 28, 14, 'Shift gap'],
] as const)('stalls base service for a deferred %s, even after clearing the opening queue', (deferred, crews, start, name) => {
  const run = new RunwayForecast({ buyer: true, deferred, crews })
  run.plan = plans[1]
  expect(run.warning).toBe(name + ' in ' + start.toFixed(1) + 's')
  expect(run.advance(start - .5, true)).toBeUndefined()
  expect(run.deferred).toBe(0)
  expect(run.advance(1, false)).toBeUndefined()
  expect(run.stalled).toBe(true)
  expect(run.capacity(run.plan)).toBe(0)
  expect(run.waiting).toBe(deferred === 'dispatch' ? 12 : 7)
  expect(run.warning).toBe(name + ' · boost now')
  expect(run.advance(1.5, true)).toBeUndefined()
  expect(run.stalled).toBe(false)
  expect(run.warning).toBeUndefined()
  expect(run.advance(.1, false)).toBeUndefined()
  expect(run.capacity(run.plan)).toBe(run.plan.capacity)
})

it.each(plans)('can cover either interrupted quarter on $name without double counting a crew', plan => {
  for (const deferred of ['dispatch', 'shift'] as const) {
    const crews = deferred === 'dispatch' ? 20 : 28
    const run = new RunwayForecast({ buyer: true, deferred, crews })
    run.plan = plan
    for (const boost of [true, true, false, true, false, true, false, true, false]) {
      expect(run.advance(2, boost)).toBeUndefined()
    }
    expect(run).toMatchObject({ servedCrews: crews + 210, remaining: 0, waiting: 0 })
    expect(run.cash).toBeGreaterThanOrEqual(reserve)
  }
})

it.each(plans)('can lose crews or burn the reserve on $name', plan => {
  const unattended = new RunwayForecast()
  unattended.plan = plan
  expect(unattended.advance(18, false)).toMatch(/crews walked/)
  const overspend = new RunwayForecast()
  overspend.plan = plan
  expect(overspend.advance(overspend.boostLeft, true)).toBeUndefined()
  expect(overspend.cash).toBe(reserve)
  expect(overspend.advance(.01, true)).toMatch(/Under 12 months/)
})

it('keeps a residual queue across slow readings and rejects a nonempty close', () => {
  const run = new RunwayForecast()
  run.plan = plans[0]
  run.advance(6, false)
  run.advance(.4, true)
  expect(run.advance(5.6, false)).toBeUndefined()
  expect(run.waiting).toBe(34)
  expect(run.advance(7, false)).toContain('2 crews waiting')
})

it('can finish on flex cloud without a buyer at multiple frame rates', () => {
  for (const fps of [2, 30, 60]) {
    const run = new RunwayForecast()
    run.plan = plans[1]
    for (let i = 0; i < 18 * fps; i++) {
      const t = i / fps
      const boost = t % 4 >= 2 && t < 15.5
      expect(run.advance(1 / fps, boost)).toBeUndefined()
    }
    expect(run).toMatchObject({ waiting: 0, remaining: 0, servedCrews: 210 })
    expect(run.cash).toBeCloseTo(487.5)
  }
})
