import { readFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { AcquiHireRumor } from '../src/acqui-hire-rumor'
import type { Assets } from '../src/assets'
import type { Crew } from '../src/assignment'
import { Atlas } from '../src/atlas'
import { BoardBudget } from '../src/board-budget'
import type { Job } from '../src/career'
import { City } from '../src/city'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'
import { Collision } from '../src/collision'
import { deweyObstacles, isDeweyPlaza, spatialFounder } from '../src/dewey-plaza'
import { buildFerrySourdough, FerrySourdough, ferrySourdough, sourdoughObstacles } from '../src/ferry-sourdough'
import { FirstHire } from '../src/first-hire'
import { IncidentReview } from '../src/incident-review'
import { arrival, neighborhoods } from '../src/locations'
import { stalls } from '../src/market'
import { buildMcCoveyCove, McCoveyCove, mccoveyObstacles, splashKayak } from '../src/mccovey-cove'
import { distance, offset } from '../src/math'
import { MorningAfter } from '../src/morning-after'
import { NotAFeature } from '../src/not-a-feature'
import { PaidPilot } from '../src/paid-pilot'
import { marineFounder, seaLionRaft } from '../src/pier-sea-lions'
import { PublicBeta } from '../src/public-beta'
import { Renewal } from '../src/renewal'
import { ReturnOffer } from '../src/return-offer'
import { RunwayWeather } from '../src/runway-weather'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'
import { bayLapMix, seaLionMix } from '../src/sound'
import { parkEncounter, parkPoint } from '../src/south-park'
import { StealthDemo } from '../src/stealth-demo'
import { TermSheetWar } from '../src/term-sheet-war'
import { TheKeynote } from '../src/the-keynote'
import { wharfWalk } from '../src/warming-hut'

vi.mock('../src/founder-station', () => ({
  FounderStation: class {
    constructor(_crew: Crew, readonly job: Job) {}
    set = new Group()
    character() { return { root: new Group() } }
  },
}))

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    shadow = new Group()
    constructor() {
      this.root.add(this.model, this.shadow)
      for (const name of ['Spine02', 'LeftHand']) {
        const joint = new Group()
        joint.name = name
        this.model.add(joint)
      }
    }
    place() {}
    pose() {}
    sit() {}
    animate() {}
  },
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

it('can pick each Act II mission and its nearby landmark independently on the atlas', () => {
  const landmarks = neighborhoods(city)
  const crew = {} as Crew
  const pairs = [
    [new FirstHire(crew).job, 'market'],
    [new PublicBeta(crew).job, 'south-park'],
    [new BoardBudget(crew).job, 'palace'],
    [new IncidentReview(crew).job, 'hut'],
  ] as const
  const select = vi.fn()
  for (const [mission, id] of pairs) {
    const landmark = landmarks.find(place => place.id === id)!
    const atlas = Object.assign(Object.create(Atlas.prototype), {
      list: [mission, ...landmarks], scale: 4.6, selected: mission, select,
    })
    atlas.pick(landmark)
    expect(select).toHaveBeenLastCalledWith(landmark, false)
    atlas.pick(mission)
    expect(select).toHaveBeenLastCalledWith(mission, false)
  }
})

it('keeps the public beta and first hire clear of the nearby free-roam encounters', () => {
  const crew = {} as Crew
  const beta = new PublicBeta(crew).job
  const hire = new FirstHire(crew).job
  for (const popup of [parkPoint(2.4, -2.9), parkPoint(17.8, 2.25)]) {
    expect(distance(beta, popup)).toBeGreaterThanOrEqual(5 + 4)
  }
  expect(distance(beta, new StealthDemo().place)).toBeGreaterThanOrEqual(5 + 3.15)
  expect(distance(hire, new FerrySourdough().place)).toBeGreaterThanOrEqual(5 + 2.35)
})

