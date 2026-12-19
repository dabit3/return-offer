import { expect, it } from 'vitest'
import { CoffeeRun, coffeePickup } from '../src/coffee-run'

it('is opt-in, times an actual handoff, and can be replayed for a personal best', () => {
  const run = new CoffeeRun()
  const away = { x: 0, z: 0 }
  expect(run.interact(away)).toBeUndefined()
  expect(run.objective(coffeePickup, false)).toBeUndefined()
  expect(run.objective(coffeePickup, true)?.prompt).toBe('Pick up coffee')
  expect(run.interact(coffeePickup)).toBe('pickup')
  const handoff = run.objective(coffeePickup, true)!.destination!
  run.tick(18)
  expect(run.interact(coffeePickup)).toBeUndefined()
  expect(run.objective(handoff, false)?.prompt).toBeUndefined()
  expect(run.interact(handoff)).toEqual({ elapsed: 18, record: true })
  expect(run.objective(coffeePickup, true)?.prompt).toBe('Run it again')
  run.interact(coffeePickup)
  run.tick(12)
  expect(run.interact(handoff)).toEqual({ elapsed: 12, record: true })
  run.interact(coffeePickup)
  run.tick(17)
  expect(run.interact(handoff)).toEqual({ elapsed: 17, record: false })
  expect(run.best).toBe(12)
})

it('expires and can be left behind without locking further attempts', () => {
  const run = new CoffeeRun()
  run.interact(coffeePickup)
  const handoff = run.objective(coffeePickup, true)!.destination!
  expect(run.tick(24)).toBe(true)
  expect(run.interact(handoff)).toBeUndefined()
  expect(run.interact(coffeePickup)).toBe('pickup')
  run.cancel()
  expect(run.objective(handoff, true)).toBeUndefined()
  expect(run.interact(coffeePickup)).toBe('pickup')
})

it('keeps a result available for the HUD until it expires or a new attempt begins', () => {
  const run = new CoffeeRun()
  run.interact(coffeePickup)
  const handoff = run.objective(coffeePickup, true)!.destination!
  run.tick(9.5)
  run.interact(handoff)
  expect(run.result).toMatchObject({ text: 'Coffee delivered  ·  9.5 s  ·  New best', failed: false })
  run.tick(8)
  expect(run.result).toBeUndefined()
  run.interact(coffeePickup)
  run.tick(24)
  expect(run.result).toMatchObject({ text: 'Coffee went cold  ·  Try again at the pickup', failed: true })
  run.interact(coffeePickup)
  expect(run.result).toBeUndefined()
})
