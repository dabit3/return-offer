import { describe, expect, it } from 'vitest'
import { hayesCafe, marinaRunClub, NeighborhoodSatire } from '../src/neighborhood-satire'
import { parkPoint } from '../src/south-park'
import { doloresPark } from '../src/mission-district'
import { distance, offset } from '../src/math'

describe('Marina Run Club and Hayes Valley Vibe-Coding Cafe', () => {
  it('offers two searchable, walk-up map destinations', () => {
    const satire = new NeighborhoodSatire()
    expect(satire.places.map(place => place.id)).toEqual(['founder-run-club', 'vibe-coding-cafe'])

    const [runClub, cafe] = satire.places
    expect(runClub.type).toBe('place')
    expect(runClub.keywords).toContain('Marina')
    expect(runClub.keywords).toContain('Crissy Field')
    expect(runClub.keywords).toContain('Strava')

    expect(cafe.type).toBe('place')
    expect(cafe.keywords).toContain('Hayes Valley')
    expect(cafe.keywords).toContain('Cerebral Valley')
    expect(cafe.keywords).toContain('matcha')

    for (const place of satire.places) {
      const stop = satire.near(place)!
      expect(stop.id).toBe(place.id)
      expect(distance(place, stop.position)).toBeCloseTo(3.35)
      expect(satire.near(offset(stop.position, stop.yaw, -4.3))).toBeUndefined()
      expect(stop.site).toBe(place.id === 'founder-run-club' ? marinaRunClub : hayesCafe)
    }
  })

  it('reveals only the interacted billboard and replays punchline dialogue cleanly', () => {
    const satire = new NeighborhoodSatire()
    const [runClub, cafe] = satire.places
    const runStop = satire.near(runClub)!
    const cafeStop = satire.near(cafe)!

    expect(satire.hasRevealed(runClub.id)).toBe(false)
    expect(satire.hasRevealed(cafe.id)).toBe(false)

    const runLines = satire.interact(runStop)
    expect(runLines).toHaveLength(3)
    expect(runLines.every(line => line.speaker === 'Pace Captain' && line.duration > 0)).toBe(true)
    expect(runLines[0].text).toContain('Strava')
    expect(satire.hasRevealed(runClub.id)).toBe(true)
    expect(satire.hasRevealed(cafe.id)).toBe(false)

    const cafeLines = satire.interact(cafeStop)
    expect(cafeLines).toHaveLength(3)
    expect(cafeLines.every(line => line.speaker === 'Vibe Founder' && line.duration > 0)).toBe(true)
    expect(cafeLines[0].text).toContain('AGI wrapper')
    expect(satire.hasRevealed(cafe.id)).toBe(true)

    expect(satire.interact(runStop)).toEqual(runLines)
    expect(new NeighborhoodSatire().hasRevealed(runClub.id)).toBe(false)
  })

  it('does not overlap Crissy Field story mission, South Park, or Mission District', () => {
    const satire = new NeighborhoodSatire()
    const crissyIncident = { x: -1336, z: -4960 }
    for (const point of [crissyIncident, parkPoint(2.4, -2.9), doloresPark]) {
      expect(satire.near(point)).toBeUndefined()
    }
  })
})
