import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshLambertMaterial, MeshStandardMaterial } from 'three'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { City, type Building } from '../src/city'
import { Collision, touches, type Obstacle } from '../src/collision'
import { bearing, distance, offset, type Point } from '../src/math'
import { deYoung, deYoungYaw, museumPoint, sfmoma, sfmomaYaw } from '../src/museum-sites'
import { artProvenanceFounder, buildDeYoung, buildSfmoma, copperArchitectureFounder, museumObstacles } from '../src/museums'
import { encounterProgress } from '../src/tracker'

const museums = [
  [sfmoma, sfmomaYaw, artProvenanceFounder, buildSfmoma, 'sfmoma-oculus', 'AI Art-Provenance Curator Founder',
    'Zero-Knowledge Attribution for Prompts You Typed in a Coffee Shop', [74, 3], [139, 61], 35],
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
    expect(founder.interact(founder.place)).not.toEqual(third)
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

function overlaps(a: Obstacle, b: Obstacle) {
  const axes = (box: Obstacle): [Point, Point] => {
    const c = Math.cos(box.yaw), s = Math.sin(box.yaw)
    return [{ x: c, z: s }, { x: s, z: -c }]
  }
  const aAxes = axes(a), bAxes = axes(b)
  const dot = (u: Point, v: Point) => u.x * v.x + u.z * v.z
  const extent = (box: Obstacle, [across, along]: [Point, Point], axis: Point) =>
    box.radius * Math.abs(dot(across, axis)) + box.halfLength * Math.abs(dot(along, axis))
  const delta = { x: a.x - b.x, z: a.z - b.z }
  return [...aAxes, ...bAxes].every(axis =>
    Math.abs(dot(delta, axis)) <= extent(a, aAxes, axis) + extent(b, bAxes, axis))
}

it('leaves every surveyed road segment and its sidewalks clear of museum obstacles', () => {
  const collision = new Collision(city)
  museumObstacles(collision)
  artProvenanceFounder().obstacle(collision)
  copperArchitectureFounder().obstacle(collision)
  const obstacles = Array.from(collision.objects, body => ({
    ...body, radius: body.radius + .32, halfLength: body.halfLength + .32,
  }))
  const blocked: string[] = []
  for (const road of city.streets.values()) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i]
      const corridor = {
        x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: bearing(a, b),
        radius: road.halfWidth + road.sidewalk, halfLength: distance(a, b) / 2,
      }
      if (obstacles.some(body => overlaps(body, corridor))) blocked.push(`${road.name} (${road.id}), segment ${i}`)
    }
  }
  expect(blocked).toEqual([])
})

function overlapsFootprint(body: Obstacle, building: Building) {
  const { polygon } = building
  const c = Math.cos(body.yaw), s = Math.sin(body.yaw)
  const local = (i: number) => {
    const x = polygon[i] / 4 - body.x, z = polygon[i + 1] / 4 - body.z
    return { x: x * c + z * s, z: x * s - z * c }
  }
  let inside = false
  for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
    const a = local(j), b = local(i)
    if ((a.z > 0) !== (b.z > 0) && a.x + (b.x - a.x) * (-a.z / (b.z - a.z)) > 0) inside = !inside
    let enter = 0, exit = 1
    for (const [from, to, half] of [[a.x, b.x, body.radius], [a.z, b.z, body.halfLength]]) {
      if (from === to) {
        if (Math.abs(from) > half) { enter = Infinity; break }
        continue
      }
      const t0 = (-half - from) / (to - from), t1 = (half - from) / (to - from)
      enter = Math.max(enter, Math.min(t0, t1))
      exit = Math.min(exit, Math.max(t0, t1))
    }
    if (enter <= exit) return true
  }
  return inside
}

it('leaves a player-width gap between museum obstacles and surveyed buildings', () => {
  const collision = new Collision(city)
  museumObstacles(collision)
  artProvenanceFounder().obstacle(collision)
  copperArchitectureFounder().obstacle(collision)
  const blocked: string[] = []
  for (const obstacle of collision.objects) {
    const body = { ...obstacle, radius: obstacle.radius + .64, halfLength: obstacle.halfLength + .64 }
    const reach = Math.hypot(body.radius, body.halfLength)
    for (const { buildings } of city.blocks.values()) for (const building of buildings) {
      if (distance(body, building) > reach + building.radius) continue
      if (overlapsFootprint(body, building)) blocked.push(`Museum obstacle at ${body.x},${body.z}; building at ${building.x},${building.z}`)
    }
  }
  expect(blocked).toEqual([])
})
