import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import points from '../src/loop-points.json'
import recipe from '../scripts/soundscape.json'
import { busFor } from '../src/sound'
import { ambienceMix, beds, placeAt, streetEvent, TrafficEars } from '../src/soundscape'

it('gives each part of the city its own bed and brings crickets in at dusk', () => {
  expect([placeAt('Financial District South'), placeAt('Inner Mission'), placeAt('Outer Sunset'), placeAt('Presidio')])
    .toEqual(['downtown', 'commercial', 'neighborhood', 'parkland'])
  const day = ambienceMix('Inner Mission', 0, 0, false)
  const night = ambienceMix('Inner Mission', 0, 1, false)
  expect(day.commercial).toBeGreaterThan(night.commercial)
  expect([day.nightfall, night.nightfall > .1]).toEqual([0, true])
  expect(ambienceMix('Inner Mission', 0, 0, true).commercial).toBeLessThan(day.commercial * .5)
})

it('never repeats a passing street sound and only calls gulls near the water', () => {
  let last: string | undefined
  for (let i = 0; i < 40; i++) {
    const { name } = streetEvent('South Beach', 0, last, () => i % 7 / 7)
    expect(name).not.toBe(last)
    expect(name).not.toBe('gull')
    last = name
  }
  expect(streetEvent('Marina', 1, undefined, () => .99).name).toBe('gull')
})

it('keeps a car on one traffic channel and bends its pitch as it passes', () => {
  const ears = new TrafficEars(2)
  const a = { x: 0, z: 20, speed: 10 }, b = { x: 0, z: 10, speed: 10 }, player = { x: 0, z: 0 }
  expect(ears.update([a, b], player, 0, .1).map(x => x.car)).toEqual([b, a])
  a.z = 5
  const [, near] = ears.update([a, b], player, 0, 1)
  expect(near.car).toBe(a)
  expect(near.doppler).toBeGreaterThan(1)
  a.z = 25
  expect(ears.update([a, b], player, 0, 1)[1].doppler).toBeLessThan(1)
  expect(ears.update([], player, 0, 1).every(x => x.gain === 0)).toBe(true)
})

it('ships every built sound and routes speech, songs and the city separately', () => {
  for (const [name, item] of Object.entries(recipe)) {
    expect(existsSync(`public/audio/${name}.mp3`), name).toBe(true)
    if (item.kind !== 'shot') expect((points as Record<string, number[]>)[name], name).toHaveLength(2)
  }
  expect(beds.map(busFor)).toEqual(beds.map(() => 'world'))
  expect(['driver09', 'cruise2', 'trafficEngine1', 'engine'].map(name => busFor(name)))
    .toEqual(['voice', 'music', 'world', 'effects'])
})
