import { readFile } from 'node:fs/promises'
import { Box3, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector2, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { atEighteenth, castroPromenade } from '../src/castro-block'
import { City, crossingLanes, roadPose } from '../src/city'
import { Collision } from '../src/collision'
import { grantCorner, pagoda } from '../src/grant-avenue'
import { clockCorner, doolanLarson, haightHouse } from '../src/haight-ashbury'
import { honorWalk } from '../src/honor-walk'
import { gardenClearance, hill, lombardWalk, plantingRows, railOffset } from '../src/lombard-block'
import { lombardCheckpoints, lombardStart } from '../src/lombard-trial'
import { neighborhoods } from '../src/locations'
import { distance, type Point } from '../src/math'
import { Scenery } from '../src/scenery'
import { ShopSigns, shopStreet } from '../src/shop-signs'
import { streetDecor } from '../src/streets'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
  paintedSurface: () => new MeshStandardMaterial(),
}))

let city: City, collision: Collision

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
  collision = new Collision(city)
  lombardWalk(city, collision)
}, 20000)

function walk(a: Point, b: Point, stride: number) {
  const steps = Math.ceil(distance(a, b) / stride)
  const dx = (b.x - a.x) / steps, dz = (b.z - a.z) / steps
  let at = a
  for (let i = 0; i < steps; i++) {
    const next = collision.move(at, dx, dz, false)
    if (distance(next, { x: at.x + dx, z: at.z + dz }) > .001) {
      throw Error('Obstruction at ' + JSON.stringify(at))
    }
    at = next
  }
  expect(distance(at, b)).toBeLessThan(.001)
}

it('lets Miles walk up and down both Lombard stairways and across Montclair Terrace', () => {
  for (const d of [-10.55, 10.98]) {
    const a = hill(-66.5, d), b = hill(66.5, d)
    expect(city.ground(a) - city.ground(b)).toBeGreaterThan(28)
    walk(a, b, .18)
    walk(b, a, .024)
    expect(collision.blocked(hill(26, railOffset(d)))).toBe(true)
  }
  const stop = neighborhoods(city).find(place => place.id === 'lombard')!
  expect(collision.blocked(stop)).toBe(false)
})

it('keeps a car clear of the gardens around all eight bends and at the trial gates', () => {
  for (const id of ['8449000', '8448000']) {
    const road = city.streets.get(id)!
    for (let s = 0; s <= road.length; s += .5) {
      const p = roadPose(road, s)
      const car = { ...p, halfLength: 2.26, radius: .99 }
      expect(collision.fits(car, car, car.yaw), id + ' at ' + s).toBe(true)
    }
  }
  for (const point of [lombardStart, ...lombardCheckpoints]) expect(collision.blocked(point, 1.25)).toBe(false)
  const join = city.streets.get('9264000')!
  walk(join.points[0], join.points[1], .1)
})

it('rebuilds the same planting rows without straying onto the brick or side street', () => {
  const rows = plantingRows(city)
  expect(rows).toEqual(plantingRows(city))
  const gap = gardenClearance(city)
  let tightest = Infinity
  for (const { start, end, d } of rows) {
    for (let s = start; s <= end; s++) tightest = Math.min(tightest, gap(hill(s, d)))
  }
  expect(tightest).toBeGreaterThan(.8)
  expect(tightest).toBeLessThan(1)
  expect(collision.blocked(hill(-49, -1.4))).toBe(true)
})

