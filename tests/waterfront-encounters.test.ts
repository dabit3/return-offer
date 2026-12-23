import { readFile } from 'node:fs/promises'
import { Group, InstancedMesh, Mesh, MeshStandardMaterial, Scene } from 'three'
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest'
import { acquiHireJob } from '../src/acqui-hire-rumor'
import type { Assets } from '../src/assets'
import type { Crew } from '../src/assignment'
import { Atlas } from '../src/atlas'
import { BoardBudget } from '../src/board-budget'
import { Career, type Job } from '../src/career'
import { dimSumFounder } from '../src/chinatown'
import { City, roadPose } from '../src/city'
import { cityHallSteps, govTechFounder } from '../src/city-hall'
import { muralFounder } from '../src/clarion-alley'
import { CoffeeRun, coffeePickup, coffeeRunId } from '../src/coffee-run'
import { Collision } from '../src/collision'
import { verticalFarmingFounder } from '../src/conservatory'
import { buildKiteboarders, hydrofoilFounder } from '../src/crissy-kites'
import { deckDropId } from '../src/deck-drop'
import { deweyObstacles, isDeweyPlaza, spatialFounder } from '../src/dewey-plaza'
import { decoys, entrance, evidence, ownerBoard } from '../src/ferry-evidence'
import { buildFerrySourdough, FerrySourdough, ferrySourdough, sourdoughObstacles } from '../src/ferry-sourdough'
import { ferryDashId } from '../src/ferry-dash'
import { doorway, plaza } from '../src/conference-room'
import { firstHire } from '../src/first-hire'
import { dessertFounder } from '../src/ghirardelli-square'
import { biotechLongevityFounder } from '../src/cal-academy'
import { courtsideFounder } from '../src/chase-center'
import { defenseTechFounder } from '../src/fort-point'
import { philanthropyFounder } from '../src/grace-cathedral'
import { moneyballFounder } from '../src/giant-glove'
import { IncidentReview } from '../src/incident-review'
import { arrival, neighborhoods, stuntCrests } from '../src/locations'
import { lombardTrialId } from '../src/lombard-trial'
import { stalls } from '../src/market'
import { buildMcCoveyCove, McCoveyCove, mccoveyObstacles, splashKayak } from '../src/mccovey-cove'
import { distance, offset } from '../src/math'
import { morningAfterJob } from '../src/morning-after'
import { artProvenanceFounder, copperArchitectureFounder } from '../src/museums'
import { NotAFeature } from '../src/not-a-feature'
import { coldPlungeFounder } from '../src/ocean-bonfire'
import { windTokenFounder } from '../src/dutch-windmill'
import { beatPoetFounder } from '../src/north-beach'
import { circuits, rail } from '../src/pager-deck'
import { paidPilotJob } from '../src/paid-pilot'
import { mindfulnessFounder } from '../src/park-and-haight'
import { marineFounder, seaLionRaft } from '../src/pier-sea-lions'
import { PublicBeta } from '../src/public-beta'
import { Renewal } from '../src/renewal'
import { returnOfferRoute } from '../src/return-offer'
import { brakeX, rollbackX } from '../src/rollback'
import { RunwayWeather, yardPoint } from '../src/runway-weather'
import { rooftopFounder } from '../src/salesforce-park'
import { SecondShift } from '../src/second-shift'
import { SeriesARoom } from '../src/series-a-room'
import { ShowYourWork } from '../src/show-your-work'
import { bayLapMix, seaLionMix } from '../src/sound'
import { parkEncounter, parkPoint } from '../src/south-park'
import { StealthDemo } from '../src/stealth-demo'
import { TermSheetWar } from '../src/term-sheet-war'
import { TheKeynote } from '../src/the-keynote'
import { encounterProgress } from '../src/tracker'
import { twinPeaksDriftId } from '../src/twin-peaks-drift'
import { frontSteps } from '../src/steiner'
import { wharfWalk } from '../src/warming-hut'
import { zeroDisengagementId } from '../src/zero-disengagement'

