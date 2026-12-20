import { describe, expect, it } from 'vitest'
import type { StuntCrest } from '../src/locations'
import { crossedCrest, StuntFlight, StuntProgress, stuntSaveKey } from '../src/stunt-jumps'
import { ViralityHeat } from '../src/virality-heat'

const crest: StuntCrest = {
  x: 0, z: 0, yaw: 0, halfWidth: 4, markerOffset: 2, subtitle: 'FOUNDER MODE GRAVITY',
  approach: { x: 2, z: 45, yaw: 0, id: 'stunt-test', name: 'Test Crest', area: 'SF', type: 'place' },
}
const before = { x: 2, y: 88, z: 0.2, yaw: 0 }
const after = { ...before, z: -0.2 }

describe('stunt jumps', () => {
  it('requires a forward crossing at speed inside the crest corridor', () => {
    expect(crossedCrest([crest], before, after, 24)).toBe(crest)
    expect(crossedCrest([crest], before, after, 5)).toBeUndefined()
    expect(crossedCrest([crest], after, before, 24)).toBeUndefined()
    expect(crossedCrest([crest], before, { ...after, yaw: Math.PI }, 24)).toBeUndefined()
    expect(crossedCrest([crest], { ...before, x: 5 }, { ...after, x: 5 }, 24)).toBeUndefined()
    expect(crossedCrest([crest], before, before, 24)).toBeUndefined()
  })

  function fly(bumpAt?: number) {
    const flight = new StuntFlight(crest, before, 24)
    for (let i = 1; i <= 160; i++) {
      const meters = i * .24
      const ground = { ...before, y: before.y - meters * .1, z: before.z - meters }
      const step = flight.advance(ground, .01, i === bumpAt)
      if (i === 25) {
        expect(step.y).toBeGreaterThan(ground.y + 1)
        expect(flight.telemetry?.meters).toBeCloseTo(6)
        expect(flight.telemetry?.seconds).toBeCloseTo(.25)
      }
      if (step.finished) return { step, i }
    }
    throw Error('Jump did not finish')
  }

  it('measures horizontal displacement and waits for a clean touchdown', () => {
    const { step, i } = fly()
    expect(step.clean?.seconds).toBeCloseTo(1.33, 1)
    expect(step.clean?.meters).toBeCloseTo(step.clean!.seconds * 24)
    expect(i * .01 - step.clean!.seconds).toBeCloseTo(.16)
    expect(fly(40).step.clean).toBeUndefined()
    expect(fly(i - 4).step.clean).toBeUndefined()
  })

  it('persists total clean jumps and the longest distance per hill', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
    }
    data.set(stuntSaveKey, '{bad data')
    const other = { ...crest, approach: { ...crest.approach, id: 'other' } }
    const progress = new StuntProgress(storage, [crest, other])
    expect(progress.total).toBe(0)
    progress.record({ crest, seconds: .7, meters: 17.25 })
    progress.record({ crest, seconds: .4, meters: 8 })
    progress.record({ crest: other, seconds: .7, meters: 14 })
    const loaded = new StuntProgress(storage, [crest, other])
    expect(loaded.total).toBe(3)
    expect(loaded.best(crest.approach.id)).toBe(17.25)
    expect(loaded.best(other.approach.id)).toBe(14)
  })

  it('keeps both tabs’ completions and the longest distance when stale tabs save', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value) },
    }
    const other = { ...crest, approach: { ...crest.approach, id: 'other' } }
    const sites = [crest, other]
    const firstTab = new StuntProgress(storage, sites)
    firstTab.record({ crest, seconds: .7, meters: 17 })
    const secondTab = new StuntProgress(storage, sites)
    firstTab.record({ crest, seconds: .9, meters: 23 })
    secondTab.record({ crest: other, seconds: .5, meters: 12 })
    expect(secondTab.total).toBe(3)
    firstTab.record({ crest, seconds: .4, meters: 8 })
    const loaded = new StuntProgress(storage, sites)
    expect(loaded.total).toBe(4)
    expect(loaded.best(crest.approach.id)).toBe(23)
    expect(loaded.best(other.approach.id)).toBe(12)
  })

  it('scales press heat with distance and awards five stars for a huge jump', () => {
    const heat = new ViralityHeat()
    heat.stuntJump(11)
    expect(heat.stars).toBe(1)
    heat.reset()
    heat.stuntJump(50)
    expect(heat.stars).toBe(5)
  })
})