it('places the two towers on the west corners of Grant at California, above the shops', () => {
  const intersection = city.streets.get('6392000')!.points[0]
  const blocks = city.nearby(intersection, 80)
  const corners = blocks.flatMap(block => block.buildings).filter(grantCorner)
  expect(corners.map(grantCorner).sort()).toEqual(['Sing Chong', 'Sing Fat'])
  for (const b of corners) {
    const name = grantCorner(b)!
    const parts = new Scenery()
    pagoda(parts, new Scenery(), name, b.height)
    const box = new Box3().setFromObject(parts.build())
    expect(box.max.x).toBeLessThan(intersection.x)
    expect(box.max.y - b.height).toBeGreaterThan(5)
    if (name === 'Sing Chong') expect(box.max.z).toBeLessThan(intersection.z)
    else expect(box.min.z).toBeGreaterThan(intersection.z)
  }
  for (const [id, side, approach] of [['6391000', 4.77, 1], ['6392000', 5.4, -1]] as const) {
    const road = city.streets.get(id)!
    const s = approach > 0 ? road.length - 29 : 20
    const shop = road.sample(s, -6.7)
    expect(shopStreet(city, shop, Math.PI / 2 - shop.yaw)).toBe('Grant Ave')
    expect(shopStreet(city, shop, -Math.PI / 2 - shop.yaw)).toBeUndefined()
    walk(road.sample(s, side), road.sample(s + 10 * approach, side), .08)
  }
})

it('connects both widened Castro sidewalks to four clear crossings at 18th, and only there', () => {
  const junction = city.streets.get('3791000')!.points[0]
  let count = 0
  for (const road of city.streets.values()) {
    for (const end of [0, 1]) {
      if (!atEighteenth(road.id, end)) continue
      count++
      expect(end ? road.points.at(-1) : road.points[0]).toEqual(junction)
      expect(road.controls[end]?.cross).toBe(castroPromenade(road.id) ? '18th St' : 'Castro St')
      const at = road.crosswalk(end)
      const edge = road.halfWidth + 1.2
      walk(road.sample(at, -edge), road.sample(at, edge), .08)
      if (!castroPromenade(road.id)) continue
      expect(road.halfWidth).toBeCloseTo(6.1)
      expect(road.curb?.width).toBeGreaterThan(3)
      for (const side of [-1, 1]) {
        const p = road.sample(at + (end ? -18 : 18), side * (road.halfWidth + .35))
        expect(city.ground(p) - city.terrainHeight(p.x, p.z)).toBeGreaterThan(.08)
        walk(road.sample(at, side * 7.5), road.sample(end ? 33 : 162, side * 7.5), .1)
      }
    }
  }
  expect(count).toBe(4)
})

it('keeps signal bases, stop signs and transit poles outside every overlapping street', () => {
  let signals = 0, poles = 0
  for (const block of city.blocks.values()) {
    signals += block.corners.filter(corner => corner.control.phase >= 0).length
    poles += block.poles.length
    for (const p of [...block.corners, ...block.poles]) {
      for (const nearby of city.nearby(p, 64)) for (const road of nearby.streets) {
        if (road.grade === 7 || road.name.endsWith(' Tunl')) continue
        if (road.closest(p).distance < road.halfWidth + .35) {
          throw Error(`Pole at ${p.x}, ${p.z} obstructs ${road.name} (${road.id})`)
        }
      }
    }
  }
  expect(signals).toBeGreaterThan(3800)
  expect(poles).toBeGreaterThan(6000)
})

it('moves the Market signal, stop line and crossing together clear of Octavia', () => {
  const market = city.streets.get('8759201')!
  const control = market.controls[1]!
  const old = roadPose(market, market.length - 13.1, market.halfWidth + .62)
  expect(collision.blocked(old, 1.3)).toBe(false)
  const pole = roadPose(market, market.length - control.setback, market.halfWidth + .62)
  const block = city.nearby(pole, 1).find(b => b.corners.some(c => c.control === control))!
  const corner = block.corners.find(c => c.control === control)!
  expect(distance(corner, pole)).toBeLessThan(.001)
  expect(block.crosswalks).toContain(corner)
  expect(collision.blocked(pole)).toBe(true)
  expect(market.crosswalk(1)).toBeCloseTo(market.length - control.setback - 1.72)
})

