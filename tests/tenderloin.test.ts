import { describe, expect, it } from 'vitest'
import { neighborhoodAt } from '../src/neighborhood-banner'
import { drifterLines, inTenderloin } from '../src/tenderloin'
import { mouthTracks, voiceId } from '../src/voice'

describe('Tenderloin street life', () => {
  it.each([
    ['Eddy and Jones', { x: 3290, z: -2700 }],
    ['Ellis and Leavenworth', { x: 3120, z: -2830 }],
    ['Turk and Hyde', { x: 2990, z: -2560 }],
  ])('puts %s in the Tenderloin', (_, p) => {
    expect(inTenderloin(p)).toBe(true)
    expect(neighborhoodAt(p)?.name).toBe('TENDERLOIN')
  })

  it.each([
    ['Union Square', { x: 3700, z: -3200 }],
    ['Hayes Valley', { x: 2300, z: -1900 }],
    ['Financial District', { x: 4400, z: -3600 }],
  ])('keeps %s out of the Tenderloin', (_, p) => {
    expect(inTenderloin(p)).toBe(false)
  })

  it('voices every line and keeps the banned word out', () => {
    for (const text of Object.values(drifterLines).flat()) {
      expect(text).not.toMatch(/\breal/i)
      expect(mouthTracks[voiceId('drifter', text)], text).toBeDefined()
    }
  })
})
