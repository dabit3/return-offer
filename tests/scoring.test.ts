import { expect, it } from 'vitest'
import { campaignScore, missionPoints } from '../src/scoring'

const clean = { activeMs: 30_000, errors: 0 }

it('rewards faster clears and charges ten seconds per error without a hard deadline', () => {
  const faster = { ...clean, activeMs: 29_900 }
  const missed = { ...clean, errors: 1 }
  expect(missionPoints(clean)).toBe(50_000)
  expect(missionPoints(faster)).toBeGreaterThan(missionPoints(clean))
  expect(missionPoints(clean)).toBeGreaterThan(missionPoints(missed))
  expect(missionPoints(missed)).toBe(missionPoints({ ...clean, activeMs: 40_000 }))
  expect(missionPoints({ ...missed, activeMs: 600_000 })).toBeGreaterThan(0)
})

it('makes an early advantage worth more later, keeping actual time separate from errors', () => {
  const missed = { ...clean, errors: 1 }
  expect(campaignScore([])).toEqual({ score: 0, activeMs: 0, errors: 0, bonus: 0 })
  expect(campaignScore([missed, clean])).toEqual({ score: 92_857, activeMs: 60_000, errors: 1, bonus: 1_857 })
  const rest = Array(24).fill(clean)
  const finish = campaignScore([clean, ...rest])
  expect(finish).toEqual({ score: 1_250_000, activeMs: 750_000, errors: 0, bonus: 312_500 })
  expect(finish.bonus - campaignScore([missed, ...rest]).bonus)
    .toBeGreaterThan(campaignScore([clean]).bonus - campaignScore([missed]).bonus)
})
