import { readFile } from 'node:fs/promises'
import { Group, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { AlcatrazDock, alcatrazWalk, buildAlcatrazDock } from '../src/alcatraz-dock'
import type { Assets } from '../src/assets'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { Landmarks } from '../src/landmarks'
import { distance, offset } from '../src/math'
import { buildRedwoodPark, redwoodBirdMix, RedwoodPark, redwoodPark } from '../src/redwood-park'
import type { World } from '../src/world'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    place() {}
    pose() {}
    locomotion() {}
    animate() {}
  },
}))

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  label: () => new Mesh(),
}))

vi.mock('../src/baths', async importOriginal => ({
  ...await importOriginal<typeof import('../src/baths')>(),
  buildBaths: () => new Group(),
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

it('keeps a saved binoculars position valid before landmark geometry streams in', () => {
  const dock = new AlcatrazDock()
  const savedCity = new City(city.heights, city.bay)
  const collision = new Collision(savedCity)
  const yaw = dock.place.yaw! - 0.15
  const position = offset(dock.place, yaw, 7.7, -1.1)
  const floor = 2.12
  expect(savedCity.ground(position)).toBeLessThan(0.24)
  new Landmarks(new Scene(), {} as Assets, savedCity, null!, collision, null!, null!, null!, null!,
    { alcatraz: dock } as World['optionalEncounters'], null!, null!)
  expect(collision.safePoint(position, 0.32, floor)).toEqual(position)
})

it('puts the pier pitch and binocular view on a walkable optional dock beside the Bay', () => {
  const dock = new AlcatrazDock()
  const collision = new Collision(city)
  const root = new Group()
  alcatrazWalk(city, collision, dock)
  const animate = buildAlcatrazDock(root, {} as Assets, city, dock)
  const start = dock.place
  expect(start).toMatchObject({ id: 'alcatraz-dock', type: 'place' })
  const yaw = start.yaw! - 0.15
  const pitch = offset(start, yaw, 2.5)
  expect(dock.interact(pitch)[0]).toMatchObject({ speaker: 'Hardcore Founder', text: expect.stringContaining('Zero distractions') })
  expect(dock.interact(redwoodPark)).toEqual([])
  const viewer = offset(start, yaw, 6.9)
  expect(city.terrainHeight(viewer.x, viewer.z)).toBeLessThan(city.ground(viewer))
  for (let along = 0; along <= 6.9; along += 0.25) {
    expect(collision.blocked(offset(start, yaw, along)), 'dock at ' + along).toBe(false)
  }
  expect(dock.nearViewer(new Vector3(viewer.x, city.ground(viewer), viewer.z))).toBe(true)
  expect(dock.nearViewer(new Vector3(viewer.x, -2, viewer.z))).toBe(false)
  expect(dock.nearViewer(new Vector3(pitch.x, city.ground(pitch), pitch.z))).toBe(false)
  const camera = new PerspectiveCamera(51.5)
  dock.aim(camera)
  expect(camera.fov).toBeLessThan(8)
  const sightline = camera.getWorldDirection(new Vector3())
  expect(sightline.z).toBeLessThan(-0.7)
  for (let meters = 5; meters < 650; meters += 5) {
    const p = camera.position.clone().addScaledVector(sightline, meters)
    expect(collision.building(p, 0.2, p.y), 'sightline at ' + meters).toBeUndefined()
  }
  expect(dock.reading.caption).toContain('employee turnover')
  animate(1, viewer)
})

it('can walk onto the dock from shore at 60 FPS in slow walk mode', () => {
  const dock = new AlcatrazDock()
  const shore = new City(city.heights, city.bay)
  const collision = new Collision(shore)
  alcatrazWalk(shore, collision, dock)
  const yaw = dock.place.yaw! - 0.15
  const start = offset(dock.place, yaw, -0.8)
  const step = offset({ x: 0, z: 0 }, yaw, 1.46 / 60)
  let point = start
  for (let frame = 0; frame < 60; frame++) {
    point = collision.move(point, step.x, step.z, false, shore.ground(point))
  }
  expect(distance(point, offset(start, yaw, 1.46))).toBeLessThan(0.01)
})

it('can cross the shore laterally in front of the dock without an invisible step', () => {
  const dock = new AlcatrazDock()
  const shore = new City(city.heights, city.bay)
  const collision = new Collision(shore)
  const yaw = dock.place.yaw! - 0.15
  const start = offset(dock.place, yaw, -0.45, -3.35)
  const step = offset({ x: 0, z: 0 }, yaw, 0, 1.46 / 60)
  const end = offset(start, yaw, 0, 1.46)
  const walk = () => {
    let point = start
    for (let frame = 0; frame < 60; frame++) {
      point = collision.move(point, step.x, step.z, false, shore.ground(point))
    }
    return distance(point, end)
  }
  expect(walk()).toBeLessThan(0.01)
  alcatrazWalk(shore, collision, dock)
  expect(walk()).toBeLessThan(0.01)
})

it('paces on a clear park path and cycles exactly three VC lines', () => {
  const park = new RedwoodPark()
  const collision = new Collision(city)
  const animate = buildRedwoodPark(new Group(), {} as Assets, city, collision, park)
  expect(park.place).toMatchObject({ id: 'redwood-park', type: 'place', area: 'Financial District' })
  expect(collision.blocked(park.place)).toBe(false)
  expect(park.interact({ x: 0, z: 0 })).toEqual([])
  const first = park.interact(park.walker)
  expect(first).toHaveLength(1)
  expect(first[0]).toMatchObject({ speaker: 'Walking VC', text: expect.stringContaining('Walking 1:1 on Asynchronous Alignment') })
  expect(park.interact(park.walker)[0].text).toContain('vesting')
  expect(park.interact(park.walker)[0].text).toContain('offline')
  expect(park.interact(park.walker)).toEqual(first)
  const start = park.walker
  for (let i = 1; i <= 180; i++) {
    animate(i / 60, park.place)
    expect(collision.blocked(park.walker)).toBe(false)
  }
  expect(distance(start, park.walker)).toBeGreaterThan(2)
  park.update(first[0])
  const stopped = park.walker
  animate(3.1, park.place)
  expect(park.walker).toEqual(stopped)
})

it('keeps birdsong local to the grove and quieter indoors', () => {
  const near = redwoodBirdMix(redwoodPark, false)
  expect(near).toBeGreaterThan(0)
  expect(redwoodBirdMix(redwoodPark, true)).toBeLessThan(near)
  expect(redwoodBirdMix(offset(redwoodPark, 0, 20), false)).toBeLessThan(near)
  expect(redwoodBirdMix(offset(redwoodPark, 0, 32), false)).toBe(0)
})
