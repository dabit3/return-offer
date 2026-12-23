import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { AlcatrazDock, alcatrazWalk, buildAlcatrazDock } from '../src/alcatraz-dock'
import type { Assets } from '../src/assets'
import { dimSumFounder } from '../src/chinatown'
import { City, roadPose } from '../src/city'
import { govTechFounder, isCityHall } from '../src/city-hall'
import { clarionAlley, clarionObstacles, muralFounder } from '../src/clarion-alley'
import { Collision, touches } from '../src/collision'
import { buildFort, defenseTechFounder, fortPointAt, fortWalk } from '../src/fort-point'
import { cathedralObstacles, philanthropyFounder } from '../src/grace-cathedral'
import { verticalFarmingFounder } from '../src/conservatory'
import { hydrofoilFounder } from '../src/crissy-kites'
import { spatialFounder } from '../src/dewey-plaza'
import { dessertFounder, ghirardelliObstacles } from '../src/ghirardelli-square'
import { biotechLongevityFounder } from '../src/cal-academy'
import { courtsideFounder } from '../src/chase-center'
import { giantGlove, gloveObstacles, moneyballFounder } from '../src/giant-glove'
import { Landmarks } from '../src/landmarks'
import { arrival, neighborhoods, stuntCrests } from '../src/locations'
import { distance, offset } from '../src/math'
import { McCoveyCove, mccoveyObstacles } from '../src/mccovey-cove'
import { artProvenanceFounder, copperArchitectureFounder } from '../src/museums'
import { coldPlungeFounder } from '../src/ocean-bonfire'
import { cathedralPoint, huntingtonFountain } from '../src/nob-hill-sites'
import { windTokenFounder } from '../src/dutch-windmill'
import { beatPoetFounder } from '../src/north-beach'
import { mindfulnessFounder } from '../src/park-and-haight'
import { Pier14Founder, pier14Walk } from '../src/pier-14'
import { marineFounder } from '../src/pier-sea-lions'
import { buildRedwoodPark, redwoodBirdMix, RedwoodPark, redwoodPark } from '../src/redwood-park'
import { rooftopFounder } from '../src/salesforce-park'
import { encounterProgress } from '../src/tracker'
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

it('lands at each new discovery and cycles its three lines around the founder, not the arrival', () => {
  const dessert = dessertFounder()
  const rooftop = rooftopFounder()
  const collision = new Collision(city)
  const encounters = [dessert, rooftop]
  const places = encounters.map(encounter => encounter.place)
  expect(encounterProgress(places, ['ghirardelli-square'])).toEqual({
    entries: [{ place: dessert.place, found: true }, { place: rooftop.place, found: false }], count: 1,
  })
  const pitches = [
    '$19 Vertically Integrated Hot Fudge — Series A at $120M Post',
    'Our 5.4-acre sky garden boosted cross-functional alignment by 400% while cutting the free snacks',
  ]
  for (const [i, encounter] of encounters.entries()) {
    encounter.obstacle(collision)
    const { x, z, yaw } = encounter.place
    expect(collision.safePoint({ x, z })).toEqual({ x, z })
    expect(encounter.near({ x, z })?.goal).toBe(pitches[i])
    expect(encounter.near(offset(encounter.spot, yaw!, 2.8))).toBeDefined()
    expect(encounter.interact(offset(encounter.place, yaw!, -1.6))).toEqual([])
    const lines = Array.from({ length: 4 }, () => encounter.interact({ x, z })[0].text)
    expect(lines[0]).toContain(i ? pitches[i] : 'we own the entire stack')
    expect(new Set(lines).size).toBe(3)
    expect(lines[3]).not.toBe(lines[2])
  }
})

it.each([
  [philanthropyFounder, 'grace-cathedral', 'Post-Exit Philanthropy Salon Founder',
    'Longtermist Liquidity for Fifth-Dimension Impact', 'I’m giving it all away'],
  [defenseTechFounder, 'fort-point-brick-archway', 'Sovereign-Cloud Defense-Tech Founder',
    'Air-Gapped Brick-and-Mortar Inference Bunkers', 'Air-Gapped Brick-and-Mortar Inference Bunkers'],
] as const)('places the %s interaction on the founder rather than its arrival', (create, id, title, pitch, quote) => {
  const founder = create()
  const collision = new Collision(city)
  const fort = city.sites.find(site => site.fort)!
  fortWalk(fort, fort.fort!, city, collision)
  cathedralObstacles(collision)
  founder.obstacle(collision)
  const { place, spot } = founder
  expect(place.id).toBe(id)
  expect(arrival(place, city)).toBe(place)
  expect(collision.safePoint(place)).toEqual({ x: place.x, z: place.z })
  expect(collision.blocked(spot)).toBe(true)
  expect(founder.near(offset(spot, place.yaw!, 2.8))).toMatchObject({ title, goal: pitch })
  expect(founder.interact(offset(place, place.yaw!, -1))).toEqual([])
  const lines = Array.from({ length: 4 }, () => founder.interact(place)[0])
  expect(lines[0]).toMatchObject({ speaker: title })
  expect(lines[0].text).toContain(quote)
  expect(new Set(lines.map(line => line.text)).size).toBe(3)
  expect(lines[3]).not.toEqual(lines[2])
})

