import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { bridgeCenter } from '../src/golden-gate'
import { neighborhoods } from '../src/locations'
import { bearing, offset } from '../src/math'
import { alamoSquare, barkFounder, hardwareFounder, overlookWalk, tunnelTops } from '../src/overlook-founders'
import { encounterProgress } from '../src/tracker'

it.each([
  [barkFounder, 'barkllm', 'AI Pet-Tech Founder', 'BarkLLM — $49/mo Sub-Second Dog Sentiment', alamoSquare],
  [hardwareFounder, 'tunnel-tops-overlook', 'Stealth Hardware Founder', 'Air-Gapped Wooden Headphones ($1,800)',
    offset(tunnelTops, bearing(tunnelTops, bridgeCenter), .85, 1.85)],
] as const)('cycles only the local pitch and exposes its Discovery Tracker place (%s)', (make, id, title, goal, founder) => {
  const encounter = make()
  const walkUp = offset(founder, bearing(encounter.place, founder), 1)
  const away = offset(encounter.place, bearing(founder, encounter.place), 1.5)
  expect(encounter.place).toMatchObject({ id, type: 'place' })
  expect(encounter.near(encounter.place)).toEqual({ title, goal, prompt: 'Hear the pitch' })
  expect(encounter.near(walkUp)).toEqual({ title, goal, prompt: 'Hear the pitch' })
  expect(encounter.near(away)).toBeUndefined()
  const first = encounter.interact(walkUp)
  expect(first[0]).toMatchObject({ speaker: title, text: expect.stringContaining(goal) })
  expect(encounter.interact(away)).toEqual([])
  const second = encounter.interact(encounter.place)[0]
  const third = encounter.interact(encounter.place)[0]
  expect(new Set([first[0].text, second.text, third.text]).size).toBe(3)
  expect(encounter.interact(encounter.place)).not.toEqual([third])
  encounter.update(second)
  expect(encounter.speaking).toBe(true)
  encounter.update({ ...second, speaker: 'Other founder' })
  expect(encounter.speaking).toBe(false)
  const places = [barkFounder().place, hardwareFounder().place]
  expect(encounterProgress(places, ['tunnel']).count).toBe(0)
  expect(encounterProgress(places, [id]).count).toBe(1)
  expect(encounterProgress(places, places.map(place => place.id)).count).toBe(2)
})

it('replaces the old Tunnel Tops stop with a walkable waterfront arrival and leaves Alamo’s arrival clear', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(await readFile(new URL('../public' + url, import.meta.url))))
  let city: City
  try {
    city = await City.load()
  } finally {
    vi.unstubAllGlobals()
  }
  const collision = new Collision(city)
  const bark = barkFounder().place
  const hardware = hardwareFounder().place
  expect(neighborhoods(city).some(place => place.id === 'tunnel' || place.id === hardware.id)).toBe(false)
  expect(city.ground(bark)).toBeGreaterThan(city.ground({ x: 1500, z: alamoSquare.z }))
  const floor = city.ground(hardware)
  overlookWalk(city, collision)
  expect(city.ground(hardware)).toBeGreaterThan(floor)
  expect(city.ground(hardware)).toBeCloseTo(city.ground(tunnelTops))
  const yaw = bearing(tunnelTops, bridgeCenter)
  expect(hardware.yaw).toBe(yaw)
  const entry = [-7.5, -7, -6.5, -6, -5.5, -5].map(forward => offset(tunnelTops, yaw, forward))
  for (const p of [bark, hardware, ...entry]) expect(collision.blocked(p)).toBe(false)
  for (let i = 1; i < entry.length; i++) expect(Math.abs(city.ground(entry[i]) - city.ground(entry[i - 1]))).toBeLessThan(.28)
  expect(collision.blocked(offset(tunnelTops, yaw, -.6, 6.35))).toBe(true)
}, 15000)
