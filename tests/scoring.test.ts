import { expect, it } from 'vitest'
import { betterRuns, campaignScore, missionPoints } from '../src/scoring'

const clean = { activeMs: 30_000, errors: 0 }

it('rewards faster clears and charges ten seconds per error without a hard deadline', () => {
  const faster = { ...clean, activeMs: 29_900 }
  const missed = { ...clean, errors: 1 }
  expect(missionPoints(clean)).toBe(500_000_000)
  expect(missionPoints(faster)).toBeGreaterThan(missionPoints(clean))
  expect(missionPoints(clean)).toBeGreaterThan(missionPoints(missed))
  expect(missionPoints(missed)).toBe(missionPoints({ ...clean, activeMs: 40_000 }))
  expect(missionPoints({ ...missed, activeMs: 600_000 })).toBeGreaterThan(0)
})

it('separates close finishes before adding up a campaign, without random tie breakers', () => {
  const run = (activeMs: number) => ({ activeMs, errors: 0 })
  expect(missionPoints(run(60_000))).toBe(333_333_333)
  expect(missionPoints(run(60_001))).toBe(333_329_630)
  const rest = Array(24).fill(clean)
  const scores = Array.from({ length: 2001 }, (_, i) => campaignScore([...rest, run(59_000 + i)]).score)
  expect(scores.every((score, i) => !i || score < scores[i - 1])).toBe(true)
  expect(campaignScore([...rest, run(60_000)]).score).toBe(scores[1000])
  expect(missionPoints(run(5_399_999))).toBeGreaterThan(missionPoints(run(5_400_000)))
  expect(missionPoints(run(Number.MAX_SAFE_INTEGER))).toBeGreaterThan(0)
})

it('keeps the original cash payout even when rounding each clear matters', () => {
  const runs = Array(25).fill({ activeMs: 60_000, errors: 0 })
  expect(campaignScore(runs)).toEqual({ score: 8_333_333_325, activeMs: 1_500_000, errors: 0, bonus: 208_331 })
})

it('makes an early advantage worth more later, keeping actual time separate from errors', () => {
  const missed = { ...clean, errors: 1 }
  expect(campaignScore([])).toEqual({ score: 0, activeMs: 0, errors: 0, bonus: 0 })
  expect(campaignScore([missed, clean])).toEqual({ score: 928_571_429, activeMs: 60_000, errors: 1, bonus: 1_857 })
  const rest = Array(24).fill(clean)
  const finish = campaignScore([clean, ...rest])
  expect(finish).toEqual({ score: 12_500_000_000, activeMs: 750_000, errors: 0, bonus: 312_500 })
  expect(finish.bonus - campaignScore([missed, ...rest]).bonus)
    .toBeGreaterThan(campaignScore([clean]).bonus - campaignScore([missed]).bonus)
})

it('prices a cleaner and faster run with the campaign rules', () => {
  const missed = { ...clean, errors: 1 }
  expect(betterRuns([missed])).toEqual([
    { clean: false, savedMs: 0, score: 71_428_571, bonus: 71 },
    { clean: false, savedMs: 10_000, score: 171_428_571, bonus: 171 },
  ])
  const rest = [clean, clean]
  const [cleaner] = betterRuns([missed], rest)
  expect(cleaner.bonus).toBe(campaignScore([...rest, clean]).bonus - campaignScore([...rest, missed]).bonus)
  expect(betterRuns([clean])).toEqual([{ clean: true, savedMs: 10_000, score: 100_000_000, bonus: 100 }])
  expect(betterRuns([{ activeMs: 20_000, errors: 0 }])[0].savedMs).toBe(5000)
  expect(betterRuns([{ activeMs: 5000, errors: 0 }])).toEqual([])
})
