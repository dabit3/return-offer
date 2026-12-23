import type { Point } from './math'
import { distance } from './math'
import type { Place } from './locations'
import { creditsPanel } from './credits'
import { dealReceipt, dealSplit, type DealOutcome, type DealTerms } from './deal'
import { companies, dollars, maxExtra, offers, seriesA, termSheet } from './fundraising'
import { fundingPanel } from './fundraiser'
import { Campaign, replayPrompt } from './campaign'
import type { Choices } from './campaign'
import { unsavedFinish } from './update-notice'
import { activeRun, confirmErase, currentVersion, eraseHistory, runPrefix, saveName, unsavedNotice } from './player-history'
import { allSideJobsPoints, betterRuns, campaignScore, errorPenaltyMs, missionCents, missionPoints, pointsPerCent, sideJobCount, totalScore, type MissionRun, type SideScore } from './scoring'
import { readSprint, sprintResult, type RenewalDeal, type Sprint } from './sprint'

export { companies, offers } from './fundraising'

export interface Job extends Place {
  type: 'story' | 'gig'
  payout: number
  promotion?: string
  // Changes how the HUD introduces Miles without replacing the mission's result.
  title?: string
  alternative?: string
  result: string
  brief: string
}

type Position = Point & { yaw: number, y?: number }
type Completion = { job: Job, result: Partial<Progress> }

export interface Venture {
  sprint?: Sprint
  company?: string
  round?: number
  raised?: number
  receipt?: string
  terms?: DealTerms
  renewal?: RenewalDeal
}

export interface Progress extends Venture {
  campaign?: string
  best?: number
  runs?: Record<string, MissionRun>
  attempt?: MissionRun & { id: string }
  side?: SideScore
  angel?: 500 | 2000
  completed: string[]
  discovered: string[]
  failed?: string[]
  position?: Position
  assignment?: string
  outfit?: 'chicago' | 'saltlake'
  alternative?: string
  outcome?: DealOutcome
}

const intern = 'Engineering intern'
const acts = [
  { last: 9, label: 'Act I' },
  { last: 13, label: 'Act II' },
  { last: 17, label: 'Act III' },
  { last: 21, label: 'Act IV' },
  { last: 25, label: 'Act V' },
]

function strings(value: unknown) {
  return Array.isArray(value) ? Array.from(new Set(value.filter(v => typeof v === 'string'))) : []
}

function validRun(run: MissionRun | undefined) {
  return run && Number.isFinite(run.activeMs) && run.activeMs >= 0 && run.activeMs <= Number.MAX_SAFE_INTEGER &&
    Number.isSafeInteger(run.errors) && run.errors >= 0
}

function activeTime(activeMs: number) {
  const minutes = Math.floor(activeMs / 60_000)
  return (minutes ? minutes + 'm ' : '') + (activeMs % 60_000 / 1000).toFixed(3) + 's'
}

function runStats({ activeMs, errors }: MissionRun) {
  return activeTime(activeMs) + ' active   ·   ' + errors + (errors === 1 ? ' error' : ' errors')
}

function points(score: number) {
  return score.toLocaleString('en-US') + ' pts'
}

export interface BetterRun {
  label: string
  gain: string
}

export interface Scorecard {
  heading: string
  detail: string
  better: BetterRun[]
  outlook?: string
}

function readSide(data: Partial<SideScore> | undefined): SideScore | undefined {
  const read = (runs: Record<string, MissionRun> | undefined, finished: boolean) =>
    Object.fromEntries(Object.entries(runs ?? {}).filter(([, run]) => validRun(run) && (!finished || run.activeMs))
      .map(([id, { activeMs, errors }]) => [id, { activeMs, errors }]))
  const side = { runs: read(data?.runs, true), attempts: read(data?.attempts, false) }
  return Object.keys(side.runs).length || Object.keys(side.attempts).length ? side : undefined
}

// Another tab may have finished different side jobs. Keep the first score for each.
function mergeSide(ours?: SideScore, theirs?: SideScore): SideScore | undefined {
  if (!ours || !theirs) return ours ?? theirs
  const runs = { ...ours.runs, ...theirs.runs }
  const attempts = { ...theirs.attempts }
  for (const [id, attempt] of Object.entries(ours.attempts)) {
    if (!attempts[id] || attempts[id].activeMs <= attempt.activeMs) attempts[id] = attempt
  }
  for (const id of Object.keys(runs)) delete attempts[id]
  return { runs, attempts }
}

