import { expect, it, vi } from 'vitest'
import { AlcatrazDock } from '../src/alcatraz-dock'
import { Career } from '../src/career'
import { CastroPremiere } from '../src/castro-theatre'
import { CoitParrots } from '../src/coit-parrots'
import { CoffeeRun } from '../src/coffee-run'
import { DeckDrop, deckDropId, deckDropTitle, deckHandoff, deckPickup } from '../src/deck-drop'
import { FerryDash, ferryDashId, ferryDashStart } from '../src/ferry-dash'
import { spoken } from '../src/voice'
import { Guidance, type Directions } from '../src/directions'
import { FerrySourdough } from '../src/ferry-sourdough'
import { FounderYacht, founderSpot, ipoBellSpot } from '../src/founder-yacht'
import type { Place } from '../src/locations'
import { LombardTrial, lombardStart, lombardTrialId } from '../src/lombard-trial'
import { offset } from '../src/math'
import { FounderMode } from '../src/matcha-carts'
import { NeighborhoodBanner } from '../src/neighborhood-banner'
import { McCoveyCove } from '../src/mccovey-cove'
import { NeighborhoodSatire } from '../src/neighborhood-satire'
import { PalaceLongevity } from '../src/palace-longevity'
import { Pier14Founder } from '../src/pier-14'
import { PlayaArtCar } from '../src/playa-art-car'
import { RedwoodPark } from '../src/redwood-park'
import { ScooterSlalom } from '../src/scooter-slalom'
import { parkPoint } from '../src/south-park'
import { StreetBanter } from '../src/street-banter'
import { SutroDetox } from '../src/sutro-detox'
import { satireApproach, satireSites } from '../src/tech-satire'
import { TransitFounder } from '../src/transit-founder'
import { TwinPeaksDrift, twinPeaksDriftId, twinPeaksDriftStart } from '../src/twin-peaks-drift'
import { ZeroDisengagement, demoStart, zeroDisengagementId } from '../src/zero-disengagement'
import { Rides } from '../src/rides'
import { Wallet } from '../src/wallet'

const streetFights = { punch: () => false, downed: false, line: undefined }

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

const optionalEncounters = () => ({
  playa: new PlayaArtCar(), coit: new CoitParrots(), yacht: new FounderYacht(), castro: new CastroPremiere(),
  alcatraz: new AlcatrazDock(), redwood: new RedwoodPark(),
  mccovey: new McCoveyCove(), sourdough: new FerrySourdough(), detox: new SutroDetox(),
  transitFounder: new TransitFounder(), pier14: new Pier14Founder(),
})
const slalom = () => new ScooterSlalom({ x: 2514, z: 105, yaw: 3 }, [{ x: 2514, z: 145, callout: '' }])
const label = (code: string) => code.replace(/^Key/, '')

it('keeps map guidance visible while showing a nearby pop-up prompt', async () => {
  const { Game } = await import('../src/game')
  const target: Place = { id: 'union', name: 'Union Square', area: 'Union Square', type: 'place', x: 3758.4, z: -3063.5 }
  const draw = vi.fn()
  const runner = { position: parkPoint(-5, -2.9) }
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    coffee: new CoffeeRun(),
    founderMode: new FounderMode(),
    deckDrop: new DeckDrop(),
    slalom: slalom(),
    target, runner, route: new Guidance({ find: () => [] } as unknown as Directions),
    city: { closestStreet: () => undefined }, career: new Career([], []),
    view: { weather: { mood: 'golden-hour' } }, controls: { label }, opening: {}, hud: { draw }, sound: {}, railway: {},
    neighborhoodBanner: new NeighborhoodBanner(), photo: {}, atlas: {}, finish: {},
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: optionalEncounters(),
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
    driving: { nearest: () => undefined }, traffic: {}, fundraise: {}, shortcut: {},
    streetBanter: new StreetBanter(),
  })

  game.display(1 / 30, false)
  expect(draw).toHaveBeenLastCalledWith(expect.objectContaining({
    objective: expect.objectContaining({ destination: target }),
    route: [target],
  }))
  runner.position = parkPoint(0, -2.9)
  game.display(1 / 30, false)
  expect(draw).toHaveBeenLastCalledWith(expect.objectContaining({
    objective: expect.objectContaining({ prompt: 'Hear the pitch', destination: target }),
    route: [target],
  }))
})

