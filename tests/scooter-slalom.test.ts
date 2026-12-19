import { describe, expect, it } from 'vitest'
import { ScooterSlalom, slalomKey, slalomLimit } from '../src/scooter-slalom'

const start = { x: 1, z: 0, yaw: 0 }
const gates = [{ x: 2, z: -8, callout: 'PARKED IN PRODUCTION' }, { x: 1, z: -15, callout: '' }] as const

function fixture(saved?: string) {
  const data = new Map<string, string>()
  if (saved !== undefined) data.set(slalomKey, saved)
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, text: string) => data.set(key, text) }
  return { slalom: new ScooterSlalom(start, gates, storage), storage }
}

function finish(slalom: ScooterSlalom, seconds: number) {
  expect(slalom.start(start)).toBe(true)
  expect(slalom.tick(1, gates[0])).toBe('gate')
  expect(slalom.tick(seconds - 1, gates[1])).toBe('finished')
}

describe('E-Scooter Slalom', () => {
  it('requires the start and each checkpoint in order and shows timer, callout and result', () => {
    const { slalom } = fixture()
    expect(slalom.start(gates[0])).toBe(false)
    expect(slalom.objective(start, false, false)).toBeUndefined()
    expect(slalom.objective(start, true, true)?.prompt).toBeUndefined()
    expect(slalom.start(start)).toBe(true)
    expect(slalom.start(start)).toBe(false)
    expect(slalom.tick(3, gates[1])).toBeUndefined()
    expect(slalom.objective(start, true, false)).toMatchObject({ seconds: 17, destination: gates[0] })
    expect(slalom.tick(2, gates[0])).toBe('gate')
    expect(slalom.objective(start, true, false)).toMatchObject({ cue: { text: 'PARKED IN PRODUCTION' }, destination: gates[1] })
    expect(slalom.tick(2, gates[1])).toBe('finished')
    expect(slalom.result).toMatchObject({ failed: false, text: 'Valencia cleared · 7.00s · New best!' })
    expect(slalom.objective(start, true, false)).toMatchObject({ prompt: 'Run again' })
  })

  it('rejects the deadline and never stores an abandoned run', () => {
    const { slalom, storage } = fixture()
    expect(slalom.start(start)).toBe(true)
    expect(slalom.tick(2, gates[0])).toBe('gate')
    expect(slalom.tick(slalomLimit - 2, gates[1])).toBe('failed')
    expect(storage.getItem(slalomKey)).toBeNull()
    expect(slalom.start(start)).toBe(true)
    expect(slalom.tick(1)).toBe('failed')
    expect(slalom.start(start)).toBe(true)
    slalom.cancel()
    expect(slalom.tick(1, gates[1])).toBeUndefined()
    expect(slalom.result).toBeUndefined()
    expect(storage.getItem(slalomKey)).toBeNull()
  })

  it('reloads a sorted, capped leaderboard without overwriting faster times', () => {
    const { slalom, storage } = fixture('[22,6,null,"5",4,-1,20]')
    finish(slalom, 7)
    finish(slalom, 5)
    expect(slalom.result?.text).not.toContain('New best')
    finish(slalom, 3)
    expect(slalom.result?.text).toContain('New best')
    expect(storage.getItem(slalomKey)).toBe('[3,4,5]')
    const reloaded = new ScooterSlalom(start, gates, storage)
    expect(reloaded.objective(start, true, false)?.goal).toBe('Best times · 1. 3.00s   /   2. 4.00s   /   3. 5.00s')
  })

  it('still records a session best if storage is unavailable', () => {
    const blocked = () => { throw new Error('Blocked') }
    const slalom = new ScooterSlalom(start, gates, { getItem: blocked, setItem: blocked })
    finish(slalom, 3)
    expect(slalom.objective(start, true, false)?.goal).toBe('Best times · 1. 3.00s')
  })

  it('ranks against another tab’s results saved during the run', () => {
    const { slalom, storage } = fixture('[8,9,10]')
    const otherTab = new ScooterSlalom(start, gates, storage)
    expect(slalom.start(start)).toBe(true)
    expect(slalom.tick(1, gates[0])).toBe('gate')
    finish(otherTab, 4)
    expect(slalom.tick(5, gates[1])).toBe('finished')
    expect(slalom.result?.text).not.toContain('New best')
    expect(storage.getItem(slalomKey)).toBe('[4,6,8]')
    expect(slalom.objective(start, true, false)?.goal).toBe('Best times · 1. 4.00s   /   2. 6.00s   /   3. 8.00s')
  })
})