it('places the Fort Point gate uplight in fort-local coordinates despite the brick mesh scale', () => {
  const scene = new Group()
  const shell = new Group()
  const brick = new Mesh(undefined, new MeshStandardMaterial())
  brick.name = 'shell_redbrick'
  brick.position.set(10.574, 7.2585, -28.0125)
  brick.scale.setScalar(48.71)
  shell.add(brick)
  scene.add(shell)
  const assets = { models: { fortpoint: { scene } } } as unknown as Assets
  const fort = buildFort(fortPointAt(0, 0), assets, { value: 1 })
  const material = (fort.getObjectByName(brick.name) as typeof brick).material
  const shader = {
    uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <emissivemap_fragment>',
  } as Parameters<typeof material.onBeforeCompile>[0]
  material.onBeforeCompile(shader, {} as Parameters<typeof material.onBeforeCompile>[1])
  const gateJamb = new Vector3(5.3, 2, -.25)
  const raw = gateJamb.clone().sub(brick.position).divideScalar(brick.scale.x)
  const transformed = raw.applyMatrix4(shader.uniforms.fortBrickToFort.value)
  expect(transformed.distanceTo(gateJamb)).toBeLessThan(1e-9)
  expect(shader.vertexShader).toContain('fortBrickToFort * vec4(position, 1.0)')
})

it('keeps both lanes of Marine Drive level where they meet Fort Point', () => {
  const fort = city.sites.find(site => site.fort)!
  fortWalk(fort, fort.fort!, city, new Collision(city))
  const road = city.streets.get('19507000')!
  for (let s = 485; s < 570; s += .5) for (const side of [-2, 0, 2, 4]) {
    expect(city.ground(roadPose(road, s, side)), s + ',' + side).toBeCloseTo(3.2, 1)
  }
})

it('keeps the landmark solids off the Nob Hill street and Fort Point walking routes', () => {
  const collision = new Collision(city)
  const fort = city.sites.find(site => site.fort)!
  fortWalk(fort, fort.fort!, city, collision)
  cathedralObstacles(collision)
  philanthropyFounder().obstacle(collision)
  defenseTechFounder().obstacle(collision)
  expect(collision.blocked(cathedralPoint(-15, 33))).toBe(true)
  expect(collision.blocked(huntingtonFountain)).toBe(true)
  expect(collision.blocked(cathedralPoint(-10.5, 54))).toBe(false)
  expect(collision.blocked(cathedralPoint(9, 99.4))).toBe(false)
  expect(collision.blocked(fortPointAt(5.28, .16))).toBe(true)
  for (let z = -3; z <= 16; z++) expect(collision.blocked(fortPointAt(7.4, z))).toBe(false)
  const oldFort = neighborhoods(city).find(place => place.id === 'fort')!
  expect(collision.safePoint(oldFort)).toEqual({ x: oldFort.x, z: oldFort.z })
  for (const id of ['3542000', '3543000', '12441000', '7578000', '19507000', 'fort-path']) {
    const road = city.streets.get(id)!
    for (let s = 0; s < road.length; s += 2) {
      const edge = road.halfWidth + road.sidewalk
      for (const side of [-edge, -edge / 2, 0, edge / 2, edge]) {
        expect([...collision.objects].some(body => touches(roadPose(road, s, side), body, .34)), id).toBe(false)
      }
    }
  }
  const stunts = stuntCrests(city)
  expect(stunts).toHaveLength(5)
  for (const crest of stunts) {
    expect(collision.blocked(crest, .66)).toBe(false)
    expect(collision.blocked(crest.approach, .66)).toBe(false)
  }
})