it('uses controller A to leave a result card, ignoring a repeated final press', async () => {
  const { Game } = await import('../src/game')
  const next: Place = { id: 'firsthire', name: 'Headcount of One', area: 'Ferry Plaza', type: 'story', x: 4935, z: -3935 }
  const travel = vi.fn()
  const active = { status: 'running', clock: 5, job: { type: 'story' } }
  const controls = { gamepadAction: true, pressed: () => false }
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    flyover: { active: false },
    travel, active, controls, opening: {}, career: { next, state: {}, campaign: {} }, time: 0, tipTime: 0,
    view: { updateDusk: vi.fn() }, driving: {}, updateAssignment: vi.fn(), busy: true,
  })
  game.simulate(0.016)
  expect(travel).not.toHaveBeenCalled()
  Object.assign(active, { status: 'done', clock: 0.2 })
  expect(game.gamepadFastTravelTarget).toBe(next)
  game.simulate(0.016)
  expect(travel).not.toHaveBeenCalled()
  active.clock = 0.7
  game.simulate(0.016)
  expect(travel).toHaveBeenCalledExactlyOnceWith(next)
})

it('uses controller A for travel only when no nearby interaction takes it', async () => {
  const { Game } = await import('../src/game')
  const target: Place = { id: 'firsthire', name: 'Headcount of One', area: 'Ferry Plaza', type: 'story', x: 4935, z: -3935 }
  const controller = { gamepadAction: false, pressed: (code: string) => code === 'KeyE', label: () => 'Y' }
  const interact = vi.fn()
  const travel = vi.fn()
  const nearest = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    target, travel, started: false, time: 0, controls: controller, driving: { nearest }, railway: {}, traffic: { parked: [] },
    career: new Career([], []), sound: {}, runner: { position: parkPoint(0, 0), look: vi.fn(), move: vi.fn() },
    deckDrop: new DeckDrop(), coffee: new CoffeeRun(), founderMode: new FounderMode(), slalom: slalom(),
    world: {
      zeroDisengagement: new ZeroDisengagement(), twinPeaksDrift: new TwinPeaksDrift(), ferryDash: new FerryDash(),
      lombardTrial: new LombardTrial(),
    },
  })
  const nearby = { prompt: 'Hear the pitch', interact }
  const guide = { destination: target }
  Object.defineProperties(game, {
    nearViewer: { value: undefined },
    nearEncounter: { value: nearby, writable: true },
    objective: { value: { ...guide, prompt: nearby.prompt }, writable: true },
  })
  game.updateRoam(0.016)
  expect(interact).toHaveBeenCalledOnce()
  expect(travel).not.toHaveBeenCalled()
  controller.gamepadAction = true
  game.updateRoam(0.016)
  expect(interact).toHaveBeenCalledTimes(2)
  expect(travel).not.toHaveBeenCalled()
  game.nearEncounter = undefined
  game.objective = guide
  controller.gamepadAction = false
  game.updateRoam(0.016)
  expect(travel).not.toHaveBeenCalled()
  controller.gamepadAction = true
  nearest.mockReturnValue({ kind: 'car' })
  expect(game.gamepadFastTravelTarget).toBeUndefined()
  expect(game.hint).toMatch(/^Y\s+\/\s+Drive /)
  game.updateRoam(0.016)
  expect(travel).not.toHaveBeenCalled()
  nearest.mockReturnValue(undefined)
  game.updateRoam(0.016)
  expect(travel).toHaveBeenCalledExactlyOnceWith(target)
})

