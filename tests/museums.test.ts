import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshLambertMaterial, MeshStandardMaterial } from 'three'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { Collision, touches } from '../src/collision'
import { bearing, offset } from '../src/math'
import { deYoung, deYoungYaw, museumPoint, sfmoma, sfmomaYaw } from '../src/museum-sites'
import { artProvenanceFounder, buildDeYoung, buildSfmoma, copperArchitectureFounder, museumObstacles } from '../src/museums'
import { encounterProgress } from '../src/tracker'

const museums = [
  [sfmoma, sfmomaYaw, artProvenanceFounder, buildSfmoma, 'sfmoma-oculus', 'AI Art-Provenance Curator Founder',
    'Zero-Knowledge Attribution for Prompts You Typed in a Coffee Shop', [74, 3], [144, 61], 35],
  [deYoung, deYoungYaw, copperArchitectureFounder, buildDeYoung, 'de-young-copper-tower', 'Spatial-Architecture Brutalist Founder',
    'Copper-Patina Compute Enclosures for Sovereign Art Collectors', [23, -23], [12, 82], 44],
] as const

let city: City
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

afterEach(() => vi.unstubAllGlobals())

it.each(museums)('tracks and cycles the local founder pitch at %j',
  (site, _yaw, makeFounder, _build, id, title, goal) => {
    const founder = makeFounder()
    expect(founder.place).toMatchObject({ id, name: site.name, type: 'place', yaw: bearing(founder.place, founder.spot) })
    expect(founder.near(founder.place)).toEqual({ title, goal, prompt: 'Hear the pitch' })
    const onFarSide = offset(founder.spot, bearing(founder.place, founder.spot), 2.9)
    expect(founder.near(onFarSide)?.title).toBe(title)
    const outside = offset(founder.spot, bearing(founder.spot, founder.place), 3.1)
    const first = founder.interact(founder.place)
    expect(first[0]).toMatchObject({ speaker: title, text: expect.stringContaining(goal) })
    expect(founder.near(outside)).toBeUndefined()
    expect(founder.interact(outside)).toEqual([])
    const second = founder.interact(onFarSide)
    const third = founder.interact(founder.spot)
    expect(new Set([...first, ...second, ...third].map(line => line.text)).size).toBe(3)
    expect(founder.interact(founder.place)).toEqual(first)
    const places = museums.map(([, , make]) => make().place)
    expect(encounterProgress(places, [id]).entries.map(entry => [entry.place.id, entry.found]))
      .toEqual(places.map(place => [place.id, place.id === id]))
  })

it.each(museums)('batches the landmark surfaces and lights at %j',
  (site, yaw, makeFounder, build, _id, _title, _goal, mass, pool, height) => {
    const paint = { fillRect: vi.fn(), fillText: vi.fn() }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => paint }) })
    const group = new Group()
    const dusk = { value: 0 }
    const founder = makeFounder()
    vi.spyOn(founder, 'build').mockReturnValue(() => undefined)
    const animate = build(group, {} as Assets, city, founder, dusk)
    const stage = group.children[0]
    expect(stage.rotation.y).toBe(yaw)
    const batches = stage.children.filter(node => node instanceof Mesh).slice(2)
    expect(batches).toHaveLength(4)
    expect(batches.every(mesh => mesh.geometry.hasAttribute('color'))).toBe(true)
    expect(batches[0].material).toBeInstanceOf(MeshLambertMaterial)
    batches[0].geometry.computeBoundingBox()
    expect(batches[0].geometry.boundingBox!.max.y).toBeCloseTo(height, 0)
    const glow = batches[2].material as MeshStandardMaterial
    animate(1, site)
    const daylight = glow.emissiveIntensity
    dusk.value = .8
    animate(2, site)
    expect(glow.emissiveIntensity).toBeGreaterThan(daylight)

    const collision = new Collision(city)
    const at = ([x, z]: readonly [number, number]) => museumPoint(site, yaw, x, z)
    expect(collision.building(at(mass), .32)).toBeUndefined()
    museumObstacles(collision)
    founder.obstacle(collision)
    const museumMass = [...collision.objects].find(body => touches(at(mass), body, 0))!
    expect(museumMass.yaw).toBe(-yaw)
    expect(collision.blocked(at(mass))).toBe(true)
    expect(collision.blocked(at(pool))).toBe(true)
    expect(collision.blocked(founder.spot)).toBe(true)
    expect(collision.blocked(founder.place)).toBe(false)
  })

it('leaves the surveyed roads and sidewalks along both sites clear of new obstacles', () => {
  const collision = new Collision(city)
  museumObstacles(collision)
  artProvenanceFounder().obstacle(collision)
  copperArchitectureFounder().obstacle(collision)
  for (const id of ['165000', '166000', '167000', '168000', '12012000', '4324002', '4324004', '7538000', '7539000']) {
    const road = city.streets.get(id)!
    for (let s = 0; s < road.length; s += 1) {
      const edge = road.halfWidth + road.sidewalk
      for (let side = -edge; side <= edge; side += .75) {
        expect([...collision.objects].some(body => touches(road.sample(s, side), body, .32)),
          `${road.name} (${id}) at ${s} m, offset ${side}`).toBe(false)
      }
    }
  }
})