it.each([
  [muralFounder, clarionAlley, clarionObstacles, 'clarion-alley', 'Generative Mural-Wrapper Founder',
    'We turned every mural in the Mission into a token. Then we pivoted to an AI paint roller. We’ve raised $18M, and nobody’s painted anything.'],
  [moneyballFounder, giantGlove, gloveObstacles, 'oracle-park-giant-glove', 'Moneyball-for-Hiring Founder',
    'We replaced the whiteboard interview with a batting cage. Our new staff engineer can’t code, but he’s hitting .412.'],
] as const)('routes players to %s without blocking the approach or nearby encounters',
  (create, site, addObstacles, id, speaker, firstLine) => {
    const founder = create()
    const cove = new McCoveyCove()
    const collision = new Collision(city)
    mccoveyObstacles(collision)
    addObstacles(collision)
    founder.obstacle(collision)
    const { place, spot } = founder
    expect(place.id).toBe(id)
    expect(encounterProgress([place, cove.place], [id])).toMatchObject({
      entries: [{ place, found: true }, { place: cove.place, found: false }], count: 1,
    })
    expect(arrival(place, city)).toBe(place)
    expect(collision.safePoint(place)).toEqual({ x: place.x, z: place.z })
    expect(city.ground(place)).toBeGreaterThan(city.waterLevel(place))
    expect(collision.blocked(site)).toBe(true)
    expect(collision.blocked(spot)).toBe(true)
    expect(collision.blocked(cove.place)).toBe(false)
    expect(cove.near(place)).toBeUndefined()
    expect(founder.near(cove.place)).toBeUndefined()
    const nearFounderOnly = offset(spot, place.yaw!, 2.8)
    const nearArrivalOnly = offset(place, place.yaw!, -1.5)
    expect(founder.near(nearFounderOnly)?.title).toBe(speaker)
    expect(founder.interact(nearArrivalOnly)).toEqual([])
    const lines = Array.from({ length: 4 }, () => founder.interact(place)[0])
    expect(lines[0]).toMatchObject({ speaker, text: firstLine })
    expect(new Set(lines.map(line => line.text)).size).toBe(3)
    expect(lines[3]).not.toEqual(lines[2])
  })

it('leaves Beach Street pavement open and stops walkers at the rotated brick facade', () => {
  const collision = new Collision(city)
  ghirardelliObstacles(collision)
  expect(collision.blocked({ x: 2325.1, z: -5131.3 })).toBe(false)
  expect(collision.blocked({ x: 2325.1, z: -5126.1 })).toBe(true)
})

it.each([
  ['mural wall', clarionAlley, clarionObstacles, .08, [5.8, 0], [5.8, .9]],
  ['glove pedestal', giantGlove, gloveObstacles, -2.28, [3.3, 0], [.2, 1.6]],
] as const)('blocks the visible %s without blocking the adjacent pavement',
  (_name, site, addObstacles, meshYaw, inside, outside) => {
    const collision = new Collision(city)
    addObstacles(collision)
    const worldPoint = ([x, z]: readonly [number, number]) => {
      const local = new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), meshYaw)
      return { x: site.x + local.x, z: site.z + local.z }
    }
    expect(collision.blocked(worldPoint(inside))).toBe(true)
    expect(collision.blocked(worldPoint(outside))).toBe(false)
  })

it('blocks the Salesforce plaza planters and posts without blocking its entrance', () => {
  const collision = new Collision(city)
  const rooftop = rooftopFounder()
  new Landmarks(new Scene(), {} as Assets, new City(city.heights, city.bay), null!, collision, null!, null!, null!, null!, {
    alcatraz: new AlcatrazDock(), pier14: new Pier14Founder(), dessert: dessertFounder(), rooftop,
    mural: muralFounder(), moneyball: moneyballFounder(),
    marine: marineFounder(), spatial: spatialFounder(), govTech: govTechFounder(), hydrofoil: hydrofoilFounder(),
    dimSum: dimSumFounder(), mindfulness: mindfulnessFounder(),
    verticalFarming: verticalFarmingFounder(), coldPlunge: coldPlungeFounder(),
    windToken: windTokenFounder(), beatPoet: beatPoetFounder(),
    artProvenance: artProvenanceFounder(), copperArchitecture: copperArchitectureFounder(),
    philanthropy: philanthropyFounder(), defenseTech: defenseTechFounder(),
    biotechLongevity: biotechLongevityFounder(), courtside: courtsideFounder(),
  } as World['optionalEncounters'], null!, null!, null!, { value: 0 }, null!)
  expect.soft(collision.blocked({ x: 4732.59, z: -3323.52 }), 'west planter').toBe(true)
  expect.soft(collision.blocked({ x: 4733.79, z: -3322.32 }), 'west post').toBe(true)
  expect(collision.blocked({ x: 4734.7, z: -3324.5 })).toBe(false)
  expect(collision.blocked(rooftop.place)).toBe(false)
})

