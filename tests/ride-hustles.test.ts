import { Group } from 'three'
import { expect, it, vi } from 'vitest'
import { CoffeeRun } from '../src/coffee-run'
import { DeckDrop, deckPickup } from '../src/deck-drop'
import { Rides } from '../src/rides'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('shows a timed delivery and its pickup prompt while on ride duty', async () => {
  const { Game } = await import('../src/game')
  const deckDrop = new DeckDrop()
  const rides = new Rides(new Group() as never, {} as never, {} as never, {} as never, { blocked: () => false }, [])
  rides.toggle()
  const idle = { objective: () => undefined }
  const driving: { active?: object } = {}
  const game = Object.assign(Object.create(Game.prototype), {
    deckDrop, rides, driving, coffee: new CoffeeRun(), slalom: idle, railway: {}, inOpening: false,
    career: { state: {} }, runner: { position: deckPickup }, sound: {}, founderMode: idle,
    controls: { label: () => 'F' },
    world: { ferryDash: idle, twinPeaksDrift: idle, zeroDisengagement: idle, lombardTrial: idle, optionalEncounters: {} },
  })
  Object.defineProperties(game, { nearJob: { value: () => undefined }, nearViewer: { value: null } })

  expect(game.objective.prompt).toBe('Pick up USB pitch deck')
  driving.active = { ...deckPickup, speed: 0 }
  expect(game.objective.title).toBe('Founder Rides')
  deckDrop.interact(deckPickup)
  expect(game.objective).toMatchObject({ seconds: deckDrop.seconds, destination: expect.anything() })
  expect(game.objective.title).not.toBe('Founder Rides')
  deckDrop.cancel()
  expect(game.objective.title).toBe('Founder Rides')
})

it('asks before leaving the car cancels a ride', async () => {
  const { Game } = await import('../src/game')
  const toggle = vi.fn(), notify = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), {
    rides: { riding: true }, driving: { toggle }, traffic: {}, controls: { label: () => 'F' }, time: 20, notify,
  })
  game.leaveOrEnterCar()
  expect(toggle).not.toHaveBeenCalled()
  expect(notify.mock.lastCall![0]).toContain('cancel the ride')
  game.time = 30
  game.leaveOrEnterCar()
  expect(toggle).not.toHaveBeenCalled()
  game.time = 32
  game.leaveOrEnterCar()
  expect(toggle).toHaveBeenCalledOnce()
})

it('tells a pinned driver to back up, once, and not while moving', async () => {
  const { Game } = await import('../src/game')
  const notify = vi.fn(), car = { x: 0, z: 0, speed: 0 }
  const controls = { forward: 1, label: (code: string) => code.slice(3) }
  const game = Object.assign(Object.create(Game.prototype), { driving: { active: car }, controls, notify })
  car.speed = 2
  for (let i = 0; i < 40; i++) {
    car.x += .2
    game.hintStuck(.1)
  }
  car.speed = 0
  expect(notify).not.toHaveBeenCalled()
  for (let i = 0; i < 40; i++) game.hintStuck(.1)
  expect(notify).toHaveBeenCalledOnce()
  expect(notify.mock.lastCall![0]).toContain('Hold S')
  car.x += 7
  controls.forward = -1
  for (let i = 0; i < 20; i++) game.hintStuck(.1)
  expect(notify.mock.lastCall![0]).toContain('Hold W')
})

it('has traffic make room when neither direction works', async () => {
  const { Game } = await import('../src/game')
  const notify = vi.fn(), makeWay = vi.fn(() => true), car = { x: 0, z: 0, speed: 0 }
  const controls = { forward: 1, label: (code: string) => code.slice(3) }
  const game = Object.assign(Object.create(Game.prototype), { driving: { active: car }, traffic: { makeWay }, controls, notify })
  const hold = (forward: number, ticks = 12) => {
    controls.forward = forward
    for (let i = 0; i < ticks; i++) game.hintStuck(.1)
  }
  hold(1)
  expect(makeWay).not.toHaveBeenCalled()
  hold(-1)
  expect(makeWay).toHaveBeenCalledExactlyOnceWith(car, false)
  expect(notify.mock.lastCall![0]).toContain('making room')
  hold(-1, 28)
  expect(notify).toHaveBeenCalledOnce()
  hold(-1, 4)
  expect(makeWay).toHaveBeenLastCalledWith(car, true)
  car.x = 7
  hold(1)
  hold(-1)
  expect(makeWay).toHaveBeenLastCalledWith(car, false)
})

