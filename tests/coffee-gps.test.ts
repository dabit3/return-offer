import { expect, it, vi } from 'vitest'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))
vi.mock('../src/world', () => ({ World: vi.fn() }))

it('sets a map destination without cancelling an active coffee delivery', async () => {
  const { Game } = await import('../src/game')
  const coffee = new CoffeeRun()
  coffee.interact(coffeePickup)
  coffee.tick(4)
  const place = { id: 'union', name: 'Union Square', type: 'place', x: 3758.4, z: -3063.5 }
  const game = Object.assign(Object.create(Game.prototype), {
    coffee, atlas: { close: vi.fn() }, finish: {}, controls: { reset: vi.fn() },
    sound: { pause: vi.fn(), start: vi.fn(), play: vi.fn() }, runner: { position: coffeePickup },
    career: { state: {}, checkpoint: vi.fn() }, route: { reset: vi.fn() }, fundraise: {},
  })

  game.menuAction('route', place)
  expect(game.target).toBe(place)
  expect(coffee.seconds).toBe(20)
  expect(coffee.objective(coffeePickup, true)?.seconds).toBe(20)
})
