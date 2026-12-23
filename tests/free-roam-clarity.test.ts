import { Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'
import { DeckDrop, deckPickup } from '../src/deck-drop'
import { Delivery } from '../src/delivery'
import { heatGuide, heatGuideDuration, ViralityHeat } from '../src/virality-heat'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it.each(['coffee', 'deck'])('keeps the %s timer and goal beside another start point', async kind => {
  const { Game } = await import('../src/game')
  const coffee = new CoffeeRun(), deckDrop = new DeckDrop()
  const idle = { objective: () => undefined }
  const position = kind === 'coffee' ? coffeePickup : deckPickup
  const tip = { ...position, name: 'Tip of the Cap Table', area: 'Pier' }
  const game = Object.assign(Object.create(Game.prototype), {
    coffee, deckDrop, slalom: idle, rides: idle, founderMode: idle, driving: {}, inOpening: false,
    railway: { nearby: { line: { name: 'Hyde', towards: 'Powell' } } }, sound: {}, runner: { position },
    career: { state: {}, done: () => false, available: [tip] },
    controls: { label: () => 'F' },
    world: { ferryDash: idle, twinPeaksDrift: idle, zeroDisengagement: idle, lombardTrial: idle, optionalEncounters: {} },
  })
  Object.defineProperties(game, { missionTarget: { value: tip }, placePay: { value: () => '' } })
  expect(game.objective.prompt).toBe('Start Tip of the Cap Table')
  const run = kind === 'coffee' ? coffee : deckDrop
  run.interact(position)
  expect(game.nearJob()).toBeUndefined()
  expect(game.fastTravelTarget).toBeUndefined()
  expect(game.objective).toMatchObject({ seconds: run.seconds, destination: expect.anything() })
  expect(game.objective.prompt).toBeUndefined()
  run.cancel()
  expect(game.fastTravelTarget).toBe(tip)
  expect(game.objective.prompt).toBe('Start Tip of the Cap Table')
})

it('blames the last mistake when the delivery cart gets away', () => {
  const chase = (setup: object, z: number, speed = 0) => {
    const fail = vi.fn()
    const game = Object.assign(Object.create(Delivery.prototype), {
      phase: 'chase', at: 154.99, sensor: 'clear', countdown: 3, slip: 'slow', fail,
      robot: { root: { position: new Vector3() }, signal: vi.fn() }, follow: vi.fn(), walk: vi.fn(),
      advance(this: { at: number }) { this.at += 1 },
      crew: {
        runner: { position: new Vector3(0, 0, z), speed }, sound: { loop: vi.fn(), play: vi.fn(), say: vi.fn() },
        controls: { down: () => false, pressed: () => false, actionLabel: 'E' },
      },
    }, setup)
    game.play(.1)
    return fail.mock.lastCall![0]
  }
  expect(chase({}, 20)).toContain('outran you')
  expect(chase({ sensor: 'scanning' }, 20, 5)).toContain('Freeze on red')
  expect(chase({ slip: 'spotted' }, 2)).toContain('Press E beside it')
  expect(chase({ sensor: 'scanning' }, 2, 5)).toContain('Press E beside it')
})

it('explains stars the first time they appear, then stays quiet', () => {
  const heat = new ViralityHeat()
  heat.update(60, false)
  heat.trigger('robotaxi-bump')
  expect(heat.display(false)?.guide).toBe(heatGuide)
  for (let i = 0; i < heatGuideDuration; i++) {
    heat.trigger('robotaxi-bump')
    heat.update(1, false)
  }
  expect(heat.stars).toBeGreaterThan(0)
  expect(heat.display(false)?.guide).toBeUndefined()
})

it('points at an objective until its prompt takes over', async () => {
  const { Hud } = await import('../src/hud')
  const text = vi.fn()
  const hud = Object.assign(Object.create(Hud.prototype), {
    c: new Proxy({}, { get: () => vi.fn(), set: () => true }), text, box: vi.fn(), city: { ground: () => 0 },
    controls: { touch: false }, width: 1600, height: 900,
  })
  Object.defineProperty(hud, 'layout', { value: { short: false } })
  const { PerspectiveCamera } = await import('three')
  const data = { person: { x: 0, z: 2 }, yaw: 0, remaining: 0, time: 0, camera: new PerspectiveCamera(), objective: {} as { prompt?: string } }
  hud.marker(data, { x: 0, z: 0 }, 1)
  expect(text).toHaveBeenCalledOnce()
  data.objective.prompt = 'Blend breakfast'
  hud.marker(data, { x: 0, z: 0 }, 1)
  expect(text).toHaveBeenCalledOnce()
})

it('moves the route distance out from under the star card and the radio', async () => {
  const { Hud } = await import('../src/hud')
  const { PerspectiveCamera } = await import('three')
  const translate = vi.fn()
  const hud = Object.assign(Object.create(Hud.prototype), {
    c: new Proxy({}, { get: (_, key) => key === 'translate' ? translate : vi.fn(), set: () => true }),
    text: vi.fn(), box: vi.fn(), city: { ground: () => 0 }, controls: { touch: false }, width: 1150, height: 646,
  })
  Object.defineProperty(hud, 'layout', { value: { short: false } })
  const side = { person: { x: 0, z: 0 }, yaw: 0, remaining: 0, time: 0, camera: new PerspectiveCamera(), objective: {} }
  const at = (yaw: number) => {
    translate.mockClear()
    hud.marker({ ...side, yaw }, { x: 0, z: 100 }, 1)
    return translate.mock.calls[0]
  }
  const right = [Math.PI / 2, -Math.PI / 2].find(yaw => at(yaw)[0] > 575)!
  expect(at(right)).toEqual([1092, 323])
  hud.heatBounds = { x: 740, y: 107, w: 390, h: 200 }
  expect(at(right)[0]).toBeLessThan(740)
  expect(at(right)[1]).toBe(323)
  expect(at(-right)).toEqual([58, 323])
  hud.heatBounds = undefined
  hud.scale = .5
  hud.radioBounds = { left: 0, right: 200, top: 120, bottom: 170 }
  expect(at(-right)).toEqual([58, 398])
  expect(at(right)).toEqual([1092, 323])
})