it('keeps Act III stations and their approaches clear of existing pins, encounters and buildings', () => {
  const crew = {} as Crew
  const collision = new Collision(city)
  wharfWalk(city, collision)
  mccoveyObstacles(collision)
  sourdoughObstacles(collision)
  const missions = [new MorningAfter(crew).job, new PaidPilot(crew).job, new Renewal(crew).job, new NotAFeature(crew).job]
  const actTwo = [new FirstHire(crew).job, new PublicBeta(crew).job, new BoardBudget(crew).job, new IncidentReview(crew).job]
  const pins = [
    ...neighborhoods(city), ...actTwo, new StealthDemo().place, new FerrySourdough().place, new McCoveyCove().place,
  ]
  const avocado = stalls(city)[0]
  const checkout = offset(avocado, avocado.yaw, -1.86, 0.59)
  const coffee = new CoffeeRun()
  coffee.interact(coffeePickup)
  const handoff = coffee.objective(coffeePickup, true)!.destination!

  for (const job of missions) {
    const otherPins = [...pins, ...missions.filter(mission => mission !== job)]
    for (const pin of otherPins) expect(distance(pin, job), job.name + ' / ' + pin.name).toBeGreaterThan(10)
    for (const point of [checkout, handoff, parkPoint(7.76, 4.84)]) expect(distance(point, job)).toBeGreaterThan(10)
    const marker = offset(job, job.yaw!, 0, -1.3)
    const path = [job, marker, ...[1.25, 2.25, 3.25, 4.25, 4.85].map(d => offset(marker, job.yaw!, -d))]
    const nearbyRoads = [...city.streets.values()].filter(street => street.grade !== 7 && street.closest(job).distance < 32)
    for (const point of path) {
      expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
      expect(collision.blocked(point, 0.85), job.name).toBe(false)
      expect(nearbyRoads.some(street => street.closest(point).distance < street.halfWidth + 0.85)).toBe(false)
      expect(parkEncounter(point)).toBeUndefined()
      for (const pin of otherPins) expect(distance(pin, point)).toBeGreaterThan(5)
    }
    const approach = path[2]
    let player = path.at(-1)!
    for (let step = 0; step < 45 && distance(player, approach) >= 0.8; step++) {
      const next = offset(player, job.yaw!, 0.08)
      player = collision.move(player, next.x - player.x, next.z - player.z, false, city.ground(player))
    }
    expect(distance(player, approach), job.name).toBeLessThan(0.8)
  }
})

const growthMissions = [RunwayWeather, SecondShift, ShowYourWork, SeriesARoom]
const finaleMissions = [AcquiHireRumor, TheKeynote, TermSheetWar, ReturnOffer]
const laterMissions = [...growthMissions, ...finaleMissions]

