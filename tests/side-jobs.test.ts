import { generateKeyPairSync, sign, verify } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Campaigns } from '../server/campaigns'
import { Ledger } from '../server/ledger'
import { workerFile } from '../server/replay/build'
import type { ReplayState } from '../server/replay/protocol'
import type { start as startReplay } from '../server/replay/worker'
import type { Progress } from '../src/career'
import { allSideJobsPoints, campaignScore, missionPoints, sideJobCount, totalScore, type MissionRun } from '../src/scoring'
import { batchSize, tick } from '../src/story-input'
import { Pilot } from './side-job-pilot'

const { start } = await import(/* @vite-ignore */ pathToFileURL(workerFile).href) as { start: typeof startReplay }

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const key = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
const now = 1_800_000_000_000
const day = 86_400_000
const idle = [0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]
const ids = ['attendance', 'burrito', 'chairs', 'tip', 'routine', 'dinner', 'exit', 'theft', 'coffeerun',
  'scooter-slalom', 'deck-drop', 'lombard-trial', 'zero-disengagement', 'twin-peaks-drift', 'ferry-dash']
const dispose: (() => void)[] = []

afterEach(() => { for (const close of dispose.splice(0)) close() })

function setup() {
  const ledger = new Ledger(':memory:')
  const scores = new Campaigns(key, 'https://scores.example', ':memory:')
  dispose.push(() => { scores.close(); ledger.close() })
  const { id } = scores.start('owner', now)
  const save = (state: ReplayState, link: string | null = null) =>
    scores['db'].prepare('UPDATE campaigns SET state = ?, link = ? WHERE id = ?').run(JSON.stringify(state), link, id)
  const saved = (): ReplayState => JSON.parse(scores['find']('owner', id).state)
  const clock = { time: now }
  const send = (payload: Record<string, unknown>, owner = 'owner') => {
    const { sequence } = scores.read('owner', id)
    clock.time += 4000
    return scores.play(owner, id, { action: 'play', frames: [idle], sequence, ...payload }, clock.time, ledger)
  }
  const finish = async (job: string) => {
    const { frames, attempt } = record(job, saved().progress)
    for (let i = 0; i < frames.length; i += batchSize) {
      await send({ frames: frames.slice(i, i + batchSize), ...(i ? {} : { action: 'begin', job }) })
    }
    return attempt
  }
  return { scores, ledger, id, save, saved, clock, send, finish }
}

const recorded = new Map<string, { frames: number[][], attempt: MissionRun, text: string }>()
function record(job: string, progress: Progress) {
  const known = recorded.get(job)
  if (known) return known
  const run = start(structuredClone({ ...progress, side: undefined }), job)
  const pilot = new Pilot(run, job)
  const frames: number[][] = []
  const { assignment, input, voice } = run
  while (!assignment!.settled) {
    if (assignment!.status === 'failed' || frames.length > 120 / tick) throw new Error(job + ' never finished')
    const frame = pilot.frame()
    frames.push(frame)
    voice.sync(input.read(frame).cue)
    assignment!.step(tick, 0)
    voice.tick(tick)
  }
  const result = { frames, attempt: run.attempt, text: assignment!.result }
  recorded.set(job, result)
  return result
}

function proof(link: string) {
  const url = new URL(link)
  const [payload, signature] = url.searchParams.get('proof')!.split('.')
  expect(verify(null, Buffer.from('return-offer:finish:v1:' + payload), publicKey, Buffer.from(signature, 'base64url'))).toBe(true)
  const run = JSON.parse(Buffer.from(payload, 'base64url').toString())
  expect(url.pathname).toBe('/score/' + run.id)
  // The public score page accepts exactly these fields.
  expect(Object.keys(run)).toEqual(['v', 'id', 'score', 'bonus', 'activeMs', 'errors', 'missions', 'finishedAt'])
  expect(run).toMatchObject({ v: 1, missions: 25 })
  return run
}

const story = ['localhost', ...Array.from({ length: 23 }, (_, i) => 'story' + i), 'returnoffer']
const storyRuns = Object.fromEntries(story.map(id => [id, { activeMs: 60_000, errors: 1 }]))
const finished = (side?: Progress['side']): ReplayState =>
  ({ phase: 'ready', progress: { completed: [...story], discovered: [], runs: storyRuns, side } })
const sideRuns = (jobs: string[]) => ({ runs: Object.fromEntries(jobs.map(id => [id, { activeMs: 30_000, errors: 0 }])), attempts: {} })

