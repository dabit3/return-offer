import { describe, expect, it } from 'vitest'
import { founderLines, headshotSpot, nearHeadshots } from '../src/twin-peaks'

describe('Twin Peaks headshots', () => {
  it('requires being near the tourist on the same level', () => {
    expect(nearHeadshots({ ...headshotSpot, y: 100 }, 100)).toBe(true)
    expect(nearHeadshots({ ...headshotSpot, y: 99 }, 100)).toBe(false)
    expect(nearHeadshots({ ...headshotSpot, x: headshotSpot.x + 4, y: 100 }, 100)).toBe(false)
  })

  it('delivers a timed Stealth Founder conversation without requiring voice assets', () => {
    expect(founderLines).toHaveLength(3)
    expect(founderLines.every(line => line.speaker === 'Stealth Founder' && line.duration >= 3 && !line.audio)).toBe(true)
  })
})