it.each([
  ['opening', { inOpening: true }],
  ['dialogue panel', { objective: { dialogue: true } }],
  ['story dialogue without a panel', { active: { job: { type: 'story' } }, sound: { speaking: true } }],
  ['viewfinder', { objective: { viewfinder: true } }],
  ['viewer', { viewer: {} }],
  ['Photo Mode', { photo: { active: true } }],
  ['Pause or Tracker', { atlas: { visible: true } }],
  ['story cutaway', { cutaway: true }],
  ['free roam', {}],
])('passes neighborhood banner suppression through the HUD update during %s', async (mode, state) => {
  const { Game } = await import('../src/game')
  const player = parkPoint(0, 0)
  const draw = vi.fn()
  const update = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    controls: { label }, career: new Career([], []), driving: { nearest: vi.fn() }, traffic: {}, fundraise: {}, shortcut: {}, opening: {},
    runner: { position: player }, city: { closestStreet: vi.fn() }, railway: {},
    photo: {}, atlas: {}, finish: {}, sound: {}, streetBanter: {}, route: { update: vi.fn() }, hud: { draw },
    view: { weather: {} }, neighborhoodBanner: { update }, twinPeaks: {}, obscura: {},
    world: { twinPeaksDrift: {}, zeroDisengagement: {}, lombardTrial: {}, optionalEncounters: { alcatraz: {} } },
    founderMode: new FounderMode(),
    slalom: {}, deckDrop: {}, coffee: {},
  })
  Object.assign(game.world, { ferryDash: new FerryDash() })
  Object.defineProperty(game, 'objective', { value: undefined, writable: true })
  Object.assign(game, state)
  game.display(0.05, false, game.cutaway)
  expect(update).toHaveBeenCalledWith(player, 0.05, mode !== 'free roam')

  // A name that appears over the radio caption hides it before the frame is shown.
  const displayRadio = vi.fn()
  Object.assign(game, { displayRadio, radioText: { textContent: 'Caption' }, radioPanel: { hasAttribute: () => true } })
  draw.mockImplementation(() => { game.hud.bannerMeetsRadio = true })
  game.display(0.05, false, game.cutaway)
  expect(displayRadio).toHaveBeenCalledOnce()

  // A passenger's caption that opens on this frame checks the bulletin again, in its new place.
  draw.mockImplementation(() => { game.hud.bannerMeetsRadio = false })
  Object.assign(game.hud, { radioBounds: {}, showsText: true })
  game.display(0.05, false, game.cutaway)
  expect(displayRadio).toHaveBeenCalledTimes(2)
})

it('holds the radio bulletin back while it would cover a passenger’s caption', async () => {
  const { Game } = await import('../src/game')
  const bounds = { left: 12, right: 236, top: 268, bottom: 320 }, style = { visibility: '' }
  const coversText = vi.fn(() => false)
  const game = Object.assign(Object.create(Game.prototype), {
    driving: { active: true }, radio: { enabled: true, bulletin: { kind: 'Tech flash', text: 'Full bulletin' } },
    virality: { display: () => undefined }, radioPanel: { toggleAttribute: vi.fn() }, radioButton: { getAttribute: () => 'true' }, radioKind: {},
    hud: { coversText }, radioText: { parentElement: { style, getBoundingClientRect: () => bounds } },
  })
  vi.stubGlobal('innerWidth', 320)
  vi.stubGlobal('innerHeight', 568)
  try {
    for (const covered of [false, true, true, false]) {
      coversText.mockReturnValue(covered)
      game.displayRadio(true, true)
      expect(coversText).toHaveBeenLastCalledWith(bounds)
      expect(style.visibility).toBe(covered ? 'hidden' : '')
      expect(game.hud.radioBounds).toBe(covered ? undefined : bounds)
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps a Ferry Dash caption for the selected recording, including a late start', async () => {
  const { Game } = await import('../src/game')
  const ferryDash = new FerryDash()
  ferryDash.start(ferryDashStart)
  const sound = { comment: vi.fn(spoken), commenting: false }
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    world: { ferryDash, twinPeaksDrift: {}, zeroDisengagement: {} }, sound,
  })
  game.updatePassenger()
  ferryDash.tick(4)
  expect(ferryDash.commentary?.text).toContain('north waterfront')
  expect(game.passengerLine.duration).toBeGreaterThan(4)
  sound.commenting = true
  for (let i = 0; i < 20; i++) {
    ferryDash.tick(.08)
    game.updatePassenger()
  }
  expect(game.passengerLine.text).toBe(ferryDash.commentary?.text)
  expect(sound.comment).toHaveBeenCalledOnce()
  sound.commenting = false
  ferryDash.tick(.2)
  game.updatePassenger()
  expect(game.passengerLine).toBeUndefined()
})

