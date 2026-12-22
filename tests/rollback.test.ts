import { expect, it } from 'vitest'
import { incidentSign } from '../src/incident-desk'
import { brakeX, lastGoodX, Rollback, rollbackX } from '../src/rollback'

function run(rig: Rollback, seconds: number, side = 0, hold = false, fps = 60) {
  const events = []
  for (let frame = 0; frame < seconds * fps; frame++) {
    const event = rig.step(Math.min(1 / fps, seconds - frame / fps), side, hold)
    if (event) events.push(event)
  }
  return events
}

it.each([15, 16, 30, 60])('honors the full-speed grab cue up to the burst at %i fps', fps => {
  // A full tray needs 0.68 s to sweep and 1.8 s to pull before the 4.6 s burst.
  for (const start of [2, 2.12, 2.121]) {
    const rig = new Rollback()
    run(rig, start, 1, false, fps)
    const safe = start <= 2.12
    expect(rig.atSwitch).toBe(true)
    expect(rig.clearRun).toBe(safe)
    const events = []
    for (let frame = 0; frame < 3 * fps && !rig.recovered && !rig.jammed; frame++) {
      expect(rig.clearRun).toBe(safe)
      const event = rig.step(1 / fps, -1, true)
      if (event) events.push(event)
    }
    expect(events).toEqual(['sweep', 'grip', safe ? 'recovered' : 'jam'])
    expect(rig.jammed).toBe(!safe)
  }
})

it('also accepts moving left on the first pull prompt after a 2 s grab at 15 fps', () => {
  const rig = new Rollback()
  run(rig, 2, 1, false, 15)
  expect(run(rig, 11 / 15, 0, true, 15)).toEqual(['sweep', 'grip'])
  expect(rig.clearRun).toBe(true)
  expect(run(rig, 2, -1, true, 15)).toEqual(['recovered'])
})

it('still jams if the player slows down after a safe cue', () => {
  const rig = new Rollback()
  run(rig, 2, 1, false, 15)
  expect(rig.clearRun).toBe(true)
  expect(run(rig, 3, -0.9, true, 15)).toEqual(['sweep', 'grip', 'jam'])
  run(rig, 1.5, 1, false, 15)
  expect(rig.jammed).toBe(false)
  expect(rig.clearRun).toBe(true)
  expect(run(rig, 3, -1, true, 15)).toEqual(['sweep', 'grip', 'recovered'])
})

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

it('puts the burst countdown on the big sign and turns it red when a pull can no longer finish', () => {
  const rig = new Rollback()
  expect(incidentSign(rig).meter).toMatchObject({ label: 'BURST IN', value: '4.6', fill: 1 })
  run(rig, 1, 1)
  expect(incidentSign(rig)).toMatchObject({ message: 'GRAB NOW', meter: { value: '3.6' } })
  run(rig, 1, 0, true)
  expect(incidentSign(rig)).toMatchObject({ message: 'MOVE LEFT', detail: 'KEEP HOLDING', meter: { value: '2.6' } })
  run(rig, 1, 0, true)
  const late = incidentSign(rig)
  expect(late).toMatchObject({ message: 'LET GO', meter: { value: '1.6' } })
  expect(late.meter!.fill).toBeLessThan(late.meter!.mark!)
  run(rig, 1.7, 0, true)
  expect(incidentSign(rig)).toMatchObject({ message: 'JAMMED', meter: { label: 'ENDS IN', value: '1.5' } })
  run(rig, 0.1)
  expect(incidentSign(rig)).toMatchObject({ message: 'PRINTING', meter: { value: '1.4' } })
})

it('drops the countdown once the feed is stopped', () => {
  const rig = new Rollback()
  run(rig, 1, -1)
  run(rig, 1.4, 0, true)
  expect(incidentSign(rig)).toMatchObject({ message: 'BRAKING', meter: { label: 'STOPPED' } })
  run(rig, 2, 0, true)
  expect(incidentSign(rig)).toEqual({ message: 'FEED OFF', detail: 'SAFE TO ROLL BACK   →', color: '#79f5bf' })
  run(rig, 2, 1)
  expect(incidentSign(rig)).toEqual({ message: 'HOLD + MOVE LEFT', detail: 'NO MORE BURSTS', color: '#79f5bf' })
  run(rig, 0.1, 0, true)
  expect(incidentSign(rig)).toEqual({ message: 'MOVE LEFT', detail: 'KEEP HOLDING', color: '#79f5bf' })
})
