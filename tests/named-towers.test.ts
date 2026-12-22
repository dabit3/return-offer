import { readFile } from 'node:fs/promises'
import { beforeAll, expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { duplicateOutline, namedTower, namedTowers, planRing } from '../src/named-towers'

let city: City

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  city = await City.load()
}, 60_000)

it('attaches every named profile to exactly one surveyed footprint', () => {
  const found = new Map<string, number>()
  for (const block of city.blocks.values()) {
    for (const b of block.buildings) {
      const tower = namedTower(b)
      if (tower) found.set(tower.name, (found.get(tower.name) ?? 0) + 1)
    }
  }
  expect(namedTowers.length).toBeGreaterThan(80)
  for (const tower of namedTowers) expect(found.get(tower.name), tower.name).toBe(1)
  expect(new Set(namedTowers.map(t => t.name)).size).toBe(namedTowers.length)
})

it('keeps each profile within its surveyed height and contiguous from the ground', () => {
  for (const tower of namedTowers) {
    expect(tower.tiers[0].from, tower.name).toBe(0)
    expect(tower.tiers[0].size, tower.name).toBeUndefined()
    for (const tier of tower.tiers) {
      expect(tier.to, tower.name).toBeGreaterThan(tier.from)
      expect(tier.to, tower.name).toBeLessThanOrEqual(1)
    }
  }
})

it('draws a sized plan around its centre and scales a mapped one', () => {
  const square = planRing({ size: [10, 4] }, [], { x: 5, z: 5 })
  expect(square.map(p => [p.x, p.z])).toEqual([[10, 7], [10, 3], [0, 3], [0, 7]])
  const shrunk = planRing({}, [{ x: 0, z: 0 }, { x: 4, z: 0 }], { x: 2, z: 0 }, .5)
  expect(shrunk).toEqual([{ x: 1, z: 0 }, { x: 3, z: 0 }])
  expect(duplicateOutline({ x: 2714.75, z: -1857.5 })).toBe(true)
})