it('gives the short-screen radio caption lane to Ferry Dash until the passenger subtitle clears', async () => {
  const { Game } = await import('../src/game')
  const ferryDash = new FerryDash()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    world: { ferryDash, twinPeaksDrift: {}, zeroDisengagement: {} }, sound: { comment: spoken },
    radio: { enabled: true, bulletin: { kind: 'Tech flash', text: 'Full bulletin' }, caption: () => 'Short caption' },
    virality: { display: () => undefined }, radioPanel: { toggleAttribute() {} }, radioButton: { getAttribute: () => 'true' }, radioKind: {}, hud: { coversText: () => false }, radioText: { parentElement: { style: {}, getBoundingClientRect: () => ({}) } },
  })
  vi.stubGlobal('innerWidth', 480)
  vi.stubGlobal('innerHeight', 176)
  try {
    game.displayRadio(true, false)
    expect(game.radioText.textContent).toBe('Short caption')
    ferryDash.start(ferryDashStart)
    game.updatePassenger()
    expect(game.passengerLine.text).toContain('north waterfront')
    for (const commenting of [true, false]) {
      game.displayRadio(true, commenting)
      expect(game.radioKind.textContent).toBe('')
      expect(game.radioText.textContent).toBe('')
    }
    ferryDash.cancel()
    game.updatePassenger()
    game.displayRadio(true, false)
    expect(game.radioText.textContent).toBe('Short caption')
    vi.stubGlobal('innerHeight', 720)
    game.displayRadio(true, true)
    expect(game.radioKind.textContent).toBe('Standby')
    expect(game.hud.radioBounds).toBeDefined()
    game.displayRadio(false, false)
    expect(game.hud.radioBounds).toBeUndefined()
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([
  [320, 440, true, 'Short caption'], [480, 440, true, 'Short caption'], [320, 440, false, 'Full bulletin'],
  [390, 844, true, 'Full bulletin'], [500, 440, true, 'Full bulletin'],
])('shows the right length of radio bulletin at %i×%i (driving %s)', async (width, height, active, expected) => {
  const { Game } = await import('../src/game')
  const toggleAttribute = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), {
    driving: { active }, radio: { enabled: true, bulletin: { kind: 'Tech flash', text: 'Full bulletin' }, caption: () => 'Short caption' },
    virality: { display: () => undefined }, radioPanel: { toggleAttribute }, radioButton: { getAttribute: () => 'true' }, radioKind: {}, hud: { coversText: () => false },
    radioText: { parentElement: { style: {}, getBoundingClientRect: () => ({}) } },
  })
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  try {
    game.displayRadio(true, false)
    expect(game.radioText.textContent).toBe(expected)
    expect(toggleAttribute).toHaveBeenCalledWith('data-brief', expected === 'Short caption')
    game.hud.bannerMeetsRadio = true
    game.displayRadio(true, false)
    expect(game.radioText.textContent).toBe(expected === 'Short caption' ? '' : expected)
    game.hud.bannerMeetsRadio = false
    game.displayRadio(true, false)
    expect(game.radioText.textContent).toBe(expected)
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([
  [ferryDashId, ferryDashStart, false],
  [ferryDashId, { ...ferryDashStart, x: ferryDashStart.x + 14 }, true],
  [zeroDisengagementId, demoStart, true],
  [twinPeaksDriftId, twinPeaksDriftStart, true],
  [lombardTrialId, lombardStart, false],
] as const)('scores the first %s start from a car at %o (touch: %s), then lets drivers replay in place', async (id, position, touch) => {
  const { Game } = await import('../src/game')
  const job = { id, type: 'gig' }
  const travel = vi.fn()
  const career = { state: {}, jobs: [job], sideRun: vi.fn(), discover: vi.fn() }
  const rides = { engaged: true, update: vi.fn() }
  const game = Object.assign(Object.create(Game.prototype), {
    career, travel, rides, runner: { position }, driving: { active: position, honked: touch, update: vi.fn() },
    controls: { touch, pressed: (code: string) => !touch && code === 'KeyE' },
    sound: { play: vi.fn(), comment: vi.fn(spoken) }, wallet: { owns: () => false, explore: vi.fn() },
    founderMode: new FounderMode(), coffee: new CoffeeRun(), deckDrop: new DeckDrop(), slalom: slalom(),
    world: { ferryDash: new FerryDash(), lombardTrial: new LombardTrial(),
      zeroDisengagement: new ZeroDisengagement(), twinPeaksDrift: new TwinPeaksDrift() },
  })
  game.updateRoam(1 / 60)
  expect(travel).not.toHaveBeenCalled()
  expect(game.hustling).toBe(false)
  rides.engaged = false
  game.updateRoam(1 / 60)
  expect(travel).toHaveBeenCalledWith(job)
  expect(career.sideRun).toHaveBeenCalledWith(job)

  game.cancelHustles()
  career.sideRun.mockReturnValue({ activeMs: 14_500, errors: 0 })
  game.updateRoam(1 / 60)
  expect(travel).toHaveBeenCalledOnce()
  expect(game.hustling).toBe(true)
})

it('keeps the Deck Drop waypoint until the player picks up the deck', async () => {
  const { Game } = await import('../src/game')
  const target: Place = { ...deckPickup, id: deckDropId, name: deckDropTitle, area: 'Russian Hill', type: 'gig' }
  const runner = { position: { ...deckPickup, x: deckPickup.x + 5 }, look: vi.fn(), move: vi.fn() }
  let pickUp = false
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    target, runner, coffee: new CoffeeRun(), deckDrop: new DeckDrop(),
    founderMode: new FounderMode(),
    slalom: slalom(),
    sound: { play: vi.fn(), comment: vi.fn(spoken) },
    driving: {}, railway: {}, controls: { label, pressed: (code: string) => pickUp && code === 'KeyE' },
    career: { available: [], state: {}, discover: vi.fn() },
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: optionalEncounters(),
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
  })

  game.updateRoam(1 / 30)
  expect(game.target).toBe(target)
  expect(game.objective.destination).toBe(target)

  runner.position = deckPickup
  game.updateRoam(1 / 30)
  expect(game.target).toBe(target)
  expect(game.objective.prompt).toBe('Pick up USB pitch deck')

  pickUp = true
  game.updateRoam(1 / 30)
  expect(game.target).toBeUndefined()
  expect(game.objective).toMatchObject({ destination: deckHandoff, seconds: 35 })
  expect(game.sound.comment).toHaveBeenCalledWith('Robotaxi traffic', game.deckDrop.pickupCallout)
})

