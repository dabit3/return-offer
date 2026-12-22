import { expect, it } from 'vitest'
import { damp } from '../src/math'
import { backup, copies, CopyCourse, dayWidth, gates, pace } from '../src/copy-course'

const dt = 1 / 60

// Follows the on-screen direction after a reaction delay; returns the time taken and every hit.
function play(speed = pace, reaction = 0.25) {
  const course = new CopyCourse()
  const seen: string[] = []
  const hits: string[] = []
  const v = { x: 0, y: 0 }
  for (let t = 0; t < 60; t += dt) {
    seen.push(course.direction)
    if (course.stage === 'rewind' && course.origin === backup) return { time: t, hits }
    if (course.begin(dt)) {
      v.x = v.y = 0
      continue
    }
    const way = seen.at(-1 - Math.round(reaction / dt)) ?? ''
    const dx = Number(way.includes('RIGHT')) - Number(way.includes('LEFT'))
    const dy = Number(way.includes('DOWN')) - Number(way.includes('UP'))
    // Miles keeps momentum, as Runner.move does.
    const top = speed / Math.max(1, Math.hypot(dx, dy)), accel = dx || dy ? 11 : 16
    v.x = damp(v.x, dx * top, accel, dt)
    v.y = damp(v.y, dy * top, accel, dt)
    const p = course.steer(course.position.x + v.x * dt, course.position.y + v.y * dt)
    const event = course.settle(p.x, p.y)
    if (event === 'gate' || event === 'purge') hits.push(event)
  }
  return { time: Infinity, hits }
}

it('is clean for a player who follows the prompts, and still clears for a slow one', () => {
  for (const reaction of [0, 0.1, 0.25]) expect(play(pace, reaction).hits).toEqual([])
  for (const reaction of [0.3, 0.4, 0.5]) expect(play(pace, reaction).time).toBeLessThan(30)
  const slow = play(pace * 0.5)
  expect(slow.time).toBeLessThan(60)
  expect(slow.hits).toContain('purge')
})

it('holds Miles in the open lane only briefly, even when his position rounds off centre', () => {
  const course = new CopyCourse()
  let t = 0
  for (; t < 3 && course.position.y > -2.5; t += dt) {
    course.begin(dt)
    const p = course.steer(0, course.position.y - pace * dt)
    course.settle(0, p.y + 1e-9)
  }
  expect(t).toBeGreaterThan(0.9)
  expect(t).toBeLessThan(1.1)
})

it('lets Miles go back for a copy he ran past, through gates that stay down', () => {
  const course = new CopyCourse()
  course.settle(20 * dayWidth, -1.9)
  for (const [day, lane] of [[24, 1.9], [27, 0], [29, 0]]) course.settle(day * dayWidth, lane)
  course.settle(28.9 * dayWidth, 0)
  for (let t = 0; t < 20; t += dt) course.begin(dt)
  expect(course.direction).toBe('LEFT')
  let event
  for (let at = 28.9 * dayWidth; !event && at > 0; at -= 0.08) {
    expect(course.begin(dt)).toBe(false)
    event = course.settle(at, 0)
  }
  expect(event).toBe(copies[1])
  expect(course.gate).toEqual({ day: 24, lane: 1.9 })
  expect(course.passed.has(course.gate!)).toBe(false)
})

it('never lets a straight run through', () => {
  for (const { length } of [gates.trace, gates.rewind]) expect(length).toBeGreaterThan(2)
  for (const lane of copies.map(copy => copy.lane)) {
    expect(gates.trace.some(gate => gate.lane !== lane)).toBe(true)
    expect(gates.rewind.some(gate => gate.lane !== lane)).toBe(true)
  }
})

it('keeps the prompt still while Miles stands still, and gives ground back after each catch', () => {
  const course = new CopyCourse()
  course.settle(2 * dayWidth, 0)
  const { direction, gate } = course
  let catches = 0, last = -Infinity
  for (let t = 0; t < 12; t += dt) {
    if (!course.begin(dt) && course.settle(course.position.x, course.position.y) === 'purge') {
      expect(t - last).toBeGreaterThan(2)
      last = t
      catches++
    }
    expect(course.direction).toBe(direction)
    expect(course.gate).toBe(gate)
  }
  expect(catches).toBeGreaterThan(1)
})

it('waits for the first steps, and stops short of the finish', () => {
  const course = new CopyCourse()
  for (let t = 0; t < 20; t += dt) course.begin(dt)
  expect(course.settle(0, 0)).toBeUndefined()
  course.settle(30 * dayWidth, 1)
  for (let t = 0; t < 20; t += dt) course.begin(dt)
  expect(course.settle(30 * dayWidth, 1)).toBeUndefined()
})

it('turns to the rewind only after all three endings are checked', () => {
  const course = new CopyCourse()
  for (const copy of [copies[1], backup, copies[0]]) {
    expect(course.stage).toBe('trace')
    expect(course.settle(Math.min(30, copy.expires) * dayWidth, copy.lane)).toBe(copy)
  }
  expect(course.stage).toBe('rewind')
  expect(course.expiry(backup)).toBe(Infinity)
  course.verify(9)
  expect(course.day).toBe(30)
  expect(copies.every(copy => course.expiry(copy) <= 30)).toBe(true)
})
