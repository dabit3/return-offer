import { expect, it } from 'vitest'
import { backup, copies, CopyCourse, dayWidth, halfDepth, sweepHalf, sweeps } from '../src/copy-course'

it('leaves every sweep a gap at one edge, but never a free straight run', () => {
  const course = new CopyCourse()
  for (const sweep of sweeps) {
    let top = 0, bottom = 0, frames = 0
    for (let t = 0; t < 7; t += 1 / 60, frames++) {
      const y = course.sweepAt(sweep, t)
      if (-1.9 < y - sweepHalf - 0.25) top++
      if (1.9 > y + sweepHalf + 0.25) bottom++
      expect(Math.abs(y) + sweepHalf).toBeLessThanOrEqual(halfDepth + 1e-9)
    }
    for (const open of [top, bottom]) {
      expect(open / frames).toBeGreaterThan(0.4)
      expect(open / frames).toBeLessThan(0.7)
    }
  }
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