vi.mock('../src/founder-station', () => ({
  FounderStation: class {
    constructor(_crew: Crew, readonly job: Job) {}
    set = new Group()
    character() { return { root: new Group() } }
  },
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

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
  contactTexture: () => null,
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
  const crew = { city, scene: new Scene() } as Crew
  const pairs = [
    [firstHire, 'market'],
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
  for (const popup of [parkPoint(2.4, -2.9), parkPoint(17.8, 2.25)]) {
    expect(distance(beta, popup)).toBeGreaterThanOrEqual(5 + 4)
  }
  expect(distance(beta, new StealthDemo().place)).toBeGreaterThanOrEqual(5 + 3.15)
  expect(distance(firstHire, new FerrySourdough().place)).toBeGreaterThanOrEqual(5 + 2.35)
})

it('keeps the whole herding area on flat paving clear of stalls, trees and traffic', () => {
  const collision = new Collision(city)
  sourdoughObstacles(collision)
  const roads = [...city.streets.values()].filter(r => r.grade !== 7 && r.closest(firstHire).distance < 32)
  const ground = city.ground(firstHire)
  for (let f = -4.5; f <= doorway + 3; f += 0.5) {
    for (let side = -3.75; side <= 3.75; side += 0.5) {
      const point = plaza(f, side)
      expect(city.ground(point)).toBeCloseTo(ground)
      expect(collision.blocked(point, 0.45), JSON.stringify(point)).toBe(false)
      expect(roads.some(r => r.closest(point).distance < r.halfWidth + 0.85)).toBe(false)
    }
  }
})

it('counts a player as indoors under a roof, but not on the apron outside or on covered front steps', () => {
  const collision = new Collision(city)
  wharfWalk(city, collision)
  expect(collision.indoors({ x: -1824.25, z: -5365.625 })).toBe(true)
  expect(collision.indoors({ x: -1850, z: -5385 })).toBe(false)
  const steps = new Collision(city)
  frontSteps({ x: 0, z: 0 }, { terrainHeight: () => 0, addSurface() {} } as unknown as City, steps)
  expect(steps.interiors.length).toBeGreaterThan(0)
  expect(steps.interiors.some(room => steps.indoors(room))).toBe(false)
})

it('keeps the whole incident rail on dry ground and clear of the Warming Hut', () => {
  const { spawn } = new IncidentReview({ city, scene: new Scene() } as Crew)
  const collision = new Collision(city)
  wharfWalk(city, collision)
  for (let i = 0; i <= 20; i++) {
    const x = brakeX + (rollbackX - brakeX) * i / 20
    const point = offset(spawn, spawn.yaw, 0, x)
    expect(collision.blocked(point, 0.4), JSON.stringify(point)).toBe(false)
    expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
  }
})

it('keeps Act III stations and their approaches clear of existing pins, encounters and buildings', () => {
  const crew = { city, scene: new Scene() } as Crew
  const collision = new Collision(city)
  wharfWalk(city, collision)
  mccoveyObstacles(collision)
  sourdoughObstacles(collision)
  const missions = [morningAfterJob, paidPilotJob, new Renewal(crew).job, new NotAFeature(crew).job]
  const actTwo = [firstHire, new PublicBeta(crew).job, new BoardBudget(crew).job, new IncidentReview(crew).job]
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
    const path = job === morningAfterJob
      ? [job, ...[...evidence, ...decoys].map(item => item.approach), entrance]
      : [job, marker, ...[1.25, 2.25, 3.25, 4.25, 4.85].map(d => offset(marker, job.yaw!, -d))]
    const nearbyRoads = [...city.streets.values()].filter(street => street.grade !== 7 && street.closest(job).distance < 32)
    for (const point of path) {
      expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
      expect(collision.blocked(point, 0.85), job.name).toBe(false)
      expect(nearbyRoads.some(street => street.closest(point).distance < street.halfWidth + 0.85)).toBe(false)
      expect(parkEncounter(point)).toBeUndefined()
      for (const pin of otherPins) expect(distance(pin, point)).toBeGreaterThan(5)
    }
    const approach = job === morningAfterJob ? ownerBoard.approach : path[2]
    let player = path.at(-1)!
    for (let step = 0; step < 45 && distance(player, approach) >= 0.8; step++) {
      const next = offset(player, job.yaw!, 0.08)
      player = collision.move(player, next.x - player.x, next.z - player.z, false, city.ground(player))
    }
    expect(distance(player, approach), job.name).toBeLessThan(0.8)
  }
})

const growthMissions = [RunwayWeather, SecondShift, ShowYourWork, SeriesARoom]
const finaleMissions = [TheKeynote, TermSheetWar]
const laterMissions = [...growthMissions, ...finaleMissions]

it('starts the shuttle chase on clear parkland with a clear run to 20th Street', () => {
  const job = acquiHireJob(city)
  const collision = new Collision(city)
  for (const pin of neighborhoods(city)) expect(distance(pin, job), pin.name).toBeGreaterThan(10)
  for (const side of [-22, 0, 22]) {
    for (let d = -3.7; d < 41; d += .25) {
      const point = offset(job, job.yaw!, d, side)
      expect(collision.blocked(point, .4), JSON.stringify(point)).toBe(false)
      expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point))
    }
  }
})

