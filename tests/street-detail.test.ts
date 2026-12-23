import { readFile } from 'node:fs/promises'
import { Box3, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector2, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import type { Assets } from '../src/assets'
import { atEighteenth, castroPromenade } from '../src/castro-block'
import { City, crossingLanes, marineSpeedSigns, roadPose, sharedLanes, stopBar } from '../src/city'
import { Collision } from '../src/collision'
import { grantCorner, pagoda } from '../src/grant-avenue'
import { clockCorner, doolanLarson, haightHouse } from '../src/haight-ashbury'
import { honorWalk } from '../src/honor-walk'
import { gardenClearance, hill, lombardWalk, plantingRows, railOffset } from '../src/lombard-block'
import { lombardCheckpoints, lombardStart } from '../src/lombard-trial'
import { neighborhoods } from '../src/locations'
import { distance, offset, type Point } from '../src/math'
import { Scenery } from '../src/scenery'
import { ShopSigns, shopStreet } from '../src/shop-signs'
import { streetDecor } from '../src/streets'
import { lane } from '../src/vehicle-motion'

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

it('keeps the Marine Drive speed signs on the rail and the shoulder walkable', () => {
  const road = city.streets.get('19507000')!
  const signs = marineSpeedSigns(road)
  expect(signs).toHaveLength(5)
  for (const sign of signs) {
    const { s, distance } = road.closest(sign)
    expect(distance).toBeCloseTo(8.45, 1)
    expect(collision.blocked(sign, .3, undefined, true)).toBe(true)
    expect(collision.cameraBlocked(sign, 2.66)).toBe(true)
    expect(collision.cameraBlocked(sign, 2.75)).toBe(false)
    const taxi = roadPose(road, s, 1.83)
    const car = { ...taxi, radius: 1.02, halfLength: 2.32 }
    expect(collision.fits(car, taxi, taxi.yaw)).toBe(true)
    expect(collision.fits(car, sign, sign.yaw)).toBe(false)
    for (const side of [4.67, 5.28, 7.21]) {
      walk(roadPose(road, s - 2, side), roadPose(road, s + 2, side), .1)
    }
  }
})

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

it('keeps curb fixtures out of overlapping streets, including the ends of long shelters', () => {
  let checked = 0
  for (const block of city.blocks.values()) for (const item of block.fixtures) {
    checked++
    for (const nearby of city.nearby(item, 64)) for (const road of nearby.streets) {
      if (road.grade === 7 || road.name.endsWith(' Tunl')) continue
      const gap = road.closest(item).distance - road.halfWidth
      if (gap >= Math.hypot(item.radius, item.halfLength)) continue
      expect(gap).toBeGreaterThanOrEqual(item.radius)
      for (const end of [-1, 1]) for (const side of [-1, 1]) {
        const p = offset(item, item.yaw, end * item.halfLength, side * item.radius)
        expect(road.closest(p).distance).toBeGreaterThanOrEqual(road.halfWidth)
      }
    }
  }
  expect(checked).toBeGreaterThan(41000)
})

it('moves the Market hydrant off southbound 101 and leaves the Octavia crossing open', () => {
  const market = city.streets.get('8760101')!
  const old = { x: 2346.566, z: -1301.317 }
  const car = { ...old, yaw: 2.82, radius: 1.02, halfLength: 2.32 }
  expect(collision.fits(car, old, car.yaw)).toBe(true)
  const hydrant = city.nearby(old, 12).flatMap(b => b.fixtures)
    .find(f => f.model === 'hydrant' && distance(f, old) < 12)!
  expect(market.closest(hydrant).distance - market.halfWidth).toBeCloseTo(.54, 1)
  expect(collision.blocked(hydrant)).toBe(true)
  for (const lane of crossingLanes) for (const sign of [-1, 1]) {
    const p = roadPose(market, market.crosswalk(1) + sign * lane)
    walk(offset(p, p.yaw, 0, -market.landing), offset(p, p.yaw, 0, market.landing), .15)
  }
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

it('keeps a mounted control for each approach without putting signs back on tracks', () => {
  const corners = [...city.blocks.values()].flatMap(block => block.corners)
  const mounted = new Map(corners.map(p => [p.control, p]))
  expect(mounted.size).toBe(corners.length)
  for (const block of city.blocks.values()) for (const row of block.crosswalks) {
    const pole = mounted.get(row.control)
    if (pole || (row.control.phase < 0 && city.nearTracks(row, 2.08))) continue
    throw Error('Missing control at ' + JSON.stringify(row.center))
  }
  for (const id of ['13714201', '4640103']) {
    const road = city.streets.get(id)!
    const control = road.controls[1]!
    const pole = mounted.get(control)!
    const driver = roadPose(road, road.crosswalk(1) - 12, road.oneWay ? 0 : lane(road.halfWidth))
    const head = offset(pole, pole.yaw, 0, -(pole.farSideReach ?? 0))
    expect(Math.cos(pole.yaw - driver.yaw)).toBeGreaterThan(.85)
    expect(city.nearTracks(pole, 2.08)).toBe(false)
    expect(collision.blocked(pole, .01)).toBe(true)
    expect(collision.building(pole, .4)).toBeUndefined()
    for (let t = 0; t <= 1; t += .01) {
      const p = { x: driver.x + t * (head.x - driver.x), z: driver.z + t * (head.z - driver.z) }
      expect(collision.building(p, .1, 1.6)).toBeUndefined()
    }
    if (control.phase >= 0) {
      expect(pole.farSideReach).toBeDefined()
      expect(distance(head, offset(driver, driver.yaw, distance(driver, head)))).toBeLessThan(2)
    }
  }
})

it('paints the incoming lane even where a wider crossing clips the stripes', () => {
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  for (const [id, end] of [['9095101', 0], ['9095202', 1], ['3169201', 0], ['6041204', 1]] as const) {
    const road = city.streets.get(id)!
    const control = road.controls[end]!
    const decor = streetDecor(city, [{ road, start: 0, end: road.length }], materials, [])
    const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
    const back = control.bar!.back
    if (id === '6041204') expect(back).toBeGreaterThan(0)
    else expect(back).toBe(0)
    const cut = control.setback + stopBar + back
    for (const delta of [-1, 0, 1]) {
      const side = (road.oneWay ? 0 : lane(road.halfWidth)) + delta
      const p = roadPose(road, end ? road.length - cut : cut, end ? side : -side)
      const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
      expect(ray.intersectObject(paint).length).toBeGreaterThan(0)
    }
  }
  expect(city.streets.get('2864002')!.controls[1]!.bar).toBeUndefined()
})

it('covers both Treat wheels with a single shared bar at 16th', () => {
  const road = city.streets.get('12681000')!
  const owner = city.streets.get('6744000')!
  expect(road.controls[1]!.bar).toBeUndefined()
  expect(owner.controls[1]!.bar!.back).toBe(0)
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  const decor = streetDecor(city, [{ road: owner, start: 0, end: owner.length }], materials, [])
  const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
  const at = road.length - road.controls[1]!.setback - stopBar
  for (const delta of [-.8, 0, .8]) {
    const hit = [-.4, -.2, 0, .2, .4].some(d => {
      const p = roadPose(road, at + d, lane(road.halfWidth) + delta)
      const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
      return ray.intersectObject(paint).length > 0
    })
    expect(hit).toBe(true)
  }
})

it.each([
  ['9144000', 0, 'Highland'],
  ['8050201', 1, 'Higuera'],
  ['8772101', 1, 'Douglass'],
  ['9151101', 1, 'Trumbull'],
  ['8456101', 1, 'Octavia'],
] as const)('shows the walk phase from both lanes on both curbs at %s:%i (%s)', async (id, end, cross) => {
  const ctx = new Proxy({}, { get: () => () => {} })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const { Crossings } = await import('../src/crossings')
    const road = city.streets.get(id)!
    const control = road.controls[end]!
    expect(control.cross).toContain(cross)
    const corners = [...city.blocks.values()].flatMap(b => b.corners)
    const poles = [corners.find(c => c.control === control)!]
    if (cross === 'Highland') {
      expect(control.sharedStripe).toBeDefined()
      const neighbor = city.streets.get('6910000')!.controls[0]
      poles.push(corners.find(c => c.control === neighbor)!)
    }
    const model = new Crossings(city, poles, { object: () => new Group() } as unknown as Assets, collision)
    const panel = model['panels']!.mesh
    const uv = panel.geometry.getAttribute('uv')
    for (const [phase, cell] of [[16, 10], [19, 9], [24, 4], [28, 0]]) {
      model.update(32 + phase - control.phase - (control.phase >= 12 ? 4 : 0))
      expect(uv.getX(0)).toBeCloseTo(cell / 11)
    }
    const vertices = panel.geometry.getAttribute('position')
    const center = (i: number) => new Vector3().fromBufferAttribute(vertices, i)
      .lerp(new Vector3().fromBufferAttribute(vertices, i + 3), .5)
    const target = center(0)
    if (poles.length > 1) expect(target.distanceTo(center(4))).toBeGreaterThan(.7)
    const lanes = control.sharedStripe ? sharedLanes : crossingLanes
    for (const sign of [-1, 1]) for (const d of lanes) {
      const p = roadPose(road, road.crosswalk(end) + sign * d, sign * road.landing)
      const eye = new Vector3(p.x, city.ground(p) + 1.6, p.z)
      const ray = new Raycaster(eye, target.clone().sub(eye).normalize())
      const hit = ray.intersectObject(panel)[0]
      expect(hit).toBeDefined()
      expect(hit.faceIndex).toBeLessThan(2)
      expect(-hit.face!.normal.dot(ray.ray.direction)).toBeGreaterThan(.35)
      expect(hit.distance).toBeLessThan(ray.intersectObject(model.children[2])[0].distance)
      for (let t = 0; t < 1; t += .01) {
        const q = eye.clone().lerp(target, t)
        expect(collision.building(q, .15, q.y - city.ground(q))).toBeUndefined()
      }
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('uses a far-side signal when moving the Market crossing would strand walkers in the other carriageway', () => {
  const market = city.streets.get('8759201')!
  const control = market.controls[1]!
  const old = roadPose(market, market.length - 13.1, market.halfWidth + .62)
  expect(collision.blocked(old, 1.3)).toBe(false)
  const block = city.nearby(old, 36).flatMap(b => b.corners)
  const corner = block.find(c => c.control === control)!
  expect(corner.farSideReach).toBeDefined()
  expect(city.clearOfRoads(corner)).toBe(true)
  expect(collision.blocked(corner)).toBe(true)
  expect(control.setback).toBe(13.1)
  expect(market.crosswalk(1)).toBeCloseTo(market.length - control.setback - 1.72)
})

it('takes Leese walkers across the visible Mission stripes to both sidewalks at Highland', () => {
  const road = city.streets.get('8283000')!
  const mission = city.streets.get('9144000')!
  const control = road.controls[1]!
  expect(control.cross).toBe('Highland Ave')
  expect(control.setback).toBe(6.2)
  expect(road.mergedEnd).toBe(1)
  expect(control).toBe(mission.controls[0])
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  const decor = streetDecor(city, [{ road: mission, start: 0, end: mission.length }], materials, [])
  const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
  for (const lane of sharedLanes) for (const side of [-1, 1]) {
    const at = mission.crosswalk(0) + side * lane
    const a = roadPose(mission, at, side * mission.landing)
    const b = roadPose(mission, at, -side * mission.landing)
    for (const end of [a, b]) {
      expect(collision.blocked(end, .35)).toBe(false)
      for (const street of city.streets.values()) {
        if (street.grade === 7 || street.name.endsWith(' Tunl')) continue
        if (street.closest(end).distance < street.halfWidth + .35) throw Error(street.id + ' overlaps landing')
      }
    }
    walk(a, b, .15)
    for (let d = -mission.halfWidth + .65; d < mission.halfWidth - .3; d += 1.12) {
      const p = roadPose(mission, at, d)
      const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
      expect(ray.intersectObject(paint).length).toBeGreaterThan(0)
    }
  }
  const corner = city.nearby(road.sample(road.length), 24).flatMap(b => b.corners).find(c => c.control === control)!
  expect(corner.farSideReach).toBeDefined()
  expect(collision.building(corner, .2)).toBeUndefined()
})

it('keeps relocated walking lanes clear after placing poles, signs and trolley supports', () => {
  let checked = 0
  for (const block of city.blocks.values()) for (const { band } of block.crosswalks) {
    if (!band) continue
    checked++
    for (const lane of band.lanes) {
      for (const sign of [-1, 1]) {
        const end = offset(lane, lane.yaw, 0, sign * band.landing)
        if (!city.clearOfRoads(end) || collision.blocked(end, .35)) throw Error('Blocked curb: ' + JSON.stringify(end))
      }
      for (let d = -band.landing; d < band.landing; d += .15) {
        const p = offset(lane, lane.yaw, 0, d)
        if (collision.blocked(p, .35)) throw Error('Blocked route: ' + JSON.stringify(p))
      }
    }
  }
  expect(checked).toBeGreaterThan(1500)
})

it('preserves stripe coverage on bends and unsigned paths beside another stop line', () => {
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  for (const [id, end] of [['12513000', 0], ['11916000', 1], ['9710000', 1], ['3573000', 0],
    ['3576000', 0], ['2833000', 1], ['913201', 1], ['9465000', 1], ['12194000', 1]] as const) {
    const road = city.streets.get(id)!
    const decor = streetDecor(city, [{ road, start: 0, end: road.length }], materials, [])
    const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
    for (const lane of crossingLanes) for (const sign of [-1, 1]) {
      const at = road.crosswalk(end) + sign * lane
      let last = -road.halfWidth
      for (let d = last; d < road.halfWidth; d += .1) {
        const p = roadPose(road, at, d)
        const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
        if (ray.intersectObject(paint).length) last = d
        if (d - last > 1.38) throw Error('Missing stripe on ' + road.name)
      }
    }
  }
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

function stripeProbe(id: string) {
  const road = city.streets.get(id)!
  const materials = { markings: new MeshStandardMaterial({ side: DoubleSide }), hardware: new MeshStandardMaterial() }
  const decor = streetDecor(city, [{ road, start: 0, end: road.length }], materials, [])
  const paint = decor.children.find(c => c instanceof Mesh && c.material === materials.markings)!
  return (index: number) => {
    const p = roadPose(road, road.crosswalk(0), -road.halfWidth + .65 + 1.12 * index)
    const ray = new Raycaster(new Vector3(p.x, city.ground(p) + 1, p.z), new Vector3(0, -1, 0))
    return ray.intersectObject(paint).length > 0
  }
}

it('does not leave a two-stripe stub in Park Presidio at Geary', () => {
  const painted = stripeProbe('10267101')
  for (let i = 0; i < 11; i++) expect(painted(i)).toBe(false)
})

it('trims only the extra Market stripes overlapping the controlled crossing at Ellis', () => {
  const painted = stripeProbe('8747202')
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
