import { readFile } from 'node:fs/promises'
import { Scene } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Career } from '../src/career'
import { City } from '../src/city'
import { Game } from '../src/game'
import { neighborhoods } from '../src/locations'
import { ScooterSlalom, slalomCourse } from '../src/scooter-slalom'
import { isTimedRun, TimedRun, timedRunIds } from '../src/timed-run'
import type { TimedHustle } from '../src/tracker'

const { trackerPanel } = vi.hoisted(() => ({ trackerPanel: vi.fn() }))
vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/tracker', () => ({ trackerPanel }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => ({}),
}))
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['a new save', {}],
  ['a save from before side jobs counted', { completed: ['coffeerun'], discovered: ['coffeerun', 'ferry-dash'] }],
])('opens the Tracker with every timed run on %s', async (_, saved) => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'return-offer.progress.v1' ? JSON.stringify(saved) : null, setItem: vi.fn() })
  const city = await City.load(async path => new Response(await readFile('public/' + path)))
  const crew = { city, scene: new Scene() } as unknown as ConstructorParameters<typeof TimedRun>[0]
  const runs = timedRunIds.map(id => new TimedRun(crew, id))
  const { start, gates } = slalomCourse(city)
  const encounter = { place: { id: 'encounter' } }
  const optionalEncounters = new Proxy({}, { get: () => encounter })
  let options!: { tracker(travel: unknown): unknown }
  const stub = { hidden: false }
  const game = Object.assign(Object.create(Game.prototype), {
    city, started: true, inOpening: false, assignments: runs, encounterPlaces: [], quality: 0,
    career: new Career(runs.map(run => run.job), neighborhoods(city).filter(place => !isTimedRun(place.id))),
    slalom: new ScooterSlalom(start, gates), coffee: {}, deckDrop: {}, stuntProgress: { total: 0 },
    world: { lombardTrial: {}, zeroDisengagement: {}, twinPeaksDrift: {}, ferryDash: {}, optionalEncounters, stuntCrests: [] },
    runner: { position: { x: 0, z: 0 }, yawView: 0 }, sound: { pause: vi.fn(), muted: true }, driving: {},
    controls: { reset: vi.fn(), label: () => 'F' }, view: { weather: {} }, wallet: { cash: 0 }, rides: {},
    neighborhoodBanner: { suppress: vi.fn() }, hud: { clearNeighborhoodBanner: vi.fn(), soundButton: stub },
    shortcut: stub, fundraise: stub, radioPanel: stub, finish: { cover: vi.fn() }, clearStuntBanner: vi.fn(),
    atlas: { open: (_page: string, value: typeof options) => { options = value }, setGamepadHint: vi.fn() },
  })
  vi.spyOn(Career.prototype, 'profile').mockReturnValue({} as HTMLDivElement)
  game.pause('tracker')
  const travel = vi.fn()
  options.tracker(travel)
  const [, , hustles, , , go] = trackerPanel.mock.lastCall as [unknown, unknown, TimedHustle[], unknown, unknown, unknown]
  expect(go).toBe(travel)
  expect(new Set(hustles.map(({ place }) => place.id))).toEqual(new Set(timedRunIds))
  for (const { place } of hustles) {
    const { job } = runs.find(run => run.job.id === place.id)!
    expect(place.name).toBeTruthy()
    expect(place).toMatchObject({ name: job.name, x: job.x, z: job.z })
  }
})
