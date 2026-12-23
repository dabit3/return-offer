import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Choices } from '../src/campaign'
import { Career, companies, offers, readProgress } from '../src/career'
import type { Job } from '../src/career'
import type { Controls } from '../src/controls'
import { Game } from '../src/game'
import { Pitch } from '../src/pitch'
import type { Sound } from '../src/sound'
import { errorPenaltyMs, missionPoints } from '../src/scoring'
import { batchSize } from '../src/story-input'

vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))

const position = { x: 3454, z: -5421, yaw: 1.5 }
const lab: Job = {
  ...position, id: 'alignment', name: 'Alignment Problem', type: 'story', area: 'SoMa',
  payout: 4500, promotion: 'Head of AI', alternative: 'Head of AI Safety', result: '', brief: '',
}
const found: Job = { ...lab, id: 'found', promotion: 'Startup founder', alternative: undefined, payout: 0 }
const pitch: Job = { ...found, id: 'pitch', promotion: 'Seed-funded founder' }
const gig: Job = { ...found, id: 'gig', type: 'gig', promotion: undefined, payout: 100 }
const resume = () => new Career([lab, found, pitch, gig], [])

describe('Career saves', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([false, true])('checkpoints a finished opening during upload without an error (cached: %s)', async persisted => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    const run = career.startAttempt(lab)
    run.activeMs = 3000
    const status = { id: 'c'.repeat(32), sequence: 0, completed: 0, phase: 'running', performance: career.performance }
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json({ ...status, phase: 'ready', completed: 1, sequence: 1 })))
    await career.campaign.connect(career)
    const opening = { stage: 'pitch', clock: 0, attempt: run, step() { this.stage = 'done' } }
    const game = Object.assign(Object.create(Game.prototype), {
      controls: { pressed: () => false, down: () => false }, sound: { endedCues: 0 }, career,
      inOpening: true, opening, firstJob: lab, runner: { position, yawView: 0 },
    })
    game.interruptOnExit()
    career.campaign.begin(lab, career, game.sound)
    game.updateOpening(.016)
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
    if (persisted) window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }))
    const saved = resume().state.runs?.[lab.id]
    await career.campaign.uploaded
    expect(saved).toEqual({ activeMs: 3000, errors: 0 })
    expect(career.next).toBe(found)
  })

  it.each([false, true])('keeps a clear eligible if the last upload reports eviction (cached: %s)', async cached => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    const attempt = career.startAttempt(lab)
    attempt.activeMs = 3000
    const status = { id: 'c'.repeat(32), sequence: 0, completed: 0, phase: 'running', performance: career.performance }
    const restart = { ...status, restart: { id: lab.id, activeMs: 2000, errors: 1 } }
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json(restart))
      .mockResolvedValueOnce(Response.json(restart)))
    await career.campaign.connect(career)
    const sound = { endedCues: 0 }
    const controls = { pressed: () => false, down: () => false }
    const mission = {
      job: lab, attempt, status: 'running', clock: 0, venture: {}, settled: false,
      step() { this.settled = true; this.status = 'done' },
    }
    const game = Object.assign(Object.create(Game.prototype), {
      controls, sound, career, runner: { position, yawView: 0 }, active: mission, travel: vi.fn(),
    })
    career.campaign.begin(lab, career, game.sound)
    game.updateAssignment(.016, mission)
    if (cached) window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }))
    const reloaded = resume()
    await career.campaign.uploaded
    expect(career.next).toBe(lab)
    expect(game.travel).not.toHaveBeenCalled()
    game.simulate(1 / 60)
    expect(game.travel).toHaveBeenCalledWith(lab)
    if (cached) {
      await reloaded.campaign.connect(reloaded)
      expect(reloaded.campaign.online).toBe(true)
      expect(reloaded.state.attempt).toEqual(restart.restart)
    }
    expect(reloaded.next).toBe(lab)
  })

  it.each(['mission', 'opening'])('charges one error when a cached page returns and reloads mid-%s', place => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    const attempt = career.startAttempt(lab)
    attempt.activeMs = 4200
    const game = Object.assign(Object.create(Game.prototype), { career, sound: {}, firstJob: lab }, place === 'mission'
      ? { active: { job: lab, status: 'running', playing: true } }
      : { inOpening: true, opening: { stage: 'chase', locked: false } })
    game.interruptOnExit()
    const hide = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
    hide(true)
    expect(resume().state.attempt).toEqual({ id: lab.id, activeMs: 4200, errors: 1 })
    hide(false)
    expect(resume().state.attempt).toEqual({ id: lab.id, activeMs: 4200, errors: 1 })
  })

  it.each([
    { moved: false, persisted: false }, { moved: false, persisted: true },
    { moved: true, persisted: false }, { moved: true, persisted: true },
  ])('saves free-roam turns on exit (moved: $moved, cached: $persisted)', ({ moved, persisted }) => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    career.checkpoint({ ...position, y: 3 }, position.yaw)
    const runner = { position: { x: position.x + (moved ? 8 : 0), y: 3, z: position.z }, yawView: 0.4 }
    const game = Object.assign(Object.create(Game.prototype), { career, runner, started: moved, busy: false })
    game.interruptOnExit()
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
    expect(resume().state.position).toEqual({ ...runner.position, yaw: runner.yawView })
    expect(resume().state.attempt).toBeUndefined()
  })

  it('keeps the previous checkpoint when leaving during fast travel', () => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    career.checkpoint(position, position.yaw)
    const runner = { position: { x: 0, z: 0 }, yawView: 0 }
    const game = Object.assign(Object.create(Game.prototype), { career, runner, started: true, busy: true })
    game.interruptOnExit()
    window.dispatchEvent(new Event('pagehide'))
    expect(resume().state.position).toEqual(position)
  })

  it('keeps a newer save made while the page was cached', () => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    career.startAttempt(lab).activeMs = 4200
    const game = Object.assign(Object.create(Game.prototype), {
      career, sound: {}, active: { job: lab, status: 'running', playing: true },
    })
    game.interruptOnExit()
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }))
    const newer = resume()
    newer.startAttempt(lab).activeMs = 9000
    newer.checkpoint(position, 0)
    const saved = resume().state
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }))
    expect(resume().state).toEqual(saved)
  })

  it('saves a live attempt without counting an error when it is not abandoned', () => {
    const career = resume()
    const attempt = career.startAttempt(lab)
    career.checkpoint(position, 0)
    attempt.activeMs = 4200
    attempt.errors = 2
    const game = Object.assign(Object.create(Game.prototype), { career, active: { job: lab, status: 'running', playing: true } })
    game.interruptMission(false)
    expect(resume().state.attempt).toEqual({ id: lab.id, activeMs: 4200, errors: 2 })
  })

  it('keeps the local score and pitch receipt while the verifier needs a retry', async () => {
    const career = resume()
    career.state.campaign = 'a'.repeat(32)
    const receipt = 'b'.repeat(32)
    career.startAttempt(lab).activeMs = 1000
    career.complete(lab, position, 0)
    career.startAttempt(found).activeMs = 2000
    career.complete(found, position, 0, false, { company: companies[1] })
    const performance = career.performance
    career.startAttempt(pitch).activeMs = 3000
    career.complete(pitch, position, 0, false, { round: 1, receipt })
    const restart = { id: pitch.id, activeMs: 2000, errors: 1 }
    vi.stubGlobal('fetch', async () => Response.json({
      id: career.state.campaign, sequence: 5, phase: 'running', completed: 2, performance, restart,
    }))
    const restored = resume()
    await restored.campaign.connect(restored)
    expect(restored.next).toBe(pitch)
    restored.complete(gig, position, 0)
    const loaded = resume()
    expect(loaded.state.receipt).toBe(receipt)
    expect(loaded.performance).toEqual(career.performance)
    await loaded.campaign.connect(loaded)
    expect(loaded.next).toBe(pitch)
    loaded.startAttempt(pitch).activeMs += 2000
    loaded.complete(pitch, position, 0, false, { round: 1, receipt })
    expect(loaded.next).toBeUndefined()
    expect(loaded.state.completed).toEqual([lab.id, found.id, pitch.id, gig.id])
    expect(loaded.state.runs?.pitch).toEqual({ activeMs: 4000, errors: 1 })
  })

  it.each([
    'every reply arrives', 'another tab replays the deal during the finale', 'every last reply is lost',
    'the server has no deal',
  ])('plays and saves the verified deal after a replay when %s', async event => {
    vi.stubGlobal('window', new EventTarget())
    const deal: Job = { ...lab, id: 'termsheetwar', alternative: undefined, payout: 0 }
    const finale: Job = { ...deal, id: 'returnoffer' }
    const load = () => new Career([deal, finale], [])
    const career = load()
    career.state.campaign = 'd'.repeat(32)
    career.startAttempt(deal).activeMs = 1000
    career.complete(deal, position, 0, true, { terms: 'founder' })
    const status = {
      id: career.state.campaign, sequence: 1, completed: 1, phase: 'ready', performance: career.performance,
      choices: event === 'the server has no deal' ? {} : { outcome: 'acquired', terms: 'founder' },
    }
    const { outcome, terms } = status.choices as Choices
    career.complete(deal, position, 0, false, { terms: 'team' })
    career.state.sprint = { buyer: false }
    const offline = load()
    expect(offline.state).toMatchObject({ outcome: 'independent', terms: 'team' })
    expect(offline.missionState()).toMatchObject({ outcome: 'independent', terms: 'team' })

    const running = { ...status, phase: 'running', sequence: 2 }
    const finished = { ...status, completed: 2, sequence: 3 }
    const lost = event === 'every last reply is lost'
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json(running))
    vi.stubGlobal('fetch', lost ? fetch.mockRejectedValue(new TypeError()) : fetch.mockResolvedValueOnce(Response.json(finished)))
    const online = load()
    const sound = { endedCues: 0 } as unknown as Sound
    const controls = { pressed: () => false, down: () => false } as unknown as Controls
    await online.campaign.connect(online)
    expect(online.missionState()).toMatchObject({ outcome: 'independent', terms: 'team' })
    online.campaign.begin(finale, online, sound)
    expect(online.missionState()).toMatchObject({ outcome, terms, sprint: undefined })
    online.startAttempt(finale).activeMs = 2000
    if (event.startsWith('another tab')) load().complete(deal, position, 0, false, { terms: 'founder' })
    if (lost) vi.useFakeTimers()
    for (const end of [undefined, 'ready'] as const) {
      for (let i = 0; i < batchSize; i++) online.campaign.input(controls, sound)
      online.campaign.flush(sound, end)
    }
    if (lost) await vi.advanceTimersByTimeAsync(20_000)
    await online.campaign.uploaded
    expect(online.campaign.online).toBe(!lost)
    online.complete(finale, position, 0)
    expect(online.summary).toMatchObject({ outcome, terms })
    const saved = load().state
    expect([saved.outcome, saved.terms]).toEqual([outcome, terms])
    expect(saved.completed).toContain(finale.id)
  })

  const offer = 'The score server didn’t confirm this finish. Reload, then check Career for a score link.'
  it.each([
    { event: 'every last reply is lost', reload: true },
    { event: 'the server comes back with the finish', reload: true, back: { completed: 2, link: 'https://scores.example/score/1' } },
    { event: 'the server verified a run the browser could not save', reload: false, unsaved: true, back: { completed: 2, link: 'https://scores.example/score/1' } },
    { event: 'the server comes back without the finish', reload: false, back: { completed: 1, link: null } },
    { event: 'neither the server nor the browser saved the finish', reload: false, unsaved: true, back: { completed: 1, link: null } },
    { event: 'an earlier upload fails with the last one queued', reload: true, gap: true },
    { event: 'the connection drops before the last upload', reload: false, early: true },
  ])('offers a reload to check for a score link only if the server can have it: $event', async ({ reload, back, gap, early, unsaved }) => {
    if (unsaved) vi.stubGlobal('localStorage', undefined)
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', { createElement: (tag: string) => ({
      tag, textContent: '', children: [] as unknown[], classList: { add() {} }, setAttribute() {}, append(...nodes: unknown[]) { this.children.push(...nodes) },
    }) })
    const deal: Job = { ...lab, id: 'termsheetwar', alternative: undefined, payout: 0 }
    const finale: Job = { ...deal, id: 'returnoffer' }
    const career = new Career([deal, finale], [])
    career.state.campaign = 'd'.repeat(32)
    career.startAttempt(deal).activeMs = 1000
    career.complete(deal, position, 0)
    const status = { id: career.state.campaign, sequence: 1, completed: 1, phase: 'ready', performance: career.performance, link: null }
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(status)).mockRejectedValue(new TypeError())
    vi.stubGlobal('fetch', fetch)
    await career.campaign.connect(career)
    // The server turns the last upload away while the one before it is missing.
    if (gap) fetch.mockImplementation(async (_, options?: { body?: string }) => {
      if (options?.body && JSON.parse(options.body).sequence === 2) return new Response(null, { status: 409 })
      throw new TypeError()
    })
    vi.useFakeTimers()
    const sound = { endedCues: 0 } as unknown as Sound
    const controls = { pressed: () => false, down: () => false } as unknown as Controls
    career.campaign.begin(finale, career, sound)
    career.startAttempt(finale).activeMs = 2000
    for (const end of [undefined, 'ready'] as const) {
      for (let i = 0; i < batchSize; i++) career.campaign.input(controls, sound)
      career.campaign.flush(sound, end)
      if (early) await vi.advanceTimersByTimeAsync(20_000)
    }
    await vi.advanceTimersByTimeAsync(20_000)
    if (gap) expect(fetch.mock.calls.filter(([, options]) => options?.body && JSON.parse(options.body).sequence === 2)).toHaveLength(1)
    career.complete(finale, position, 0)
    if (back) {
      fetch.mockResolvedValue(Response.json({ ...status, ...back }))
      await vi.advanceTimersByTimeAsync(40_000)
      expect(career.campaign.notice).toEqual({ kind: 'restart', completed: back.completed, forgiven: false, ...(back.link && { finished: true }) })
    }
    const panel = career.campaign.panel(career) as unknown as { children: { textContent: string, children: { textContent: string }[] }[] }
    await vi.advanceTimersByTimeAsync(0)
    const [notice, row] = panel.children
    if (unsaved) {
      expect(career.stored).toBe(false)
      expect(notice.textContent).not.toMatch(/reload/i)
      expect(notice.textContent).toContain('Keep this tab open')
    }
    expect(notice.textContent === offer).toBe(reload)
    expect(row?.children.map(button => button.textContent)).toEqual(reload ? ['Reload to check'] : undefined)
  })

  it('keeps the local deal when the finale is not verified', () => {
    const deal: Job = { ...lab, id: 'termsheetwar', alternative: undefined, payout: 0 }
    const finale: Job = { ...deal, id: 'returnoffer' }
    const load = () => new Career([deal, finale], [])
    const career = load()
    career.complete(deal, position, 0, true, { terms: 'founder' })
    career.complete(deal, position, 0, false, { terms: 'team' })
    expect(career.missionState()).toMatchObject({ outcome: 'independent', terms: 'team' })
    career.startAttempt(finale)
    career.complete(finale, position, 0)
    expect(load().state).toMatchObject({ outcome: 'independent', terms: 'team' })
  })

  it('saves a settled retry even if both acknowledgements are lost', async () => {
    vi.stubGlobal('window', new EventTarget())
    const career = resume()
    career.state.campaign = 'c'.repeat(32)
    const status = { id: career.state.campaign, sequence: 1, completed: 0, phase: 'running', performance: career.performance }
    career.startAttempt(lab).activeMs = 3000
    career.complete(lab, position, 0)
    const retry = { id: lab.id, activeMs: 2000, errors: 1 }
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ ...status, restart: retry }))
      .mockRejectedValue(new Error('Connection lost'))
    vi.stubGlobal('fetch', fetch)
    await career.campaign.connect(career)
    const sound = { endedCues: 0 }
    const mission = {
      job: lab, status: 'running', clock: 0, venture: {}, settled: false, attempt: career.startAttempt(lab),
      step() { this.attempt.activeMs += 2000; this.settled = true; this.status = 'done' },
    }
    const game = Object.assign(Object.create(Game.prototype), {
      controls: { pressed: () => false, down: () => false }, sound, career, runner: { position, yawView: 0 }, active: mission,
    })
    career.campaign.begin(lab, career, game.sound)
    game.updateAssignment(.016, mission)
    await career.campaign.uploaded
    expect(career.campaign.online).toBe(false)
    const fresh = resume()
    expect(fresh.state.runs?.[lab.id]).toEqual({ activeMs: 4000, errors: 1 })
    fetch.mockResolvedValueOnce(Response.json({ ...status, completed: 1, sequence: 2, phase: 'ready',
      performance: { score: 681_818_182, bonus: 682, activeMs: 4000, errors: 1 } }))
    await fresh.campaign.connect(fresh)
    expect(fresh.campaign.online).toBe(true)
    expect(fresh.next).toBe(found)
  })

  it('does not reopen an earlier clear or a clear from a different run', () => {
    const career = resume()
    const empty = career.performance
    career.startAttempt(lab).activeMs = 1000
    career.complete(lab, position, 0)
    career.startAttempt(found).activeMs = 2000
    career.complete(found, position, 0)
    const before = career.performance
    expect(career.canRetryClear(lab.id, 0, empty)).toBe(false)
    expect(career.canRetryClear(found.id, 1, empty)).toBe(false)
    expect(career.next).toBe(pitch)
    expect(career.performance).toEqual(before)
  })

  it('does not count restarting a retry briefing as a second failure', () => {
    const career = resume()
    const attempt = career.startAttempt(lab)
    attempt.activeMs = 4200
    attempt.errors = 1
    career.recordFailure(lab)
    const active = { job: lab, status: 'running', playing: false }
    const game = Object.assign(Object.create(Game.prototype), { career, active })
    game.interruptMission()
    expect(resume().state.attempt?.errors).toBe(1)
    active.playing = true
    attempt.activeMs += 1000
    game.interruptMission()
    expect(resume().state.attempt?.errors).toBe(2)
  })

  it('includes failed attempts and abandoned play, but never replaces the first clear', () => {
    const career = resume()
    const attempt = career.startAttempt(lab)
    attempt.activeMs = 7500.2
    attempt.errors++
    career.recordFailure(lab)
    attempt.activeMs += 2499.9
    attempt.errors++
    career.recordFailure(lab)
    const retry = resume()
    expect(retry.earnings).toBe(0)
    retry.startAttempt(lab).activeMs += 5000
    retry.interrupt(lab)
    const last = resume()
    last.startAttempt(lab).activeMs += 15_000
    last.complete(lab, position, 0)
    const saved = resume()
    expect(saved.state.attempt).toBeUndefined()
    expect(saved.state.runs).toEqual({ alignment: { activeMs: 30_000, errors: 3 } })
    expect(saved.performance).toEqual({ score: 333_333_333, bonus: 333, errors: 3, activeMs: 30_000 })
    expect(saved.earnings).toBe(lab.payout + 333)
    const practice = saved.startAttempt(lab)
    practice.activeMs = 1000
    expect(saved.complete(lab, position, 0)).toBe(false)
    const card = saved.scorecard(lab, { activeMs: 30_000, errors: 1 }, false, 333)
    expect(card?.heading).toContain('Practice')
    expect(card?.better).toEqual([{ label: 'No errors', gain: '+71,428,571 pts' }, { label: 'No errors, 10s faster', gain: '+171,428,571 pts' }])
    expect(card?.outlook).toBeUndefined()
    expect(resume().performance).toEqual(last.performance)
    expect(resume().earnings).toBe(last.earnings)
  })

  it('projects future cash from rounded cents rather than the more precise points', () => {
    const career = resume()
    const run = career.startAttempt(lab)
    run.activeMs = 31_567
    career.complete(lab, position, 0)
    expect(career.scorecard(lab, run, true, 0)?.outlook).toBe('Worth +$284 by mission 3')
  })

  it('keeps gigs and fundraising separate and preserves a pending story run during detours', () => {
    const career = resume()
    career.startAttempt(lab).activeMs = 30_000
    career.complete(gig, position, 0)
    const next = resume()
    expect(next.earnings).toBe(100)
    next.complete(lab, position, 0)
    expect(next.earnings).toBe(5100)
    const run = next.startAttempt(found)
    run.activeMs = 30_000
    next.complete(found, position, 0, false, { company: companies[1] })
    const card = next.scorecard(found, run, true, 500)
    expect(card?.heading).toContain('+$1,500 bonus')
    expect(card?.better).toEqual([{ label: '10s faster', gain: '+100,000,000 pts   /   +$200' }])
    expect(card?.outlook).toBe('Worth +$300 by mission 3')
    const final = next.startAttempt(pitch)
    final.activeMs = 30_000
    next.complete(pitch, position, 0, false, { round: 1 })
    const finale = next.scorecard(pitch, final, true, 2000)
    expect(finale?.better).toEqual([{ label: '10s faster each', gain: '+300,000,000 pts   /   +$900' }])
    expect(finale?.outlook).toBeUndefined()
    expect(next.summary).toMatchObject({ earned: 9100, score: 1_500_000_000, scored: 3, missions: 3, time: '1m 30.000s', rank: pitch.promotion })
    expect(resume().performance.score).toBe(1_500_000_000)
    expect(resume().state.best).toBe(offers[1].cash)
    expect(resume().earnings).toBe(lab.payout + gig.payout + 4500)
  })

  it('scores the first clear of a side job, keeping its time and errors across tries and tabs', () => {
    const career = resume()
    career.startAttempt(lab).activeMs = 30_000
    career.complete(lab, position, 0)
    const { score } = career.performance
    career.startAttempt(gig).activeMs = 10_000
    career.recordFailure(gig)
    career.interrupt(gig)
    const other = resume()
    expect(other.state.failed).toEqual([gig.id])
    const attempt = other.startAttempt(gig)
    expect(attempt).toEqual({ activeMs: 10_000, errors: 1 })
    attempt.activeMs = 30_000 - errorPenaltyMs
    expect(other.complete(gig, position, 0)).toBe(true)
    const saved = resume()
    expect(saved.state.side).toEqual({ runs: { gig: { activeMs: 30_000 - errorPenaltyMs, errors: 1 } }, attempts: {} })
    expect(saved.state.failed ?? []).toEqual([])
    expect(saved.state.attempt).toBeUndefined()
    expect(saved.performance).toMatchObject({ score: score + 500_000_000, errors: 1 })
    saved.startAttempt(gig).activeMs = 1
    saved.complete(gig, position, 0)
    expect(resume().performance.score).toBe(score + 500_000_000)
    career.checkpoint(position, 0)
    expect(resume().performance.score).toBe(score + 500_000_000)
    // The server's record wins: a side job it never saw can be played again to count.
    saved.adoptSide({ runs: {}, attempts: {} })
    expect(saved.performance.score).toBe(score)
    expect(saved.state.side).toBeUndefined()
  })

  it.each([[13, 'Finish the last side job for +39,000,000,000 pts'], [14, '+39,000,000,000 pts for finishing all 15 side jobs']])(
    'shows the bonus for every side job on the card with %i already done', (done, outlook) => {
      const career = resume()
      const runs = Object.fromEntries(Array.from({ length: done as number }, (_, i) => ['side' + i, { activeMs: 30_000, errors: 0 }]))
      career.adoptSide({ runs, attempts: {} })
      const before = career.performance.score
      career.startAttempt(gig).activeMs = 30_000
      expect(career.complete(gig, position, 0)).toBe(true)
      expect(career.scorecard(gig, { activeMs: 30_000, errors: 0 }, true, 0)?.outlook).toBe(outlook)
      const { score } = career.performance
      expect(score - before).toBe(missionPoints({ activeMs: 30_000, errors: 0 }) + (done === 14 ? 39_000_000_000 : 0))
      career.startAttempt(gig).activeMs = 1000
      expect(career.complete(gig, position, 0)).toBe(false)
      expect(career.scorecard(gig, { activeMs: 1000, errors: 0 }, false, 0)?.outlook).toBeUndefined()
      expect(resume().performance.score).toBe(score)
    })

  it('does not invent clears for old saves or credit malformed or unearned times', () => {
    const old = resume()
    old.complete(lab, position, 0)
    expect(resume().performance.score).toBe(0)
    const valid = { activeMs: 30_000, errors: 0 }
    for (const invalid of [null, {}, { ...valid, activeMs: 0 }, { ...valid, activeMs: -10 },
      { ...valid, errors: 1.5 }, { ...valid, errors: -1 }, { ...valid, activeMs: '1000' }]) {
      const state = readProgress(JSON.stringify({
        completed: [lab.id], runs: { alignment: invalid, pitch: valid }, attempt: { id: lab.id, ...valid },
      }))
      expect(state).toEqual({ completed: [lab.id], discovered: [] })
    }
  })

  it('remembers a failed story job without moving its checkpoint or unlocking the next job', () => {
    const career = resume()
    career.state.assignment = lab.id
    career.checkpoint(position, position.yaw)
    career.recordFailure(lab)
    career.recordFailure(lab)
    const retry = resume()
    expect(retry.state).toMatchObject({ position, assignment: lab.id, completed: [], failed: [lab.id] })
    expect(retry.next).toBe(lab)
    expect(retry.earnings).toBe(0)
    expect(readProgress('{"failed":["alignment",3,"alignment"]}').failed).toEqual([lab.id])
  })

  it('does not roll back a newer checkpoint when an older tab fails', () => {
    const older = resume()
    older.state.assignment = lab.id
    older.checkpoint(position, position.yaw)
    const newer = resume()
    newer.complete(lab, position, 0)
    newer.recordFailure(found)
    older.recordFailure(lab)
    const saved = resume().state
    expect(saved.completed).toEqual([lab.id])
    expect(saved.assignment).toBeUndefined()
    expect(saved.position?.yaw).toBe(0)
    expect(saved.failed).toEqual([found.id, lab.id])
  })

  it.each([false, true])('requires a podcast before the pitch on older saves (funded = %s)', funded => {
    const old = resume()
    old.complete(lab, position, 0)
    old.complete(found, position, 0, false, { company: companies[2] })
    if (funded) old.complete(pitch, position, 0, false, { round: 1, receipt: 'c'.repeat(32) })
    old.state.assignment = pitch.id
    old.checkpoint(position, 0)

    const episode: Job = { ...found, id: 'podcast', promotion: undefined }
    const load = () => new Career([lab, found, episode, pitch, gig], [])
    const updated = load()
    expect(updated.next).toBe(episode)
    expect(updated.available).toContain(gig)
    expect(updated.available).not.toContain(pitch)
    expect(updated.rank).toBe(funded ? pitch.promotion : found.promotion)
    updated.complete(episode, position, 0)
    const recorded = load()
    expect(recorded.available).toContain(pitch)
    expect(recorded.next).toBe(funded ? undefined : pitch)
    expect(recorded.state.company).toBe(companies[2])
    expect(recorded.state.assignment).toBeUndefined()
    if (funded) expect(recorded.state).toMatchObject({ best: offers[1].cash, receipt: 'c'.repeat(32) })
  })

  it.each(offers.map((_, index) => index))('restores a company and signed offer %i after a reload', round => {
    const career = resume()
    expect(career.available).toEqual([lab, gig])
    career.complete(lab, position, position.yaw, true)
    expect(resume().rank).toBe(lab.alternative)
    expect(career.next).toBe(found)
    expect(career.available).not.toContain(pitch)
    career.complete(found, position, position.yaw, false, { company: companies[1] })
    career.state.assignment = pitch.id
    career.checkpoint(position, position.yaw)

    const founder = resume()
    expect(founder.rank).toBe(found.promotion)
    expect(founder.state).toMatchObject({ position, assignment: pitch.id, company: companies[1] })
    expect(founder.state.round).toBeUndefined()
    expect(founder.next).toBe(pitch)
    founder.complete(pitch, position, position.yaw, false, { round })
    const funded = resume()
    expect(funded.state).toMatchObject({ company: companies[1], round })
    expect(funded.state.assignment).toBeUndefined()
    expect(funded.next).toBeUndefined()
    expect(funded.rank).toBe(pitch.promotion)
  })

  it('allows new decisions on replay without paying twice or losing later promotions', () => {
    const career = resume()
    career.complete(lab, position, 0)
    career.complete(found, position, 0, false, { company: companies[2] })
    career.complete(pitch, position, 0, false, { round: 1 })
    expect(career.complete(gig, position, 0)).toBe(true)
    expect(career.complete(gig, position, 0)).toBe(false)
    expect(career.complete(lab, position, 0, true)).toBe(false)
    expect(career.complete(pitch, position, 0, false, { round: 0 })).toBe(false)
    const restored = resume()
    expect(restored.rank).toBe(pitch.promotion)
    expect(restored.role(lab)).toBe(lab.alternative)
    expect(restored.earnings).toBe(lab.payout + gig.payout)
    expect(restored.state.completed).toHaveLength(4)
    expect(restored.state.round).toBe(0)
  })

  it.each([
    { run: 'first raise', replay: false, receipt: 'a'.repeat(32) },
    { run: 'lower replay', replay: true, receipt: 'b'.repeat(32) },
    { run: 'practice without a receipt', replay: false, receipt: undefined },
  ])('checkpoints $run exactly once, at the wire only if verified', ({ replay, receipt }) => {
    const firstHire = { ...found, id: 'firsthire' }
    const reload = () => new Career([lab, found, pitch, firstHire], [])
    const career = reload()
    career.complete(lab, position, 0)
    career.complete(found, position, 0, false, { company: companies[1] })
    if (replay) career.complete(pitch, position, 0, false, { round: 1, raised: 8_000_000, receipt: 'a'.repeat(32) })
    career.state.assignment = pitch.id
    career.checkpoint(position, 0)
    const before = reload().state
    const complete = vi.spyOn(career, 'complete')
    const runner = { position, yawView: 0, pose: vi.fn() }
    const sound = { speaking: false, play: vi.fn(), score: vi.fn() }
    const raise = { pending: true, receipt: undefined as string | undefined }
    const round = replay ? 0 : 1, raised = replay ? 3_500_000 : 8_000_000
    const attempt = career.startAttempt(pitch)
    attempt.activeMs = 30_000
    const mission = Object.assign(Object.create(Pitch.prototype), {
      job: pitch, crew: { runner, sound }, phase: 'seat', status: 'running', clock: 0, raise, attempt,
      venture: { round, raised }, present: vi.fn(), say: vi.fn(), event: { show: vi.fn() },
    })
    const game = Object.assign(Object.create(Game.prototype), {
      career, runner, active: mission, fundraise: { querySelector: () => ({}) },
    })
    const tick = () => game.updateAssignment(.1, mission)
    for (let i = 0; i < 30; i++) tick()
    expect(mission.event.show).not.toHaveBeenCalled()
    expect(reload().state).toEqual(before)
    expect(complete).not.toHaveBeenCalled()
    raise.pending = false
    raise.receipt = receipt
    tick()
    const saved = reload().state
    expect(reload().next).toBe(receipt ? firstHire : pitch)
    if (receipt) {
      expect(saved).toMatchObject({ completed: ['alignment', 'found', 'pitch'], round, raised, best: 8_000_000, receipt })
      expect(saved.assignment).toBeUndefined()
    } else expect(saved).toEqual(before)
    expect(mission.phase).toBe('wire')
    expect(mission.status).toBe('running')
    expect(mission.say).toHaveBeenLastCalledWith(25)
    expect(game.fastTravelTarget).toBeUndefined()
    tick()
    expect(mission.say).toHaveBeenLastCalledWith(26, 27)
    expect(reload().state).toEqual(saved)
    expect(game.fastTravelTarget).toBeUndefined()
    tick()
    expect(mission.status).toBe('done')
    expect(complete).toHaveBeenCalledOnce()
    expect(game.fastTravelTarget).toBe(firstHire)
    expect(reload().state.raised).toBe(raised)
    expect(reload().state.receipt).toBe(receipt)
    expect(attempt.activeMs).toBe(30_000)
    expect(reload().earnings).toBe(lab.payout + (replay ? 0 : 500))
    if (receipt) expect(reload().state).toEqual(saved)
  })

  it('keeps the shipped sprint through reload and abandoned replays without awarding founder cash', () => {
    const job = { ...found, id: 'notafeature', promotion: undefined }
    const next = { ...job, id: 'runwayweather' }
    const load = () => new Career([job, next], [])
    const sprint = { buyer: true, deferred: 'dispatch', crews: 20 } as const
    const run = load()
    run.complete(job, position, 0, false, { sprint })
    expect(load().state.sprint).toEqual(sprint)
    expect(load().next).toBe(next)
    expect(load().earnings).toBe(0)
    expect(load().state.raised).toBeUndefined()
    load().recordFailure(job)
    expect(load().state.sprint).toEqual(sprint)
    load().complete(next, position, 0, false, { sprint: { buyer: false } })
    expect(load().state.sprint).toEqual(sprint)
    expect(load().complete(job, position, 0, false, { sprint: { buyer: false } })).toBe(false)
    expect(load().state).toMatchObject({ sprint: { buyer: false }, completed: [job.id, next.id] })
  })

  it('ignores missing, unearned and impossible sprint results without dropping old saves', () => {
    const completed = ['renewal', 'notafeature']
    const valid = { buyer: true, deferred: 'shift', crews: 28 }
    expect(readProgress(JSON.stringify({ sprint: valid }))).not.toHaveProperty('sprint')
    for (const sprint of [undefined, null, true, {}, { buyer: false, crews: 8 }, { buyer: true },
      { ...valid, buyer: 1 }, { ...valid, deferred: 'buyer' }, { ...valid, crews: 8 }, { ...valid, crews: '28' }]) {
      expect(readProgress(JSON.stringify({ completed, sprint }))).toEqual({ completed, discovered: [] })
    }
    expect(readProgress(JSON.stringify({ completed, sprint: valid })).sprint).toEqual(valid)
  })

  it('keeps earlier saves playable and ignores unearned funding and invalid positions', () => {
    expect(readProgress('broken')).toEqual({ completed: [], discovered: [] })
    const data = readProgress(JSON.stringify({
      completed: ['alignment', 'alignment', 3], company: companies[1], round: 0,
      position: { x: 100000, z: -3, yaw: 0 }, discovered: ['hut'],
    }))
    expect(data).toEqual({ completed: ['alignment'], discovered: ['hut'] })
    const missing = readProgress(JSON.stringify({ completed: ['found', 'pitch'], round: 27 }))
    expect(missing.company).toBe(companies[0])
    expect(missing.round).toBe(0)
  })

  it('saves the signed renewal, not a failed risk or an unearned offer', () => {
    const renewal = { ...found, id: 'renewal' }
    const next = { ...found, id: 'notafeature' }
    const load = () => new Career([renewal, next], [])
    const bridge = { days: 30, first: 'shift' } as const
    const quarter = { days: 90, first: 'dispatch' } as const
    const career = load()
    career.complete(renewal, position, 0, false, { renewal: bridge })
    expect(load().next).toBe(next)
    load().recordFailure(renewal)
    expect(load().state.renewal).toEqual(bridge)
    expect(load().complete(renewal, position, 0, false, { renewal: quarter })).toBe(false)
    expect(load().state).toMatchObject({ completed: ['renewal'], renewal: quarter })
    expect(readProgress(JSON.stringify({ renewal: quarter })).renewal).toBeUndefined()
    for (const value of [undefined, null, { days: 30, first: 'billing' }, { days: 365, first: 'shift' }]) {
      expect(readProgress(JSON.stringify({ completed: ['renewal'], renewal: value })).renewal).toBeUndefined()
    }
  })

  it('keeps the angel check separate from fundraising across older saves and replays', () => {
    const exit: Job = { ...gig, id: 'exit', payout: 2000 }
    const routine: Job = { ...gig, id: 'routine', payout: 0 }
    const dinner: Job = { ...gig, id: 'dinner', payout: 0 }
    const load = () => new Career([lab, found, pitch, routine, dinner, exit], [])
    const prior = resume()
    prior.complete(lab, position, 0)
    prior.complete(found, position, 0, false, { company: companies[1] })
    const round = { round: 1, raised: 7_728_380, receipt: 'b'.repeat(32) }
    prior.complete(pitch, position, 0, false, round)
    expect(load().next).toBeUndefined()
    expect(load().available).toEqual(expect.arrayContaining([routine, dinner, exit]))
    load().complete(routine, position, 0, true)
    load().complete(dinner, position, 0)
    load().complete(exit, position, 0, true)
    expect(load().state).toMatchObject({ ...round, best: round.raised, outfit: 'saltlake', angel: 2000 })
    expect(load().complete(exit, position, 0)).toBe(false)
    expect(load().state).toMatchObject({ ...round, best: round.raised, outfit: 'saltlake', angel: 500 })
    expect(load().earnings).toBe(lab.payout + exit.payout)
    expect(readProgress('{"angel":2000}').angel).toBeUndefined()
    expect(readProgress('{"completed":["exit"],"angel":3000}').angel).toBeUndefined()
  })

  it('continues a funded Act I save through all four new story jobs without counting old gigs', () => {
    const actOne = ['localhost', 'whiteboard', 'thermal', 'labels', 'driver', 'alignment', 'found', 'podcast', 'pitch']
    const actTwo = ['firsthire', 'publicbeta', 'boardbudget', 'incidentreview']
    const pastGigs = ['routine', 'dinner', 'exit', 'theft']
    const jobs = [
      ...actOne.map(id => ({ ...found, id })),
      ...actTwo.map(id => ({ ...found, id })),
      ...pastGigs.map(id => ({ ...gig, id })),
    ]
    const previous = {
      completed: [...actOne, ...pastGigs], discovered: [], position,
      company: companies[1], round: 1, receipt: 'b'.repeat(32), outfit: 'saltlake', angel: 2000,
    }
    localStorage.setItem('return-offer.progress.v1', JSON.stringify(previous))

    for (const [index, id] of actTwo.entries()) {
      const career = new Career(jobs, [])
      expect(career.next?.id).toBe(id)
      expect(career.available.map(job => job.id)).toEqual(expect.arrayContaining([id, ...pastGigs]))
      expect(career.available.some(job => actTwo.slice(index + 1).includes(job.id))).toBe(false)
      expect(career.complete(career.next!, position, position.yaw)).toBe(true)
    }
    const finished = new Career(jobs, [])
    expect(finished.next).toBeUndefined()
    expect(finished.state).toMatchObject({ ...previous, completed: [...previous.completed, ...actTwo] })
    expect(finished.earnings).toBe(pastGigs.length * gig.payout)
  })

  it('plays all 25 story jobs and resumes Act II, III and IV saves at Missions 14, 18 and 22', () => {
    const acts = [
      ['localhost', 'whiteboard', 'thermal', 'labels', 'driver', 'alignment', 'found', 'podcast', 'pitch'],
      ['firsthire', 'publicbeta', 'boardbudget', 'incidentreview'],
      ['morningafter', 'paidpilot', 'renewal', 'notafeature'],
      ['runwayweather', 'secondshift', 'showyourwork', 'seriesaroom'],
      ['acquihirerumor', 'thekeynote', 'termsheetwar', 'returnoffer'],
    ]
    const pastGigs = ['routine', 'dinner', 'exit', 'theft']
    const jobs = [...acts.flatMap(act => act.map(id => ({ ...found, id }))), ...pastGigs.map(id => ({ ...gig, id }))]
    const load = () => new Career(jobs, [])
    let career = load()
    expect(career.mission()).toBeUndefined()
    expect(career.mission(gig)).toBeUndefined()
    expect(career.mission({ ...found, id: 'unknown' })).toBeUndefined()
    let number = 0
    for (const [index, act] of acts.entries()) {
      for (const [stage, id] of act.entries()) {
        const job = career.next!
        expect(job.id).toBe(id)
        expect(career.mission(job)).toEqual({
          number: ++number, total: 25, act: ['Act I', 'Act II', 'Act III', 'Act IV', 'Act V'][index],
          endsAct: stage === act.length - 1,
        })
        expect(career.available.filter(job => job.type === 'story')).toHaveLength(number)
        expect(career.complete(job, position, position.yaw, id === 'termsheetwar')).toBe(true)
      }
      if (index === 1) {
        for (const job of jobs.filter(job => job.type === 'gig')) career.complete(job, position, position.yaw)
        career = load()
        expect(career.next?.id).toBe('morningafter')
        expect(career.state.completed).toEqual([...acts[0], ...acts[1], ...pastGigs])
      }
      if (index === 2) {
        career = load()
        expect(career.next?.id).toBe('runwayweather')
        expect(career.state.completed).toEqual([...acts[0], ...acts[1], ...pastGigs, ...acts[2]])
        expect(career.available.filter(job => job.type === 'gig').every(job => career.done(job))).toBe(true)
        expect(career.available.filter(job => job.type === 'story')).toHaveLength(18)
      }
      if (index === 3) {
        career = load()
        expect(career.next?.id).toBe('acquihirerumor')
        expect(career.state.completed).toEqual([...acts[0], ...acts[1], ...pastGigs, ...acts[2], ...acts[3]])
        expect(career.available.filter(job => job.type === 'gig').every(job => career.done(job))).toBe(true)
        expect(career.available.filter(job => job.type === 'story')).toHaveLength(22)
      }
    }
    const finished = load()
    expect(finished.next).toBeUndefined()
    expect(finished.state.completed).toEqual([...acts[0], ...acts[1], ...pastGigs, ...acts[2], ...acts[3], ...acts[4]])
    expect(finished.state.outcome).toBe('acquired')
    expect(finished.earnings).toBe(gig.payout * pastGigs.length)
    expect(readProgress('{"outcome":"acquired"}').outcome).toBeUndefined()
    expect(readProgress('{"completed":["termsheetwar"],"outcome":"invalid"}').outcome).toBeUndefined()
  })

  it('shows the current deal in Career and its replay row without changing the earned promotion', () => {
    const deal = { ...found, id: 'termsheetwar', promotion: undefined, result: 'Final deal signed' }
    const load = () => new Career([pitch, deal], [])
    const profile = () => {
      const nodes: { tag: string, textContent: string }[] = []
      vi.stubGlobal('document', { createElement(tag: string) {
        const node = { tag, textContent: '', append: vi.fn(), appendChild: vi.fn(), addEventListener: vi.fn(), setAttribute: vi.fn() }
        nodes.push(node)
        return node
      } })
      const saved = localStorage.getItem('return-offer.progress.v1')
      const career = load()
      career.profile(vi.fn())
      expect(career.rank).toBe({ acquired: 'Exited founder', independent: 'Series B founder' }[career.state.outcome!] ?? pitch.promotion)
      expect(localStorage.getItem('return-offer.progress.v1')).toBe(saved)
      return nodes.filter(n => n.tag === 'h2' || n.tag === 'span').map(n => n.textContent.replace(/\s+/g, ' '))
    }
    load().complete(pitch, position, 0)
    const seed = 'Seed-funded founder · Replay'
    expect(profile()).toEqual([pitch.promotion, seed, 'Next mission'])
    load().complete(deal, position, 0, false, { terms: 'team' })
    expect(profile()).toEqual(['Founder / Series B', seed,
      'Independent Series B · You $500,000 · Team $1,500,000 today · Replay'])
    load().complete(deal, position, 0, false, { terms: 'founder' })
    expect(profile()).toEqual(['Founder / Series B', seed,
      'Independent Series B · You $800,000 · Team $1,200,000 in 90 days · Replay'])
    load().complete(deal, position, 0, true, { terms: 'founder' })
    expect(profile()).toEqual(['Founder / Apex acquisition', seed,
      'Apex acquisition · You $3,000,000 · Team $7,000,000 in 90 days · Replay'])
    load().complete(deal, position, 0, true, { terms: 'team' })
    expect(profile()).toEqual(['Founder / Apex acquisition', seed,
      'Apex acquisition · You $2,000,000 · Team $8,000,000 today · Replay'])
    localStorage.setItem('return-offer.progress.v1', JSON.stringify({ completed: [pitch.id, deal.id], outcome: 'acquired' }))
    expect(profile()).toEqual(['Founder / Apex acquisition', seed, 'Strategic exit signed · Replay'])
    expect(load().earnings).toBe(0)
  })

  it('replaces rather than stacks the founder payout on replay and keeps the seed receipt', () => {
    const deal = { ...found, id: 'termsheetwar' }
    const finale = { ...found, id: 'returnoffer' }
    const load = () => new Career([found, pitch, deal, finale, gig], [])
    const funding = { round: 1, raised: 7_800_000, receipt: 'a'.repeat(32) }
    load().complete(found, position, 0, false, { company: companies[0] })
    load().complete(pitch, position, 0, false, funding)
    load().complete(gig, position, 0)
    expect(load().complete(deal, position, 0, true, { terms: 'founder' })).toBe(true)
    expect(load().next).toBe(finale)
    expect(load().state).toMatchObject({ ...funding, outcome: 'acquired', terms: 'founder' })
    expect(load().earnings).toBe(gig.payout + 3_000_000)
    load().complete(finale, position, 0)
    expect(load().complete(deal, position, 0, false, { terms: 'team' })).toBe(false)
    expect(load().state).toMatchObject({ ...funding, best: funding.raised, outcome: 'independent', terms: 'team' })
    expect(load().earnings).toBe(gig.payout + 500_000)
    expect(load().next).toBeUndefined()
  })

  it('keeps old outcomes and ignores missing, invalid, and unearned deal terms', () => {
    const old = { completed: ['termsheetwar'], outcome: 'acquired', discovered: [] }
    expect(readProgress(JSON.stringify(old))).toEqual(old)
    expect(readProgress(JSON.stringify({ ...old, terms: 'both' }))).toEqual(old)
    expect(readProgress(JSON.stringify({ ...old, terms: 'team', completed: [] })).terms).toBeUndefined()
    expect(readProgress(JSON.stringify({ ...old, terms: 'team', outcome: 'neither' })).terms).toBeUndefined()
  })

  it('keeps progress in memory when local storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined)
    const career = resume()
    career.complete(lab, position, 0)
    expect(career.stored).toBe(false)
    expect(career.next).toBe(found)
  })

  it('restores legacy rounds as local scores and preserves the high score after a replay', () => {
    const legacy = { completed: ['found', 'pitch'], company: companies[1], round: 1 }
    const saved = readProgress(JSON.stringify(legacy))
    expect(saved).toMatchObject({ ...legacy, raised: 4_000_000, best: 4_000_000 })
    expect(saved.receipt).toBeUndefined()
    const career = resume()
    career.complete(found, position, 0, false, { company: companies[1] })
    const receipt = 'a'.repeat(32)
    career.complete(pitch, position, 0, false, { round: 1, raised: 7_858_880, receipt })
    expect(resume().state).toMatchObject({ raised: 7_858_880, best: 7_858_880, receipt })
    career.complete(pitch, position, 0, false, { round: 0, raised: 3_310_220 })
    expect(resume().state).toMatchObject({ raised: 3_310_220, best: 7_858_880 })
    expect(resume().state.receipt).toBeUndefined()
    const malformed = readProgress(JSON.stringify({ ...legacy, receipt: '../', raised: -10, best: 900_000_000 }))
    expect(malformed).toEqual(saved)
  })
})
