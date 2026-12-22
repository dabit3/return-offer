import { expect, it } from 'vitest'
import { CrewLines, helperLine, lineLimit, patience, plans, quarter, reserve } from '../src/crew-lines'

// Serve whichever line has waited longest, teleporting between counters.
function play(run: CrewLines, fps = 60, bursts = false) {
  for (let i = 0; i < 120 * fps && !run.done && run.walkouts < 3; i++) {
    if (bursts && run.lines.some(line => line.length >= 2)) run.rent()
    run.advance(1 / fps, run.busiest)
  }
  return run
}

it('opens with the cash and backlog Not a Feature left behind', () => {
  expect(new CrewLines()).toMatchObject({ openingCash: 720, backlog: 0, slow: undefined })
  expect(new CrewLines({ buyer: false })).toMatchObject({ openingCash: 720, backlog: 0 })
  for (const [deferred, crews, line, month, backlog] of [
    ['dispatch', 8, 0, 1, 1], ['dispatch', 20, 0, 1, 2], ['shift', 16, 2, 2, 2], ['shift', 28, 2, 2, 3],
  ] as const) {
    const run = new CrewLines({ buyer: true, deferred, crews })
    expect(run).toMatchObject({ openingCash: 840, backlog, slow: { line, month } })
    run.open(plans[1])
    expect(run.lines[line]).toHaveLength(backlog)
    expect(run.queued).toBe(backlog)
  }
  // A tampered save cannot add crews or skip the backlog.
  expect(new CrewLines({ buyer: true, deferred: 'shift', crews: 3 } as never).backlog).toBe(0)
})

it('lets only the cloud plan rent bursts and never spends the last year of runway', () => {
  const hire = new CrewLines({ buyer: true, deferred: 'shift', crews: 28 })
  hire.open(plans[0])
  expect(hire.helper).toBe(true)
  expect(hire.rent()).toBe(false)
  const cloud = new CrewLines({ buyer: true, deferred: 'shift', crews: 28 })
  cloud.open(plans[1])
  expect(cloud.bursts).toBe(6)
  let rented = 0
  for (let i = 0; i < 60 * 60 && !cloud.done; i++) {
    if (cloud.rent()) rented++
    cloud.advance(1 / 60, cloud.busiest)
  }
  expect(rented).toBe(6)
  expect(cloud.cash).toBe(reserve)
})

it('walks crews out when nobody serves them and caps each line', () => {
  const run = new CrewLines()
  run.open(plans[1])
  for (let i = 0; i < 60 * 20; i++) run.advance(1 / 60, -1)
  expect(run.walkouts).toBeGreaterThanOrEqual(3)
  for (const line of run.lines) expect(line.length).toBeLessThanOrEqual(lineLimit)
  const helped = new CrewLines()
  helped.open(plans[0])
  for (let i = 0; i < 60 * 20; i++) helped.advance(1 / 60, -1)
  expect(helped.served).toBeGreaterThan(0)
  expect(helped.lines[helperLine]).toHaveLength(0)
})

it.each([
  [undefined, 0, 'Quarter hire', 230, 540],
  [undefined, 1, 'Flex cloud', 230, 600],
  [{ buyer: true, deferred: 'dispatch', crews: 8 } as const, 0, 'Quarter hire', 238, 660],
  [{ buyer: true, deferred: 'shift', crews: 28 } as const, 1, 'Flex cloud', 258, 720],
])('clears the quarter with %o and plan %i', (sprint, plan, name, crews, cash) => {
  const run = play(new CrewLines(sprint))
  expect(run.served).toBe(0)
  run.open(plans[plan])
  play(run)
  expect(run).toMatchObject({ done: true, walkouts: 0, crews, cash })
  expect(run.plan!.name).toBe(name)
  expect(run.progress).toBe(1)
})

it('plays the same quarter at any frame rate', () => {
  const results = [15, 30, 60, 144].map(fps => {
    const run = new CrewLines({ buyer: true, deferred: 'dispatch', crews: 20 })
    run.open(plans[1])
    play(run, fps, true)
    return [run.served, run.walkouts, run.cash]
  })
  for (const result of results) expect(result).toEqual(results[0])
  expect(quarter.every(month => month.arrivals.every(([at]) => at < patience))).toBe(true)
})

it('gives the rest of a line time after one crew walks out', () => {
  const walked: number[] = []
  const run = new CrewLines({ buyer: true, deferred: 'shift', crews: 28 },
    { joined() {}, served() {}, walked: line => walked.push(line) })
  run.open(plans[1])
  while (!walked.length) run.advance(1 / 60, -1)
  expect(walked).toEqual([2])
  expect(run.urgent(2)).toBe(false)
})

it('keeps the other counters busy while one line is full', () => {
  const joined: number[] = []
  const run = new CrewLines(undefined, { joined: line => joined.push(line), served() {}, walked() {} })
  run.open(plans[1])
  // Clear Renewals, then leave Dispatch alone until it holds an arrival back.
  while (run.month === 0) run.advance(1 / 60, run.busiest)
  joined.length = 0
  for (let i = 0; i < 6.9 * 60; i++) run.advance(1 / 60, run.lines[1].length ? 1 : 2)
  expect(run.walkouts).toBe(0)
  expect(run.lines[0]).toHaveLength(lineLimit)
  expect(joined.filter(line => line === 1)).toHaveLength(3)
})

// Follow the oldest line, seeing each change late, at walking distance.
it.each([0, 1])('forgives a player who reacts two seconds late with plan %i', plan => {
  const posts = [-4.4, 0, 4.4], seen: number[] = []
  const run = new CrewLines({ buyer: true, deferred: 'shift', crews: 28 })
  run.open(plans[plan])
  let x = 0
  while (!run.done && run.walkouts < 3) {
    seen.push(run.busiest)
    const target = seen[Math.max(0, seen.length - 61)]
    if (target >= 0) x += Math.max(-0.15, Math.min(0.15, posts[target] - x))
    run.advance(1 / 30, posts.findIndex(post => Math.abs(post - x) < 1.3))
  }
  expect(run.done).toBe(true)
})