it.each(['alternating', 'holding one pedal'])('tows a car wedged off the road after %s', async way => {
  const { Game } = await import('../src/game')
  const notify = vi.fn(), recover = vi.fn(() => true), car = { x: 0, z: 0, speed: 0 }
  const controls = { forward: 1, label: (code: string) => code.slice(3) }
  const game = Object.assign(Object.create(Game.prototype), {
    driving: { active: car, recover }, traffic: { makeWay: () => false }, sound: { play: vi.fn() }, controls, notify, cancelHustles: vi.fn(),
  })
  Object.defineProperty(game, 'hustling', { value: true })
  let seconds = 0
  while (!recover.mock.calls.length && seconds < 20) {
    if (way === 'alternating' && Math.round(seconds * 10) % 15 === 0) {
      controls.forward *= -1
      car.x = controls.forward * 2
    }
    game.hintStuck(.1)
    seconds += .1
  }
  expect(seconds).toBeLessThan(10)
  expect(notify.mock.calls.some(([text]) => text.includes('Keep holding and help'))).toBe(true)
  expect(notify.mock.lastCall![0]).toBe('Towed back to the road   ·   Timed run ended')
  expect(game.cancelHustles).toHaveBeenCalledOnce()
})

it('puts a towed car in the nearest spot it fits when no lane is clear', async () => {
  const { Driving } = await import('../src/driving')
  const car = { x: 0, z: 0, yaw: 1, speed: 3, halfLength: 2, radius: 1, place: vi.fn() }
  const spot = { x: 4, z: 0 }, travel = vi.fn()
  const driving = Object.assign(Object.create(Driving.prototype), {
    active: car, city: { nearby: () => [] }, collision: { freeVehiclePosition: () => spot }, runner: { travel },
  })
  expect(driving.recover(undefined, () => false)).toBe(true)
  expect(car.place).toHaveBeenCalledWith(driving.city, spot, 1)
  expect(car.speed).toBe(0)
  expect(travel).toHaveBeenCalledOnce()
})

it('never lets a mission replace a ride without a warning', async () => {
  const { Game } = await import('../src/game')
  const target = { type: 'story' }, rides = { engaged: true }
  const roam = vi.fn(), noop = () => {}
  const game = Object.assign(Object.create(Game.prototype), {
    career: { state: {}, checkpoint: noop }, rides, target, roam, notify: noop, atlas: { close: noop },
    controls: { reset: noop }, sound: { pause: noop, start: noop }, runner: {},
    slalom: {}, deckDrop: {}, coffee: {},
    world: { ferryDash: {}, twinPeaksDrift: {}, zeroDisengagement: {}, lombardTrial: {} },
  })
  expect(game.fastTravelTarget).toBeUndefined()
  game.menuAction('roam', target)
  expect(roam).toHaveBeenLastCalledWith(false)
  rides.engaged = false
  expect(game.fastTravelTarget).toBe(target)
  game.menuAction('roam', target)
  expect(roam).toHaveBeenLastCalledWith(true)
})

it('asks again when the warned ride has been replaced', async () => {
  const { Game } = await import('../src/game')
  const rides = { booking: {} }
  const game = Object.assign(Object.create(Game.prototype), { rides, time: 0, notify: vi.fn(), controls: { label: () => 'R' } })
  const press = (key: string) => game.confirmDrop(key, '', '')
  expect([press('KeyR'), press('KeyF'), press('KeyR'), press('KeyR')]).toEqual([false, false, false, true])
  rides.booking = {}
  expect(press('KeyR')).toBe(false)
})

