import { expect, it, vi } from 'vitest'
import { bayShore } from '../src/surf'

it('encodes the surveyed bed around Bay viewpoints and reuses the grid between snaps', () => {
  const terrainHeight = vi.fn((x: number) => x < -1800 ? -5 : x < -1792 ? -0.5 : 5)
  const shore = bayShore({ terrainHeight })
  expect(shore.update({ x: -5500, z: -2000 })).toBeNull()
  expect(terrainHeight).not.toHaveBeenCalled()

  const texture = shore.update({ x: -1792, z: -5376 })!
  const data = texture.image.data!
  expect(shore.bounds.toArray()).toEqual([-2048, -5632, 1 / 512, 1])
  expect([data[0], data[124], data[128]]).toEqual([0, 112, 255])
  const version = texture.version
  expect(shore.update({ x: -1770, z: -5360 })).toBe(texture)
  expect(texture.version).toBe(version)

  expect(shore.update({ x: -1700, z: -5376 })).toBe(texture)
  expect(shore.bounds.x).toBe(-1920)
  expect(texture.version).toBe(version + 1)
  expect(shore.update({ x: -5500, z: -2000 })).toBe(texture)
  expect(shore.bounds.w).toBe(0)
})