export function readProgress(raw: string | null): Progress {
  try {
    const data = JSON.parse(raw || '{}')
    const result: Progress = {
      completed: strings(data.completed),
      discovered: strings(data.discovered),
    }
    const failed = strings(data.failed)
    if (typeof data.campaign === 'string' && /^[a-f0-9]{32}$/.test(data.campaign)) result.campaign = data.campaign
    if (failed.length) result.failed = failed
    const side = readSide(data.side)
    if (side) result.side = side
    const attempt = data.attempt
    if (typeof attempt?.id === 'string' && !result.completed.includes(attempt.id) && validRun(attempt)) {
      result.attempt = { id: attempt.id, activeMs: attempt.activeMs, errors: attempt.errors }
    }
    for (const id of result.completed) {
      const run = data.runs?.[id]
      if (!validRun(run) || !Number.isInteger(run.activeMs) || !run.activeMs) continue
      result.runs ??= {}
      result.runs[id] = { activeMs: run.activeMs, errors: run.errors }
    }
    if (typeof data.assignment === 'string') result.assignment = data.assignment
    if (result.completed.includes('notafeature')) {
      const sprint = readSprint(data.sprint)
      if (sprint) result.sprint = sprint
    }
    if (result.completed.includes('routine') && (data.outfit === 'chicago' || data.outfit === 'saltlake')) {
      result.outfit = data.outfit
    }
    if (result.completed.includes('exit') && (data.angel === 500 || data.angel === 2000)) {
      result.angel = data.angel
    }
    if (typeof data.alternative === 'string') result.alternative = data.alternative
    const renewal = data.renewal
    if (result.completed.includes('renewal') && (renewal?.days === 30 || renewal?.days === 90) &&
      (renewal.first === 'dispatch' || renewal.first === 'shift')) {
      result.renewal = { days: renewal.days, first: renewal.first }
    }
    if (result.completed.includes('termsheetwar') && (data.outcome === 'independent' || data.outcome === 'acquired')) {
      result.outcome = data.outcome
      if (data.terms === 'founder' || data.terms === 'team') result.terms = data.terms
    }
    if (result.completed.includes('found')) {
      result.company = companies.includes(data.company) ? data.company : companies[0]
      if (result.completed.includes('pitch')) {
        const round = Number.isInteger(data.round) && offers[data.round] ? data.round : 0
        result.round = round
        const base = offers[round].cash
        result.raised = Number.isSafeInteger(data.raised) && data.raised >= base &&
          data.raised <= termSheet(round, maxExtra).cash ? data.raised : base
        result.best = Number.isSafeInteger(data.best) && data.best > result.raised! &&
          data.best <= termSheet(1, maxExtra).cash ? data.best : result.raised
        if (typeof data.receipt === 'string' && /^[a-f0-9]{32}$/.test(data.receipt)) result.receipt = data.receipt
      }
    }
    const p = data.position
    if (p && [p.x, p.z, p.yaw].every(Number.isFinite) && Math.abs(p.x) < 8000 && p.z > -8050 && p.z < 5720) {
      result.position = { x: p.x, z: p.z, yaw: p.yaw }
      if (Number.isFinite(p.y)) result.position.y = p.y
    }
    return result
  } catch {
    return { completed: [], discovered: [] }
  }
}

function savedRun(slot: string | null) {
  if (!slot || !/^\d+$/.test(slot)) return
  const raw = localStorage.getItem(runPrefix + slot)
  if (!raw) return
  const state = readProgress(raw)
  if (!state.campaign) {
    // A new game also works without the verification server. Don't offer
    // malformed saves as empty games just because readProgress fell back.
    try {
      const data = JSON.parse(raw)
      if (data.campaign !== undefined || !Array.isArray(data.completed) || !Array.isArray(data.discovered)) return
    } catch { return }
  }
  return { state, raw }
}

function runSlots() {
  const slots: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key?.startsWith(runPrefix)) slots.push(key.slice(runPrefix.length))
  }
  return slots.sort().flatMap(slot => {
    const run = savedRun(slot)
    return run ? [{ slot, run: run.state }] : []
  })
}

// A receipt belongs to one set of terms. Never combine fields from conflicting replays.
const resultGroups = [
  ['round', 'raised', 'best', 'receipt'], ['outcome', 'terms'],
  ['company'], ['alternative'], ['outfit'], ['angel'], ['renewal'], ['sprint'],
] as const

