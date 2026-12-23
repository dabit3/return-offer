export interface MissionRun {
  activeMs: number
  errors: number
}

export const errorPenaltyMs = 10_000
export const pointsPerCent = 10_000
const maxCents = 100_000
const maxPoints = maxCents * pointsPerCent

// A 30-second clean clear earns half the maximum. Scale before rounding:
// even 1 ms changes the integer score through 90 minutes of adjusted time.
function earned({ activeMs, errors }: MissionRun, maximum: number) {
  return Math.round(maximum * 30_000 / (30_000 + activeMs + errors * errorPenaltyMs))
}

export function missionPoints(run: MissionRun) {
  return Math.max(1, earned(run, maxPoints))
}

// Keep the original per-clear rounding for cash, including existing saves.
export function missionCents(run: MissionRun) {
  return earned(run, maxCents)
}

// Every side job and timed run that adds to a score.
export const sideJobCount = 15
// Match the ceiling for 25 missions and 14 side jobs. Every clear adds
// at least one point on top, so completing all 15 wins even at the floor.
export const allSideJobsPoints = (25 + sideJobCount - 1) * maxPoints

export interface SideScore {
  runs: Record<string, MissionRun>
  // Unfinished side jobs keep their time and errors between tries.
  attempts: Record<string, MissionRun>
}

export function totalScore(missions: readonly MissionRun[], side?: SideScore) {
  const jobs = Object.values(side?.runs ?? {})
  const total = campaignScore([...missions, ...jobs])
  return jobs.length < sideJobCount ? total : { ...total, score: total.score + allSideJobsPoints }
}

// What a cleaner, slightly faster version of these runs would have added under
// the same rules. The rest of the campaign counts because it sets the bonus rate.
export function betterRuns(runs: readonly MissionRun[], rest: readonly MissionRun[] = []) {
  const actual = campaignScore([...rest, ...runs])
  const clean = runs.every(run => !run.errors)
  const shortest = Math.min(...runs.map(run => run.activeMs))
  const target = shortest < 10_000 ? 0 : shortest < 30_000 ? 5000 : 10_000
  return [0, target].filter((savedMs, i) => i ? savedMs : !clean).map(savedMs => {
    const better = campaignScore([...rest, ...runs.map(run => ({ activeMs: run.activeMs - savedMs, errors: 0 }))])
    return { clean, savedMs, score: better.score - actual.score, bonus: better.bonus - actual.bonus }
  })
}

export function campaignScore(runs: readonly MissionRun[]) {
  let score = 0, cents = 0, activeMs = 0, errors = 0
  for (const run of runs) {
    score += missionPoints(run)
    cents += missionCents(run)
    activeMs += run.activeMs
    errors += run.errors
  }
  return { score, bonus: Math.round(cents * runs.length / 100), activeMs, errors }
}
