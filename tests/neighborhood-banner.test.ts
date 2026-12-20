import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Street, type City } from '../src/city'
import { neighborhoods } from '../src/locations'
import { NeighborhoodBanner, neighborhoodAt } from '../src/neighborhood-banner'

const rows: ConstructorParameters<typeof Street>[0][] = JSON.parse(
  gunzipSync(readFileSync(new URL('../public/city/roads.gz', import.meta.url))).toString(),
)
const stopRoads = new Set([
  '15113000', '19028000', '8448000', '12848000', '12562201', '9305000', '166000', '9087000',
  '7832101', '267001', '9121000', '3790000', '6618000', '4324002', '11833000', '5691000',
])
const city = { lines: [], streets: new Map(rows.filter(row => stopRoads.has(row[0])).map(row => [row[0], new Street(row)])) }
const places = new Map(neighborhoods(city as unknown as City).map(place => [place.id, place]))

describe('SF neighborhood lookup', () => {
  it.each([
    ['pyramid', 'FINANCIAL DISTRICT'], ['fractional-cto', 'FINANCIAL DISTRICT'],
    ['soma', 'SOMA'], ['south-park', 'SOMA'], ['park', 'SOMA'],
    ['ferry', 'THE EMBARCADERO'], ['pier', "FISHERMAN'S WHARF"],
    ['square', 'NORTH BEACH'], ['coit', 'NORTH BEACH'], ['dragon', 'CHINATOWN'],
    ['union', 'UNION SQUARE'], ['mission', 'MISSION DISTRICT'], ['church', 'MISSION DISTRICT'],
    ['dolores', 'MISSION DISTRICT'], ['castro', 'THE CASTRO'], ['steiner', 'ALAMO SQUARE'],
    ['palace', 'MARINA DISTRICT'], ['fort', 'PRESIDIO'], ['baker', 'PRESIDIO'], ['field', 'PRESIDIO'],
    ['twin', 'TWIN PEAKS'], ['ggp', 'GOLDEN GATE PARK'], ['windmill', 'GOLDEN GATE PARK'], ['haight', 'HAIGHT-ASHBURY'],
  ])('maps the %s game pin to %s', (id, name) => {
    expect(neighborhoodAt(places.get(id)!)).toEqual(expect.objectContaining({ name, tagline: expect.any(String) }))
  })

  it('maps the Hayes Valley cafe and leaves open water unlabeled', () => {
    expect(neighborhoodAt({ x: 2251, z: -1818 })?.name).toBe('HAYES VALLEY')
    expect(neighborhoodAt({ x: 7800, z: -7500 })).toBeUndefined()
  })

  it('does not enter Golden Gate Park until south of Fulton Street at 9th Avenue', () => {
    const ninth = new Street(rows.find(row => row[0] === '429000')!)
    const [cabrillo, fulton] = ninth.points
    const northOfFulton = { x: fulton.x, z: fulton.z - 15 }
    const insidePark = { x: fulton.x, z: fulton.z + 20 }
    const name = 'GOLDEN GATE PARK'
    const banner = new NeighborhoodBanner()

    expect(neighborhoodAt(cabrillo)?.name).not.toBe(name)
    expect(neighborhoodAt(northOfFulton)?.name).not.toBe(name)
    expect(neighborhoodAt(insidePark)?.name).toBe(name)
    banner.update(cabrillo, 0, false)
    expect(banner.update(northOfFulton, 1, false)).toBeUndefined()
    expect(banner.update(insidePark, 0.5, false)?.name).toBe(name)
  })
})

const fiDi = places.get('pyramid')!
const pier = places.get('pier')!
const outside = { x: 7800, z: -7500 }

describe('neighborhood entry banners', () => {
  it('starts silently, eases in, holds for 2.8s, and eases out', () => {
    const banner = new NeighborhoodBanner()
    expect(banner.update(fiDi, 1, false)).toBeUndefined()
    expect(banner.update(pier, 0.44, false)).toBeUndefined()
    expect(banner.update(pier, 0.02, false)).toMatchObject({ name: "FISHERMAN'S WHARF", alpha: 0 })
    expect(banner.update(pier, 0.175, false)?.alpha).toBeCloseTo(0.5)
    expect(banner.update(pier, 0.175, false)?.alpha).toBe(1)
    expect(banner.update(pier, 2.79, false)?.alpha).toBe(1)
    expect(banner.update(pier, 0.335, false)?.alpha).toBeCloseTo(0.5)
    expect(banner.update(pier, 0.33, false)).toBeUndefined()
    expect(banner.update(pier, 30, false)).toBeUndefined()
  })

  it('ignores sustained border hugging and requires consecutive dwell on the new side', () => {
    const banner = new NeighborhoodBanner()
    const edge = { x: 3000, z: -5062 }
    expect(neighborhoodAt(edge)?.name).toBe('NORTH BEACH')
    banner.update(pier, 0, false)
    expect(banner.update(edge, 5, false)).toBeUndefined()
    const northBeach = places.get('square')!
    expect(banner.update(northBeach, 0.4, false)).toBeUndefined()
    expect(banner.update(edge, 0.1, false)).toBeUndefined()
    expect(banner.update(northBeach, 0.4, false)).toBeUndefined()
    expect(banner.update(northBeach, 0.1, false)?.name).toBe('NORTH BEACH')
  })

  it('uses independent cooldowns and allows re-entry from unlabeled areas', () => {
    const banner = new NeighborhoodBanner()
    banner.update(outside, 0, false)
    expect(banner.update(fiDi, 0.5, false)?.name).toBe('FINANCIAL DISTRICT')
    expect(banner.update(pier, 0.5, false)?.name).toBe("FISHERMAN'S WHARF")
    banner.update(outside, 5, false)
    expect(banner.update(fiDi, 0.5, false)).toBeUndefined()
    banner.update(outside, 20, false)
    expect(banner.update(fiDi, 0.5, false)?.name).toBe('FINANCIAL DISTRICT')
  })

  it('does not queue opening movement and resets on a new opening', () => {
    const banner = new NeighborhoodBanner()
    expect(banner.update(fiDi, 5, true)).toBeUndefined()
    expect(banner.update(pier, 5, true)).toBeUndefined()
    expect(banner.update(pier, 1, false)).toBeUndefined()
    expect(banner.update(fiDi, 1, false)?.name).toBe('FINANCIAL DISTRICT')
    banner.reset()
    expect(banner.update(fiDi, 1, false)).toBeUndefined()
  })

  it('cancels visible and pending entries under dialogue or an overlay, then shows a fast-travel arrival', () => {
    const banner = new NeighborhoodBanner()
    banner.update(fiDi, 0, false)
    banner.update(pier, 0.5, false)
    expect(banner.update(pier, 0.2, false)?.alpha).toBeGreaterThan(0)
    expect(banner.update(pier, 0.1, true)).toBeUndefined()
    expect(banner.update(pier, 2, false)).toBeUndefined()
    banner.travel(pier)
    expect(banner.update(fiDi, 1, true)).toBeUndefined()
    expect(banner.update(fiDi, 0.4, false)).toBeUndefined()
    expect(banner.update(fiDi, 0.1, false)?.name).toBe('FINANCIAL DISTRICT')
  })
})
