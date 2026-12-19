import { expect, it, vi } from 'vitest'
import { CoffeeRun } from '../src/coffee-run'
import { Guidance, type Directions } from '../src/directions'
import type { Place } from '../src/locations'
import { parkPoint } from '../src/south-park'
import { StreetBanter } from '../src/street-banter'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('keeps map guidance visible while showing a nearby pop-up prompt', async () => {
  const { Game } = await import('../src/game')
  const target: Place = { id: 'union', name: 'Union Square', area: 'Union Square', type: 'place', x: 3758.4, z: -3063.5 }
  const draw = vi.fn()
  const runner = { position: parkPoint(-5, -2.9) }
  const game = Object.assign(Object.create(Game.prototype), {
    coffee: new CoffeeRun(),
    target, runner, route: new Guidance({ find: () => [] } as unknown as Directions),
    city: { closestStreet: () => undefined }, career: { available: [], state: {} },
    view: {}, controls: {}, opening: {}, hud: { draw }, sound: {}, railway: {},
    twinPeaks: { near: () => false }, obscura: { near: () => false },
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