function same(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

function resultChanges(base: Progress, source: Progress, newer?: Progress) {
  const changes: Partial<Progress> = {}
  for (const group of resultGroups) {
    const changed = (state: Progress) => group.some(key => !same(base[key], state[key]))
    if (!changed(source) || (newer && changed(newer))) continue
    for (const key of group) Object.assign(changes, { [key]: source[key] })
  }
  return changes
}

export class Career {
  readonly campaign = new Campaign()
  // Bind writes once. pagehide can still checkpoint this game after a switch.
  private readonly saveKey?: string
  private readonly version: string | null = null
  // The choices the current mission started from. A lost connection clears the campaign's copy.
  private verified?: Choices
  private lastSave: string | null = null
  private stale = false
  private detached?: Progress['attempt']
  readonly jobs: Job[]
  private readonly story: Job[]
  readonly places: Place[]
  readonly state: Progress
  stored = true

  constructor(jobs: Job[], places: Place[]) {
    this.jobs = jobs
    this.story = jobs.filter(job => job.type === 'story')
    this.places = places
    try {
      this.version = currentVersion()
      const slot = localStorage.getItem(activeRun)
      const run = savedRun(slot)
      this.lastSave = run?.raw ?? localStorage.getItem(saveName)
      this.state = run?.state ?? readProgress(this.lastSave)
      this.saveKey = run ? runPrefix + slot : saveName
    } catch {
      this.stored = false
      this.state = readProgress(null)
    }
  }

  get isScoreRun() { return this.saveKey?.startsWith(runPrefix) ?? false }

  get erased() {
    try { return !!this.saveKey && currentVersion() !== this.version }
    catch { return false }
  }

  get rank() {
    const { outcome } = this.state
    if (outcome) return outcome === 'acquired' ? 'Exited founder' : 'Series B founder'
    const current = this.jobs.findLast(job => (job.title ?? job.promotion) && this.done(job))
    return current ? current.title ?? this.role(current) : intern
  }

  role(job: Job) {
    return (this.state.alternative === job.id ? job.alternative : job.promotion) ?? intern
  }

  get earnings() {
    const { outcome, terms } = this.state
    const founder = outcome && terms ? dealSplit(outcome, terms).founder : 0
    return this.jobs.reduce((total, job) => this.done(job) ? total + job.payout : total, founder + this.performance.bonus)
  }

  private get scored() {
    return this.story.flatMap(job => this.state.runs?.[job.id] ?? [])
  }

  get performance() {
    return totalScore(this.scored, this.state.side)
  }

  get summary() {
    const clears = this.story.flatMap(job => {
      const run = this.state.runs?.[job.id]
      return run ? [{ name: job.name, time: activeTime(run.activeMs), ...run }] : []
    })
    const { outcome, terms, alternative } = this.state
    const best = (better: (a: MissionRun, b: MissionRun) => boolean) =>
      clears.length ? clears.reduce((a, b) => better(b, a) ? b : a) : undefined
    const toughest = best((a, b) => a.errors > b.errors)
    return {
      ...this.performance, outcome, terms, rank: this.rank, earned: this.earnings,
      time: activeTime(this.performance.activeMs), scored: clears.length, missions: this.story.length, sideGoal: this.sideGoal,
      savedBlake: alternative === 'alignment', clean: clears.filter(run => !run.errors).length,
      fastest: best((a, b) => a.activeMs < b.activeMs), toughest: toughest?.errors ? toughest : undefined,
    }
  }

  matchesScore(completed: number, verified: ReturnType<typeof campaignScore>, state = this.state) {
    const story = this.story.filter(job => state.completed.includes(job.id))
    if (story.length !== completed || Object.keys(state.runs ?? {}).length !== completed) return false
    const runs = story.flatMap(job => state.runs?.[job.id] ?? [])
    const score = campaignScore(runs)
    return runs.length === completed && score.activeMs === verified.activeMs &&
      score.errors === verified.errors && score.score === verified.score
  }

  matchesSide(side: SideScore | undefined) {
    const total = (score?: SideScore) => campaignScore(Object.values(score?.runs ?? {}))
    return same(total(side), total(this.state.side))
  }

  // A side job only the browser has seen can't count in a verified run. Playing it again adds it.
  adoptSide(side?: SideScore) {
    const verified = readSide(side)
    if (verified) this.state.side = verified
    else delete this.state.side
  }

  sideRun(job: Job) { return this.state.side?.runs[job.id] }

  // localStorage has no compare-and-swap. A checkpoint already in flight can land after a clear.
  restoreClears(completed: number, verified: ReturnType<typeof campaignScore>, sequence: number) {
    if (!this.isScoreRun) return false
    const { state } = this
    const missing = this.story.slice(0, completed).filter(job => !this.done(job)).map(job => job.id)
    if (!missing.length) return false
    const saved = JSON.parse(localStorage.getItem(this.saveKey + '.clear') ?? 'null')
    if (saved?.campaign !== state.campaign || !saved.clears) return false
    const runs = { ...state.runs }
    const result: Partial<Progress> = {}
    for (const id of missing) {
      const clear = saved.clears[id]
      if (!Number.isSafeInteger(clear?.sequence) || clear.sequence > sequence) return false
      runs[id] = clear.run
      Object.assign(result, clear.result)
    }
    const candidate = readProgress(JSON.stringify({ ...state, ...result, completed: [...state.completed, ...missing], runs }))
    if (!this.matchesScore(completed, verified, candidate)) return false
    Object.assign(state, resultChanges(state, candidate), {
      completed: candidate.completed, runs: candidate.runs, attempt: candidate.attempt,
    })
    if (state.assignment && missing.includes(state.assignment)) state.assignment = undefined
    this.save()
    return true
  }

  // An outdated or offline tab can finish several missions the server never
  // verified. Keep them, and replay from the first one the server is missing.
  catchUp(completed: number, verified: ReturnType<typeof campaignScore>, attempt?: Progress['attempt']) {
    const cleared = this.story.filter(job => this.done(job)).length
    if (cleared <= completed || this.story.some((job, i) => this.done(job) !== (i < cleared))) return false
    const runs = this.story.slice(0, completed).flatMap(job => this.state.runs?.[job.id] ?? [])
    const prior = campaignScore(runs)
    const { id } = this.story[completed]
    if (runs.length !== completed || prior.score !== verified.score || prior.activeMs !== verified.activeMs ||
        prior.errors !== verified.errors || (attempt && attempt.id !== id)) return false
    this.state.attempt = attempt ?? { id, activeMs: 0, errors: 0 }
    this.state.assignment = id
    return true
  }

  // Skipping an intro is only allowed after a failure the server saw.
  matchFailures(completed: number, failed: string[]) {
    const pending = new Set([...this.story.slice(completed), ...this.jobs.filter(job => job.type === 'gig')].map(job => job.id))
    const known = [...(this.state.failed ?? []).filter(id => !pending.has(id)), ...failed.filter(id => pending.has(id))]
    this.state.failed = known.length ? known : undefined
  }

  get unverified() {
    const { next } = this
    if (!this.campaign.online || !next || !this.done(next)) return 0
    return this.story.slice(this.story.indexOf(next)).filter(job => this.done(job)).length
  }

  // A recorded mission must start from what the verifier has seen, not from an
  // unrecorded replay or a clear it is missing.
  missionState(): Progress {
    this.verified = this.campaign.recording ? this.campaign.choices : undefined
    return this.verified ? { ...this.state, ...this.verified } : this.state
  }

  canRetryClear(id: string, completed: number, verified: ReturnType<typeof campaignScore>) {
    // pagehide may have checkpointed one clear while its replay was in flight.
    // Keep local awards and receipts until the retry actually settles.
    const scored = this.scored
    if (this.story[completed]?.id !== id || scored.length !== completed + 1 || !this.state.runs?.[id] ||
        this.story.some((job, index) => this.done(job) !== (index <= completed))) return false
    const prior = campaignScore(scored.slice(0, -1))
    return prior.score === verified.score && prior.activeMs === verified.activeMs && prior.errors === verified.errors
  }

  private better(job: Job, run: MissionRun, first: boolean) {
    const final = first && job === this.story.at(-1)
    const side = Object.entries(this.state.side?.runs ?? {}).flatMap(([id, other]) => id === job.id ? [] : other)
    const rest = first && !final ? this.story.flatMap(other => other === job ? [] : this.state.runs?.[other.id] ?? []).concat(side) : final ? side : []
    const options = betterRuns(final ? this.scored : [run], rest)
    const better = options.map(({ clean, savedMs, score, bonus }) => ({
      label: [clean ? '' : 'No errors', savedMs ? savedMs / 1000 + 's faster' + (final ? ' each' : '') : ''].filter(Boolean).join(', '),
      gain: '+' + points(score) + (first ? '   /   +' + dollars(bonus) : ''),
    }))
    const best = options.at(-1)
    const ahead = this.story.filter(other => !this.done(other)).length
    let outlook
    if (first && best && ahead) {
      const gain = missionCents({ activeMs: run.activeMs - best.savedMs, errors: 0 }) - missionCents(run)
      outlook = 'Worth +' + dollars(Math.round(gain * (rest.length + 1 + ahead) / 100)) + ' by mission ' + this.story.length
    }
    return { better, outlook }
  }

  scorecard(job: Job, attempt: MissionRun, first: boolean, previousBonus: number): Scorecard | undefined {
    if (job.type !== 'story') return this.sideCard(job, attempt, first)
    const run = { activeMs: Math.round(attempt.activeMs), errors: attempt.errors }
    const detail = points(missionPoints(run)) + '   ·   ' + runStats(run)
    const comparison = this.better(job, run, first)
    if (!first) return { heading: 'Practice   /   ' + detail, detail: 'Replay · Campaign score unchanged', ...comparison }
    const total = this.performance
    return {
      heading: '+' + points(missionPoints(run)) + '   /   +' + dollars(total.bonus - previousBonus) + ' bonus',
      detail: runStats(run) + '   ·   ' + points(total.score) + ' total',
      ...comparison,
    }
  }

  get sideJobsLeft() { return sideJobCount - Object.keys(this.state.side?.runs ?? {}).length }

  get sideGoal() {
    const left = this.sideJobsLeft
    return left ? 'Finish ' + (left === 1 ? 'the last side job' : left + ' more side jobs') + ' for +' + points(allSideJobsPoints)
      : 'All ' + sideJobCount + ' side jobs done   ·   +' + points(allSideJobsPoints) + ' included'
  }

  private sideCard(job: Job, attempt: MissionRun, scored: boolean): Scorecard {
    const run = scored && this.sideRun(job) || { activeMs: Math.round(attempt.activeMs), errors: attempt.errors }
    const earned = points(missionPoints(run))
    if (!scored) return { heading: 'Practice   /   ' + earned, detail: runStats(run) + '   ·   Score unchanged', better: [] }
    const outlook = this.sideJobsLeft ? this.sideGoal : '+' + points(allSideJobsPoints) + ' for finishing all ' + sideJobCount + ' side jobs'
    return { heading: '+' + earned, detail: runStats(run) + '   ·   ' + points(this.performance.score) + ' total', better: [], outlook }
  }

  // Only the next story mission owns the saved attempt. A side job keeps its own. Practice is detached.
  startAttempt(job: Job): MissionRun {
    if (job.type === 'gig' && !this.sideRun(job)) {
      this.state.side ??= { runs: {}, attempts: {} }
      return this.state.side.attempts[job.id] ??= { activeMs: 0, errors: 0 }
    }
    if (job !== this.next) {
      const run = { id: job.id, activeMs: 0, errors: 0 }
      this.detached = run
      return run
    }
    if (this.state.attempt?.id !== job.id) this.state.attempt = { id: job.id, activeMs: 0, errors: 0 }
    return this.state.attempt
  }

  adoptAttempt(attempt: NonNullable<Progress['attempt']>) {
    if (this.isGig(attempt.id)) {
      this.state.side ??= { runs: {}, attempts: {} }
      this.state.side.attempts[attempt.id] = { activeMs: attempt.activeMs, errors: attempt.errors }
    } else if (attempt.id !== this.state.attempt?.id) return false
    else this.state.attempt = { ...attempt }
    this.save(true)
    return true
  }

  interrupt(job: Job, abandoned = true) {
    const attempt = job.type === 'gig' ? this.state.side?.attempts[job.id] :
      this.state.attempt?.id === job.id ? this.state.attempt : undefined
    if (attempt?.activeMs) {
      if (abandoned) attempt.errors++
      this.save(true)
    }
  }

  done(job: Job) {
    return this.state.completed.includes(job.id)
  }

  get next() {
    // A lost response must not change which attempt is about to settle.
    return this.story.find(job => job.id === this.state.attempt?.id || !this.done(job))
  }

  mission(place?: Place) {
    if (place?.type !== 'story') return
    const number = this.story.findIndex(job => job.id === place.id) + 1
    if (!number) return
    const act = acts.find(act => number <= act.last)
    return {
      number, total: this.story.length, act: act?.label,
      endsAct: act?.last === number,
    }
  }

  get available() {
    const next = this.next
    const unfinished = this.story.find(job => !this.done(job))
    // A story mission inserted before an existing save's last job must be
    // playable before that job can be resumed or replayed. Keep earned rewards.
    const through = unfinished ? Math.max(this.jobs.indexOf(unfinished), next ? this.jobs.indexOf(next) : 0) : this.jobs.length
    return this.jobs.filter((job, i) => job.type === 'gig' || i <= through)
      .sort((a, b) => Number(a !== next) - Number(b !== next) || Number(this.done(a)) - Number(this.done(b)))
  }

  private setPosition(p: Point & { y?: number }, yaw: number) {
    this.state.position = { x: p.x, z: p.z, yaw }
    if (Number.isFinite(p.y)) this.state.position.y = p.y
  }

  checkpoint(p: Point & { y?: number }, yaw: number) {
    this.setPosition(p, yaw)
    this.save()
  }

  recordFailure(job: Job) {
    if (job.type === 'gig' && this.sideRun(job)) return
    this.state.failed ??= []
    if (!this.state.failed.includes(job.id)) this.state.failed.push(job.id)
    this.save(true)
  }

  private isGig(id: string) {
    return this.jobs.some(job => job.id === id && job.type === 'gig')
  }

  private sameStory(a: Progress, b: Progress) {
    const clears = (state: Progress) => state.completed.filter(id => !this.isGig(id))
    return same(clears(a), clears(b)) && same(a.runs, b.runs)
  }

  // A stale tab can still earn a gig or replay a result, but not write its story or position.
  private independentChanges(base: Progress, current: Progress, completion?: Completion) {
    const replay = completion && base.completed.includes(completion.job.id) && current.completed.includes(completion.job.id)
    const changes = completion && (completion.job.type === 'gig' || replay)
      ? resultChanges(base, { ...base, ...completion.result }, current) : {}
    const additions = (key: 'completed' | 'discovered' | 'failed') =>
      (this.state[key] ?? []).filter(id => !base[key]?.includes(id) && !current[key]?.includes(id))
    const gigs = additions('completed').filter(id => this.isGig(id))
    const failed = additions('failed')
    const discovered = additions('discovered')
    const finished = base.assignment && base.assignment === completion?.job.id && base.assignment === current.assignment &&
      same(base.position, current.position) && (gigs.includes(base.assignment) || replay)
    const side = !same(base.side, this.state.side)
    if (!side && !finished && !gigs.length && !failed.length && !discovered.length && !Object.keys(changes).length) return
    return (target: Progress) => ({
      ...changes,
      ...(side && { side: mergeSide(this.state.side, target.side) }),
      ...(gigs.length && { completed: [...target.completed, ...gigs] }),
      ...(failed.length && { failed: [...(target.failed ?? []), ...failed] }),
      ...(discovered.length && { discovered: [...target.discovered, ...discovered] }),
      ...(finished && { assignment: undefined }),
    })
  }

  private mergeCheckpoint(base: Progress, current: Progress, keepCheckpoint: boolean, completion?: Completion) {
    if (!this.sameStory(base, current)) return
    const clear = !keepCheckpoint && this.campaign.online && this.story.find(job =>
      this.state.runs?.[job.id] && !base.completed.includes(job.id))
    // A second tab can checkpoint the server's restart counters just before this mission settles.
    if (!same(base.attempt, current.attempt) &&
        (!clear || current.attempt?.id !== clear.id || !this.campaign.confirms(this))) return
    const finished = base.assignment && !current.assignment && current.completed.includes(base.assignment)
    if (!clear && ((!finished && base.assignment !== current.assignment) || !same(base.position, current.position))) return
    Object.assign(this.state, resultChanges(base, current))
    // Another tab's replayed deal must not replace the one this ending was played with.
    if (completion?.job.id === 'returnoffer') Object.assign(this.state, completion.result)
    if (current.failed) this.state.failed = [...new Set([...current.failed, ...(this.state.failed ?? [])])]
    const side = mergeSide(this.state.side, current.side)
    if (side) this.state.side = side
    this.state.discovered = [...new Set([...current.discovered, ...this.state.discovered])]
    if (keepCheckpoint) return current
    // Save the verified clear without moving a different mission's resume point.
    if (clear && current.assignment && current.assignment !== clear.id) {
      return { ...this.state, assignment: current.assignment, position: current.position }
    }
    return this.state
  }

  private save(keepCheckpoint = false, completion?: Completion) {
    if (!this.saveKey || this.erased) return
    try {
      const raw = localStorage.getItem(this.saveKey)
      const current = raw ? readProgress(raw) : undefined
      let progress = keepCheckpoint && current ? current : this.state
      if (raw !== this.lastSave) {
        const base = readProgress(this.lastSave)
        const compatible = current && base.campaign === current.campaign
        const merged = compatible && this.mergeCheckpoint(base, current, keepCheckpoint, completion)
        if (!merged) {
          this.stale = true
          this.stored = false
          if (compatible && raw && current.campaign === this.state.campaign) {
            const apply = this.independentChanges(base, current, completion)
            if (apply) {
              localStorage.setItem(this.saveKey, JSON.stringify({ ...JSON.parse(raw), ...apply(current) }))
              // Acknowledge only our edits. The newer story or checkpoint still belongs to the other tab.
              this.lastSave = JSON.stringify({ ...base, ...apply(base) })
            }
          }
          return
        }
        progress = merged
      }
      if (keepCheckpoint) {
        if (!progress.campaign && this.state.campaign) progress.campaign = this.state.campaign
        const { failed, attempt, side } = this.state
        if (side) progress.side = side
        if (failed) progress.failed = Array.from(new Set([...(progress.failed ?? []), ...failed]))
        if (attempt && !progress.completed.includes(attempt.id) &&
          (!progress.attempt || (progress.attempt.id === attempt.id && progress.attempt.activeMs <= attempt.activeMs))) {
          progress.attempt = attempt
        }
      } else if (current) {
        const gigs = current.completed.filter(id => !progress.completed.includes(id) && this.isGig(id))
        if (gigs.length) progress = { ...progress, completed: [...progress.completed, ...gigs] }
      }
      const saved = JSON.stringify(progress)
      localStorage.setItem(this.saveKey, saved)
      this.lastSave = saved
      this.stale = false
      this.stored = true
    } catch {
      this.stored = false
    }
  }

  complete(job: Job, p: Point, yaw: number, alternate = false, venture: Venture = {}) {
    const recorded = this.done(job)
    const side = job.type === 'gig' && !this.sideRun(job) ? this.state.side : undefined
    const first = !recorded || job === this.next
    if (side?.attempts[job.id]) {
      const { activeMs, errors } = side.attempts[job.id]
      side.runs[job.id] = { activeMs: Math.round(activeMs), errors }
      delete side.attempts[job.id]
      if (this.campaign.verifying(job) && this.campaign.side) this.adoptSide(this.campaign.side)
      this.state.failed = this.state.failed?.filter(id => id !== job.id)
    }
    if (!recorded) this.state.completed.push(job.id)
    const { attempt } = this.state
    const scored = first && job.type === 'story' && attempt?.id === job.id
    if (scored) {
      this.state.runs ??= {}
      this.state.runs[job.id] = { activeMs: Math.round(attempt.activeMs), errors: attempt.errors }
      const following = this.story[this.story.indexOf(job) + 1]
      this.state.attempt = this.campaign.online && following && this.done(following)
        ? { id: following.id, activeMs: 0, errors: 0 } : undefined
    } else if (!recorded && job.type === 'story' && this.detached?.id === job.id) {
      // Finished ahead of the replays. Score it here until its own replay is verified.
      const { activeMs, errors } = this.detached
      this.state.runs ??= {}
      this.state.runs[job.id] = { activeMs: Math.round(activeMs), errors }
    }
    const result: Partial<Progress> = {}
    if (job.alternative) result.alternative = alternate ? job.id : undefined
    if (job.id === 'routine') result.outfit = alternate ? 'saltlake' : 'chicago'
    if (job.id === 'exit') result.angel = alternate ? 2000 : 500
    if (job.id === 'renewal' && venture.renewal) result.renewal = venture.renewal
    if (job.id === 'termsheetwar') {
      result.outcome = alternate ? 'acquired' : 'independent'
      result.terms = venture.terms
    }
    // The ending just played used the verified deal, or none if the server has none, so the credits must too.
    if (job.id === 'returnoffer' && scored && this.verified) {
      const { outcome, terms } = this.verified
      Object.assign(result, { outcome, terms })
    }
    if (job.id === 'notafeature' && venture.sprint) result.sprint = venture.sprint
    if (venture.company) result.company = venture.company
    if (venture.round !== undefined) {
      result.round = venture.round
      result.raised = venture.raised ?? offers[venture.round].cash
      result.receipt = venture.receipt
      result.best = Math.max(this.state.best ?? 0, result.raised)
    }
    Object.assign(this.state, result)
    this.state.assignment = undefined
    this.setPosition(p, yaw)
    this.save(false, { job, result })
    const sequence = this.campaign.submittedSequence
    if (scored && this.isScoreRun && sequence && !this.erased) {
      // pagehide can run before the last reply. Only the server can authorize recovery on reload.
      const { campaign, runs } = this.state
      const key = this.saveKey + '.clear'
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
        const clears = saved?.campaign === campaign ? saved.clears ?? {} : {}
        const previous = clears[job.id]
        if (!previous || previous.sequence < sequence ||
            (previous.sequence === sequence && this.campaign.confirms(this))) {
          clears[job.id] = { sequence, run: runs?.[job.id], result }
          localStorage.setItem(key, JSON.stringify({ campaign, clears }))
        }
      } catch { /* The main save can still succeed without the recovery copy. */ }
    }
    return first
  }

  discover(p: Point, yaw: number) {
    const place = this.places.find(place => !this.state.discovered.includes(place.id) && distance(place, p) < 36)
    if (place) {
      this.state.discovered.push(place.id)
      this.checkpoint(p, yaw)
      return place
    }
  }

  private newRun(campaign?: string) {
    if (this.erased) throw new Error('History changed')
    const slot = String(Date.now())
    const key = runPrefix + slot
    if (localStorage.getItem(key) !== null) throw new Error('Save slot in use')
    localStorage.setItem(key, JSON.stringify({ campaign, completed: [], discovered: [] }))
    try {
      localStorage.setItem(activeRun, slot)
    } catch (error) {
      localStorage.removeItem(key)
      throw error
    }
    location.reload()
  }

  private restartPanel(inMission: boolean) {
    const panel = document.createElement('fieldset')
    panel.className = 'restart-game score-runs'
    panel.ariaLabel = 'Restart game'
    const notice = document.createElement('p')
    notice.id = 'restart-notice'
    notice.ariaLive = 'polite'
    notice.textContent = 'Restart at Mission 1 in a new save. Keep all previous saves.' +
      (inMission ? ' This interrupts the current mission.' : '')
    const restart = document.createElement('button')
    restart.className = 'new-save'
    restart.setAttribute('aria-describedby', notice.id)
    restart.textContent = 'Restart game'
    restart.onclick = () => {
      if (!this.stored) {
        notice.textContent = this.stale ? 'Reload to use the latest save.' : 'Check device storage before restarting.'
        return
      }
      try { this.newRun() } catch {
        notice.textContent = 'Couldn’t start a new save. Check device storage and try again.'
      }
    }
    const erase = document.createElement('button')
    erase.className = 'erase'
    erase.textContent = 'Erase history…'
    erase.onclick = () => {
      if (!this.saveKey || this.erased) {
        notice.textContent = 'Reload and check device storage before erasing.'
        return
      }
      confirmErase(panel, () => eraseHistory(this.version))
    }
    panel.append(notice, restart, erase)
    return panel
  }

  private runPanel(inMission: boolean, restart: HTMLFieldSetElement) {
    let slots: ReturnType<typeof runSlots> = []
    let available = this.stored
    if (!this.isScoreRun && available) {
      try { slots = runSlots() } catch { available = false }
    }
    if (!this.isScoreRun && !slots.length && !this.story.some(job => this.done(job))) return
    const panel = document.createElement('fieldset')
    panel.className = 'score-runs'
    panel.ariaLabel = 'Score runs'
    const notice = document.createElement('p')
    notice.ariaLive = 'polite'
    panel.append(notice)
    const unavailable = this.stale ? 'Reload to use the latest save.' : 'Couldn’t switch saves. Check device storage and try again.'
    if (!this.isScoreRun && (!available || inMission)) {
      notice.textContent = available ? 'Finish this mission or enter free roam to switch saves.' : unavailable
      return panel
    }

    const select = (slot?: string) => {
      try {
        if (this.erased) return
        if (slot) {
          if (!savedRun(slot)) {
            notice.textContent = 'This run is no longer saved on this device.'
            return
          }
          localStorage.setItem(activeRun, slot)
        } else localStorage.removeItem(activeRun)
        location.reload()
      } catch { notice.textContent = unavailable }
    }

    const button = document.createElement('button')
    button.className = 'primary'
    panel.append(button)
    if (this.isScoreRun) {
      notice.textContent = this.campaign.online
        ? 'Verification active.' + (this.unverified ? ' ' + replayPrompt(this.unverified) : '') : this.state.campaign ?
        this.campaign.notice ? this.campaign.message : 'Verification unavailable. Reload to retry or continue for a local score.' : 'Scoring locally.'
      if (!this.stored) notice.textContent = unsavedFinish
      if (inMission) notice.textContent += ' Switching restarts this mission.'
      button.textContent = 'Return to original career'
      button.onclick = () => select()
      return panel
    }

    const verified = this.campaign.online && !this.unverified
    const unfinished = this.next || this.sideJobsLeft
    const hint = !verified ? 'Start a separate run with online verification for a shareable score.'
      : 'This career is already verified.' + (unfinished ? ' Keep playing it to raise your score.' : '') +
        ' A separate run starts at Mission 1.'
    notice.textContent = hint
    button.className = verified ? '' : 'primary'
    button.textContent = verified ? 'Start separate run' : 'Start verified run'
    button.onclick = async () => {
      panel.disabled = restart.disabled = true
      notice.textContent = 'Connecting to verification…'
      const campaign = await Campaign.startRun()
      panel.disabled = restart.disabled = false
      if (!panel.isConnected || panel.closest('[hidden]')) {
        notice.textContent = hint
        return
      }
      if (!campaign) {
        notice.textContent = 'Verification unavailable. Try again online. Your career hasn’t changed.'
        return
      }
      try { this.newRun(campaign) } catch { notice.textContent = unavailable }
    }

    for (const [index, { slot, run }] of slots.entries()) {
      const resume = document.createElement('button')
      const count = this.story.filter(job => run.completed.includes(job.id)).length
      resume.textContent = 'Resume run ' + (index + 1) + ' · ' + count + '/' + this.story.length + ' cleared'
      resume.onclick = () => select(slot)
      panel.append(resume)
    }
    return panel
  }

  profile(locate: (place: Place) => void, { inMission = false, cash = 0 } = {}) {
    const { outcome, terms, sprint } = this.state
    const signedDeal = outcome && (terms ? dealReceipt(outcome, terms)
      : outcome === 'acquired' ? 'Strategic exit signed' : 'Independent Series B')
    const profile = document.createElement('div')
    profile.className = 'profile'
    const subheading = document.createElement('small')
    subheading.textContent = 'Miles Chen  /  ' + (this.isScoreRun ? 'Score run' : 'Original career')
    const title = document.createElement('h2')
    title.textContent = outcome
      ? 'Founder  /  ' + (outcome === 'acquired' ? 'Apex acquisition' : 'Series B') : this.rank
    const details = document.createElement('div')
    details.className = 'stats'
    const count = this.places.filter(place => this.state.discovered.includes(place.id)).length
    for (const [label, value] of [['Career earnings', dollars(this.earnings)], ['Garage cash', dollars(cash)], ['Places visited', count + ' / ' + this.places.length]]) {
      const stat = document.createElement('dl')
      const name = document.createElement('dt')
      const total = document.createElement('dd')
      name.textContent = label
      total.textContent = value
      stat.append(name, total)
      details.append(stat)
    }
    const saved = document.createElement('small')
    saved.textContent = this.stale ? 'Another tab saved newer progress. This tab won’t overwrite it.' :
      this.stored ? 'Saves on this device' : unsavedNotice
    details.append(saved)
    const history = document.createElement('div')
    history.className = 'history'
    const next = this.next
    const unlocked = this.available
    for (const job of this.jobs) {
      const button = document.createElement('button')
      const label = document.createElement('span')
      const complete = this.done(job)
      button.disabled = !unlocked.includes(job)
      const summary = document.createElement('div')
      const sub = document.createElement('small')
      const mission = this.mission(job)
      const prefix = mission ? mission.number + '  /  ' : ''
      summary.textContent = prefix + job.name + '  /  ' + job.area
      const run = this.state.runs?.[job.id] ?? this.sideRun(job)
      sub.textContent = run ? points(missionPoints(run)) + '   ·   ' + runStats(run) : job.brief
      summary.appendChild(sub)
      button.appendChild(summary)
      if (button.disabled) label.textContent = complete ? 'Replay locked' : 'Locked'
      else if (complete) {
        button.className = 'complete'
        let result = job.result
        if (job.id === 'notafeature' && sprint) result = sprintResult(sprint)
        if (job.id === 'termsheetwar' && signedDeal) result = signedDeal
        label.textContent = (job.promotion ? this.role(job) : result) + (job.type === 'gig' && !run ? '   ·   Replay to score' : '   ·   Replay')
      } else {
        if (job === next) button.className = 'next'
        const type = job.type === 'gig' ? 'Side job' : 'Next mission'
        const pay = job.payout ? '   ·   $' + job.payout.toLocaleString('en-US') : ''
        label.textContent = type + pay
      }
      button.addEventListener('click', () => locate(job))
      button.appendChild(label)
      history.appendChild(button)
    }
    profile.append(subheading, title, details)
    if (this.story.every(job => this.done(job))) profile.append(creditsPanel(this.summary))
    const restart = this.restartPanel(inMission)
    const switcher = this.runPanel(inMission, restart)
    if (switcher) profile.append(switcher)
    profile.append(restart)
    const { performance } = this
    const scorecard = document.createElement('div')
    scorecard.className = 'scorecard'
    const score = document.createElement('strong')
    score.textContent = points(performance.score) + '   /   ' + dollars(performance.bonus) + ' bonus'
    const stats = document.createElement('div')
    stats.textContent = this.scored.length + '/' + this.story.length + ' missions   ·   ' + (sideJobCount - this.sideJobsLeft) + '/' + sideJobCount + ' side jobs   ·   ' + runStats(performance)
    const rules = document.createElement('p')
    rules.textContent = 'Faster clears earn more points, down to the millisecond. Each error adds ' + errorPenaltyMs / 1000 +
      's. Each first clear adds 1¢ per ' + pointsPerCent.toLocaleString('en-US') + ' points. Retries count; replays don’t.'
    const goal = document.createElement('p')
    goal.textContent = this.sideGoal
    scorecard.append(score, stats, goal, rules)
    profile.append(scorecard)
    const sharing = this.campaign.panel(this)
    if (sharing) profile.append(sharing)
    if (this.state.angel) {
      const investment = document.createElement('p')
      investment.className = 'company'
      investment.textContent = 'Angel investor    ·    ' + dollars(this.state.angel) + ' invested in Isaac’s pre-seed'
      profile.append(investment)
    }
    if (signedDeal) {
      const deal = document.createElement('p')
      deal.className = 'company'
      deal.textContent = signedDeal
      profile.append(deal)
    }
    if (this.jobs.some(job => job.id === 'seriesaroom' && this.done(job))) {
      const series = document.createElement('p')
      series.className = 'company'
      series.textContent = 'Series A    ·    ' + dollars(seriesA.cash) + ' raised    ·    ' + seriesA.equity + '% sold'
      profile.append(series)
    }
    if (this.state.company) {
      const company = document.createElement('p')
      const offer = this.state.round === undefined ? undefined : offers[this.state.round]
      const funding = offer ? dollars(this.state.raised!) + ' seed raised    ·    ' +
        (100 - offer.equity) + '% founding team ownership at seed' : 'Bootstrapped'
      company.className = 'company'
      company.textContent = this.state.company + ', Inc.    ·    $30 MRR    ·    ' + funding
      profile.append(company)
      if (this.state.best) profile.append(fundingPanel(this.state.best, this.state.receipt))
    }
    profile.append(history)
    return profile
  }
}