it.each(laterMissions.map(Mission => [Mission.name, Mission] as const))(
  'keeps %s and its approach clear of existing stations and landmarks',
  (_, Mission) => {
    const brush = new Proxy({}, { get: () => () => {} })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => brush }) })
    onTestFinished(() => { vi.unstubAllGlobals() })
    const crew = { city, scene: new Scene() } as Crew
    const collision = new Collision(city)
    wharfWalk(city, collision)
    mccoveyObstacles(collision)
    sourdoughObstacles(collision)
    const mission = new Mission(crew)
    const { job } = mission
    const stations = [PublicBeta, BoardBudget, IncidentReview, Renewal, NotAFeature,
      ...laterMissions.filter(Other => Other !== Mission)]
    const pins = [
      ...neighborhoods(city), firstHire, morningAfterJob, paidPilotJob, acquiHireJob(city), ...stations.map(Station => new Station(crew).job),
      returnOfferRoute(city).job,
      new StealthDemo().place, new FerrySourdough().place, new McCoveyCove().place,
    ]
    const avocado = stalls(city)[0]
    const checkout = offset(avocado, avocado.yaw, -1.86, 0.59)
    const coffee = new CoffeeRun()
    coffee.interact(coffeePickup)
    const handoff = coffee.objective(coffeePickup, true)!.destination!
    for (const pin of pins) expect(distance(pin, job), pin.name).toBeGreaterThan(10)
    if (mission instanceof SecondShift) {
      const { spawn } = mission
      for (const { post, box } of circuits) {
        for (const [x, forward] of [[post, rail], [box, -rail]]) {
          for (const d of [0, forward / 2, forward]) {
            const point = offset(spawn, spawn.yaw, d, x - circuits[0].post)
            expect(city.ground(point)).toBeCloseTo(city.ground(spawn))
            expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
            expect(collision.blocked(point, 0.4)).toBe(false)
            for (const pin of pins) expect(distance(pin, point), pin.name).toBeGreaterThan(5)
          }
        }
      }
      return
    }
    if (mission instanceof RunwayWeather) {
      // The lane Miles runs, the counters and the three queues behind them.
      const roads = [...city.streets.values()].filter(street => street.grade !== 7 && street.closest(job).distance < 40)
      for (let x = -7; x <= 7; x += 0.5) {
        for (let z = -5.5; z <= 1.5; z += 0.5) {
          const point = yardPoint(x, z)
          expect(city.ground(point), JSON.stringify(point)).toBeCloseTo(city.ground(job), 0)
          expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + 0.3)
          expect(collision.blocked(point, 0.5), JSON.stringify(point)).toBe(false)
          expect(roads.find(street => street.closest(point).distance < street.halfWidth + 1)?.name).toBeUndefined()
          expect(parkEncounter(point)).toBeUndefined()
          for (const pin of pins) expect(distance(pin, point), pin.name).toBeGreaterThan(5)
          for (const interaction of [checkout, handoff, parkPoint(7.76, 4.84)]) {
            expect(distance(interaction, point)).toBeGreaterThan(5)
          }
        }
      }
      return
    }
    if (mission instanceof TermSheetWar) {
      // The whole negotiating lawn, out to where a bidder can wander off.
      for (let side = -12.5; side <= 12.5; side += .5) {
        for (let forward = -1.5; forward <= 4.3; forward += .4) {
          const point = offset(mission.spawn, job.yaw!, forward, side)
          expect(collision.blocked(point, .4), JSON.stringify({ side, forward })).toBe(false)
          expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + .3)
          for (const pin of pins) expect(distance(pin, point), pin.name).toBeGreaterThan(5)
        }
      }
      return
    }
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

