import { describe, expect, it } from 'vitest'
import { parkDialogue, parkEncounter, parkPoint } from '../src/south-park'

describe('South Park pop-ups', () => {
  it.each([
    [1, -2.9, 'Hear the pitch', 'Founder'],
    [16, 5.65, 'Ask about the cold brew', 'Barista'],
  ] as const)('offers a local conversation at (%s, %s)', (x, z, prompt, speaker) => {
    const encounter = parkEncounter(parkPoint(x, z))!
    expect(encounter.prompt).toBe(prompt)
    const dialogue = parkDialogue(encounter)
    expect(dialogue).toHaveLength(2)
    expect(dialogue.every(line => line.speaker === speaker && line.text && line.duration > 0)).toBe(true)
  })

  it('leaves the center of the route and other neighborhoods clear of prompts', () => {
    expect(parkEncounter(parkPoint(6.5, 2))).toBeUndefined()
    expect(parkEncounter({ x: 0, z: 0 })).toBeUndefined()
  })

  it('keeps the First Check gig separate from both interactions', () => {
    for (const side of [-1, 1]) {
      expect(parkEncounter(parkPoint(7.76 + side * 4.99, 4.84))).toBeUndefined()
    }
  })
})
