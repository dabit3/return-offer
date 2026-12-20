import { describe, expect, it } from 'vitest'
import { offset } from '../src/math'
import { StealthDemo } from '../src/stealth-demo'
import { parkPoint } from '../src/south-park'

describe('Stealth AI Demo Day', () => {
  it('is a walk-up atlas place separate from the existing South Park activities', () => {
    const demo = new StealthDemo()
    expect(demo.place).toMatchObject({ id: 'stealth-demo', area: 'SoMa', type: 'place' })
    expect(demo.near(demo.place)?.prompt).toBe('Roast the pitch')
    expect(demo.near(offset(demo.place, demo.place.yaw!, -3.2))).toBeUndefined()
    for (const point of [parkPoint(7.76, 4.84), parkPoint(2.4, -2.9), parkPoint(17.8, 2.25)]) {
      expect(demo.near(point)).toBeUndefined()
      expect(demo.interact(point, 0)).toEqual([])
    }
    expect(demo.slide(5)).toBe(1)
  })

  it('auto-advances until approached and interacted with, then matches each roast to its slide', () => {
    const demo = new StealthDemo()
    expect([0, 5, 10, 15].map(time => demo.slide(time))).toEqual([0, 1, 2, 0])
    expect(demo.near(demo.place)).toBeDefined()
    expect(demo.slide(5)).toBe(1)
    expect(demo.interact(demo.place, 5).map(line => line.speaker)).toEqual(['Stealth Founder', 'David · Growth VC'])
    expect(demo.slide(10)).toBe(1)
    const otherSlides = [13, 21].map(time => {
      const [, roast] = demo.interact(demo.place, time)
      const slide = demo.slide(time)
      expect(roast.text).toContain(slide === 2 ? 'NDA' : 'denominator is zero')
      return slide
    })
    expect(otherSlides.sort()).toEqual([0, 2])
    const last = demo.slide(21)
    demo.update(demo.place)
    expect(demo.slide(22)).toBe(last)
    demo.update(parkPoint(7.76, 4.84))
    expect(demo.slide(22)).toBe(1)
    expect(new StealthDemo().slide(22)).toBe(1)
  })

  it('holds the current slide after walking away until its dialogue finishes', () => {
    const demo = new StealthDemo()
    const outside = offset(demo.place, demo.place.yaw!, -3.2)
    const [pitch, roast] = demo.interact(demo.place, 4)
    demo.update(outside, pitch)
    expect(demo.slide(6)).toBe(0)
    demo.update(outside, roast)
    expect(demo.slide(10)).toBe(0)
    demo.update(outside)
    expect(demo.slide(12)).toBe(2)
  })
})
