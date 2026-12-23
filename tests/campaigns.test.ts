import { generateKeyPairSync, verify } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Worker } from 'node:worker_threads'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Campaigns } from '../server/campaigns'
import { fundraises } from '../server/http'
import { digest, Invalid, Ledger } from '../server/ledger'
import { Replay } from '../server/replay/client'
import { Career, type Job } from '../src/career'
import { City } from '../src/city'
import { Game } from '../src/game'
import { campaignScore } from '../src/scoring'
import { parkPoint } from '../src/south-park'
import { storyCourse } from '../src/story-course'
import { batchSize, capture, Playback, validFrame } from '../src/story-input'
import type { Controls } from '../src/controls'
import type { Sound } from '../src/sound'

vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const key = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
const viewer = 'https://scores.example'
const idle = [0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]
const begin = { action: 'begin', sequence: 0, frames: [idle] }
const now = 1_800_000_000_000
const dispose: (() => void)[] = []

// Recorded opening: sprint out, verify, dance, collect, return, deliver.
// Running straight takes five hits. The sidesteps in the second take miss them all.
function recording(deliver: number, quit: number, sidesteps: number[][] = []) {
  const use = new Set([721, 853, 1125, deliver])
  const cues = new Set([381, 495, 701, 889, 997, 1145, 1553, 1770, 1867, 2094, quit, deliver + 247, deliver + 354, deliver + 461])
  const sprinting = (i: number) => i < 721 || (i >= 1221 && i < deliver)
  const tape = Array.from({ length: deliver + 462 }, (_, i) => {
    const sprint = Number(sprinting(i))
    const side = sidesteps.find(([from, to]) => i >= from && i < to)?.[2] ?? 0
    return [sprint, side, 0, 0, 0, Number(use.has(i)), 0, -1, sprint, Number(cues.has(i)), 0]
  })
  return { use, cues, sprinting, tape }
}
const { use, cues, sprinting, tape } = recording(3142, 2302)
const dodged = recording(2911, 2302, [
  [1462, 1490, 1], [1653, 1679, -1], [1819, 1845, 1], [2234, 2262, 1], [2314, 2317, 1], [2323, 2324, 1],
  [2326, 2327, 1], [2331, 2333, 1], [2341, 2343, 1], [2351, 2353, 1], [2365, 2366, 1], [2391, 2427, -1],
  [2499, 2502, -1], [2508, 2510, -1], [2516, 2518, -1], [2525, 2526, -1], [2529, 2530, -1], [2535, 2536, -1],
  [2543, 2544, -1], [2609, 2641, 1], [2699, 2704, 1], [2710, 2713, 1], [2717, 2720, 1], [2739, 2742, 1],
  [2751, 2753, 1], [2758, 2759, 1], [2762, 2763, 1], [2765, 2766, 1], [2771, 2773, 1],
])

function setup() {
  const ledger = new Ledger(':memory:')
  const scores = new Campaigns(key, viewer, ':memory:')
  dispose.push(() => { scores.close(); ledger.close() })
  return { scores, ledger }
}

