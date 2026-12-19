import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { City, Street, STRIDE } from '../src/city'
import { DeckDrop, deckHandoff, deckPickup } from '../src/deck-drop'
import { arrival } from '../src/locations'
import { distance } from '../src/math'

afterEach(() => vi.unstubAllGlobals())

describe('Stealth Deck Drop', () => {
  it('starts on a Hyde sidewalk near Lombard and finishes on the same drivable downhill street', () => {
    const cityAsset = (name: string) => gunzipSync(readFileSync(new URL('../public/city/' + name + '.gz', import.meta.url)))
    const roads: ConstructorParameters<typeof Street>[0][] = JSON.parse(cityAsset('roads').toString())
    const pickupRoad = new Street(roads.find(row => row[0] === '7145000')!)
    const dropRoad = new Street(roads.find(row => row[0] === '7148000')!)
    const pickupOffset = pickupRoad.closest(deckPickup).distance
    expect(pickupRoad.name).toBe('Hyde St')
    expect(dropRoad.name).toBe(pickupRoad.name)
    expect(pickupOffset).toBeGreaterThan(pickupRoad.halfWidth)
    expect(pickupOffset).toBeLessThan(pickupRoad.halfWidth + pickupRoad.sidewalk)
    expect(dropRoad.closest(deckHandoff).distance).toBeLessThan(dropRoad.halfWidth)
    expect(distance(deckPickup, deckHandoff)).toBeGreaterThan(260)
    expect(distance(deckPickup, deckHandoff)).toBeLessThan(35 * 7.92)
    const encoded = cityAsset('ground')
    const heights = new Int16Array(encoded.buffer, encoded.byteOffset, encoded.byteLength / 2)
    for (const point of [deckPickup, deckHandoff]) {
      const row = Math.floor((point.z + 8192) / 4) * STRIDE
      for (const start of [row, row + STRIDE]) {
        for (let i = start + 1; i < start + STRIDE; i++) heights[i] += heights[i - 1]
      }
    }
    const city = new City(heights, new Int16Array())
    expect(city.ground(deckPickup) - city.ground(deckHandoff)).toBeGreaterThan(45)
    const gig = { ...deckPickup, id: 'deck-drop', type: 'gig', name: 'Stealth Deck Drop', area: 'Russian Hill' } as const
    expect(arrival(gig, city)).toBe(gig)
  })

  it('is opt-in, supports foot and drive-through delivery, and keeps the fastest ranked time', () => {
    const run = new DeckDrop()
    expect(run.deliver(deckPickup)).toBeUndefined()
    expect(run.interact(deckHandoff)).toBeUndefined()
    expect(run.objective(deckPickup, false)).toBeUndefined()
    expect(run.objective(deckPickup, true)).toMatchObject({ goal: '35 seconds  ·  Unranked', prompt: 'Pick up USB pitch deck' })
    expect(run.interact(deckPickup)).toBe('pickup')
    expect(run.pickupCallout).toContain('Unencrypted USB')
    expect(run.pickupCallout).toContain('Sand Hill Scooter (29.5 s)')
    expect(run.objective(deckPickup, true)).toMatchObject({ seconds: 35, destination: deckHandoff, direct: true })
    run.tick(24.5, () => {})
    expect(run.interact(deckPickup)).toBeUndefined()
    expect(run.objective(deckHandoff, true)?.prompt).toBe('Drop off USB pitch deck')
    expect(run.objective(deckHandoff, false)?.prompt).toBeUndefined()
    expect(run.interact(deckHandoff)).toEqual({ elapsed: 24.5, record: true })
    expect(run.result?.text).toBe('Deck dropped  ·  24.5 s  ·  Best 24.5 s  ·  #3/4')
    expect(run.objective(deckPickup, true)).toMatchObject({ goal: '35 seconds  ·  Best 24.5 s  ·  #3/4', prompt: 'Run it again' })
    run.interact(deckPickup)
    run.tick(16, () => {})
    expect(run.deliver({ ...deckHandoff, x: deckHandoff.x + 12 })).toBeUndefined()
    expect(run.deliver({ ...deckHandoff, x: deckHandoff.x + 5 })).toEqual({ elapsed: 16, record: true })
    expect(run.rank).toBe(1)
    run.interact(deckPickup)
    run.tick(20, () => {})
    expect(run.deliver(deckHandoff)).toEqual({ elapsed: 20, record: false })
    expect(run.best).toBe(16)
  })

  it('announces each checkpoint once, times out, and immediately allows another attempt', () => {
    const run = new DeckDrop()
    const callout = vi.fn()
    expect(run.tick(4, callout)).toBe(false)
    run.interact(deckPickup)
    run.tick(9, callout)
    expect(callout).not.toHaveBeenCalled()
    run.tick(2, callout)
    run.tick(19, callout)
    run.tick(1, callout)
    expect(callout.mock.calls.map(([line]) => line.split(' · ')[0])).toEqual(['25s', '15s', '5s'])
    expect(run.tick(4, callout)).toBe(true)
    expect(run.result).toMatchObject({ failed: true, text: 'Term sheet expired  ·  Try again at pickup' })
    expect(run.deliver(deckHandoff)).toBeUndefined()
    expect(run.interact(deckPickup)).toBe('pickup')
    expect(run.result).toBeUndefined()
    run.cancel()
    expect(run.objective(deckHandoff, true)).toBeUndefined()
    run.interact(deckPickup)
    run.tick(17, callout)
    run.deliver(deckHandoff)
    run.tick(8, callout)
    expect(run.result).toBeUndefined()
  })

  it('keeps a faster record saved by another tab during a run', () => {
    let stored = '24'
    const setItem = vi.fn((_key: string, value: string) => { stored = value })
    vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
    const run = new DeckDrop()
    expect(run.best).toBe(24)
    run.interact(deckPickup)
    run.tick(20, () => {})
    stored = '18'
    expect(run.deliver(deckHandoff)).toEqual({ elapsed: 20, record: false })
    expect(setItem).not.toHaveBeenCalled()
    expect(stored).toBe('18')
    expect(run.best).toBe(18)
    expect(run.result?.text).toBe('Deck dropped  ·  20.0 s  ·  Best 18.0 s  ·  #1/4')
  })

  it('reloads the best time and preserves in-memory results if storage fails', () => {
    let stored: string | null = 'garbage'
    const setItem = vi.fn((_key: string, value: string) => { stored = value })
    vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
    const run = new DeckDrop()
    expect(run.best).toBeUndefined()
    run.interact(deckPickup)
    run.tick(22, () => {})
    run.deliver(deckHandoff)
    expect(setItem).toHaveBeenCalledWith('return-offer.deck-drop.best.v1', '22')
    expect(new DeckDrop().best).toBe(22)
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('Unavailable') },
      setItem: () => { throw new Error('Quota') },
    })
    const privateRun = new DeckDrop()
    expect(privateRun.best).toBeUndefined()
    privateRun.interact(deckPickup)
    privateRun.tick(21, () => {})
    privateRun.deliver(deckHandoff)
    expect(privateRun.best).toBe(21)
  })
})
