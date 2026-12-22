import { Group, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { City } from '../src/city'
import { Collision } from '../src/collision'
import type { Controls } from '../src/controls'
import { Driving } from '../src/driving'
import type { StuntCrest } from '../src/locations'
import { crossedCrest, StuntFlight, StuntProgress, stuntSaveKey } from '../src/stunt-jumps'
import { ViralityHeat } from '../src/virality-heat'

vi.mock('../src/scenery', async importOriginal => ({
  ...await importOriginal<typeof import('../src/scenery')>(),
  contactTexture: () => null,
}))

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

  it.each([
    { launch: true, height: 1.56, trafficZ: -11, clean: true },
    { launch: true, height: 5, trafficZ: -11, clean: false },
    { launch: false, height: 1.56, trafficZ: -11, clean: false },
    { launch: true, height: 1.56, trafficZ: -55, clean: false },
  ])('checks traffic clearance with launch=$launch, height=$height and traffic z=$trafficZ', ({ launch, height, trafficZ, clean }) => {
    const city = {
      blocks: new Map(), ground: ({ z }: { z: number }) => 88 + Math.max(-9, Math.min(0, z * .27)),
      waterLevel: () => 0, nearby: () => [], closestStreet: () => undefined,
    } as unknown as City
    const collision = new Collision(city)
    collision.objects.add({ x: 2, z: trafficZ, yaw: 0, halfLength: 2.2, radius: .92, height })
    const root = new Group()
    root.position.set(before.x, before.y, before.z)
    const driving: Driving = Object.assign(Object.create(Driving.prototype), {
      city, collision, sound: { play() {}, loop() {}, brighten() {} }, motion: 0, manual: 0, horn: 0, gear: 1,
      steer: 0, acceleration: 0, jolt: 0, slide: 0, yawRate: 0, scraping: 0, rpm: 0, lastShift: 0,
      runner: { look() {}, position: new Vector3() },
      active: {
        kind: 'coupe', root, body: new Group(), speed: 30, yaw: 0, radius: .92, halfLength: 2.2,
        get x() { return root.position.x },
        get z() { return root.position.z },
        brake() {}, roll() {},
        place(_: City, p: { x: number, z: number }, yaw: number) {
          this.yaw = yaw
          root.position.set(p.x, city.ground(p), p.z)
          root.rotation.x = 0
        },
        airborne(y: number, pitch: number) {
          root.position.y = y
          root.rotation.x = pitch
        },
      },
    })
    const controls = { pressed: () => false, down: () => false, forward: 1, steering: 0 } as unknown as Controls
    let airborne = false
    let touchdowns = 0
    for (let step = 0; step < 250; step++) {
      driving.update(.01, controls, launch ? [crest] : undefined)
      airborne ||= !!driving.stuntTelemetry
      if (driving.touchedDown) touchdowns++
      if (driving.bumped || driving.stuntLanding) break
    }
    expect(airborne).toBe(launch)
    expect(driving.bumped).toBe(!clean)
    expect(!!driving.stuntLanding).toBe(clean)
    if (clean) expect(touchdowns).toBe(1)
    if (trafficZ === -55) {
      const car = driving.active!
      expect(driving.stuntTelemetry).toBeUndefined()
      expect(collision.fits(car, car, car.yaw)).toBe(true)
      const stoppedAt = root.position.clone()
      for (let step = 0; step < 100; step++) driving.update(.01, controls, [crest])
      expect(root.position.distanceTo(stoppedAt)).toBeGreaterThan(1)
    }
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