it('shows and plays the waterfront encounter only when the coffee timer is inactive', async () => {
  const { Game } = await import('../src/game')
  const coffee = new CoffeeRun()
  const say = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    coffee, sound: { say }, driving: {}, railway: {},
    founderMode: new FounderMode(),
    deckDrop: new DeckDrop(),
    slalom: slalom(),
    runner: { position: satireApproach(satireSites[0]), look: vi.fn(), move: vi.fn() },
    controls: { label, pressed: (code: string) => code === 'KeyE' },
    career: { available: [], state: {}, discover: vi.fn() },
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: optionalEncounters(),
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
  })

  expect(game.objective.prompt).toBe('Interrupt the take')
  game.updateRoam(1 / 30)
  expect(say).toHaveBeenCalledWith(expect.objectContaining({ speaker: 'Thought Leader' }), expect.objectContaining({
    speaker: 'Thought Leader',
  }))

  coffee.seconds = 10
  expect(game.objective.title).toBe('VC Coffee Run')
  game.updateRoam(1 / 30)
  expect(say).toHaveBeenCalledTimes(1)
})

it.each([
  ['playa', 'Hear the playa pitch', 'Onewheel Founder'],
  ['coit', 'Ask for an aura grade', 'Angel Investor'],
  ['castro', 'Ask about the film', 'Prompt Auteur'],
  ['alcatraz', 'Hear the office relocation pitch', 'Hardcore Founder'],
  ['redwood', 'Join the walking 1:1', 'Walking VC'],
  ['mccovey', 'Talk to the kayaker', 'Splash Hit Founder'],
  ['sourdough', 'Talk to the baker', 'Artisanal Baker'],
  ['transitFounder', 'Hear the transit pitch', 'Transit-Oriented Urbanist Founder'],
] as const)('dispatches %s through E in free roam without taking precedence over a story job', async (key, prompt, speaker) => {
  const { Game } = await import('../src/game')
  const encounters = optionalEncounters()
  const place = encounters[key].place
  const position = key === 'alcatraz' ? offset(place, place.yaw! - 0.15, 1.4) : place
  vi.spyOn(encounters.alcatraz, 'deck', 'get').mockReturnValue(2.4)
  const story = { ...place, id: 'story', type: 'story' }
  const career = { available: [], state: {}, discover: vi.fn() }
  const say = vi.fn(), travel = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    coffee: new CoffeeRun(), deckDrop: new DeckDrop(), sound: { say, play: vi.fn() },
    founderMode: new FounderMode(),
    slalom: slalom(),
    driving: {}, railway: {}, controls: { label, pressed: (code: string) => code === 'KeyE' },
    runner: { position, look: vi.fn(), move: vi.fn() }, career, travel,
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: encounters,
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
  })

  expect(game.objective.prompt).toBe(prompt)
  game.updateRoam(1 / 30)
  if (key === 'transitFounder') {
    expect(say).toHaveBeenCalledWith(expect.objectContaining({
      speaker, text: expect.stringContaining("Uber for Trains (It's Just a Train)"),
    }))
  } else if (key === 'mccovey' || key === 'sourdough') {
    expect(say).toHaveBeenCalledWith(expect.objectContaining({ speaker }))
  } else if (key === 'castro') {
    expect(say).toHaveBeenCalledWith(
      expect.objectContaining({ speaker, text: expect.stringContaining('stock options') }),
      expect.objectContaining({ speaker }),
      expect.objectContaining({ speaker }),
    )
  } else if (key === 'alcatraz' || key === 'redwood') {
    expect(say).toHaveBeenCalledWith(expect.objectContaining({ speaker }))
  } else {
    expect(say).toHaveBeenCalledWith(expect.objectContaining({ speaker }), expect.objectContaining({ speaker }))
  }
  expect(career.state).toEqual({})
  expect(travel).not.toHaveBeenCalled()

  Object.assign(career, { available: [story], done: () => false })
  expect(game.objective.prompt).toBe('Start ' + story.name)
  game.updateRoam(1 / 30)
  expect(travel).toHaveBeenCalledWith(story)
  expect(say).toHaveBeenCalledOnce()
})