afterEach(() => {
  for (const close of dispose.splice(0)) close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('campaign verification', () => {
  it('discards the queued retry when its preceding upload requests a restart', async () => {
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const status = { id: 'a'.repeat(32), phase: 'running', sequence: 1, completed: 0, performance: career.performance }
    const sound = { endedCues: 0 } as Sound
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json({ ...status, restart: { id: job.id, activeMs: 2000, errors: 1 } }))
      .mockRejectedValueOnce(new Error('Late batch'))
      .mockRejectedValue(new Error('Stale request'))
    vi.stubGlobal('fetch', fetch)
    await campaign.connect(career)
    campaign.begin(job, career, sound)
    campaign['action'] = 'play'
    campaign['frames'] = Array(batchSize).fill(idle)
    campaign.flush(sound)
    const first = campaign.uploaded
    campaign['frames'] = [idle]
    campaign.flush(sound, 'running')
    const stale = campaign.uploaded
    await first
    expect(campaign.needsRestart).toBe(true)
    campaign.begin(job, career, sound)
    await stale
    expect(campaign.recording).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('keeps verification when a newer acknowledgement overtakes a lost one', async () => {
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const { scores } = setup()
    const started = scores.start('owner', now)
    const sound = { endedCues: 0 } as Sound
    let committed = 0
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (!init.body || init.body === '{}') return Response.json({ ...started, sequence: committed })
      const { sequence } = JSON.parse(String(init.body))
      if (sequence !== committed) return new Response(null, { status: 409 })
      committed++
      if (sequence === 0) throw new Error('Acknowledgement lost')
      return Response.json({ ...started, sequence: committed, phase: 'running' })
    })
    await campaign.connect(career)
    campaign.begin(job, career, sound)
    for (let i = 0; i < 2; i++) {
      campaign['frames'] = Array(batchSize).fill(idle)
      campaign.flush(sound)
    }
    await campaign.uploaded
    expect(committed).toBe(2)
    expect(campaign.recording).toBe(true)
    expect(campaign['status']?.sequence).toBe(2)
  })

  it('keeps 33 concurrent players running and charges only a voluntary restart', async () => {
    const { scores, ledger } = setup()
    const players = Array.from({ length: 33 }, (_, i) => {
      const owner = 'player-' + i
      const { id } = scores.start(owner, now)
      return (sequence: number, action: string) => scores.play(owner, id,
        { action, sequence, frames: Array(60).fill(idle) }, now + (sequence + 1) * 1000, ledger)
    })
    await Promise.all(players.map(send => send(0, 'begin')))
    const continued = await Promise.all(players.map(send => send(1, 'play')))
    expect(continued.filter(status => status.restart).map(status => status.restart)).toEqual([])
    expect(continued.filter(status => status.sequence === 2 && status.phase === 'running')).toHaveLength(33)
    await players[0](2, 'begin')
    const saved = scores['db'].prepare('SELECT state FROM campaigns WHERE id = ?')
    const attempts = continued.map(({ id }) => JSON.parse(String(saved.get(id)!.state)).progress.attempt)
    expect(attempts[0].activeMs).toBeCloseTo(3000)
    expect(attempts[0].errors).toBe(1)
    for (const attempt of attempts.slice(1)) {
      expect(attempt.activeMs).toBeCloseTo(2000)
      expect(attempt.errors).toBe(0)
    }
  }, 30_000)

  it('defers excess starts, reclaiming only idle slots and forgiving only the displaced attempt', async () => {
    const { scores, ledger } = setup()
    const players = Array.from({ length: 65 }, (_, i) => {
      const owner = 'player-' + i
      const { id } = scores.start(owner, now)
      return {
        send: (sequence: number, action: string, time: number) => scores.play(owner, id,
          { action, sequence, frames: Array(60).fill(idle) }, now + time, ledger),
        resume: () => scores.resume(owner, id),
        erase: () => scores.erase(owner, ledger),
      }
    })
    const first = players[0], next = players[1], extra = players[64]
    await Promise.all(players.slice(0, 64).map(player => player.send(0, 'begin', 1000)))
    await expect(extra.send(0, 'begin', 2000)).rejects.toMatchObject({ status: 429 })
    expect(await extra.resume()).toMatchObject({ sequence: 0, phase: 'ready' })
    await first.send(1, 'begin', 2000)
    const later = 10 * 60_000 + 1000
    await expect(extra.send(0, 'begin', later - 1)).rejects.toMatchObject({ status: 429 })
    const [started, lost] = await Promise.all([extra.send(0, 'begin', later), next.send(1, 'play', later)])
    expect(started).toMatchObject({ phase: 'running', sequence: 1 })
    expect(lost).toMatchObject({ phase: 'running', sequence: 1, forgiven: true, restart: { errors: 0 } })
    expect(lost.restart?.activeMs).toBeCloseTo(1000)
    expect(await next.resume()).toEqual(lost)
    expect(await first.send(2, 'play', later)).toMatchObject({ sequence: 3, forgiven: false })
    extra.erase()
    expect(await next.send(1, 'begin', later)).toMatchObject({ sequence: 2, forgiven: false })
    const resumed = await next.resume()
    expect(resumed.restart?.activeMs).toBeCloseTo(2000)
    expect(resumed.restart?.errors).toBe(1)
  }, 30_000)

  it('can restart an evicted mission from the committed counters and sequence', async () => {
    const { scores, ledger } = setup()
    const { id } = scores.start('owner', now)
    const first = await scores.play('owner', id, { ...begin, frames: Array(60).fill(idle) }, now + 1000, ledger)
    scores['replay'].close()
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const sound = { endedCues: 0 } as Sound
    career.state.campaign = id
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (!init.body) return Response.json(first)
      const payload = JSON.parse(String(init.body))
      return Response.json(await scores.play('owner', id, payload, now + 4000, ledger))
    })
    await campaign.connect(career)
    campaign.begin(job, career, sound)
    campaign['action'] = 'play'
    campaign['frames'] = [idle]
    campaign.flush(sound, 'running')
    await campaign.uploaded
    expect(campaign.online).toBe(true)
    expect(campaign.needsRestart).toBe(true)
    career.state.attempt = { id: job.id, activeMs: 1500, errors: 0 }
    campaign.begin(job, career, sound)
    expect(career.state.attempt.activeMs).toBeCloseTo(1000)
    expect(career.state.attempt.errors).toBe(1)
    expect(campaign.needsRestart).toBe(false)
    campaign['frames'] = [idle]
    campaign.flush(sound, 'running')
    await campaign.uploaded
    expect(scores.read('owner', id)).toMatchObject({ sequence: 2, phase: 'running' })
  }, 30_000)

  it('dispatches the closing keepalive while the previous upload is still replaying', async () => {
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const { scores, ledger } = setup()
    const started = scores.start('owner', now)
    const sound = { endedCues: 0 } as Sound
    const controls = { forward: 0, side: 0, turn: 0, lookX: 0, lookY: 0, sprint: false,
      pressed: () => false, down: () => false } as unknown as Controls
    const uploads: Promise<ReturnType<Campaigns['read']>>[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url === './api/campaigns') return Response.json(started)
      expect(init.keepalive).toBe(true)
      const upload = scores.play('owner', started.id, JSON.parse(String(init.body)), now + 4000, ledger)
      uploads.push(upload)
      return Response.json(await upload)
    })
    await campaign.connect(career)
    campaign.begin(job, career, sound)
    for (let i = 0; i < batchSize; i++) campaign.input(controls, sound)
    campaign.flush(sound)
    await Promise.resolve()
    campaign.input(controls, sound)
    campaign.flush(sound, 'running')
    expect(uploads).toHaveLength(2)
    await expect(scores.resume('other', started.id)).rejects.toMatchObject({ status: 404 })
    const resumed = await scores.resume('owner', started.id)
    expect(resumed).toMatchObject({ sequence: 2, restart: { id: job.id, errors: 1 } })
    expect(resumed.restart?.activeMs).toBeCloseTo((batchSize + 1) * 1000 / 60)
    await Promise.all(uploads)
    await campaign.uploaded
    expect(scores.read('owner', started.id)).toMatchObject({ sequence: 2, phase: 'running' })
    expect(campaign.online).toBe(true)
  }, 30_000)

  // The worker loads the city before its first replay. Hold it there while batches arrive.
  async function coldStart() {
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const { scores, ledger } = setup()
    const started = scores.start('owner', now)
    const sound = { endedCues: 0 } as Sound
    const replay = Replay.prototype.play
    const replayed: number[] = []
    const refused: number[] = []
    let warm = () => {}
    const starting = new Promise<void>(resolve => { warm = resolve })
    vi.spyOn(Replay.prototype, 'play').mockImplementation(async function (this: Replay, request) {
      await starting
      replayed.push(request.batch.sequence)
      return replay.call(this, request)
    })
    const clock = { time: now, late: -1 }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url === './api/campaigns') return Response.json(started)
      const payload = JSON.parse(String(init.body))
      const time = clock.time
      if (payload.sequence === clock.late) {
        clock.late = -1
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      try {
        return Response.json(await scores.play('owner', started.id, payload, time, ledger))
      } catch (error) {
        if (!(error instanceof Invalid)) throw error
        refused.push(error.status)
        return new Response(null, { status: error.status })
      }
    })
    await campaign.connect(career)
    campaign.begin(job, career, sound)
    const upload = (frames = batchSize, end?: 'running') => {
      campaign['frames'] = Array(frames).fill(idle)
      clock.time += Math.ceil(frames * 1000 / 60)
      campaign.flush(sound, end)
    }
    return { job, campaign, scores, ledger, id: started.id, clock, replayed, refused, upload, warm }
  }

  it.each([3, 6])('keeps verification when %i batches overlap on a freshly started server', async count => {
    const { campaign, scores, id, replayed, refused, upload, warm } = await coldStart()
    for (let i = 0; i < count; i++) upload()
    // Outlast the client's one-second retry while the first batch is still replaying.
    await new Promise(resolve => setTimeout(resolve, 1500))
    warm()
    await campaign.uploaded
    expect(campaign.online).toBe(true)
    expect(refused).toEqual([])
    // Later batches still fit the server's real-time limit.
    upload()
    await campaign.uploaded
    expect(campaign.recording).toBe(true)
    expect(refused).toEqual([])
    expect(replayed).toEqual(Array.from({ length: count + 1 }, (_, i) => i))
    const resumed = await scores.resume('owner', id)
    expect(resumed).toMatchObject({ sequence: count + 1, phase: 'running' })
    expect(resumed.restart?.activeMs).toBeCloseTo((count + 1) * batchSize * 1000 / 60)
  }, 30_000)

  it('waits for earlier batches before retrying one that overtook them', async () => {
    const { campaign, scores, id, clock, replayed, refused, upload, warm } = await coldStart()
    upload()
    clock.late = 1
    for (let i = 0; i < 3; i++) upload()
    await new Promise(resolve => setTimeout(resolve, 1500))
    expect(refused).toEqual([409, 409])
    warm()
    await campaign.uploaded
    expect(campaign.online).toBe(true)
    expect(replayed).toEqual([0, 1, 2, 3])
    expect(scores.read('owner', id)).toMatchObject({ sequence: 4, phase: 'running' })
  }, 30_000)

  it('keeps every batch and charges one error when the page closes during a slow first replay', async () => {
    const { job, campaign, scores, id, refused, upload, warm } = await coldStart()
    for (let i = 0; i < 3; i++) upload()
    upload(60, 'running')
    const reload = scores.resume('owner', id)
    warm()
    const activeMs = (3 * batchSize + 60) * 1000 / 60
    for (const resumed of [await reload, await scores.resume('owner', id)]) {
      expect(resumed).toMatchObject({ sequence: 4, restart: { id: job.id, errors: 1 } })
      expect(resumed.restart?.activeMs).toBeCloseTo(activeMs)
    }
    await campaign.uploaded
    expect(campaign.online).toBe(true)
    expect(refused).toEqual([])
  }, 30_000)

  it.each([
    ['the closing batch', 2, false], ['the clearing batch', 2, true],
    ['every batch', 0, false], ['every batch and the clear', 0, true],
  ] as const)('resumes from the server after losing %s', async (_, accepted, cleared) => {
    const { job, campaign, scores, id, clock, upload, warm } = await coldStart()
    warm()
    for (let i = 0; i < accepted; i++) upload()
    await campaign.uploaded
    campaign['status'] = undefined
    // The page counted input and an error that never reached the server.
    const next = { id: 'next', type: 'story' } as Job
    const career = new Career([job, next], [])
    career.state.campaign = id
    if (cleared) Object.assign(career.state, { completed: [job.id], runs: { [job.id]: { activeMs: 8000, errors: 0 } } })
    else career.state.attempt = { id: job.id, activeMs: 8000, errors: 1 }
    const { fetch } = globalThis
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) =>
      init.body ? fetch(url, init) : Response.json(await scores.resume('owner', id)))
    const verified = () => JSON.parse(scores['find']('owner', id).state).progress.attempt
    await career.campaign.connect(career)
    expect(career.next).toBe(job)
    const attempt = career.startAttempt(job)
    expect(attempt).toMatchObject({ id: job.id, errors: accepted ? 1 : 0 })
    expect(attempt.activeMs).toBeCloseTo(accepted * 3000)
    clock.time += 3000
    career.campaign.begin(job, career, { endedCues: 0 } as Sound)
    career.campaign['frames'] = Array(batchSize).fill(idle)
    career.campaign.flush({ endedCues: 0 } as Sound)
    await career.campaign.uploaded
    expect(career.campaign.online).toBe(true)
    expect(verified()).toMatchObject({ id: job.id, errors: accepted ? 1 : 0 })
    expect(verified().activeMs).toBeCloseTo((accepted + 1) * 3000)
  }, 30_000)

  // Play in real time against a slow first replay, with the client's own request timeouts.
  async function slowStart(count: number, deliver: (sequence: number, attempt: number) => 'lost' | 'unanswered' | number,
    firstReplay = 14_000, end?: 'running', frame = idle) {
    vi.useFakeTimers({ now })
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms)
      return controller.signal
    })
    const job = { id: 'localhost', type: 'story' } as Job
    const career = new Career([job], [])
    const { campaign } = career
    const { scores, ledger } = setup()
    const started = scores.start('owner', now)
    const sound = { endedCues: 0 } as Sound
    const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
    const replayed: number[] = []
    const statuses: number[] = []
    const attempts = new Map<number, number>()
    vi.spyOn(Replay.prototype, 'play').mockImplementation(async ({ batch, progress }) => {
      await wait(batch.sequence ? 20 : firstReplay)
      replayed.push(batch.sequence)
      return { progress, phase: 'running', playing: true }
    })
    const serve = async (url: string, init: RequestInit) => {
      if (url === './api/campaigns') return Response.json(started)
      if (!init.body) return Response.json(await scores.resume('owner', started.id))
      const payload = JSON.parse(String(init.body))
      const attempt = (attempts.get(payload.sequence) ?? 0) + 1
      attempts.set(payload.sequence, attempt)
      const delivery = deliver(payload.sequence, attempt)
      if (delivery === 'lost') throw new TypeError('Failed to fetch')
      if (typeof delivery === 'number') await wait(delivery)
      const result = scores.play('owner', started.id, payload, Date.now(), ledger)
      if (delivery === 'unanswered') {
        void result.catch(() => {})
        throw new TypeError('Failed to fetch')
      }
      try { return Response.json(await result) } catch (error) {
        if (!(error instanceof Invalid)) throw error
        statuses.push(error.status)
        return new Response(null, { status: error.status })
      }
    }
    // A timeout ends the client's wait, not the server's work. Browsers
    // refuse keepalive bodies beyond 64 KiB in flight.
    let inFlight = 0
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const size = init.keepalive ? String(init.body).length : 0
      if (inFlight + size > 65_536) throw new TypeError('Failed to fetch')
      inFlight += size
      try {
        return await Promise.race([serve(url, init), new Promise((_, reject) =>
          init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))])
      } finally { inFlight -= size }
    })
    try {
      await campaign.connect(career)
      campaign.begin(job, career, sound)
      for (let i = 0; i < count; i++) {
        await vi.advanceTimersByTimeAsync(3000)
        campaign['frames'] = Array(batchSize).fill(frame)
        campaign.flush(sound, i === count - 1 ? end : undefined)
      }
      const reloaded = new Career([job], [])
      const waiting = vi.fn()
      if (end) {
        // The old page can't retry once it closes.
        campaign['status'] = undefined
        await vi.advanceTimersByTimeAsync(500)
        reloaded.state.campaign = started.id
        void reloaded.campaign.connect(reloaded, waiting)
      }
      await vi.advanceTimersByTimeAsync(60_000)
      await campaign.uploaded
      return { campaign, reloaded, waiting, replayed, statuses, row: scores.read('owner', started.id) }
    } finally {
      vi.useRealTimers()
    }
  }

  it.each([
    ['a lost upload', (sequence: number, attempt: number) => sequence === 1 && attempt === 1 ? 'lost' as const : 0],
    ['a lost first response', (sequence: number, attempt: number) => sequence === 0 && attempt === 1 ? 'unanswered' as const : 0],
    ['a lost later response', (sequence: number, attempt: number) => sequence === 1 && attempt === 1 ? 'unanswered' as const : 0],
    ['a late first batch', (sequence: number) => sequence === 0 ? 10_000 : 0],
    ['a late second batch', (sequence: number) => sequence === 1 ? 10_000 : 0],
  ])('keeps verification through %s during a slow first replay', async (_, deliver) => {
    const { campaign, replayed, row } = await slowStart(8, deliver)
    expect(campaign.online).toBe(true)
    expect(campaign.recording).toBe(true)
    expect(replayed).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(row).toMatchObject({ sequence: 8, phase: 'running' })
  })

  it.each([21_000, 25_000, 29_000])('keeps verification when the first replay outlasts the upload timeout at %i ms', async ms => {
    const { campaign, replayed, row } = await slowStart(12, () => 0, ms)
    expect(campaign.online).toBe(true)
    expect(campaign.recording).toBe(true)
    expect(replayed).toEqual(Array.from({ length: 12 }, (_, i) => i))
    expect(row).toMatchObject({ sequence: 12, phase: 'running' })
  })

  it.each([[14_000, 3], [25_000, 8], [29_000, 10]])('reconnects after a reload during a %i ms first replay with %i batches', async (ms, count) => {
    const { reloaded, waiting, replayed } = await slowStart(count, () => 0, ms, 'running')
    expect(replayed).toEqual(Array.from({ length: count }, (_, i) => i))
    expect(reloaded.campaign.online).toBe(true)
    expect(reloaded.campaign['status']?.sequence).toBe(count)
    expect(waiting).toHaveBeenCalledOnce()
  })

  it('explains the wait only when reconnecting is slow', async () => {
    const { reloaded, waiting } = await slowStart(3, () => 0, 20, 'running')
    expect(reloaded.campaign.online).toBe(true)
    expect(waiting).not.toHaveBeenCalled()
  })

  it('keeps verification when touch input fills the browser keepalive budget', async () => {
    const analog = 0.12345678901234568
    const touch = [analog, analog, 0, analog, analog, 0, 0, -1, 0, 0, 0, analog, analog, analog, analog, 0, 390, 844]
    const { campaign, replayed } = await slowStart(12, () => 0, 29_000, undefined, touch)
    expect(campaign.recording).toBe(true)
    expect(replayed).toEqual(Array.from({ length: 12 }, (_, i) => i))
    // Without room for the closing batch, a reload resumes from the one before it.
    const { reloaded, row } = await slowStart(6, () => 0, 29_000, 'running', touch)
    expect(reloaded.campaign.online).toBe(true)
    expect(row.sequence).toBe(5)
  })

  it('resends a lost upload before later batches need to wait for it', async () => {
    const { statuses } = await slowStart(5, (sequence, attempt) => sequence === 1 && attempt === 1 ? 'lost' : 0)
    expect(statuses).toEqual([])
  })

  it('stops verification when an upload keeps failing', async () => {
    const { campaign, replayed } = await slowStart(3, sequence => sequence === 1 ? 'lost' : 0)
    expect(campaign.online).toBe(false)
    expect(campaign.recording).toBe(false)
    expect(replayed).toEqual([0])
  })

  it('gives a new worker longer for its first replay', async () => {
    vi.useFakeTimers()
    const post = vi.spyOn(Worker.prototype, 'postMessage').mockImplementation(() => {})
    const worker = new Replay()
    const request = { id: 'a', progress: { completed: [], discovered: [] }, phase: 'ready' } as unknown as Parameters<Replay['play']>[0]
    try {
      const first = worker.play(request)
      await vi.advanceTimersByTimeAsync(29_000)
      worker['worker']!.emit('message', { phase: 'running' })
      await expect(first).resolves.toMatchObject({ phase: 'running' })
      const second = expect(worker.play(request)).rejects.toMatchObject({ status: 503 })
      await vi.advanceTimersByTimeAsync(15_000)
      await second
      expect(post).toHaveBeenCalledTimes(2)
    } finally {
      worker.close()
      vi.useRealTimers()
    }
  })

  it('queues only consecutive batches, up to a limit, at their arrival time', async () => {
    const { scores, ledger, id, replayed, warm } = await coldStart()
    const send = (sequence: number, time: number, frames = batchSize) => scores.play('owner', id,
      { action: sequence ? 'play' : 'begin', sequence, frames: Array(frames).fill(idle) }, time, ledger)
    const at = (sequence: number) => now + (sequence + 1) * 3000
    const queued = [send(0, at(0)), send(1, at(1))]
    for (const sequence of [0, 1, 3]) await expect(send(sequence, at(3))).rejects.toMatchObject({ status: 409 })
    for (let i = 2; i < 12; i++) queued.push(send(i, at(i)))
    await expect(send(12, at(12))).rejects.toMatchObject({ status: 409 })
    warm()
    await Promise.all(queued)
    expect(replayed).toEqual(Array.from({ length: 12 }, (_, i) => i))
    // Queueing doesn't let inputs run faster than real time.
    const rushed = [send(12, at(12)), send(13, at(12)), send(14, at(12))]
    const results = await Promise.allSettled(rushed)
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected', 'rejected'])
    expect(results[1]).toMatchObject({ reason: { status: 429 } })
    expect(scores.read('owner', id)).toMatchObject({ sequence: 13 })
  }, 30_000)

  it('binds bids to the owner and pitch, not the name chosen before a Startup replay', async () => {
    vi.stubGlobal('document', undefined)
    const { Fundraiser } = await import('../server/replay/headless')
    const { ledger } = setup()
    const { id } = ledger.start('owner', 'SyncHole', now)
    ledger.play('owner', id, 'demo', 'U', now)
    const replay = new Fundraiser()
    replay.play('demo', 'U')
    replay.acknowledge(ledger.pitch('owner', id))
    expect(replay.pending).toBe(false)
    expect(() => ledger.pitch('other', id)).toThrow(Invalid)
    const other = ledger.start('owner', 'SyncHole', now)
    replay.play('traction', 'URD')
    expect(() => replay.acknowledge(ledger.pitch('owner', other.id))).toThrow('Pitch mismatch')
    expect(() => replay.acknowledge(ledger.pitch('owner', id))).toThrow('Pitch moves mismatch')
  })

  it('blocks the South Park tree on the walk to Kim without loading the rendered landmarks', async () => {
    const city = await City.load(async path => new Response(await readFile('public/' + path)))
    const course = storyCourse(city)
    expect(course.scenery(parkPoint(12, -2.9), .32, 0)).toBe(true)
  })

  it('never submits save data and refuses a rewound or modified save even with the right handle', async () => {
    const job = { id: 'returnoffer', type: 'story' } as Job
    const run = { activeMs: 3000, errors: 1 }
    const campaign = 'c'.repeat(32)
    const state = { campaign, completed: [job.id], runs: { returnoffer: run } }
    const status = { id: campaign, completed: 1, performance: campaignScore([run]) }
    const fetch = vi.fn(async () => Response.json(status))
    vi.stubGlobal('fetch', fetch)
    async function load(save: object) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(save) })
      const career = new Career([job], [])
      await career.campaign.connect(career)
      return career.campaign.online
    }
    expect(await load({ completed: [job.id] })).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
    expect(await load({ ...state, completed: [] })).toBe(false)
    expect(await load({ ...state, runs: {} })).toBe(false)
    expect(await load({ ...state, runs: { returnoffer: { ...run, errors: 0 } } })).toBe(false)
    expect(await load(state)).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(4)
    for (const args of fetch.mock.calls) {
      expect(args).toEqual(['./api/campaigns/' + campaign, { signal: expect.any(AbortSignal) }])
    }
  })

  it('replays analog and one-shot input without turning a held drag into new gestures', () => {
    const controls = {
      forward: .36, side: -.7, sprint: true, turn: -1, lookX: .1, lookY: -.07, choice: 2,
      pressed: (code: string) => code === 'ArrowUp', down: (code: string) => code === 'KeyE',
      swipe: { id: 7, startX: .3, startY: .2, x: .4, y: .3 },
      dragArea: { width: 250, height: 140 },
    } as unknown as Controls
    const input = new Playback()
    const frame = capture(controls, 0, false)
    expect(validFrame(frame)).toBe(true)
    input.read(frame)
    expect(input.steering).toBe(-.7)
    expect(input.choice).toBe(2)
    expect(input.pressed('KeyW', 'ArrowUp')).toBe(true)
    expect(input.down('KeyE', 'Enter')).toBe(true)
    const swipe = input.swipe
    controls.swipe!.x = .75
    input.read(capture(controls, 0, false))
    expect(input.swipe).toBe(swipe)
    expect(input.swipe?.x).toBe(.75)
  })

  it('does not accept totals, saves, mission IDs, impossible controls or a different owner', async () => {
    const { scores, ledger } = setup()
    const api = fundraises(undefined, ledger, scores)
    const server = createServer((req, res) => { void api.handle(req, res, () => res.end()) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    dispose.push(() => server.close())
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing listener')
    const url = 'http://127.0.0.1:' + address.port + '/api/campaigns'
    let cookie = ''
    const post = (path: string, data: object) => fetch(path, {
      method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    })
    const response = await post(url, {})
    expect(response.status).toBe(201)
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    const start = await response.json()
    const path = url + '/' + start.id
    expect(start.link).toBeNull()
    expect((await fetch(path)).status).toBe(404)
    expect((await post(path, begin)).status).toBe(404)
    cookie = response.headers.get('set-cookie')!.split(';')[0]
    for (const claim of [{ score: 2500000 }, { activeMs: 1 }, { errors: 0 }, { id: 'returnoffer' },
      { displaced: true }, { forgiven: true }, { now: now + 600_000 }, { evicted: { id: start.id, sequence: 0 } },
      { completed: Array(25).fill('done') }, { runs: {} }, { frames: [] }, { frames: [idle.concat(999)] },
      { frames: [[2, ...idle.slice(1)]] }, { frames: Array(batchSize + 1).fill(idle) }]) {
      expect((await post(path, { ...begin, ...claim })).status).toBe(400)
    }
    expect((await post(path, { ...begin, sequence: 1 })).status).toBe(409)
    expect((await post(path, { ...begin, pitch: ledger.start('other', 'SyncHole', now).id })).status).toBe(404)
    expect((await fetch(path, { headers: { cookie } })).headers.get('cache-control')).toContain('no-store')
    expect(validFrame([NaN, ...idle.slice(1)])).toBe(false)
    expect(validFrame([...idle, 0, 0, 0, Infinity, 1, 640, 360])).toBe(false)
  })

  it('erases campaigns and pitches only for the confirming browser cookie', async () => {
    const { scores, ledger } = setup()
    const api = fundraises(undefined, ledger, scores)
    const server = createServer((req, res) => { void api.handle(req, res, () => res.end()) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    dispose.push(() => server.close())
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing listener')
    const url = 'http://127.0.0.1:' + address.port + '/api/history/erase'
    const cookie = 'ro_founder=' + '1'.repeat(64)
    const owner = digest('1'.repeat(64))
    const other = digest('2'.repeat(64))
    const run = scores.start(owner, now)
    const second = scores.start(owner, now)
    const otherRun = scores.start(other, now)
    const pitch = ledger.start(owner, 'SyncHole', now)
    const otherPitch = ledger.start(other, 'SyncHole', now)
    const post = (data: object, headers: Record<string, string> = {}) => fetch(url, {
      method: 'POST', headers: { cookie, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
    })
    const confirmed = { confirm: 'erase' }
    expect((await fetch(url, { headers: { cookie } })).status).toBe(405)
    expect((await post({})).status).toBe(400)
    expect((await post({ ...confirmed, owner: other })).status).toBe(400)
    expect((await post(confirmed, { 'Content-Type': 'text/plain' })).status).toBe(415)
    expect((await post(confirmed, { 'Sec-Fetch-Site': 'same-site' })).status).toBe(403)
    expect((await post(confirmed, { Origin: 'https://another.example' })).status).toBe(403)
    expect(await (await post(confirmed, { cookie: '' })).json()).toEqual({ erased: true, scope: 'local' })
    expect(scores.read(owner, run.id)).toEqual(run)
    expect(ledger.pitch(owner, pitch.id).id).toBe(pitch.id)
    const response = await post(confirmed)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toEqual({ erased: true, scope: 'player' })
    expect(() => scores.read(owner, run.id)).toThrow(Invalid)
    expect(() => scores.read(owner, second.id)).toThrow(Invalid)
    expect(() => ledger.pitch(owner, pitch.id)).toThrow(Invalid)
    expect((await post(confirmed)).status).toBe(200)
    expect(scores.read(other, otherRun.id)).toEqual(otherRun)
    expect(ledger.pitch(other, otherPitch.id).id).toBe(otherPitch.id)
    expect(scores.start(owner, now).id).not.toBe(run.id)
  })

  it('rolls back campaign removal if deleting the player’s raises fails', () => {
    const { scores, ledger } = setup()
    const run = scores.start('owner', now)
    const pitch = ledger.start('owner', 'SyncHole', now)
    ledger['db'].exec("CREATE TRIGGER stop BEFORE DELETE ON raises BEGIN SELECT RAISE(ABORT, 'blocked'); END")
    const forget = vi.spyOn(Replay.prototype, 'forget')
    expect(() => scores.erase('owner', ledger)).toThrow('blocked')
    expect(scores.read('owner', run.id)).toEqual(run)
    expect(ledger.pitch('owner', pitch.id).id).toBe(pitch.id)
    expect(forget).not.toHaveBeenCalled()
    ledger['db'].exec('DROP TRIGGER stop')
    scores.erase('owner', ledger)
    expect(forget).toHaveBeenCalledWith([run.id])
  })

  it('cannot restore a deleted campaign from an in-flight replay', async () => {
    const { scores, ledger } = setup()
    const { id } = scores.start('owner', now)
    vi.spyOn(Replay.prototype, 'play').mockResolvedValueOnce({
      phase: 'running', progress: { completed: [], discovered: [] },
    })
    const upload = scores.play('owner', id, begin, now, ledger)
    scores.erase('owner', ledger)
    await expect(upload).rejects.toMatchObject({ status: 409 })
    await expect(scores.resume('owner', id)).rejects.toMatchObject({ status: 404 })
  })

  it('replays the actual opening at 60 Hz, retaining interrupted time and charging a restart', async () => {
    const { scores, ledger } = setup()
    const { id } = scores.start('owner', now)
    const send = (batch: object, time: number) => scores.play('owner', id, { ...batch }, time, ledger)
    const first = { ...begin, frames: Array(60).fill(idle) }
    await expect(send(first, now)).rejects.toMatchObject({ status: 429 })
    const interrupted = await send(first, now + 1000)
    expect(interrupted).toMatchObject({ sequence: 1, completed: 0, phase: 'running', link: null })
    expect(await send(first, now + 1000)).toEqual(interrupted)
    await expect(send(begin, now + 1000)).rejects.toMatchObject({ status: 409 })

    let result = interrupted
    for (let i = 0; i < tape.length; i += batchSize) {
      result = await send({ action: i ? 'play' : 'begin', sequence: result.sequence,
        frames: tape.slice(i, i + batchSize) }, now + 1000 + Math.ceil((i + batchSize) * 1000 / 60))
    }
    expect(result).toMatchObject({ completed: 1, phase: 'ready', link: null,
      performance: { activeMs: 47317, errors: 6 } })
    await expect(send({ ...begin, action: 'play', sequence: result.sequence }, now + 70_000)).rejects.toBeInstanceOf(Invalid)
  }, 30_000)

  it('verifies a clean delivery and charges no errors for dodging every hazard', async () => {
    const { scores, ledger } = setup()
    let result = scores.start('owner', now)
    for (let i = 0; i < dodged.tape.length; i += batchSize) {
      result = await scores.play('owner', result.id, { action: i ? 'play' : 'begin', sequence: result.sequence,
        frames: dodged.tape.slice(i, i + batchSize) }, now + Math.ceil((i + batchSize) * 1000 / 60), ledger)
    }
    expect(result).toMatchObject({ completed: 1, phase: 'ready', performance: { errors: 0 } })
    expect(result.performance.activeMs).toBe(42_467)
  }, 30_000)

  it.each(['none', 'cached', 'unload'])('restarts after eviction on the final upload (pagehide: %s)', async hide => {
    const position = { x: 3454, z: -5421, yaw: 1.5 }
    const first: Job = { ...position, id: 'localhost', name: 'Localhost', type: 'story', area: 'SoMa',
      payout: 500, brief: '', result: '' }
    const resume = () => new Career([first, { ...first, id: 'whiteboard' }], [])
    const { scores, ledger } = setup()
    const store = new Map<string, string>()
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) })
    const career = resume()
    const { campaign } = career
    const started = scores.start('owner', now)
    const sound = { endedCues: 0 } as Sound
    let time = now
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (!init.body) return Response.json(await scores.resume('owner', started.id))
      if (init.body === '{}') return Response.json(started)
      return Response.json(await scores.play('owner', started.id, JSON.parse(String(init.body)), time, ledger))
    })
    await campaign.connect(career)
    const attempt = career.startAttempt(first)
    campaign.begin(first, career, sound)
    const controls = { forward: 0, side: 0, turn: 0, lookX: 0, lookY: 0, sprint: false,
      pressed: (_key: string) => false, down: () => false }
    for (let i = 0; i < 3603; i++) {
      controls.forward = Number(sprinting(i))
      controls.sprint = !!controls.forward
      controls.pressed = key => key === 'KeyE' && use.has(i)
      if (cues.has(i)) sound.endedCues++
      campaign.input(controls as unknown as Controls, sound)
      if ((i + 1) % batchSize === 0) {
        time = now + Math.ceil((i + 1) * 1000 / 60)
        campaign.flush(sound)
        await campaign.uploaded
        expect(campaign.online).toBe(true)
      }
    }
    expect(scores.read('owner', started.id)).toMatchObject({ sequence: 20, phase: 'running' })
    scores['replay'].close()
    time = now + 62_000
    attempt.activeMs = 46_450
    const opening = { stage: 'pitch', clock: 0, attempt, step() { this.stage = 'done' } }
    const game = Object.assign(Object.create(Game.prototype), {
      controls, sound, career, inOpening: true, opening, firstJob: first, runner: { position, yawView: 0 }, travel: vi.fn(),
    })
    game.interruptOnExit()
    sound.endedCues++
    game.updateOpening(1 / 60)
    if (hide !== 'none') window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: hide === 'cached' }))
    if (hide === 'cached') window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }))
    await campaign.uploaded
    expect(campaign.needsRestart).toBe(true)
    expect(game.travel).not.toHaveBeenCalled()
    game.simulate(1 / 60)
    expect(game.travel).toHaveBeenCalledWith(first)
    const fresh = resume()
    await fresh.campaign.connect(fresh)
    campaign.begin(first, career, sound)
    expect(await scores.resume('owner', started.id)).toMatchObject({ completed: 0, restart: { id: first.id } })
    expect(career.next).toBe(first)
    expect(campaign.recording).toBe(true)
    expect(fresh.next).toBe(first)
    expect(fresh.campaign.online).toBe(true)
  }, 60_000)

  it('signs only complete worker results and makes the owner’s final response immutable', async () => {
    const { scores, ledger } = setup()
    const { id } = scores.start('owner', now)
    const completed = ['localhost', ...Array.from({ length: 23 }, (_, i) => 'story' + i), 'returnoffer']
    const runs = Object.fromEntries(completed.map((name, i) => [name, { activeMs: 10000 + i, errors: i % 3 }]))
    const worker = vi.spyOn(Replay.prototype, 'play')
    worker.mockResolvedValueOnce({ phase: 'ready', progress: { completed, discovered: [], runs: {} } })
    await expect(scores.play('owner', id, begin, now, ledger)).rejects.toMatchObject({ status: 422 })
    worker.mockResolvedValue({ phase: 'ready', progress: { completed, discovered: [], runs, company: 'SyncHole', outcome: 'acquired', terms: 'team' } })
    const issued = await scores.play('owner', id, begin, now, ledger)
    expect(issued.choices).toEqual({ company: 'SyncHole', outcome: 'acquired', terms: 'team' })
    const url = new URL(issued.link!)
    const [payload, signature] = url.searchParams.get('proof')!.split('.')
    const record = JSON.parse(Buffer.from(payload, 'base64url').toString())
    const authentic = (data: string) => verify(null, Buffer.from('return-offer:finish:v1:' + data),
      publicKey, Buffer.from(signature, 'base64url'))
    expect(url.origin).toBe(viewer)
    expect(url.pathname).toMatch(/^\/score\/[0-9a-f]{32}$/)
    expect(record).toEqual({ v: 1, id: url.pathname.slice(7), ...campaignScore(Object.values(runs)),
      missions: 25, finishedAt: now })
    expect(record.id).not.toBe(id)
    expect(authentic(payload)).toBe(true)
    for (const field of ['score', 'activeMs', 'errors', 'id']) {
      const changed = { ...record, [field]: record[field] + 1 }
      expect(authentic(Buffer.from(JSON.stringify(changed)).toString('base64url'))).toBe(false)
    }
    expect(await scores.play('owner', id, begin, now + 30_000, ledger)).toEqual(issued)
    await expect(scores.play('owner', id, { ...begin, sequence: 1 }, now, ledger)).rejects.toMatchObject({ status: 409 })
    expect(() => scores.read('someone else', id)).toThrow(Invalid)
    const another = scores.start('owner', now)
    expect((await scores.play('owner', another.id, begin, now, ledger)).link).not.toBe(issued.link)
    scores.erase('owner', ledger)
    expect(() => scores.read('owner', id)).toThrow(Invalid)
    expect(authentic(payload)).toBe(true)
  })
})