function oldLink(extraMs = 0) {
  // 25 × 30,000 story points, 15 × 50,000 side points and the old sweep bonus.
  const record = { v: 1, id: 'a'.repeat(32), score: 5_400_000, bonus: 600_000,
    activeMs: 1_950_000 + extraMs, errors: 25, missions: 25, finishedAt: now }
  const payload = Buffer.from(JSON.stringify(record)).toString('base64url')
  const signature = sign(null, Buffer.from('return-offer:finish:v1:' + payload), privateKey).toString('base64url')
  return 'https://scores.example/score/' + record.id + '?proof=' + payload + '.' + signature
}

describe('side jobs in the verified score', () => {
  it('has 15, and finishing them all beats a perfect run that skipped one', () => {
    expect(ids).toHaveLength(sideJobCount)
    const perfect = (n: number) => Object.fromEntries(ids.slice(0, n).map(id => [id, { activeMs: 1, errors: 0 }]))
    const slow = Object.fromEntries(ids.map(id => [id, { activeMs: 9e9, errors: 99 }]))
    const flawless = story.map(() => ({ activeMs: 1, errors: 0 }))
    const poor = story.map(() => ({ activeMs: 9e9, errors: 99 }))
    expect(totalScore(poor, { runs: slow, attempts: {} }).score)
      .toBeGreaterThan(totalScore(flawless, { runs: perfect(14), attempts: {} }).score)
    expect(totalScore(flawless)).toEqual(campaignScore(flawless))
  })

  it('stores v62 points rounded per clear and returns the precise score for the same finish', async () => {
    const { save, scores, id } = setup()
    const state = finished()
    state.progress.runs = Object.fromEntries(story.map(job => [job, { activeMs: 60_001, errors: 1 }]))
    const stored = scores['finish'](state, now, null)!
    save(state, stored)
    const shared = proof((await scores.resume('owner', id)).link!)
    expect(shared).toMatchObject({ score: 7_499_925_000, bonus: 187_500, finishedAt: now })
    expect(proof(stored)).toEqual({ ...shared, score: 750_000 })
    expect(scores['find']('owner', id).link).toBe(stored)
  })

  it('rescores a signed save from recorded times without changing its public identity, proof or cash', async () => {
    const { save, scores, id } = setup()
    const original = oldLink(1)
    const state = finished(sideRuns(ids))
    state.progress.runs = { ...storyRuns, localhost: { activeMs: 60_001, errors: 1 } }
    save(state, original)
    const { link } = await scores.resume('owner', id)
    expect(proof(link!)).toEqual({ ...proof(original), score: 53_999_997_000 })
    expect(scores.read('owner', id).link).toBe(link)
    expect(scores['find']('owner', id).link).toBe(original)
    expect(proof(original).score).toBe(5_400_000)
  })

  it('never issues a new proof from an invalid or mismatched old finish', async () => {
    const { save, scores, id } = setup()
    for (const invalid of ['missing', oldLink().split('?')[0], oldLink().replace(/\..{86}$/, '.' + 'A'.repeat(86))]) {
      const state = finished(sideRuns(ids))
      save(state, invalid)
      expect((await scores.resume('owner', id)).link).toBeNull()
      expect(() => scores['finish'](state, now, invalid)).toThrow()
    }
    save(finished(), oldLink())
    expect((await scores.resume('owner', id)).link).toBeNull()
  })

  it.each(ids)('replays %s from its inputs alone', async job => {
    const { save, saved, finish, scores, id } = setup()
    const attempt = { id: 'gate', activeMs: 1234, errors: 2 }
    save({ phase: 'ready', progress: { completed: ['localhost'], discovered: [], runs: { localhost: { activeMs: 9000, errors: 0 } }, attempt } })
    const played = await finish(job)
    const { side, attempt: kept } = saved().progress
    expect(side).toEqual({ runs: { [job]: { activeMs: Math.round(played.activeMs), errors: played.errors } }, attempts: {} })
    expect(missionPoints(side!.runs[job])).toBeGreaterThan(0)
    expect(kept).toEqual(attempt)
    expect(scores.read('owner', id)).toMatchObject({ completed: 1, phase: 'ready', side })
  }, 60_000)

  it.each(ids.slice(8))('explains the course result of %s by the scored time', job => {
    const { attempt, text } = record(job, { completed: ['localhost'], discovered: [] })
    const [, minutes, seconds] = text.match(/(?:(\d+):)?(\d+\.\d+)/)!
    const credit = text.includes('(−2 s for ') ? 2 : 0
    expect(text.includes('Course result ')).toBe(['zero-disengagement', 'twin-peaks-drift', 'ferry-dash'].includes(job))
    const shown = Number(minutes ?? 0) * 60 + Number(seconds) + credit
    expect(Math.abs(shown - attempt.activeMs / 1000), text).toBeLessThan(.07)
  }, 60_000)

  // Plays the recorded inputs. Before the frame that crosses the given gate, it leaves that much time on the clock.
  function rerun(job: string, left?: number, last = false) {
    const { frames } = record(job, { completed: ['localhost'], discovered: [] })
    const begin = () => {
      const run = start({ completed: ['localhost'], discovered: [] }, job)
      const { timer } = (run.assignment as unknown as { course: { timer: { seconds?: number, checkpoint?: number, best?: number } } }).course
      const step = (frame: number[]) => {
        run.voice.sync(run.input.read(frame).cue)
        run.assignment!.step(tick, 0)
        run.voice.tick(tick)
      }
      return { run, timer, step }
    }
    const first = begin()
    let gate = frames.length - 1
    if (!last) for (gate = 0; !first.timer.checkpoint; gate++) first.step(frames[gate])
    if (!last) gate--
    const { run, timer, step } = begin()
    for (const frame of frames.slice(0, gate)) step(frame)
    timer.seconds = left
    step(frames[gate])
    return { status: run.assignment!.status, settled: run.assignment!.settled, checkpoint: timer.checkpoint }
  }

  it.each(['lombard-trial', 'zero-disengagement', 'twin-peaks-drift', 'ferry-dash'])('ends %s when time runs out at a gate', job => {
    expect(rerun(job, tick / 2).status).toBe('failed')
    expect(rerun(job, tick * 1.5)).toMatchObject({ settled: false, checkpoint: 1 })
  }, 60_000)

  it.each(['deck-drop', 'lombard-trial', 'zero-disengagement', 'ferry-dash'])('needs time left on the clock to finish %s', job => {
    expect(rerun(job, tick / 2, true).status).toBe('failed')
    expect(rerun(job, tick * 1.5, true).settled).toBe(true)
  }, 60_000)

  it('keeps an earlier best and counts earlier tries in the score, not in the course time', () => {
    const { frames, attempt: clean, text } = record('ferry-dash', { completed: ['localhost'], discovered: [] })
    const run = start({ completed: ['localhost'], discovered: [],
      side: { runs: {}, attempts: { 'ferry-dash': { activeMs: 5000, errors: 1 } } } }, 'ferry-dash')
    const { timer } = (run.assignment as unknown as { course: { timer: { best?: number } } }).course
    timer.best = 1
    for (const frame of frames) {
      run.voice.sync(run.input.read(frame).cue)
      run.assignment!.step(tick, 0)
      run.voice.tick(tick)
    }
    expect(timer.best).toBe(1)
    expect(run.assignment!.result.split(' · ')[1]).toBe(text.split(' · ')[1])
    expect(run.attempt.activeMs).toBeCloseTo(clean.activeMs + 5000)
    expect(run.attempt.errors).toBe(1)
  }, 60_000)

  it('signs a higher score under the same run ID when side jobs follow the finale', async () => {
    const { save, finish, scores, id, send, saved } = setup()
    const stored = () => proof(scores['find']('owner', id).link!)
    save(finished(), scores['finish'](finished(), now, null))
    const first = scores.read('owner', id).link!
    const before = proof(first)
    expect(before.score).toBe(campaignScore(Object.values(storyRuns)).score)
    expect(stored()).toEqual({ ...before, score: 750_000 })
    // A campaign finished before side jobs counted has no side state and no mission left to play.
    await expect(send({ action: 'begin' })).rejects.toMatchObject({ status: 409 })
    await finish('coffeerun')
    const second = scores.read('owner', id).link!
    const after = proof(second)
    expect(second).not.toBe(first)
    expect(after.id).toBe(before.id)
    const coffee = saved().progress.side!.runs.coffeerun
    const coffeePoints = Math.round(3_000_000_000 / (30_000 + coffee.activeMs + coffee.errors * 10_000))
    expect(after.score).toBe(before.score + missionPoints(coffee))
    expect(stored()).toEqual({ ...after, score: 750_000 + coffeePoints })
    expect(proof(first)).toEqual(before)

    save(finished(sideRuns(ids.filter(job => job !== 'coffeerun'))), second)
    await finish('coffeerun')
    const all = proof(scores.read('owner', id).link!)
    expect(all.id).toBe(before.id)
    expect(all.score).toBeGreaterThan(allSideJobsPoints)
    expect(stored()).toEqual({ ...all, score: 750_000 + 14 * 50_000 + coffeePoints + 3_900_000 })
  }, 60_000)

  it('accepts side jobs on a signed career after more than 90 days away', async () => {
    const { save, finish, scores, id, saved, clock, send } = setup()
    save(finished(), scores['finish'](finished(), now, null))
    const first = scores.read('owner', id).link!
    const before = proof(first)
    clock.time += 91 * day
    scores.start('someone else', clock.time)
    expect(scores.read('owner', id).link).toBe(first)
    await expect(send({ action: 'begin', job: 'tip' }, 'someone else')).rejects.toMatchObject({ status: 404 })
    await finish('coffeerun')
    const second = scores.read('owner', id).link!
    expect(proof(second)).toMatchObject({
      id: before.id, score: before.score + missionPoints(saved().progress.side!.runs.coffeerun),
    })
    expect(proof(first)).toEqual(before)

    // Leaving partway through and coming back later keeps the attempt and the signed score.
    await send({ action: 'begin', job: 'tip' })
    clock.time += 91 * day
    scores['replay'].close()
    expect((await send({})).restart).toMatchObject({ id: 'tip' })
    expect(scores.read('owner', id).link).toBe(second)
  }, 60_000)

  it('still expires an unfinished career after 90 days', async () => {
    const { save, scores, id, saved, clock, send } = setup()
    save({ phase: 'ready', progress: { completed: ['localhost'], discovered: [] } })
    clock.time += 90 * day - 4000
    await send({ action: 'begin', job: 'coffeerun' })
    const state = saved()
    clock.time += 90 * day
    await expect(send({})).rejects.toMatchObject({ status: 410 })
    await expect(send({ action: 'begin', job: 'tip' })).rejects.toMatchObject({ status: 410 })
    expect(saved()).toEqual(state)
    scores.start('someone else', clock.time)
    expect(() => scores.read('owner', id)).toThrow()
  }, 60_000)

  it('credits each side job once', async () => {
    const { save, saved, finish, scores, id, clock, ledger, send } = setup()
    save({ phase: 'ready', progress: { completed: ['localhost'], discovered: [] } })
    await finish('coffeerun')
    const state = saved()
    const { sequence } = scores.read('owner', id)
    // Resending the last batch returns the same answer without playing it again.
    const { frames } = recorded.get('coffeerun')!
    const last = frames.slice(Math.floor((frames.length - 1) / batchSize) * batchSize)
    await scores.play('owner', id, { action: 'play', frames: last, sequence: sequence - 1 }, clock.time, ledger)
    expect(saved()).toEqual(state)
    await expect(send({ action: 'begin', job: 'coffeerun' })).rejects.toMatchObject({ status: 422 })
    await expect(send({ action: 'begin', job: 'toString' })).rejects.toMatchObject({ status: 422 })
    await expect(send({ job: 'tip' })).rejects.toMatchObject({ status: 400 })
    expect(saved()).toEqual(state)
    // Two tabs starting at once: the server takes one.
    const both = await Promise.allSettled([send({ action: 'begin', job: 'tip' }), send({ action: 'begin', job: 'exit' })])
    expect(both.map(result => result.status)).toEqual(['fulfilled', 'rejected'])
    expect(saved().side).toBe('tip')
    await expect(send({ action: 'begin', job: 'exit' }, 'someone else')).rejects.toMatchObject({ status: 404 })
  }, 60_000)

  it('keeps the time and adds an error when a side job is restarted, quit or evicted', async () => {
    const { save, saved, scores, id, send } = setup()
    save({ phase: 'ready', progress: { completed: ['localhost'], discovered: [] } })
    const run = [1, 0, 0, 0, 0, 0, 0, -1, 1, 0, 0]
    const second = Array(60).fill(run)
    await send({ action: 'begin', job: 'coffeerun', frames: second })
    const { activeMs } = saved().progress.side!.attempts.coffeerun
    expect(activeMs).toBeGreaterThan(900)
    await send({ action: 'begin', job: 'coffeerun', frames: second })
    const again = saved().progress.side!.attempts.coffeerun
    expect(again.errors).toBe(1)
    expect(again.activeMs).toBeCloseTo(activeMs * 2)
    scores['replay'].close()
    const evicted = await send({ frames: second })
    expect(evicted.restart).toMatchObject({ id: 'coffeerun', errors: 2 })
    // Going back to the campaign charges the side job once, not the mission.
    await send({ action: 'begin' })
    expect(saved().progress.side!.attempts.coffeerun).toMatchObject({ errors: 2 })
    expect(saved().progress.attempt?.errors).toBe(0)
    expect(scores.read('owner', id).side.runs).toEqual({})
  }, 60_000)
})