it('keeps the Return Offer bell, spawn and overtaking lane dry and unobstructed on Marine Drive', () => {
  const { road, job, pier, spawn, escape } = returnOfferRoute(city)
  const collision = new Collision(city)
  wharfWalk(city, collision)
  const pins = [...neighborhoods(city), new StealthDemo().place, new FerrySourdough().place, new McCoveyCove().place]
  for (const pin of pins) expect(distance(pin, job), pin.name).toBeGreaterThan(10)
  const route = [job, pier, spawn, offset(pier, pier.yaw, -.65, -.46), offset(pier, pier.yaw, -.65, .46)]
  for (let s = road.closest(spawn).s; s <= escape; s++) route.push(roadPose(road, s, 4.05))
  for (const point of route) {
    expect(city.ground(point)).toBeGreaterThan(city.waterLevel(point) + .3)
    expect(collision.blocked(point), JSON.stringify(point)).toBe(false)
    for (const pin of pins) expect(distance(pin, point), pin.name).toBeGreaterThan(5)
  }
})

it.each([
  { encounter: new McCoveyCove(), speaker: 'Splash Hit Founder', copy: ['IPO Splash Hit', 'Public markets', 'down round'] },
  { encounter: new FerrySourdough(), speaker: 'Artisanal Baker', copy: ['$22 Pre-Seed Sourdough', 'Seed-Stage Olive Oil', 'Saturdays'] },
])('cycles one line per interaction for $speaker and ignores presses outside the approach', ({ encounter, speaker, copy }) => {
  expect(encounter.place.type).toBe('place')
  expect(encounter.near(encounter.place)?.prompt).toBeTruthy()
  expect(encounter.near(coffeePickup)).toBeUndefined()
  expect(encounter.interact(coffeePickup)).toEqual([])
  const heard = copy.map(() => {
    const lines = encounter.interact(encounter.place)
    expect(lines).toEqual([expect.objectContaining({ speaker })])
    encounter.update(lines[0])
    expect(encounter.speaking).toBe(true)
    return lines[0].text
  })
  expect(heard[0]).toContain(copy[0])
  expect(heard).toEqual(expect.arrayContaining(copy.map(text => expect.stringContaining(text))))
  encounter.update()
  expect(encounter.speaking).toBe(false)
  expect(encounter.interact(encounter.place)[0].text).not.toBe(heard.at(-1))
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
  [marineFounder, 'pier39-sea-lion-docks', 'Marine-Consensus AI Founder', 'somebody brought fish'],
  [spatialFounder, 'union-square-dewey-plaza', 'Spatial-Commerce Visionary Founder', '$480 hoodie from your own couch'],
  [govTechFounder, 'city-hall-govtech', 'GovTech Permit-Wrapper AI Founder',
    'Getting a permit in SF used to take 14 months. With our AI agents, it takes 13.8. We raised $40M on that.'],
  [hydrofoilFounder, 'crissy-field-hydrofoil', 'Hydrofoil Edge-Compute Founder',
    'We bolted a rack of H100s to a kiteboard. The Bay cools them for free, and nobody can evict you from the ocean.'],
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
  expect(encounter.interact(landing)[0]).not.toEqual(lines[2])
})

