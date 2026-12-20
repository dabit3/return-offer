import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { host } from '../src/demo-day'
import {
  buildFounderYacht,
  FounderYacht,
  founderSpot,
  ipoBellSpot,
  yachtDock,
  yachtWaterSpot,
} from '../src/founder-yacht'
import { distance } from '../src/math'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
    animate() {}
  },
  contact: () => new Mesh(),
}))
vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(undefined, new MeshStandardMaterial()),
}))

let city: City
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

describe('Exited Founder Yacht & Brass IPO Bell', () => {
  it('places the pier encounter on flat Fisherman Wharf land, yacht in deep water, clear of roads and Pier 39 pitch', () => {
    const encounter = new FounderYacht()
    const collision = new Collision(city)
    const update = buildFounderYacht(new Group(), {} as Assets, city, collision, encounter)
    update(0, encounter.place)

    expect(encounter.place).toMatchObject({ id: 'founder-yacht', type: 'place', area: "Fisherman's Wharf" })
    expect(collision.blocked(encounter.place)).toBe(false)
    expect(city.ground(encounter.place)).toBeGreaterThan(2)
    expect(city.ground(ipoBellSpot)).toBeGreaterThan(2)
    expect(city.ground(founderSpot)).toBeGreaterThan(2)
    expect(city.ground(yachtWaterSpot)).toBeLessThan(-1)

    expect(collision.building(encounter.place, 4)).toBeUndefined()
    expect(collision.building(yachtDock, 4)).toBeUndefined()
    expect(collision.building(yachtWaterSpot, 4)).toBeUndefined()
    for (const street of city.streets.values()) {
      if (street.grade === 7) continue
      expect(street.closest(yachtDock).distance, street.name).toBeGreaterThan(street.halfWidth + 4)
    }
    // Completely separate from the Pier 39 story mission stage.
    expect(distance(yachtDock, host)).toBeGreaterThan(150)
  })

  it('rings the brass IPO bell and cycles Secondary Liquidity exchanges with the Exited Founder', () => {
    const encounter = new FounderYacht()
    expect(encounter.near({ x: 0, z: 0 })).toBeUndefined()

    // Ring brass IPO bell
    expect(encounter.near(ipoBellSpot)).toMatchObject({ kind: 'bell', prompt: 'Ring the brass IPO bell' })
    const ring1 = encounter.interact(ipoBellSpot)
    expect(ring1?.kind).toBe('bell')
    expect(ring1?.lines[0].text).toContain('S/V Lockup Expired')
    expect(encounter.rings).toBe(1)
    expect(encounter.ringAge).toBe(0)
    encounter.update(1.5)
    expect(encounter.ringAge).toBeCloseTo(1.5)
    expect(encounter.near(ipoBellSpot)?.goal).toContain('Rung 1×')

    // Talk to Exited Founder
    expect(encounter.near(founderSpot)).toMatchObject({ kind: 'founder', prompt: 'Hear the liquidity pitch' })
    const pitch1 = encounter.interact(founderSpot)
    expect(pitch1?.kind).toBe('founder')
    expect(pitch1?.lines[0].speaker).toBe('Exited Founder')
    expect(pitch1?.lines[0].text).toContain('Secondary Liquidity as a Lifestyle')
    const followUps = Array.from({ length: 3 }, () => encounter.interact(founderSpot))
    expect(followUps.map(pitch => pitch?.lines.map(line => line.text))).toEqual(expect.arrayContaining([
      [expect.stringContaining('Sand Hill Road'), expect.stringContaining('deckhand')],
      [expect.stringContaining('boat shoes'), expect.stringContaining('clean term sheet')],
      [expect.stringContaining('Cash or stock?'), expect.stringContaining('I didn’t give it.')],
    ]))
    expect(encounter.interact(founderSpot)).not.toEqual(followUps.at(-1))
  })
})
