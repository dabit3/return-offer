import { expect, it, vi } from 'vitest'
import { Dinner } from '../src/dinner'

function dinner(x: number, z: number) {
  const sit = vi.fn()
  const game = Object.assign(Object.create(Dinner.prototype), {
    status: 'running', phase: 'patio', patio: { aisle: { x: 0, z: 0 } }, sit, walk: vi.fn(),
    crew: { runner: { position: { x, z } }, sound: { loop: vi.fn() }, controls: { pressed: () => true } },
    contact: { root: { visible: false } },
  })
  return { game, sit }
}

// The marker disappears within 3.3 m, so the prompt has to cover that whole circle.
it.each([[0, 0], [2.7, 0], [0, 2.2], [-2.3, 2.3]])('offers the seat at %s, %s', (x, z) => {
  const { game, sit } = dinner(x, z)
  expect(game.objective.prompt).toBe('Sit down at table 6')
  game.play(.1)
  expect(sit).toHaveBeenCalledOnce()
})

it('does not seat a player who is still on the way', () => {
  const { game, sit } = dinner(4, 0)
  expect(game.objective.prompt).toBeUndefined()
  game.play(.1)
  expect(sit).not.toHaveBeenCalled()
})
