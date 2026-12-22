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
    rides: { riding: true }, driving: { toggle }, traffic: {}, controls: { label: () => 'F' }, time: 20, exitUntil: 0, notify,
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