it('leaves the entire Mission 23 console and spawn approach clear of City Hall additions', () => {
  const collision = new Collision(city)
  cityHallSteps(city)
  const founder = govTechFounder()
  founder.obstacle(collision)
  const job = new TheKeynote({} as Crew).job
  const console = offset(job, job.yaw!, 0, -1.3)
  const approach = offset(console, job.yaw!, 0, -1.25)
  const spawn = offset(approach, job.yaw!, -3.6)
  for (const point of [job, console, approach, spawn]) {
    expect(distance(point, founder.spot)).toBeGreaterThan(80)
    expect(collision.safePoint(point, .85)).toEqual({ x: point.x, z: point.z })
    expect(city.ground(point)).toBe(city.terrainHeight(point.x, point.z))
  }
  for (let i = 0; i <= 12; i++) {
    expect(collision.blocked(offset(approach, job.yaw!, -.3 * i), .85)).toBe(false)
  }
})

it('lists the landmark founders in the live Tracker with independent discovery and Fast Travel buttons', async () => {
  const { Game } = await import('../src/game')
  class Element {
    id = ''
    textContent = ''
    disabled = false
    onclick?: () => void
    children: Element[] = []
    append(...children: Element[]) { this.children.push(...children) }
    setAttribute() {}
    click() { if (!this.disabled) this.onclick?.() }
  }
  const govTech = govTechFounder()
  const hydrofoil = hydrofoilFounder()
  const dimSum = dimSumFounder()
  const mindfulness = mindfulnessFounder()
  const windToken = windTokenFounder()
  const beatPoet = beatPoetFounder()
  const artProvenance = artProvenanceFounder()
  const copperArchitecture = copperArchitectureFounder()
  const philanthropy = philanthropyFounder()
  const defenseTech = defenseTechFounder()
  const biotechLongevity = biotechLongevityFounder()
  const courtside = courtsideFounder()
  const places = [govTech.place, hydrofoil.place, dimSum.place, mindfulness.place, windToken.place, beatPoet.place,
    artProvenance.place, copperArchitecture.place, philanthropy.place, defenseTech.place, biotechLongevity.place, courtside.place]
  const slalom = { ...govTech.place, id: 'slalom', x: 0, z: 0 }
  const hustles = [coffeeRunId, deckDropId, lombardTrialId, zeroDisengagementId, twinPeaksDriftId]
    .map(id => ({ ...slalom, id }))
  const ferryDash = neighborhoods(city).find(place => place.id === ferryDashId)!
  hustles.push(ferryDash)
  const career = new Career([], [...places, ...hustles])
  expect(career.discover(govTech.place, govTech.place.yaw!)).toEqual(govTech.place)
  expect(career.discover(windToken.place, windToken.place.yaw!)).toEqual(windToken.place)
  expect(career.discover(artProvenance.place, artProvenance.place.yaw!)).toEqual(artProvenance.place)
  expect(career.discover(philanthropy.place, philanthropy.place.yaw!)).toEqual(philanthropy.place)
  expect(career.discover(courtside.place, courtside.place.yaw!)).toEqual(courtside.place)
  expect(encounterProgress(places, career.state.discovered).entries.map(row => row.found))
    .toEqual([true, false, false, false, true, false, true, false, true, false, false, true])
  const travel = vi.fn()
  const atlas = {
    open: vi.fn((_page: string, options: { tracker: (select: typeof travel) => Element }) => options.tracker(travel)),
    setGamepadHint: vi.fn(),
  }
  const game = Object.assign(Object.create(Game.prototype), {
    atlas, career, city, rides: {}, wallet: {}, encounterPlaces: places, controls: { reset: vi.fn(), label: () => 'Y' }, quality: 0,
    runner: { position: govTech.place }, sound: { pause: vi.fn() }, driving: {}, view: { weather: {} },
    neighborhoodBanner: { suppress: vi.fn() }, hud: { clearNeighborhoodBanner: vi.fn(), clearStunt: vi.fn(), soundButton: {} },
    stuntProgress: { best: () => undefined, total: 0 },
    shortcut: {}, fundraise: {}, radioPanel: {}, finish: { cover: vi.fn() },
    world: {
      lombardTrial: {}, zeroDisengagement: {}, twinPeaksDrift: {}, stuntCrests: stuntCrests(city),
      ferryDash: { best: 20.12, rankLabel: '#2/4' },
      optionalEncounters: {
        dessert: dessertFounder(), rooftop: rooftopFounder(), marine: marineFounder(), spatial: spatialFounder(),
        mural: muralFounder(), moneyball: moneyballFounder(),
        govTech, hydrofoil, dimSum, mindfulness,
        verticalFarming: verticalFarmingFounder(), coldPlunge: coldPlungeFounder(),
        windToken, beatPoet, artProvenance, copperArchitecture, philanthropy, defenseTech,
        biotechLongevity, courtside,
      },
    },
    coffee: {}, deckDrop: {}, slalom: { place: slalom },
  })
  vi.stubGlobal('document', { createElement: () => new Element() })
  try {
    game.pause('tracker')
    const tracker = atlas.open.mock.results[0].value as Element
    expect(tracker.children.find(node => node.id === 'tracker-stunts')!.children[0].textContent).toContain('Press Y for a car')
    const races = tracker.children.find(node => node.id === 'tracker-hustles')!.children[1].children
    expect(races).toHaveLength(7)
    const ferry = races.find(row => row.children[0].children[0].textContent === ferryDash.name)!
    expect(ferry.children[1].textContent).toBe('Best scored · 20.12 s · #2/4')
    ferry.children[2].click()
    expect(travel).toHaveBeenLastCalledWith(ferryDash)
    const panel = tracker.children.find(node => node.id === 'tracker-encounters')!
    const rows = panel.children[1].children
    expect(rows.map(row => row.children[2].textContent)).toEqual([
      'Discovered', 'Undiscovered', 'Undiscovered', 'Undiscovered', 'Discovered', 'Undiscovered',
      'Discovered', 'Undiscovered', 'Discovered', 'Undiscovered',
      'Undiscovered', 'Discovered',
    ])
    for (const [i, row] of rows.entries()) {
      const button = row.children[3]
      expect(button.textContent).toBe('Fast travel')
      expect(button.disabled).toBe(false)
      button.click()
      expect(travel).toHaveBeenLastCalledWith(places[i])
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('swoops the kite sails and keeps the moving boards, tow lines and wakes over the Bay', () => {
  const root = new Group()
  const update = buildKiteboarders(root, city)
  const sails = root.getObjectByName('Kite sails') as InstancedMesh
  const boards = root.getObjectByName('Kiteboards') as InstancedMesh
  const lines = (root.getObjectByName('Kite tow lines') as Mesh).geometry.getAttribute('position')
  const wake = (root.getObjectByName('Kiteboard wakes') as Mesh).geometry.getAttribute('position')
  const launchHeight = sails.instanceMatrix.array[13]
  const launchBoardX = boards.instanceMatrix.array[12]
  update(4)
  expect(sails.instanceMatrix.array[13]).not.toBe(launchHeight)
  expect(boards.instanceMatrix.array[12]).not.toBe(launchBoardX)
  for (let i = 0; i < wake.count; i++) {
    const point = { x: wake.getX(i), z: wake.getZ(i) }
    expect(city.terrainHeight(point.x, point.z)).toBeLessThan(city.waterLevel(point))
    expect(wake.getY(i)).toBeCloseTo(city.waterLevel(point) + .038)
  }
  for (let i = 0; i < sails.count; i++) {
    expect(lines.getY(i * 4)).toBeGreaterThan(boards.instanceMatrix.array[i * 16 + 13])
    expect(lines.getY(i * 4 + 1)).toBeGreaterThan(lines.getY(i * 4))
  }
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
