import { describe, expect, it } from 'vitest'
import { surfFounder, surfFounderEncounter, surfFounderLines, surfFounderStop } from '../src/surf-founder'

describe('Dawn Patrol Surf Founder', () => {
  const city = { ground: () => 2.4 }

  it('offers the optional pitch from its Ocean Beach map stop', () => {
    expect(surfFounderStop).toMatchObject({ id: 'surf-founder', area: 'Ocean Beach', type: 'place' })
    expect(surfFounderEncounter({ ...surfFounderStop, y: 2.4 }, city)).toEqual({
      title: 'Dawn Patrol Surf Founder', goal: 'Ocean Beach · Cold-Water Clarity', prompt: 'Hear the pitch',
    })
  })

  it('does not prompt when distant or on a different elevation', () => {
    expect(surfFounderEncounter({ ...surfFounder, x: surfFounder.x - 5, y: 2.4 }, city)).toBeUndefined()
    expect(surfFounderEncounter({ ...surfFounderStop, y: 3.8 }, city)).toBeUndefined()
  })

  it('pitches Cold-Water Clarity and the AI-shaped board without requiring audio assets', () => {
    expect(surfFounderLines).toHaveLength(3)
    expect(surfFounderLines[0].text).toContain('Cold-Water Clarity')
    expect(surfFounderLines[1].text).toContain('AI-shaped')
    expect(surfFounderLines.every(line => line.speaker === 'Surf Founder' && line.duration >= 3 && !line.audio)).toBe(true)
  })
})
