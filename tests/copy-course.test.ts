import { expect, it } from 'vitest'
import { backup, copies, CopyCourse, dayWidth, gates, pace } from '../src/copy-course'

const dt = 1 / 60

// Follows the on-screen direction after a reaction delay; returns the time taken and every hit.
function play(speed = pace, reaction = 0.25) {
  const course = new CopyCourse()
  const seen: string[] = []
  const hits: string[] = []
  for (let t = 0; t < 60; t += dt) {
    seen.push(course.direction)
    if (course.stage === 'rewind' && course.origin === backup) return { time: t, hits }
    if (course.begin(dt)) continue
    const way = seen.at(-1 - Math.round(reaction / dt)) ?? ''
    const dx = Number(way.includes('RIGHT')) - Number(way.includes('LEFT'))
    const dy = Number(way.includes('DOWN')) - Number(way.includes('UP'))
    const step = speed * dt / Math.max(1, Math.hypot(dx, dy))
    const p = course.constrain(course.position.x + dx * step, course.position.y + dy * step)
    const event = course.settle(p.x, p.y)
    if (event === 'gate' || event === 'purge') hits.push(event)
  }
  return { time: Infinity, hits }
}

it('is clean for a player who follows the prompts, and still clears for a slow one', () => {
  for (const reaction of [0, 0.1, 0.25]) expect(play(pace, reaction).hits).toEqual([])
  const slow = play(pace * 0.5)
  expect(slow.time).toBeLessThan(60)
  expect(slow.hits).toContain('purge')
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
