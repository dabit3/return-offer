import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { biotechLongevityFounder, buildCalAcademy, calAcademy, calAcademyObstacles } from '../src/cal-academy'
import { buildChaseCenter, chaseCenter, chaseCenterObstacles, courtsideFounder } from '../src/chase-center'
import { City } from '../src/city'
import { Collision, touches } from '../src/collision'
import { arrival, stuntCrests } from '../src/locations'
import { distance, mix, offset, segmentT } from '../src/math'
import { museumObstacles } from '../src/museums'
import { deYoung } from '../src/museum-sites'
import { encounterProgress } from '../src/tracker'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = this.root
    place() {}
    animate() {}
  },
}))

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(new PlaneGeometry(), new MeshStandardMaterial()),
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

const cases = [
  [calAcademy, biotechLongevityFounder, buildCalAcademy, calAcademyObstacles, 'cal-academy-living-roof',
    'Biotech Longevity Founder', 'Photosynthetic Compute Under a Living Roof', ['Music Concourse Dr', 'Nancy Pelosi Dr']],
  [chaseCenter, courtsideFounder, buildChaseCenter, chaseCenterObstacles, 'chase-center-thrive-city',
    'Courtside VC Founder', 'Series C Valuations Priced in Courtside Seats', ['Terry A Francois Blvd', 'Warriors Way', 'Presidio']],
] as const

function* sections(mesh: Mesh, heights: number[], minRise = 0) {
  const { index, attributes: { position } } = mesh.geometry
  const ends = [new Vector3(), new Vector3(), new Vector3()]
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    for (let j = 0; j < 3; j++) ends[j].fromBufferAttribute(position, index?.getX(i + j) ?? i + j).applyMatrix4(mesh.matrix)
    const lo = Math.min(...ends.map(p => p.y)), hi = Math.max(...ends.map(p => p.y))
    if (hi - lo <= minRise) continue
    for (const y of heights) {
      if (y <= lo || y > hi) continue
      const crossings = ends.flatMap((a, j) => {
        const b = ends[(j + 1) % 3]
        return (a.y < y) === (b.y < y) ? [] : [a.clone().lerp(b, (y - a.y) / (b.y - a.y))]
      })
      yield crossings.map(p => mesh.parent!.localToWorld(p)) as [Vector3, Vector3]
    }
  }
}

it.each(cases)('builds %o in static material batches and lands within range of its founder', (site, create, build, obstacles, id, title, pitch) => {
  const collision = new Collision(city)
  museumObstacles(collision)
  obstacles(collision)
  const founder = create()
  founder.obstacle(collision)
  const { place, spot } = founder
  expect(place).toMatchObject({ id, name: site.name, type: 'place' })
  expect(arrival(place, city)).toBe(place)
  expect(collision.safePoint(place)).toEqual({ x: place.x, z: place.z })
  expect(collision.blocked(spot)).toBe(true)
  expect(founder.near(offset(spot, place.yaw!, 2.8))).toMatchObject({ title, goal: pitch })
  expect(founder.interact(offset(place, place.yaw!, -1))).toEqual([])
  const lines = Array.from({ length: 4 }, () => founder.interact(place)[0])
  expect(lines[0].speaker).toBe(title)
  expect(lines[0].text).toContain(pitch)
  expect(new Set(lines.map(line => line.text)).size).toBe(3)
  expect(lines[3]).not.toEqual(lines[2])

  const root = new Group()
  build(root, {} as Assets, city, founder)
  const [structure] = root.children
  expect(structure.children.length).toBeLessThanOrEqual(9)
  for (const node of structure.children) {
    expect(node).toBeInstanceOf(Mesh)
    expect(node.matrixWorldAutoUpdate).toBe(false)
    expect((node as Mesh).geometry.attributes.position.count).toBeGreaterThan(0)
  }
})

