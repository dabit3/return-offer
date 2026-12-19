import { describe, expect, it, vi } from 'vitest'
import type { Crew } from '../src/assignment'
import { BoardBudget } from '../src/board-budget'
import { distance } from '../src/math'
import { PalaceLongevity, palaceLongevity } from '../src/palace-longevity'

vi.mock('../src/founder-station', () => ({
  FounderStation: class {
    constructor(_crew: Crew, readonly job: BoardBudget['job']) {}
  },
}))

describe('Palace of Fine Arts longevity protocol', () => {
  it('is a walk-up atlas place visible from the Palace overlook, not a mission', () => {
    const protocol = new PalaceLongevity()
    const palace = { x: 255.8, z: -4782 }
    expect(protocol.place).toMatchObject({ id: 'palace-longevity', type: 'place', area: 'Marina' })
    expect(palaceLongevity.range).toBe(90)
    expect(distance(palace, palaceLongevity)).toBeLessThan(5)
    expect(protocol.near(palace)).toEqual({
      title: 'Biohacker Cold Plunge',
      goal: 'Palace of Fine Arts · Longevity Protocol',
      prompt: 'Join longevity protocol',
    })
    expect(protocol.near({ x: 141, z: -4767 })).toBeUndefined()
    expect(protocol.interact({ x: 141, z: -4767 })).toEqual([])
  })

  it('keeps the Cold Plunge prompt out of the board mission’s start area', () => {
    const protocol = new PalaceLongevity()
    const { job } = new BoardBudget({} as Crew)
    expect(protocol.near(protocol.place)?.prompt).toBe('Join longevity protocol')
    expect(distance(job, protocol.place)).toBeGreaterThanOrEqual(5 + 3)
  })

  it('cycles three distinct founder exchanges with matching scoreboard slides', () => {
    const protocol = new PalaceLongevity()
    expect([0, 5, 10, 15].map(time => protocol.slide(time))).toEqual([0, 1, 2, 0])
    const exchanges = [0, 1, 2, 0].map(slide => {
      const lines = protocol.interact(protocol.place)
      expect(lines.map(line => line.speaker)).toEqual(['Longevity Founder', 'Protocol Coach'])
      expect(protocol.slide(15)).toBe(slide)
      return lines[0].text
    })
    expect(exchanges[0]).toContain('vesting')
    expect(exchanges[1]).toContain('mitochondria')
    expect(exchanges[2]).toContain('LinkedIn')
    expect(exchanges[3]).toBe(exchanges[0])
  })

  it('holds the dialogue slide when walking away, then resumes automatic rotation', () => {
    const protocol = new PalaceLongevity()
    const away = { x: 141, z: -4767 }
    const [founder, coach] = protocol.interact(protocol.place)
    protocol.update(away, founder)
    expect(protocol.slide(10)).toBe(0)
    protocol.update(away, coach)
    expect(protocol.slide(10)).toBe(0)
    protocol.update(away)
    expect(protocol.slide(10)).toBe(2)
  })
})