it('keeps a saved binoculars position valid before landmark geometry streams in', () => {
  const dock = new AlcatrazDock()
  const savedCity = new City(city.heights, city.bay)
  const collision = new Collision(savedCity)
  const yaw = dock.place.yaw! - 0.15
  const position = offset(dock.place, yaw, 7.7, -1.1)
  const floor = 2.12
  expect(savedCity.ground(position)).toBeLessThan(0.24)
  new Landmarks(new Scene(), {} as Assets, savedCity, null!, collision, null!, null!, null!, null!,
    {
      alcatraz: dock, pier14: new Pier14Founder(), dessert: dessertFounder(), rooftop: rooftopFounder(),
      mural: muralFounder(), moneyball: moneyballFounder(),
      marine: marineFounder(), spatial: spatialFounder(), govTech: govTechFounder(), hydrofoil: hydrofoilFounder(),
      dimSum: dimSumFounder(), mindfulness: mindfulnessFounder(),
      verticalFarming: verticalFarmingFounder(), coldPlunge: coldPlungeFounder(),
      windToken: windTokenFounder(), beatPoet: beatPoetFounder(),
      artProvenance: artProvenanceFounder(), copperArchitecture: copperArchitectureFounder(),
      philanthropy: philanthropyFounder(), defenseTech: defenseTechFounder(),
      biotechLongevity: biotechLongevityFounder(), courtside: courtsideFounder(),
    } as World['optionalEncounters'], null!, null!, null!, { value: 0 }, null!)
  expect(collision.safePoint(position, 0.32, floor)).toEqual(position)
})

it('keeps both founders grounded on dry approaches before the landmark geometry streams', () => {
  const collision = new Collision(city)
  const govTech = govTechFounder()
  const hydrofoil = hydrofoilFounder()
  new Landmarks(new Scene(), {} as Assets, city, null!, collision, null!, null!, null!, null!, {
    alcatraz: new AlcatrazDock(), pier14: new Pier14Founder(), dessert: dessertFounder(), rooftop: rooftopFounder(),
    mural: muralFounder(), moneyball: moneyballFounder(),
    marine: marineFounder(), spatial: spatialFounder(), govTech, hydrofoil,
    dimSum: dimSumFounder(), mindfulness: mindfulnessFounder(),
    verticalFarming: verticalFarmingFounder(), coldPlunge: coldPlungeFounder(),
    windToken: windTokenFounder(), beatPoet: beatPoetFounder(),
    artProvenance: artProvenanceFounder(), copperArchitecture: copperArchitectureFounder(),
    philanthropy: philanthropyFounder(), defenseTech: defenseTechFounder(),
    biotechLongevity: biotechLongevityFounder(), courtside: courtsideFounder(),
  } as World['optionalEncounters'], null!, null!, null!, { value: 0 }, null!)
  const hall = city.sites.find(isCityHall)!
  expect(collision.building(hall, .32)?.code).toBe(4)
  expect(city.ground(govTech.spot)).toBeCloseTo(19.49)
  expect(city.ground(govTech.place)).toBeCloseTo(19.31)
  expect(city.ground(hydrofoil.spot)).toBeCloseTo(3.2)
  for (const founder of [govTech, hydrofoil]) {
    for (const point of [founder.spot, founder.place]) expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point))
    expect(collision.building(founder.spot, .32)).toBeUndefined()
    expect(collision.blocked(founder.spot)).toBe(true)
    expect(collision.safePoint(founder.place)).toEqual({ x: founder.place.x, z: founder.place.z })
    expect(collision.blocked(founder.place)).toBe(false)
  }
  let walker = offset(govTech.place, govTech.place.yaw!, -1.2, 1)
  const finish = offset(walker, govTech.place.yaw!, 4)
  const dx = (finish.x - walker.x) / 100, dz = (finish.z - walker.z) / 100
  for (let i = 0; i < 100; i++) walker = collision.move(walker, dx, dz, false)
  expect(distance(walker, finish)).toBeLessThan(.01)
})