it('keeps both Leese sidewalk landings clear of buildings at Highland', () => {
  const road = city.streets.get('8283000')!
  const control = road.controls[1]!
  expect(control.cross).toBe('Highland Ave')
  expect(control.setback).toBe(6.2)
  for (const lane of crossingLanes) for (const side of [-1, 1]) {
    const at = road.crosswalk(1) + side * lane
    walk(roadPose(road, at, side * road.landing), roadPose(road, at, -side * road.landing), .15)
  }
  const corner = city.nearby(road.sample(road.length), 24).flatMap(b => b.corners).find(c => c.control === control)!
  expect(corner.farSideReach).toBeDefined()
  expect(collision.building(corner, .2)).toBeUndefined()
})

it('keeps signals facing drivers across the wide King and Market junctions', () => {
  for (const [id, end] of [['181000', 0], ['5169000', 0], ['12194000', 1], ['7832201', 1], ['8747102', 1]] as const) {
    const road = city.streets.get(id)!
    const control = road.controls[end]!
    const at = road.crosswalk(end)
    const crossing = roadPose(road, at)
    const signal = city.nearby(crossing, 36).flatMap(b => b.corners).find(c => c.control === control)!
    expect(signal.control.phase).toBeGreaterThanOrEqual(0)
    const driver = roadPose(road, at + (end ? -12 : 12))
    expect(Math.cos(signal.yaw - driver.yaw) * (end ? 1 : -1)).toBeGreaterThan(.85)
  }
})

it('trims only the extra Market stripes overlapping the controlled crossing at Ellis', () => {
  const road = city.streets.get('8747202')!
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  const decor = streetDecor(city, [{ road, start: 0, end: road.length }], materials, [])
  const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
  function painted(index: number) {
    const p = roadPose(road, road.crosswalk(0), -road.halfWidth + .65 + 1.12 * index)
    const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
    return ray.intersectObject(paint).length > 0
  }
  expect(painted(6)).toBe(false)
  expect(painted(17)).toBe(true)
})

it('uses the opposite curb for a lamp that would land in the other half of Market', () => {
  const road = city.streets.get('8774203')!
  const materials = { markings: new MeshStandardMaterial(), hardware: new MeshStandardMaterial() }
  const lamps: Vector3[] = []
  streetDecor(city, [{ road, start: 0, end: road.length }], materials, lamps)
  const s = 54.27
  const curb = road.halfWidth + .69
  const bulb = curb - 1.82
  expect(city.clearOfRoads(roadPose(road, s, -curb))).toBe(false)
  expect(lamps.some(p => distance(p, roadPose(road, s, -bulb)) < .01)).toBe(false)
  expect(lamps.some(p => distance(p, roadPose(road, s, bulb)) < .01)).toBe(true)
})

it('streams one light over each Castro sidewalk at every trolley support', () => {
  const materials = { markings: new MeshStandardMaterial(), hardware: new MeshStandardMaterial() }
  const lamps: Vector3[] = []
  for (const block of city.blocks.values()) {
    const sections = block.sections.filter(({ road }) => castroPromenade(road.id))
    if (sections.length) streetDecor(city, sections, materials, lamps)
  }
  let count = 0
  for (const road of city.streets.values()) {
    if (!castroPromenade(road.id)) continue
    for (const s of road.supports) {
      for (const side of [-1, 1]) {
        const pole = roadPose(road, s, side * (road.halfWidth + .49))
        const bulb = roadPose(road, s, side * (road.halfWidth + 1.51))
        const center = new Vector3(bulb.x, city.ground(pole) + 3.88, bulb.z)
        expect(lamps.filter(lamp => lamp.distanceTo(center) < .001)).toHaveLength(1)
        count++
      }
    }
  }
  expect(count).toBeGreaterThan(0)
  expect(lamps).toHaveLength(count)
})

