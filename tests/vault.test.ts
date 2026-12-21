import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { fortPointAt } from '../src/fort-point'
import { fortOrigin, grid } from '../src/vault'
import { vaultLight } from '../src/vault-light'

it('registers the baked volume with the rotated fort and its floor height', () => {
  const { toGrid } = vaultLight()
  const { first, spacing } = grid
  for (const cell of [new Vector3(), new Vector3(2, 1, 11), grid.size.clone().subScalar(1)]) {
    const p = cell.clone().multiply(spacing).add(first)
    const { x, z } = fortPointAt(p.x, p.z)
    const sample = new Vector3(x, fortOrigin.y + p.y, z).applyMatrix4(toGrid.value)
    expect(sample.distanceTo(cell)).toBeLessThan(1e-8)
  }
})

it('keeps indirect light in the covered passage independently of direct sky', () => {
  const { data, width, height, depth } = vaultLight().vault.value.image
  expect(data!.length).toBe(4 * width * height * depth)
  const sample = (z: number) => {
    const index = ((z * height + 1) * width + 2) * 4
    return Array.from(data!.slice(index, index + 4))
  }
  const middle = sample(11)
  const outside = sample(grid.size.z - 1)
  expect(middle[3]).toBeLessThan(outside[3])
  const lamps = sample(grid.size.z + 11)
  expect(lamps[0]).toBeGreaterThan(lamps[2])
  expect(lamps[2]).toBeGreaterThan(0)
})