it.each(laterMissions.map(Mission => [Mission.name, Mission] as const))(
  'keeps %s and its workstation approach clear of existing stations and landmarks',
  (_, Mission) => {
    const crew = {} as Crew
    const collision = new Collision(city)
    wharfWalk(city, collision)
    mccoveyObstacles(collision)
    sourdoughObstacles(collision)
    const { job } = new Mission(crew)
    const stations = [FirstHire, PublicBeta, BoardBudget, IncidentReview, MorningAfter, PaidPilot, Renewal, NotAFeature,
      ...laterMissions.filter(Other => Other !== Mission)]
    const pins = [
      ...neighborhoods(city), ...stations.map(Station => new Station(crew).job),
      new StealthDemo().place, new FerrySourdough().place, new McCoveyCove().place,
    ]
    const avocado = stalls(city)[0]
    const checkout = offset(avocado, avocado.yaw, -1.86, 0.59)
    const coffee = new CoffeeRun()
    coffee.interact(coffeePickup)
    const handoff = coffee.objective(coffeePickup, true)!.destination!
    for (const pin of pins) expect(distance(pin, job), pin.name).toBeGreaterThan(10)
    const yaw = job.yaw!
    const desk = offset(job, yaw, 0, -1.3)
    const approach = offset(desk, yaw, -1.25)
    const spawn = offset(approach, yaw, -3.6)
    const roads = [...city.streets.values()].filter(street => street.grade !== 7 && street.closest(job).distance < 32)
    for (const point of [job, desk, approach, ...[0.9, 1.8, 2.7, 3.6].map(d => offset(approach, yaw, -d))]) {
      expect(city.ground(point), JSON.stringify(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
      expect(collision.blocked(point, 0.85), JSON.stringify(point)).toBe(false)
      expect(roads.find(street => street.closest(point).distance < street.halfWidth + 0.85)?.name).toBeUndefined()
      expect(parkEncounter(point)).toBeUndefined()
      for (const pin of pins) expect(distance(pin, point), pin.name).toBeGreaterThan(5)
      for (const interaction of [checkout, handoff, parkPoint(7.76, 4.84)]) {
        expect(distance(interaction, point)).toBeGreaterThan(5)
      }
    }
    let player = spawn
    for (let step = 0; step < 45 && distance(player, approach) >= 0.8; step++) {
      const next = offset(player, yaw, 0.08)
      player = collision.move(player, next.x - player.x, next.z - player.z, false, city.ground(player))
    }
    expect(distance(player, approach)).toBeLessThan(0.8)
  },
)

it.each([
  { encounter: new McCoveyCove(), speaker: 'Splash Hit Founder', copy: ['IPO Splash Hit', 'Public markets', 'down round'] },
  { encounter: new FerrySourdough(), speaker: 'Artisanal Baker', copy: ['$22 Pre-Seed Sourdough', 'Seed-Stage Olive Oil', 'Saturdays'] },
])('cycles one line per interaction for $speaker and ignores presses outside the approach', ({ encounter, speaker, copy }) => {
  expect(encounter.place.type).toBe('place')
  expect(encounter.near(encounter.place)?.prompt).toBeTruthy()
  expect(encounter.near(coffeePickup)).toBeUndefined()
  expect(encounter.interact(coffeePickup)).toEqual([])
  for (const text of copy) {
    const lines = encounter.interact(encounter.place)
    expect(lines).toEqual([expect.objectContaining({ speaker, text: expect.stringContaining(text) })])
    encounter.update(lines[0])
    expect(encounter.speaking).toBe(true)
  }
  encounter.update()
  expect(encounter.speaking).toBe(false)
  expect(encounter.interact(encounter.place)[0].text).toContain(copy[0])
})

it('places the kayak afloat at a reachable dry overlook next to the ballpark', () => {
  const encounter = new McCoveyCove()
  const collision = new Collision(city)
  mccoveyObstacles(collision)
  const update = buildMcCoveyCove(new Group(), {} as Assets, city, encounter)
  update(1, encounter.place)
  expect(city.ground(splashKayak)).toBeLessThan(city.waterLevel(splashKayak))
  for (const body of collision.objects) expect(city.ground(body)).toBeGreaterThan(1)
  expect(collision.blocked(encounter.place)).toBe(false)
  expect([...city.streets.values()].find(street =>
    street.closest(encounter.place).distance < street.halfWidth)).toBeUndefined()
})

it('leaves Ferry Plaza, traffic lanes, existing stalls and the coffee route usable', () => {
  const encounter = new FerrySourdough()
  const collision = new Collision(city)
  sourdoughObstacles(collision)
  const update = buildFerrySourdough(new Group(), {} as Assets, city, encounter)
  update(1, encounter.place)
  expect(collision.blocked(encounter.place)).toBe(false)
  expect(collision.blocked(coffeePickup)).toBe(false)
  const coffee = new CoffeeRun()
  coffee.interact(coffeePickup)
  const handoff = coffee.objective(coffeePickup, true)!.destination!
  expect(collision.blocked(handoff)).toBe(false)
  expect(encounter.near(handoff)).toBeUndefined()
  expect(city.ground(ferrySourdough)).toBeGreaterThan(1)
  for (const body of collision.objects) {
    expect(collision.building(body, body.radius)).toBeUndefined()
    for (const street of city.streets.values()) {
      if (street.grade !== 7) expect(street.closest(body).distance).toBeGreaterThan(street.halfWidth + body.radius)
    }
  }
  const market = city.sites.find(site => site.name === 'Farmers Market')!
  expect(distance(ferrySourdough, market)).toBeLessThan(25)
  for (const [, x, , z, width, , depth] of market.models) {
    expect(distance({ x, z }, ferrySourdough)).toBeGreaterThan(2 + Math.hypot(width, depth) / 2)
  }
})

it.each([
  ['McCovey scoreboard', mccoveyObstacles],
  ['Ferry stand counter', sourdoughObstacles],
] as const)('keeps first-arrival pins and saved positions out of the %s before rendering', (_, addObstacles) => {
  const collision = new Collision(city)
  const original = new Collision(city)
  addObstacles(collision)
  const [{ x, z }] = collision.objects
  const pin = { x, z }
  const floor = city.ground(pin)
  expect(original.safePoint(pin)).toEqual(pin)
  expect(original.safePoint(pin, 0.32, floor)).toEqual(pin)
  expect(collision.blocked(pin, 0.32, undefined, true, floor)).toBe(true)
  for (const landing of [collision.safePoint(pin), collision.safePoint(pin, 0.32, floor)]) {
    expect(landing).not.toEqual(pin)
    expect(distance(landing, pin)).toBeLessThan(3)
    expect(collision.blocked(landing)).toBe(false)
  }
})

it('fades the bay laps with distance and mutes them indoors or without a source', () => {
  const mix = (dx: number) => bayLapMix({ ...splashKayak, x: splashKayak.x + dx }, splashKayak, false)
  expect(mix(0)).toBeGreaterThan(mix(14))
  expect(mix(14)).toBeGreaterThan(0)
  expect(mix(28)).toBe(0)
  expect(bayLapMix(splashKayak, splashKayak, true)).toBe(0)
  expect(bayLapMix(splashKayak, undefined, false)).toBe(0)
})

it.each([
  [marineFounder, 'pier39-sea-lion-docks', 'Marine-Consensus AI Founder', 'zero fish burned'],
  [spatialFounder, 'union-square-dewey-plaza', 'Spatial-Commerce Visionary Founder', '$480 hoodie in 120Hz passthrough'],
] as const)('registers a dry fast-travel approach and cycles three lines for %s', (create, id, speaker, quote) => {
  const encounter = create()
  const collision = new Collision(city)
  deweyObstacles(city.sites.find(isDeweyPlaza)!, collision)
  encounter.obstacle(collision)
  const landing = arrival(encounter.place, city)
  expect(encounter.place.id).toBe(id)
  expect(neighborhoods(city).some(place => place.id === id)).toBe(false)
  expect(landing).toEqual(encounter.place)
  expect(city.ground(landing)).toBeGreaterThan(city.waterLevel(landing))
  expect(collision.blocked(landing)).toBe(false)
  expect(collision.blocked(encounter.spot)).toBe(true)
  expect(encounter.near(landing)?.title).toBe(speaker)
  expect(encounter.near(offset(encounter.spot, 0, 2.9))?.title).toBe(speaker)
  expect(encounter.interact(offset(encounter.spot, 0, 3.1))).toEqual([])
  const lines = [0, 1, 2].map(() => encounter.interact(landing)[0])
  expect(lines[0]).toMatchObject({ speaker, text: expect.stringContaining(quote) })
  expect(new Set(lines.map(line => line.text)).size).toBe(3)
  expect(encounter.interact(landing)[0]).toEqual(lines[0])
})

it('protects the existing monument footprint and leaves the Series A Room approach clear', () => {
  const collision = new Collision(city)
  const site = city.sites.find(isDeweyPlaza)!
  deweyObstacles(site, collision)
  spatialFounder().obstacle(collision)
  expect(collision.blocked({ x: site.x, z: site.z })).toBe(true)
  const mission = new SeriesARoom({} as Crew).job
  expect(collision.blocked(mission, .85)).toBe(false)
  expect(collision.blocked(offset(mission, mission.yaw!, -5, -1.3), .85)).toBe(false)
})

it('keeps barks close to the floating docks and audible from the founder’s railing', () => {
  const rail = marineFounder().spot
  expect(city.ground(seaLionRaft)).toBeLessThan(city.waterLevel(seaLionRaft))
  expect(seaLionMix(rail, false)).toBeGreaterThan(seaLionMix(offset(rail, Math.PI / 2, 24), false))
  expect(seaLionMix(rail, true)).toBe(0)
  expect(seaLionMix(offset(seaLionRaft, 0, 38), false)).toBe(0)
})
