import { describe, expect, it } from 'vitest'
import { offset } from '../src/math'
import { StealthDemo } from '../src/stealth-demo'
import { parkPoint } from '../src/south-park'
import { mouthTracks, VoiceDirector } from '../src/voice'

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
    expect([0, 5, 10, 15, 20].map(time => demo.slide(time))).toEqual([0, 1, 2, 3, 0])
    expect(demo.near(demo.place)).toBeDefined()
    expect(demo.slide(5)).toBe(1)
    expect(demo.interact(demo.place, 5).map(line => line.speaker)).toEqual(['Stealth Founder', 'David · Growth VC'])
    expect(demo.slide(10)).toBe(1)
    const otherSlides = [13, 21, 29].map(time => {
      const [, roast] = demo.interact(demo.place, time)
      const slide = demo.slide(time)
      expect(roast.text).toContain(['denominator is zero', 'FAQ back on', 'NDA', 'tomorrow'][slide])
      return slide
    })
    expect(otherSlides.sort()).toEqual([0, 2, 3])
    const last = demo.slide(29)
    demo.update(demo.place)
    expect(demo.slide(46)).toBe(last)
    demo.update(parkPoint(7.76, 4.84))
    expect(demo.slide(46)).toBe(1)
    expect(new StealthDemo().slide(46)).toBe(1)
  })

  it('keeps the ARR math on screen through all three voiced pitch and investor pairings', () => {
    const director = new VoiceDirector()
    const pitches = new Set<string>(), roasts = new Set<string>()
    for (let i = 0; i < 3; i++) {
      const demo = new StealthDemo()
      const [pitch, roast] = director.cast(demo.interact(demo.place, 15))
      expect(pitch.line.text).toMatch(/\$10,000.*365.*\$3\.65M ARR/)
      expect(roast.line.speaker).toBe('David · Growth VC')
      expect(roast.sample.slice(roast.line.audio.length)).toBe(pitch.sample.slice(pitch.line.audio.length))
      pitches.add(pitch.line.text)
      roasts.add(roast.line.text)
      const outside = offset(demo.place, demo.place.yaw!, -4)
      for (const take of [pitch, roast]) {
        expect(mouthTracks[take.sample]).toBeTruthy()
        demo.update(outside, take.line)
        expect(demo.slide(20)).toBe(3)
      }
      demo.update(outside)
      expect(demo.slide(20)).toBe(0)
    }
    expect(pitches.size).toBe(3)
    expect(roasts.size).toBe(3)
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
