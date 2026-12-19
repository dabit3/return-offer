import { describe, expect, it } from 'vitest'
import { coffeePickup } from '../src/coffee-run'
import { offset } from '../src/math'
import { parkPoint } from '../src/south-park'
import { satireApproach, satireDialogue, satireEncounter, satireSites } from '../src/tech-satire'

describe('waterfront tech satire', () => {
  const [content, stealth, cto] = satireSites

  it.each([
    [content, 'Interrupt the take', 'Thought Leader', /ferry/],
    [cto, 'Hear the equity-only pitch', 'Fractional CTO', /equity/],
  ] as const)('offers a repeatable conversation at $name', (site, prompt, speaker, topic) => {
    const player = satireApproach(site)
    const encounter = satireEncounter(player)!
    expect(encounter.prompt).toBe(prompt)
    const lines = satireDialogue(encounter)
    expect(lines).toHaveLength(2)
    expect(lines.every(line => line.speaker === speaker && line.duration > 0)).toBe(true)
    expect(lines[0].text).toMatch(topic)
    expect(satireEncounter(player)).toEqual(encounter)
    expect(satireEncounter(offset(site, site.yaw, 4))).toBeUndefined()
  })

  it('does not add a conversation to the plaza display, coffee route, or South Park', () => {
    for (const point of [satireApproach(stealth), coffeePickup, { x: 4936.3, z: -3951.3 }, parkPoint(1, -2.9)]) {
      expect(satireEncounter(point)).toBeUndefined()
    }
  })
})
