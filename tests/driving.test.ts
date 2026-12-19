import { expect, it } from 'vitest'
import { cornering, throttle } from '../src/vehicle-motion'

const car = { acceleration: 7.2, limit: 39, steering: 0.56 }

it('keeps Space an effective stop in both directions without crossing zero', () => {
  expect(throttle(18, 1, true, true, 0, car, 0.5)).toBe(9)
  expect(throttle(-3, -1, true, true, 0, car, 0.5)).toBe(0)
  expect(throttle(12, 0, true, false, 0, car, 0.5)).toBeGreaterThan(6)
  expect(throttle(2, -1, false, true, 0, car, 0.5)).toBe(0)
})

it('limits lateral grip by surface and acceleration while preserving steering direction', () => {
  const dry = cornering(22, 2.7, 0.29, 0, true)
  const loose = cornering(22, 2.7, 0.29, 0, false)
  expect(dry.yawRate).toBeGreaterThan(loose.yawRate)
  expect(dry.grip).toBeGreaterThan(loose.grip)
  expect(cornering(22, 2.7, 0.29, 8, true).yawRate).toBeLessThan(dry.yawRate)
  expect(cornering(0, 2.7, 0.29, 0, true).yawRate).toBe(0)
  expect(cornering(-4, 2.7, 0.29, 0, true).yawRate).toBeLessThan(0)
})