it('dispatches the Brass IPO Bell and Exited Founder via E without affecting story jobs', async () => {
  const { Game } = await import('../src/game')
  const encounters = optionalEncounters()
  const career = { available: [], state: {}, discover: vi.fn() }
  const say = vi.fn(), play = vi.fn()
  const runner = { position: ipoBellSpot, look: vi.fn(), move: vi.fn() }
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    coffee: new CoffeeRun(), deckDrop: new DeckDrop(), slalom: slalom(), sound: { say, play },
    founderMode: new FounderMode(),
    driving: {}, railway: {}, controls: { label, pressed: (code: string) => code === 'KeyE' },
    runner, career,
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: encounters,
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
  })

  expect(game.objective.prompt).toBe('Ring the brass IPO bell')
  game.updateRoam(1 / 30)
  expect(play).toHaveBeenCalledWith('ipoBell', 0.65)
  expect(say).toHaveBeenCalledWith(expect.objectContaining({ speaker: 'Brass IPO Bell' }))

  runner.position = founderSpot
  expect(game.objective.prompt).toBe('Hear the liquidity pitch')
  game.updateRoam(1 / 30)
  expect(say).toHaveBeenLastCalledWith(
    expect.objectContaining({ speaker: 'Exited Founder' }),
    expect.objectContaining({ speaker: 'Exited Founder' }),
  )
})

it('cycles all three Pier 14 pitches through E in free roam', async () => {
  const { Game } = await import('../src/game')
  const encounters = optionalEncounters()
  encounters.pier14.elevation = 2.4
  const say = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { streetFights,
    rides: new Rides({} as never, {} as never, {} as never, {} as never, {} as never, []), wallet: Object.assign(new Wallet(), { explore: () => undefined }),
    flyover: { active: false },
    coffee: new CoffeeRun(), deckDrop: new DeckDrop(), slalom: slalom(), sound: { say, play: vi.fn() },
    founderMode: new FounderMode(),
    driving: {}, railway: {}, controls: { label, pressed: (code: string) => code === 'KeyE' },
    runner: { position: { ...encounters.pier14.place, y: 2.4 }, look: vi.fn(), move: vi.fn() },
    career: { available: [], state: {}, discover: vi.fn() },
    world: {
      missionDistrict: { near: () => undefined }, neighborhoodSatire: new NeighborhoodSatire(), palaceLongevity: new PalaceLongevity(),
      lombardTrial: new LombardTrial(), optionalEncounters: encounters,
      zeroDisengagement: new ZeroDisengagement(),
      twinPeaksDrift: new TwinPeaksDrift(),
      ferryDash: new FerryDash(),
    },
    twinPeaks: { near: () => false, headshots: () => undefined }, obscura: { near: () => false },
  })
  expect(game.objective.prompt).toBe('Hear the Bay Lights pitch')
  for (let i = 0; i < 4; i++) game.updateRoam(1 / 30)
  const lines = say.mock.calls.map(([line]) => line)
  expect(lines.every(line => line.speaker === 'Post-Pivot Web3-to-AI Founder')).toBe(true)
  expect(new Set(lines.slice(0, 3).map(line => line.text)).size).toBe(3)
  expect(lines[3]).not.toEqual(lines[2])
})
