export interface MissionRun {
  activeMs: number
  errors: number
}

export const errorPenaltyMs = 10_000

// A 30-second clean clear earns half the maximum. No cutoff for slow clears.
export function missionPoints({ activeMs, errors }: MissionRun) {
  return Math.round(100_000 * 30_000 / (30_000 + activeMs + errors * errorPenaltyMs))
}

export function campaignScore(runs: readonly MissionRun[]) {
  let score = 0, activeMs = 0, errors = 0
  for (const run of runs) {
    score += missionPoints(run)
    activeMs += run.activeMs
    errors += run.errors
  }
  // Each scored mission makes every point earned so far worth one more cent.
  return { score, bonus: Math.round(score * runs.length / 100), activeMs, errors }
}
