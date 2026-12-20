import { expect, it } from 'vitest'
import { brakeX, lastGoodX, Rollback, rollbackX } from '../src/rollback'

function run(rig: Rollback, seconds: number, side = 0, hold = false) {
  const events = []
  for (let frame = 0; frame < seconds * 60; frame++) {
    const event = rig.step(1 / 60, side, hold)
    if (event) events.push(event)
  }
  return events
}

it('can clear and pull live before the first burst, but holding alone does not move the switch', () => {
  const rig = new Rollback()
  run(rig, 0.8, 1)
  expect(rig.atSwitch && rig.clearRun).toBe(true)
  expect(run(rig, 1, 0, true)).toEqual(['sweep', 'grip'])
  expect(rig.handleX).toBe(rollbackX)
  expect(run(rig, 2, -1, true)).toEqual(['recovered'])
  expect(rig.handleX).toBeCloseTo(lastGoodX)
  expect(rig.time).toBeLessThan(4)
  expect(rig.stopped).toBe(false)
  run(rig, 30)
  expect(rig.recovered).toBe(true)
})

it('requires a continuous brake pull and keeps the switch safe through later bursts', () => {
  const rig = new Rollback()
  run(rig, 1, -1)
  expect(rig.x).toBe(brakeX)
  run(rig, 1, 0, true)
  expect(rig.brake).toBeGreaterThan(0)
  run(rig, 0.1)
  expect(rig.brake).toBe(0)
  expect(run(rig, 3, 0, true)).toEqual(['stopped'])
  expect(rig.printing).toBe(false)
  run(rig, 5, 1)
  expect(rig.clearRun).toBe(true)
  expect(run(rig, 3, -1, true)).toEqual(['sweep', 'grip', 'recovered'])
  expect(rig.stopped).toBe(true)
})

it('springs back mid-pull on a burst, refills the tray and requires release before retrying', () => {
  const rig = new Rollback()
  run(rig, 3, 1)
  expect(rig.clearRun).toBe(false)
  run(rig, 1, -1, true)
  expect(rig.pull).toBeGreaterThan(0)
  expect(run(rig, 1, -1, true)).toEqual(['jam'])
  expect(rig.x).toBeLessThan(rollbackX)
  expect(rig.handleX).toBe(rollbackX)
  run(rig, 2, 1, true)
  expect(rig.pile).toBe(1)
  expect(rig.jammed).toBe(true)
  expect(rig.gripping).toBe(false)
  run(rig, 0.1)
  expect(rig.jammed).toBe(false)
  expect(run(rig, 3, -1, true)).toEqual(['sweep', 'grip', 'recovered'])
})

it('releases a partial pull without teleporting Miles and fails once when the clock runs out', () => {
  const rig = new Rollback()
  run(rig, 1, 1)
  run(rig, 1.5, -1, true)
  const x = rig.x
  expect(x).toBeLessThan(rollbackX)
  run(rig, 0.1)
  expect(rig.x).toBe(x)
  expect(rig.handleX).toBe(rollbackX)
  expect(run(rig, 22, 1)).toEqual(['timeout'])
  expect(run(rig, 3, -1, true)).toEqual([])
  expect(rig.recovered).toBe(false)
})