it('connects the Pier 14 approach to dry land and preserves the saved spawn over water', () => {
  const pier14 = new Pier14Founder()
  const waterfront = new City(city.heights, city.bay)
  const collision = new Collision(waterfront)
  const { x, z } = pier14.place
  expect(waterfront.ground({ x, z })).toBeLessThan(0)
  pier14Walk(waterfront, collision, pier14)
  expect(collision.blocked({ x: 5163.12, z: -3662.74 })).toBe(false)
  expect(collision.safePoint({ x, z })).toEqual({ x, z })
  const yaw = 1.24
  let point = offset({ x, z }, yaw, -86)
  const advance = offset({ x: 0, z: 0 }, yaw, .25)
  for (let i = 0; i < 344; i++) point = collision.move(point, advance.x, advance.z, false)
  expect(distance(point, { x, z })).toBeLessThan(.01)
  expect(pier14.near({ x, z, y: waterfront.ground({ x, z }) })).toBeDefined()
  expect(pier14.near({ x, z, y: 0 })).toBeUndefined()
})

it('walks across the center of the Pier 14 entrance in slow-walk steps at 60 FPS', () => {
  const pier14 = new Pier14Founder()
  const collision = new Collision(city)
  pier14Walk(city, collision, pier14)
  const yaw = 1.24
  const entrance = { x: 5168.62, z: -3668.27 }
  const start = offset(entrance, yaw, -.6)
  const advance = offset({ x: 0, z: 0 }, yaw, 1.46 / 60)
  let point = start
  for (let i = 0; i < 90; i++) point = collision.move(point, advance.x, advance.z, false)
  expect(distance(point, offset(start, yaw, 90 * 1.46 / 60))).toBeLessThan(.01)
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
  expect(dock.interact(pitch)[0]).toMatchObject({ speaker: 'Hardcore Founder', text: expect.stringContaining('moving the office to Alcatraz') })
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
  expect(dock.reading.caption).toContain('last ferry')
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

it.each([1.46, 4.32])('keeps the dock walkable in both directions at %s m/s and 60 FPS', pace => {
  const dock = new AlcatrazDock()
  const shore = new City(city.heights, city.bay)
  const collision = new Collision(shore)
  alcatrazWalk(shore, collision, dock)
  const root = new Group()
  buildAlcatrazDock(root, {} as Assets, shore, dock)
  root.updateMatrixWorld(true)
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  const checkSurface = (point: { x: number; z: number }, label: string) => {
    const floor = shore.ground(point)
    ray.ray.origin.set(point.x, floor + 0.03, point.z)
    const rendered = ray.intersectObject(root)[0]?.point.y ?? -Infinity
    const terrain = shore.terrainHeight(point.x, point.z)
    expect(floor - Math.max(rendered, terrain), `${label} ${point.x},${point.z}: floor ${floor}, terrain ${terrain}, mesh ${rendered}`).toBeLessThan(0.03)
  }
  const yaw = dock.place.yaw! - 0.15
  for (const across of [-3.35, 3.35]) {
    const water = offset(dock.place, yaw, 8, across * 2)
    expect(shore.terrainHeight(water.x, water.z)).toBeLessThan(0.24)
    expect(collision.blocked(water)).toBe(true)
  }
  const paths = {
    center: [[-2, 0], [7, 0]],
    leftEdge: [[-2, -2.2], [9.8, -2.2]],
    rightEdge: [[-2, 2.2], [9.8, 2.2]],
    leftDiagonal: [[-2.3, -3.4], [1.7, -1.25]],
    rightDiagonal: [[-2.3, 3.4], [1.7, 1.25]],
    shoreEdge: [[-1, -3.35], [-1, 3.35]],
    leftApron: [[-0.4, -4.9], [-0.4, -2.2]],
    rightApron: [[-0.4, 4.9], [-0.4, 2.2]],
  }
  for (const [name, [a, b]] of Object.entries(paths)) {
    for (const [from, to] of [[a, b], [b, a]]) {
      let point = offset(dock.place, yaw, from[0], from[1])
      const end = offset(dock.place, yaw, to[0], to[1])
      const frames = Math.ceil(distance(point, end) / (pace / 60))
      const dx = (end.x - point.x) / frames, dz = (end.z - point.z) / frames
      checkSurface(point, name + ' at start')
      for (let frame = 0; frame < frames; frame++) {
        const next = collision.move(point, dx, dz, false, shore.ground(point))
        expect(distance(next, { x: point.x + dx, z: point.z + dz }), name + ' at frame ' + frame).toBeLessThan(1e-6)
        checkSurface(next, name + ' at frame ' + frame)
        point = next
      }
    }
  }
}, 15000)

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
  const rest = [park.interact(park.walker)[0], park.interact(park.walker)[0]]
  expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
    expect.stringContaining('vesting'), expect.stringContaining('offline'),
  ]))
  expect(park.interact(park.walker)[0]).not.toEqual(rest[1])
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
