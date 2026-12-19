import { expect, it } from 'vitest'
import { Street } from '../src/city'
import { staysOnSidewalk } from '../src/directions'

it('connects sidewalks around the same corner but not diagonally across traffic', () => {
  const inbound = new Street(['north', 'North', '', 2, 50, 20, 0, 0, -200, 0, 0])
  const outbound = new Street(['east', 'East', '', 2, 50, 20, 0, 0, 0, 200, 0])
  const start = { x: 6, z: -11 }
  expect(staysOnSidewalk(start, { x: 8, z: -6 }, [inbound, outbound])).toBe(true)
  expect(staysOnSidewalk(start, { x: 8, z: 6 }, [inbound, outbound])).toBe(false)
  expect(staysOnSidewalk(start, { x: 40, z: -6 }, [inbound, outbound])).toBe(false)
})
