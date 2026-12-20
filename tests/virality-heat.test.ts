import { describe, expect, it } from 'vitest'
import {
  heatCalmDelay,
  heatDecayPerSecond,
  heatLevels,
  heatToastDuration,
  starsForHeat,
  ViralityHeat,
} from '../src/virality-heat'

describe('ViralityHeat', () => {
  it('defines the 5 escalating SF tech press virality levels with exact copy', () => {
    expect(heatLevels).toHaveLength(5)
    expect(heatLevels.map(level => [level.stars, level.label, level.headline])).toEqual([
      [1, 'Subtweeted', 'An anonymous founder posted a 14-tweet thread about your driving.'],
      [2, 'HN Front Page', 'Show HN: Reckless intern spotted near The Embarcadero (412 comments).'],
      [3, 'TechCrunch Leak', "Exclusive: Stealth founder's demo car nearly clips three robotaxis."],
      [4, 'All-In Segment', "Besties debate whether your Marina sprint is 'founder mode' or a felony."],
      [5, 'Main Character of SF', 'Every VC in Pacific Heights just subtweeted you. SEC has entered the chat.'],
    ])
  })

  it('auto-hides at 0 stars and escalates smoothly across all 5 star levels', () => {
    const heat = new ViralityHeat()
    expect(heat.display(false)).toBeUndefined()

    const escalated: number[] = []
    // Repeated cable car / F-Market bell blasts climb 1 -> 2 -> 3 -> 4 -> 5 stars.
    for (let i = 0; i < 6; i++) {
      const level = heat.trigger('rail-bell')
      if (level > 0) escalated.push(level)
      heat.update(0.3, false)
    }
    expect(escalated).toEqual([1, 2, 3, 4, 5])
    expect(heat.stars).toBe(5)

    const view = heat.display(false)
    expect(view).toBeDefined()
    expect(view!.stars).toBe(5)
    expect(view!.label).toBe('Main Character of SF')
    expect(view!.toast?.headline).toBe('Every VC in Pacific Heights just subtweeted you. SEC has entered the chat.')
    expect(view!.toast?.alpha).toBeGreaterThan(0)
  })

  it('respects per-trigger cooldowns and supports all free-roam chaotic triggers', () => {
    const heat = new ViralityHeat()
    expect(heat.trigger('robotaxi-near-miss')).toBe(1)
    // Immediate repeat within cooldown is ignored.
    expect(heat.trigger('robotaxi-near-miss')).toBe(0)
    expect(heat.stars).toBe(1)

    // Distinct trigger categories still escalate immediately.
    expect(heat.trigger('robotaxi-bump')).toBe(2)
    expect(heat.trigger('hill-jump')).toBe(3)
    expect(heat.trigger('scooter-smash')).toBe(4)
    expect(heat.trigger('side-hustle-gate')).toBe(5)
  })

  it('decays smoothly back to 0 stars after ~15-20s of calm play', () => {
    const heat = new ViralityHeat()
    for (let i = 0; i < 7; i++) {
      heat.trigger('rail-bell')
      heat.update(0.3, false)
    }
    expect(heat.stars).toBe(5)
    expect(heat.heat).toBe(100)

    // Still holds briefly during the calm grace period.
    heat.update(heatCalmDelay - 0.5, false)
    expect(heat.stars).toBe(5)
    expect(heat.display(false)?.cooling).toBe(false)

    // Step forward 1 second at a time and measure total calm time to reach 0 stars.
    let elapsed = heatCalmDelay - 0.5
    while (heat.stars > 0 && elapsed < 30) {
      heat.update(0.5, false)
      elapsed += 0.5
    }
    expect(heat.stars).toBe(0)
    expect(heat.display(false)).toBeUndefined()
    // 100 -> <15 at 6.25/s after 3.2s grace => ~16.8s (within 15-20s target window).
    expect(elapsed).toBeGreaterThanOrEqual(15)
    expect(elapsed).toBeLessThanOrEqual(20)
    expect(heatCalmDelay + 100 / heatDecayPerSecond).toBeLessThanOrEqual(20)
  })

  it('suppresses triggers, pauses decay, and hides HUD during story missions or dialogue', () => {
    const heat = new ViralityHeat()
    expect(heat.trigger('robotaxi-bump', true)).toBe(0)
    expect(heat.stars).toBe(0)

    expect(heat.trigger('robotaxi-bump', false)).toBe(1)
    expect(heat.trigger('hill-jump', false)).toBe(2)
    expect(heat.stars).toBe(2)
    const heatBefore = heat.heat

    // While suppressed (mission / dialogue / cutscene), HUD hides and heat does not decay or gain.
    expect(heat.display(true)).toBeUndefined()
    expect(heat.trigger('scooter-smash', true)).toBe(0)
    heat.update(25, true)
    expect(heat.heat).toBe(heatBefore)
    expect(heat.stars).toBe(2)

    // Resuming free roam restores visibility.
    expect(heat.display(false)?.stars).toBe(2)
  })

  it('fades out the breaking-news toast after its duration while keeping the star row visible', () => {
    const heat = new ViralityHeat()
    heat.trigger('robotaxi-bump')
    heat.trigger('hill-jump')
    heat.trigger('scooter-smash')
    expect(heat.stars).toBe(3)
    expect(heat.display(false)?.toast?.label).toBe('TechCrunch Leak')

    // Advance past toast duration but keep heat alive via a non-escalating trigger or partial time.
    heat.update(heatToastDuration + 0.1, false)
    const view = heat.display(false)
    expect(view).toBeDefined()
    expect(view!.stars).toBeGreaterThan(0)
    expect(view!.toast).toBeUndefined()

    heat.reset()
    expect(heat.stars).toBe(0)
    expect(heat.display(false)).toBeUndefined()
    expect(starsForHeat(0)).toBe(0)
  })
})