it('streams each Honor Walk inlay once, flush with a walkable Castro sidewalk', () => {
  const group = new Group()
  for (const block of city.blocks.values()) {
    for (const section of block.sections) {
      if (castroPromenade(section.road.id)) honorWalk(city, section, group)
    }
  }
  const tiles = new Set<string>()
  let count = 0
  for (const mesh of group.children as Mesh[]) {
    const { position, normal, uv } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i += 4) {
      const center = { x: (position.getX(i) + position.getX(i + 3)) / 2,
        z: (position.getZ(i) + position.getZ(i + 3)) / 2 }
      expect(collision.blocked(center), JSON.stringify(center)).toBe(false)
      expect(normal.getY(i)).toBeGreaterThan(.97)
      expect(Math.abs(position.getY(i) - city.height(position.getX(i), position.getZ(i)))).toBeLessThan(.02)
      tiles.add(uv.getX(i) + ',' + uv.getY(i))
      count++
    }
  }
  expect(count).toBe(18)
  expect(tiles.size).toBe(count)
})

it('leaves a path through the trees to the Haight and Ashbury clock corner', () => {
  const east = city.streets.get('6618000')!, west = city.streets.get('6619000')!
  const junction = west.points[0]
  const blocks = city.nearby(junction, 42)
  const signs = blocks.flatMap(block => block.corners).filter(clockCorner)
  const houses = blocks.flatMap(block => block.buildings).filter(doolanLarson)
  expect(signs).toHaveLength(1)
  expect(houses).toHaveLength(1)
  expect(houses[0].x).toBeLessThan(signs[0].x)
  expect(houses[0].z).toBeLessThan(signs[0].z)
  const parts = new Scenery()
  haightHouse(parts, new Scenery(), new ShopSigns(), houses[0], houses[0].height - 2.3)
  const house = parts.build()
  const box = new Box3().setFromObject(house)
  expect(box.min.y).toBeGreaterThan(3)
  expect(box.max.y).toBeCloseTo(houses[0].height, 0)
  const { x, z, height } = houses[0]
  const above = new Raycaster(new Vector3(x + 4, height + 5, z + 2), new Vector3(0, -1, 0))
  expect(above.intersectObject(house)[0].point.y).toBeGreaterThan(height - 1.5)
  const stop = neighborhoods(city).find(place => place.id === 'haight')!
  walk(stop, east.sample(east.length, 8.5), .08)
  walk(west.sample(0, 8.5), west.sample(45, 8.5), .08)
})

it('batches repeatable, two-sided projecting signs only on street-facing shops', () => {
  const frontages = [['6618000', 'Haight St', 37], ['9121000', 'Mission St', 31],
    ['6391000', 'Grant Ave', 28], ['3791000', 'Castro St', 51]] as const
  const build = () => {
    const signs = new ShopSigns()
    for (const [id, name, tile] of frontages) {
      const road = city.streets.get(id)!
      const p = road.sample(50, road.halfWidth + 3)
      const yaw = -Math.PI / 2 - p.yaw
      expect(shopStreet(city, p, yaw)).toBe(name)
      expect(shopStreet(city, p, yaw + Math.PI)).toBeUndefined()
      const a = new Vector2(p.x, p.z)
      const b = new Vector2(p.x + 6 * Math.cos(yaw), p.z - 6 * Math.sin(yaw))
      signs.add(new Scenery(), name, a, b, yaw, tile, 4.1, 11, false)
    }
    const group = new Group()
    signs.build(group)
    expect(group.children).toHaveLength(1)
    return (group.children[0] as Mesh).geometry
  }
  const { normal, uv, position } = build().attributes
  expect(position.count).toBe(8 * frontages.length)
  for (let i = 0; i < position.count; i += 8) {
    expect(normal.getX(i)).toBeCloseTo(-normal.getX(i + 4))
    expect(normal.getZ(i)).toBeCloseTo(-normal.getZ(i + 4))
  }
  const repeated = build().attributes
  expect(repeated.uv.array).toEqual(uv.array)
  expect(repeated.position.array).toEqual(position.array)
})
