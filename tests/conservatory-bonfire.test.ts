import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { City } from '../src/city'
import { Collision } from '../src/collision'
import { isConservatory, verticalFarmingFounder } from '../src/conservatory'
import { distance } from '../src/math'
import { bonfireObstacle, coldPlungeFounder, oceanBonfire } from '../src/ocean-bonfire'
import { bonfireMix, Sound } from '../src/sound'

it('has distinctive discovery stops with clear arrivals, nearby founders and three cycling pitches', async () => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(new URL('../public' + url, import.meta.url))))
  try {
    const city = await City.load()
    const collision = new Collision(city)
    const conservatory = city.sites.find(isConservatory)!
    const vertical = verticalFarmingFounder(), cold = coldPlungeFounder()
    bonfireObstacle(collision)
    expect(collision.blocked(conservatory)).toBe(true)
    expect(collision.blocked({ x: conservatory.x - 26, z: conservatory.z })).toBe(true)
    expect(collision.blocked({ x: conservatory.x + 26, z: conservatory.z })).toBe(true)
    expect(city.ground(oceanBonfire)).toBeGreaterThan(.5)
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8
      const at = (r: number) => ({ x: oceanBonfire.x + r * Math.sin(a), z: oceanBonfire.z + r * Math.cos(a) })
      expect(collision.blocked(at(1.25))).toBe(true)
      expect(collision.blocked(at(1.75))).toBe(false)
    }
    for (const [founder, landmark, quote] of [
      [vertical, conservatory, '$19 per arugula leaf, zero sun'],
      [cold, oceanBonfire, '52-degree Pacific swells, 110 supplements, and an LLM-optimized sleep mask'],
    ] as const) {
      expect(founder.near(landmark)).toBeUndefined()
      expect(distance(founder.spot, founder.place)).toBeLessThan(3)
      expect(collision.blocked(founder.spot)).toBe(false)
      founder.obstacle(collision)
      expect(collision.blocked(founder.spot)).toBe(true)
      expect(collision.blocked(founder.place)).toBe(false)
      expect(founder.interact({ x: founder.spot.x + 3.1, z: founder.spot.z })).toEqual([])
      const lines = Array.from({ length: 3 }, () => founder.interact(founder.place)[0].text)
      expect(lines[0]).toContain(quote)
      expect(new Set(lines).size).toBe(3)
      expect(founder.interact(founder.place)[0].text).not.toBe(lines[2])
    }
    const ids = [vertical.place.id, cold.place.id]
    expect(new Set(ids).size).toBe(2)
    expect(ids).not.toContain('flowers')
    expect(ids).not.toContain('pacific')
  } finally {
    vi.unstubAllGlobals()
  }
}, 15000)

it('only mixes procedural fire crackles while near the active pit and outdoors', () => {
  const samples = new Float32Array(16000 * 9)
  vi.stubGlobal('AudioContext', class {
    state = 'running'
    createGain() { return { gain: { value: 0, setTargetAtTime() {} }, connect: (node: unknown) => node } }
    createBiquadFilter() { return { frequency: { setTargetAtTime() {} }, connect: (node: unknown) => node } }
    createDynamicsCompressor() { return { threshold: {}, ratio: {}, knee: {}, connect() {} } }
    createBuffer(_: number, length: number) {
      const output = length === samples.length ? samples : new Float32Array(length)
      return { getChannelData: () => output }
    }
  })
  try {
    const sound = new Sound()
    const loop = vi.spyOn(sound, 'loop').mockImplementation(() => {})
    const near = coldPlungeFounder().place
    const far = { ...near, x: near.x + 20 }
    expect(bonfireMix(near, oceanBonfire, false)).toBeGreaterThan(0)
    expect(bonfireMix(far, oceanBonfire, false)).toBe(0)
    sound.start()
    sound.update(.1, far, false, 0, undefined, 0, undefined, undefined, oceanBonfire)
    expect(loop).toHaveBeenCalledWith('bonfire', 0, 1, expect.any(Number))
    expect(samples.every(s => s === 0)).toBe(true)
    sound.update(.1, near, false, 0, undefined, 0, undefined, undefined, oceanBonfire)
    expect(loop).toHaveBeenCalledWith('bonfire', bonfireMix(near, oceanBonfire, false), 1, expect.any(Number))
    expect(samples.some(s => s > .1)).toBe(true)
    loop.mockClear()
    sound.update(.1, near, true, 0, undefined, 0, undefined, undefined, oceanBonfire)
    expect(loop).toHaveBeenCalledWith('bonfire', 0, 1, expect.any(Number))
    loop.mockClear()
    sound.update(.1, near)
    expect(loop).toHaveBeenCalledWith('bonfire', 0, 1, 0)
  } finally {
    vi.unstubAllGlobals()
  }
})