it.each(cases)('keeps streets and sidewalks clear around %o', (site, create, _build, obstacles, _id, _title, _pitch, roads) => {
  const collision = new Collision(city)
  expect(collision.building(site, .2)).toBeUndefined()
  obstacles(collision)
  create().obstacle(collision)
  expect(collision.blocked(site)).toBe(true)
  const names = new Set<string>()
  for (const road of new Set(city.nearby(site, 185).flatMap(block => block.streets))) {
    for (let s = 0; s <= road.length; s += 1.5) {
      const sample = road.sample(s)
      if (distance(site, sample) > 165) continue
      names.add(road.name)
      expect([...collision.objects].some(obstacle => touches(sample, obstacle, road.halfWidth + road.sidewalk))).toBe(false)
    }
  }
  for (const name of roads) expect(names.has(name)).toBe(true)
  expect([...collision.objects].some(obstacle => touches(deYoung, obstacle, 0))).toBe(false)
  for (const crest of stuntCrests(city)) {
    expect([...collision.objects].some(obstacle => touches(crest, obstacle, crest.halfWidth) ||
      touches(crest.approach, obstacle, 1))).toBe(false)
  }
})

it('blocks the full Chase Center facade without blocking the Thrive City approach', () => {
  const collision = new Collision(city)
  chaseCenterObstacles(collision)
  const at = (x: number, z: number) => offset(chaseCenter, -.075, -z, x)
  const start = at(8, 34)
  expect(collision.blocked(start)).toBe(false)
  const step = at(8, 33.9)
  let player = start
  for (let i = 0; i < 80; i++) {
    player = collision.move(player, step.x - start.x, step.z - start.z, false)
  }
  const groundFacade = 32 * Math.sqrt(.975 ** 2 - (8 / 43) ** 2)
  expect(distance(player, start)).toBeLessThanOrEqual(34 - groundFacade)

  const root = new Group()
  buildChaseCenter(root, {} as Assets, city, courtsideFounder())
  const outline = [...sections(root.children[0].children[2] as Mesh, [1.655])]
  const arena = [...collision.objects]
  for (let i = 0; i < 720; i++) {
    const angle = i * Math.PI / 360
    const x = 43 * .975 * Math.sin(angle), z = 32 * .975 * Math.cos(angle)
    const nx = x / 43 ** 2, nz = z / 32 ** 2
    const approachAt = (d: number) => at(x + d * nx / Math.hypot(nx, nz), z + d * nz / Math.hypot(nx, nz))
    let approach = approachAt(1.5)
    expect(arena.some(obstacle => touches(approach, obstacle, .3))).toBe(false)
    for (let j = 149; j >= 0; j--) {
      const next = approachAt(j / 100)
      if (arena.some(obstacle => touches(next, obstacle, .3))) break
      approach = next
    }
    let gap = Infinity
    for (const [a, b] of outline) {
      const t = segmentT(approach, a, b)
      gap = Math.min(gap, Math.hypot(approach.x - mix(a.x, b.x, t), approach.z - mix(a.z, b.z, t)))
    }
    expect(gap, `approach at ${i / 2}°`).toBeLessThanOrEqual(.5)
    expect(gap, `eye and near plane at ${i / 2}°`).toBeGreaterThan(.109 + .12)
    expect(arena.some(obstacle => touches(at(x, z), obstacle, 0)), `facade at ${i / 2}°`).toBe(true)
  }
  for (let x = -35; x <= 35; x++) {
    expect(collision.blocked(at(x, 34))).toBe(false)
  }
})

it('tracks the two landmark discoveries independently', () => {
  const places = [biotechLongevityFounder().place, courtsideFounder().place]
  for (const place of places) {
    const progress = encounterProgress(places, [place.id])
    expect(progress.count).toBe(1)
    expect(progress.entries.filter(entry => entry.found).map(entry => entry.place)).toEqual([place])
  }
})

it.each(cases)('covers the rendered geometry of %o at walking and jumping height', (site, create, build, obstacles) => {
  const collision = new Collision(city)
  obstacles(collision)
  const root = new Group()
  build(root, {} as Assets, city, create())
  const [structure] = root.children
  const heights = [.15, .3, .42, 1.655, 2.8, 3.1]
  const solids = [...collision.objects]
  const uncovered: string[] = []
  for (const [meshIndex, mesh] of (structure.children as Mesh[]).entries()) {
    const minRise = site === chaseCenter && meshIndex === 3 ? .076 : 0
    for (const [a, b] of sections(mesh, heights, minRise)) {
      for (const p of [a, b, a.clone().lerp(b, .5)]) {
        if (solids.some(obstacle => touches(p, obstacle, .006))) continue
        const { x, y, z } = structure.worldToLocal(p)
        uncovered.push(`mesh ${meshIndex}: (${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`)
      }
    }
  }
  expect(uncovered.slice(0, 12), `${uncovered.length} uncovered surface probes`).toEqual([])
})