it('warns on the phone before ending a ride, a pickup or a timed run', async () => {
  const { Game } = await import('../src/game')
  const setup = (state: { riding?: boolean, engaged?: boolean, booking?: object }, hustling = false) => {
    const rides = { booking: undefined, ...state, toggle: vi.fn(() => !state.engaged) }
    const phone = { notify: vi.fn(), close: vi.fn(), sync: vi.fn() }
    const game = Object.create(Game.prototype, { hustling: { value: hustling } })
    Object.assign(game, { rides, phone, time: 0, sound: { start() {} }, cancelHustles: vi.fn(), updatePhone: vi.fn() })
    return { game, rides, phone }
  }
  for (const [state, hustling] of [[{ riding: true, engaged: true, booking: {} }], [{ engaged: true, booking: {} }], [{}, true]] as const) {
    const { game, rides, phone } = setup(state, hustling)
    game.phoneAction('rides')
    expect(rides.toggle).not.toHaveBeenCalled()
    expect(game.cancelHustles).not.toHaveBeenCalled()
    expect(phone.notify).toHaveBeenCalledOnce()
    game.phoneAction('rides')
    expect(rides.toggle).toHaveBeenCalledOnce()
    // The canceled ride card shows behind the phone.
    expect(phone.close).toHaveBeenCalledTimes('riding' in state || hustling ? 1 : 0)
  }
  const { game, rides } = setup({})
  game.phoneAction('rides')
  expect(rides.toggle).toHaveBeenCalledOnce()
})

it.each([
  [false, false, 'Finding a rider nearby…'], [true, false, 'The Castro'],
  [false, true, 'Finding a rider nearby…'], [true, true, 'The Castro'],
])(
  'goes back to rides when Rides ends a Deck Drop on duty (passenger aboard %s, timed out first %s)', async (aboard, expired, goal) => {
    const { Game } = await import('../src/game')
    const deckDrop = new DeckDrop(), idle = { cancel() {}, objective: () => undefined }
    const rides = new Rides(new Group() as never, {} as never, {} as never, {} as never, { blocked: () => false }, [])
    rides.toggle()
    if (aboard) Object.assign(rides, {
      trip: { rider: { name: 'Founder' }, place: { name: 'The Castro' }, dropoff: { x: 0, z: 0 }, fare: 100, limit: 60 },
      aboard: { left: 60, bumps: 0, since: 0, tips: false },
    })
    const phone = { notify: vi.fn(), close: vi.fn(), sync() {} }
    const game = Object.assign(Object.create(Game.prototype), {
      deckDrop, rides, phone, time: 0, coffee: new CoffeeRun(), slalom: idle, railway: {}, inOpening: false,
      driving: { active: { ...deckPickup, speed: 0 } }, career: { state: {} }, runner: { position: deckPickup },
      sound: { start() {} }, founderMode: idle, controls: { label: () => 'F' }, updatePhone() {},
      world: { ferryDash: idle, twinPeaksDrift: idle, zeroDisengagement: idle, lombardTrial: idle, optionalEncounters: {} },
    })
    Object.defineProperties(game, { nearJob: { value: () => undefined }, nearViewer: { value: null } })
    deckDrop.interact(deckPickup)

    game.phoneAction('rides')
    expect(phone.notify.mock.lastCall![0]).toContain('Timed run in progress')
    expect([deckDrop.seconds !== undefined, rides.onDuty]).toEqual([true, true])
    if (expired) deckDrop.cancel()
    game.phoneAction('rides')
    expect(deckDrop.seconds).toBeUndefined()
    expect([rides.onDuty, rides.riding]).toEqual([true, aboard])
    expect(phone.close).toHaveBeenCalledOnce()
    expect(game.objective.goal).toContain(goal)
    game.phoneAction('rides')
    expect([rides.onDuty, rides.riding]).toEqual([aboard, aboard])
  })

it('warns before leaving the car with a rider waiting, and again once they board', async () => {
  const { Game } = await import('../src/game')
  const rides = { engaged: true, riding: false, booking: {} }
  const toggle = vi.fn()
  const game = Object.assign(Object.create(Game.prototype), { rides, time: 0, notify: vi.fn(), controls: { label: () => 'F' },
    driving: { active: {}, toggle }, traffic: { parked: [] } })
  game.leaveOrEnterCar()
  rides.riding = true
  game.leaveOrEnterCar()
  expect(toggle).not.toHaveBeenCalled()
  game.leaveOrEnterCar()
  expect(toggle).toHaveBeenCalledOnce()
})

it.each([[false, false, undefined], [true, false, 'ride'], [false, true, 'timed run'], [true, true, 'ride + timed run']])(
  'names what travel would cancel (ride %s, timed run %s)', async (engaged, hustling, stakes) => {
    const { Game } = await import('../src/game')
    const game = Object.create(Game.prototype, { rides: { value: { engaged } }, hustling: { value: hustling } })
    expect(game.stakes).toBe(stakes)
  })
