import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Campaigns } from '../server/campaigns'
import { fundraises } from '../server/http'
import { Ledger } from '../server/ledger'
import { replayBuild } from '../server/replay/build'
import { Replay } from '../server/replay/client'
import { Career, type Job } from '../src/career'
import { Game } from '../src/game'
import type { Controls } from '../src/controls'
import type { Sound } from '../src/sound'
import { batchSize } from '../src/story-input'
import { interruptionText } from '../src/update-notice'

vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))

const key = generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
const position = { x: 3454, z: -5421, yaw: 1.5 }
const jobs = ['localhost', 'whiteboard', 'found', 'pitch'].map(id =>
  ({ ...position, id, name: id, type: 'story', area: 'SoMa', payout: 0, brief: '', result: '' } as Job))
const [first, second, third] = jobs
const resume = () => new Career(jobs, [])

// The start of the recorded opening in campaigns.test.ts: sprint out, verify and dance.
const use = new Set([721, 853, 1125])
const cues = new Set([381, 495, 701, 889, 997, 1145])
const length = batchSize * 7

let dir: string
let store: Map<string, string>
let cookie: string
let now: number
let close: (() => void) | undefined
let online: string | undefined

// One release of the game server over the same saved campaigns.
async function release(worker?: string, downtime = 1000) {
  close?.()
  now += downtime
  const scores = new Campaigns(key, 'https://scores.example', join(dir, 'scores.sqlite'), now)
  if (worker) scores['replay'] = new Replay(worker)
  const api = fundraises(undefined, new Ledger(':memory:'), scores)
  const server = createServer((req, res) => { void api.handle(req, res, () => res.end()) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing listener')
  online = 'http://127.0.0.1:' + address.port + '/'
  close = () => {
    online = undefined
    close = undefined
    server.closeAllConnections()
    server.close()
    api.close()
  }
}

// The update makes Miles a little slower, as a gameplay change would.
const updated = resolve('.replay/updated-' + process.pid + '.js')
function changePhysics() {
  const code = readFileSync('.replay/worker.js', 'utf8')
  const edited = code.replace('Math.min(1, Math.hypot(forward, side))', 'Math.min(.8, Math.hypot(forward, side))')
  expect(edited).not.toBe(code)
  writeFileSync(updated, edited)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'return-offer-'))
  store = new Map()
  cookie = ''
  now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('localStorage', { getItem: (name: string) => store.get(name) ?? null, setItem: store.set.bind(store) })
  const send = globalThis.fetch
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (!online) throw new TypeError('Failed to fetch')
    const response = await send(online + path, { ...init, headers: { ...init.headers, cookie } })
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return response
  })
})

afterEach(() => {
  close?.()
  rmSync(dir, { recursive: true })
  rmSync(updated, { force: true })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function tab(career: Career) {
  const sound = { endedCues: 0 } as Sound
  const controls = { forward: 0, side: 0, turn: 0, lookX: 0, lookY: 0, sprint: false,
    pressed: (_key: string) => false, down: () => false }
  const { campaign } = career
  let frame = 0
  function start() {
    career.startAttempt(first)
    campaign.begin(first, career, sound)
    frame = 0
  }
  async function play(until: number) {
    for (; frame < until && campaign.recording; frame++) {
      const sprint = frame < 721 || frame >= 1221
      controls.forward = Number(sprint)
      controls.sprint = sprint
      const i = frame
      controls.pressed = name => name === 'KeyE' && use.has(i)
      if (cues.has(i)) sound.endedCues++
      campaign.input(controls as unknown as Controls, sound)
      if ((frame + 1) % batchSize) continue
      now += 3100
      campaign.flush(sound)
      await campaign.uploaded
    }
  }
  return { sound, start, play }
}

// Everything but the replay itself runs for real, so later changes to Mission 1 can't break this.
async function clear(career: Career, job: Job) {
  const { sound } = tab(career)
  const run = { activeMs: 43_000, errors: 0 }
  vi.spyOn(Replay.prototype, 'play').mockImplementationOnce(async ({ progress }) => ({ phase: 'ready', progress: {
    ...progress, completed: [...progress.completed, job.id], runs: { ...progress.runs, [job.id]: run }, attempt: undefined,
  } }))
  Object.assign(career.startAttempt(job), run)
  career.campaign.begin(job, career, sound)
  career.campaign['frames'] = [Array(11).fill(0)]
  now += 3100
  career.campaign.flush(sound, 'ready')
  await career.campaign.uploaded
  expect(career.campaign.online).toBe(true)
  career.complete(job, position, 0)
}

const status = async (career: Career) => (await fetch('./api/campaigns/' + career.state.campaign)).json()

it('asks a tab that outlives an update to reload, then verifies the same mission', async () => {
  await release()
  const old = resume()
  await old.campaign.connect(old)
  old.checkpoint(position, 0)
  const { start, play } = tab(old)
  start()
  await play(batchSize * 4)
  expect(await status(old)).toMatchObject({ completed: 0, sequence: 4 })

  changePhysics()
  await release(updated)
  await play(batchSize * 5)
  expect(old.campaign.recording).toBe(false)
  expect(old.campaign.notice).toEqual({ kind: 'update', completed: 0, forgiven: true })
  const saved = await status(old)
  // Nothing from the old page was committed, and its time still counts.
  expect(saved).toMatchObject({ completed: 0, sequence: 4, restart: { id: first.id, errors: 0 } })
  expect(saved.restart.activeMs).toBeGreaterThan(1000)

  // The reloaded page is the one the new server was built with.
  await release()
  const fresh = resume()
  await fresh.campaign.connect(fresh)
  expect(fresh.campaign.online).toBe(true)
  expect(fresh.state.attempt).toEqual(saved.restart)
  const next = tab(fresh)
  next.start()
  await next.play(length)
  expect(fresh.campaign.recording).toBe(true)
  const replayed = await (await fetch('./api/campaigns/' + fresh.state.campaign)).json()
  expect(replayed).toMatchObject({ sequence: 11, phase: 'running' })
  expect(replayed.restart.activeMs).toBeGreaterThan(saved.restart.activeMs + 10_000)
}, 60_000)

it('waits out the restart and keeps a finish that never reached the server', async () => {
  await release()
  const old = resume()
  await old.campaign.connect(old)
  const { start, play, sound } = tab(old)
  start()
  await play(batchSize * 2)
  close!()
  const attempt = old.startAttempt(first)
  attempt.activeMs = 43_000
  const opening = { stage: 'pitch', clock: 0, attempt, step() { this.stage = 'done' } }
  const game = Object.assign(Object.create(Game.prototype), {
    controls: { pressed: () => false, down: () => false }, sound, career: old, inOpening: true, opening,
    firstJob: first, runner: { position, yawView: 0 }, travel: vi.fn(),
  })
  game.updateOpening(1 / 60)
  await old.campaign.uploaded
  await vi.waitFor(() => expect(old.done(first)).toBe(true))
  expect(old.campaign.message).toContain('Reconnecting')
  changePhysics()
  await release(updated)
  await vi.waitFor(() => expect(old.campaign.notice).toMatchObject({ kind: 'update' }), 8000)
  expect(resume().done(first)).toBe(true)

  await release()
  const fresh = resume()
  await fresh.campaign.connect(fresh)
  expect(fresh.next).toBe(first)
  expect(fresh.unverified).toBe(1)
}, 60_000)

it('reproduces the rejection for a page from before this check, and lets a reload recover several missions', async () => {
  await release()
  const old = resume()
  await old.campaign.connect(old)
  changePhysics()
  await release(updated)
  const send = globalThis.fetch
  vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) =>
    send(path, { ...init, headers: { 'Content-Type': 'application/json' } }))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { start, play } = tab(old)
  start()
  await play(length)
  expect(old.campaign.online).toBe(false)
  expect(old.campaign.message).toContain('Verification stopped')
  for (const job of [first, second, third]) {
    old.startAttempt(job).activeMs = 43_000
    old.complete(job, position, 0)
  }

  await release()
  const fresh = resume()
  await fresh.campaign.connect(fresh)
  expect(fresh.campaign.online).toBe(true)
  expect(fresh.unverified).toBe(3)
  expect(fresh.next).toBe(first)
  expect(fresh.available.map(job => job.id)).toContain('pitch')
  const ahead = fresh.startAttempt(jobs[3])
  Object.assign(ahead, { activeMs: 20_000, errors: 1 })
  fresh.complete(jobs[3], position, 0)
  expect(fresh.next).toBe(first)
  expect(fresh.state.runs?.pitch).toEqual({ activeMs: 20_000, errors: 1 })
  expect(resume().state.runs?.pitch).toEqual({ activeMs: 20_000, errors: 1 })
  await clear(fresh, first)
  expect((await status(fresh)).completed).toBe(1)
  expect(fresh.next).toBe(second)
  expect(fresh.unverified).toBe(3)
  expect(fresh.state.completed).toEqual(['localhost', 'whiteboard', 'found', 'pitch'])
  const later = resume()
  await later.campaign.connect(later)
  expect(later.next).toBe(second)
  expect(later.unverified).toBe(3)
  for (const job of jobs.slice(1)) await clear(later, job)
  expect(later.unverified).toBe(0)
  expect(later.next).toBeUndefined()
  expect(await status(later)).toMatchObject({ completed: 4, performance: later.performance })
}, 60_000)

it('commits nothing for an outdated page and gives a named build no other power', async () => {
  await release()
  const career = resume()
  await career.campaign.connect(career)
  const path = './api/campaigns/' + career.state.campaign
  const idle = [0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]
  const post = (body: object, build: string) => fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Replay-Build': build }, body: JSON.stringify(body),
  })
  const begin = { action: 'begin', sequence: 0, frames: [idle] }
  expect(await (await post(begin, 'older')).json()).toMatchObject({ update: true, sequence: 0, completed: 0, link: null })
  expect((await post({ ...begin, completed: 25 }, 'older')).status).toBe(400)
  expect((await post({ ...begin, sequence: 3 }, replayBuild())).status).toBe(409)
  expect((await post({ ...begin, action: 'play' }, replayBuild())).status).toBe(422)
  expect(await status(career)).toMatchObject({ sequence: 0, completed: 0 })
})

it('does not replay a page under a worker rebuilt after its upload was checked', async () => {
  const file = resolve('.replay/updated-' + process.pid + '.js')
  writeFileSync(file, readFileSync('.replay/worker.js'))
  await release(file)
  const career = resume()
  await career.campaign.connect(career)
  expect(career.campaign.online).toBe(true)
  changePhysics()
  const { start, play } = tab(career)
  start()
  await play(batchSize)
  expect(career.campaign.notice).toMatchObject({ kind: 'update' })
  expect(await status(career)).toMatchObject({ sequence: 0, completed: 0 })
}, 30_000)

it.each(['first start', 'restart'])('checks an upload against the worker that loads on its %s', async when => {
  writeFileSync(updated, readFileSync('.replay/worker.js'))
  const scores = new Campaigns(key, 'https://scores.example', ':memory:')
  const ledger = new Ledger(':memory:')
  scores['replay'] = new Replay(updated)
  try {
    const { id, build } = scores.start('owner', now)
    const frames = Array(60).fill([0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0])
    let sequence = 0
    if (when === 'restart') {
      sequence = (await scores.play('owner', id, { action: 'begin', sequence, frames }, now + 1000, ledger, build)).sequence
      scores['replay'].close()
    }
    changePhysics()
    const reply = await scores.play('owner', id, { action: 'begin', sequence, frames }, now + 3000, ledger, build)
    expect(reply).toMatchObject({ update: true, sequence, completed: 0 })
    expect(reply.build).not.toBe(build)
    expect(scores.read('owner', id).sequence).toBe(sequence)
  } finally {
    scores.close()
    ledger.close()
  }
}, 30_000)

it('survives a rebuilt worker that fails to start after turning a page away', async () => {
  writeFileSync(updated, readFileSync('.replay/worker.js'))
  const replay = new Replay(updated)
  const { build } = replay
  const batch = { action: 'begin' as const, sequence: 0, frames: [[0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]] }
  const request = () => ({ id: 'a', phase: 'ready' as const, progress: { completed: [], discovered: [] }, batch })
  try {
    writeFileSync(updated, 'throw new Error("No city")')
    expect(await replay.play(request(), build)).toBe('update')
    const worker = replay['worker']!
    await new Promise(resolve => worker.once('exit', resolve))
    writeFileSync(updated, readFileSync('.replay/worker.js'))
    // Pages are checked against this name before a new worker starts.
    expect(replay.build).toBe(build)
    expect(await replay.play(request(), build)).toMatchObject({ phase: 'running' })
  } finally { replay.close() }
}, 30_000)

it('forgives only a mission the restart interrupted, and only once', async () => {
  await release()
  const career = resume()
  await career.campaign.connect(career)
  const { start, play } = tab(career)
  start()
  await play(batchSize * 2)
  expect((await status(career)).restart.errors).toBe(1)
  const { activeMs } = (await status(career)).restart
  await release(undefined, 11 * 60_000)
  expect(await status(career)).toMatchObject({ forgiven: false, restart: { activeMs, errors: 1 } })
  now -= 11 * 60_000
  await release()
  expect(await status(career)).toMatchObject({ forgiven: true, restart: { activeMs, errors: 0 } })
  now += 5000
  const again = resume()
  again.state.campaign = career.state.campaign
  await again.campaign.connect(again)
  const next = tab(again)
  next.start()
  await next.play(batchSize * 2)
  expect(await status(career)).toMatchObject({ forgiven: false, restart: { errors: 1 } })
}, 30_000)

it.each([
  ['update', false], ['restart', false], ['update', true], ['restart', true],
])('settles several uploads in flight across an %s without adding an error (one lost: %s)', async (kind, lost) => {
  if (kind === 'update') writeFileSync(updated, readFileSync('.replay/worker.js'))
  await release(kind === 'update' ? updated : undefined)
  const career = resume()
  await career.campaign.connect(career)
  const { start, play, sound } = tab(career)
  start()
  await play(batchSize * 2)
  const { build } = await status(career)
  let commits = 0
  const run = Replay.prototype.play
  vi.spyOn(Replay.prototype, 'play').mockImplementation(async function (this: Replay, request, named) {
    const result = await run.call(this, request, named)
    if (typeof result === 'object') commits++
    return result
  })
  // The page still names the build it was made with while the new worker is cold.
  await release(kind === 'update' ? updated : undefined)
  expect((await status(career)).build).toBe(build)
  if (kind === 'update') changePhysics()
  now += 9300
  const send = globalThis.fetch
  let uploads = 0
  if (lost) vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (init.body && ++uploads === 1) throw new TypeError('Failed to fetch')
    return send(path, init)
  })
  for (let i = 0; i < 3; i++) {
    career.campaign['frames'] = Array(batchSize).fill([0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0])
    career.campaign.flush(sound)
  }
  await career.campaign.uploaded
  expect(commits).toBe(0)
  expect(career.campaign.recording).toBe(false)
  if (kind === 'update') expect(career.campaign.notice).toMatchObject({ kind: 'update', forgiven: true })
  else expect(career.campaign.notice).toMatchObject({ kind: 'replay', forgiven: true })
  for (let i = 0; i < 2; i++) expect(await status(career)).toMatchObject({ sequence: 2, restart: { errors: 0 } })
}, 30_000)

// Two outages from a live test. The first ends before the upload is retried.
it.each([
  [1800, 'replay'], [10_000, 'restart'],
] as const)('explains a %i ms outage and keeps real errors and time without adding one', async (downtime, kind) => {
  await release()
  const career = resume()
  await career.campaign.connect(career)
  const { start, play } = tab(career)
  start()
  await play(batchSize)
  // Abandoning the mission is a real error. An outage must not erase it.
  start()
  await play(batchSize * 3)
  const { activeMs } = (await status(career)).restart
  expect((await status(career)).restart.errors).toBe(2)

  close!()
  const playing = play(batchSize * 4)
  if (kind === 'replay') await new Promise(resolve => setTimeout(resolve, 200))
  else await vi.waitFor(() => expect(career.campaign.message).toContain('Reconnecting'), 5000)
  await release(undefined, downtime)
  await playing
  await vi.waitFor(() => expect(career.campaign.notice).toEqual({ kind, completed: 0, forgiven: true }), 9000)
  expect(career.campaign.recording).toBe(false)
  expect(career.campaign.needsRestart).toBe(kind === 'replay')
  const restart = { id: first.id, activeMs, errors: 1 }
  expect((await status(career)).restart).toEqual(restart)

  const next = kind === 'replay' ? career : resume()
  next.state.campaign = career.state.campaign
  if (kind === 'restart') await next.campaign.connect(next)
  const again = tab(next)
  next.campaign.begin(first, next, again.sound)
  expect(next.state.attempt).toEqual(restart)
  await again.play(batchSize)
  // The waiver is spent once the server accepts an upload.
  expect((await status(next)).restart.errors).toBeLessThanOrEqual(2)
  expect((await status(next)).forgiven).toBe(false)
}, 30_000)

function dialogGame(career: unknown, travel: () => void) {
  const buttons: { textContent: string, onclick?: () => void, focus(): void }[] = []
  const shown = { text: '' }
  const element = (tag: string) => {
    const node = {
      textContent: '', setAttribute() {}, focus() {}, showModal() {}, remove() {}, onclose: undefined as undefined | (() => void),
      append(...items: { textContent: string }[]) { for (const item of items) shown.text += item.textContent + ' ' },
      close() { this.onclose?.() },
    }
    if (tag === 'button') buttons.push(node)
    return node
  }
  vi.stubGlobal('document', { createElement: element, body: element('body') })
  const game = Object.assign(Object.create(Game.prototype), {
    career, travel, busy: false, atlas: {}, photo: {}, view: {}, controls: { reset() {} }, sound: { pause() {} },
    opening: {}, active: { job: first }, notify: vi.fn(),
  })
  return { game, shown, press: (name: string) => buttons.find(button => button.textContent === name)!.onclick!() }
}

it.each([false, true])('only offers a reload for a verified finish when the campaign was saved (stored: %s)', stored => {
  const notice = { kind: 'restart', completed: 25, forgiven: false, finished: true }
  const { game, shown, press } = dialogGame({ stored, campaign: { notice } }, vi.fn())
  game.checkVerification()
  expect(shown.text).toContain('Your finish is verified')
  expect(shown.text.includes('Reload now')).toBe(stored)
  if (!stored) {
    expect(shown.text).toContain('Keep this tab open')
    expect(shown.text).not.toMatch(/reload/i)
  }
  press('Keep playing')
  expect(game.busy).toBe(false)
  expect(game.notify).not.toHaveBeenCalled()
})

it.each(['restart', 'update'])('keeps an unsaved finish open when the last upload was lost (%s)', kind => {
  const notice = { kind, completed: 24, forgiven: false }
  const { game, shown, press } = dialogGame({ stored: false, campaign: { notice } }, vi.fn())
  game.active.settled = true
  game.checkVerification()
  expect(shown.text).toContain('Your 24 verified missions are safe.')
  expect(shown.text).toContain('Keep this tab open')
  expect(shown.text).not.toMatch(/reload|is saved|still saves|finish is verified/i)
  press('Keep playing')
  expect(game.busy).toBe(false)
  expect(game.notify).not.toHaveBeenCalled()
})

it('does not claim a save while reconnecting after storage failed', () => {
  const campaign = { notice: { kind: 'message' }, message: 'Reconnecting to the score server. Your progress is saved here.' }
  const { game } = dialogGame({ stored: false, campaign }, vi.fn())
  game.checkVerification()
  expect(game.notify).toHaveBeenCalledWith(expect.stringContaining('Keep this tab open'), 8)
})

it('shows the notice before the mission restarts', () => {
  const travel = vi.fn()
  const career = { campaign: { notice: { kind: 'replay', completed: 2, forgiven: true }, needsRestart: true }, next: first }
  const { game, shown, press } = dialogGame(career, travel)
  game.checkVerification()
  expect(game.busy).toBe(true)
  expect(shown.text).toContain('The score server restarted')
  expect(shown.text).not.toContain('Keep playing')
  press('Start again')
  expect(game.busy).toBe(false)
  expect(game.notify).not.toHaveBeenCalled()
  game.simulate(1 / 60)
  expect(travel).toHaveBeenCalledWith(first)
})

it('waits for Start again when a restart meets the final upload, then restarts once with real time and errors', async () => {
  await release()
  const career = resume()
  await career.campaign.connect(career)
  const { start, play, sound } = tab(career)
  start()
  await play(batchSize)
  start()
  await play(batchSize * 3)
  const { activeMs } = (await status(career)).restart

  const travel = vi.fn()
  const complete = vi.fn()
  const { game, shown, press } = dialogGame(career, travel)
  close!()
  career.campaign['frames'] = Array(10).fill([0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0])
  career.campaign.flush(sound, 'ready')
  game.settle(first, complete)
  await new Promise(resolve => setTimeout(resolve, 200))
  await release(undefined, 1800)
  await vi.waitFor(() => expect(game.busy).toBe(false), 9000)
  expect(career.campaign.needsRestart).toBe(true)
  expect(travel).not.toHaveBeenCalled()

  game.checkVerification()
  expect(shown.text).toContain('The score server restarted')
  expect(game.busy).toBe(true)
  expect(travel).not.toHaveBeenCalled()

  press('Start again')
  game.simulate(1 / 60)
  expect(travel).toHaveBeenCalledExactlyOnceWith(first)
  const attempt = { id: first.id, activeMs, errors: 1 }
  career.startAttempt(first).activeMs += 3000
  Object.assign(game, { firstJob: first, inOpening: true, opening: { stage: 'ringing', locked: false } })
  game.interruptMission()
  // Saved before the player moves, so closing the tab here can't add an error.
  expect(resume().state.attempt).toEqual(attempt)
  career.campaign.begin(first, career, sound)
  expect(career.campaign.needsRestart).toBe(false)
  expect(career.state.attempt).toEqual(attempt)
  expect(complete).not.toHaveBeenCalled()
}, 30_000)

it('only follows failures the server saw, so a skipped intro still replays', () => {
  const career = resume()
  career.state.failed = ['localhost', 'whiteboard', 'found']
  career.matchFailures(1, ['whiteboard'])
  expect(career.state.failed).toEqual(['localhost', 'whiteboard'])
})

it('says what is safe, what restarts and what to do', () => {
  const update = interruptionText({ kind: 'update', completed: 7, forgiven: true }, false)
  expect(update.title).toBe('The game just got an update')
  expect(update.body).toContain('Your 7 verified missions are safe.')
  expect(update.body).toContain('won’t count as an error')
  expect(interruptionText({ kind: 'replay', completed: 0, forgiven: true }, false).body)
    .toBe('To keep your run verified, you’ll start this mission again with the time already on its clock. The restart won’t count as an error.')
  expect(interruptionText({ kind: 'replay', completed: 0, forgiven: false }, false).body).toContain('may count as one error')
  expect(interruptionText({ kind: 'restart', completed: 1, forgiven: false }, true).body)
    .toBe('Your 1 verified mission is safe. Reload to pick your verified run back up. ' +
      'This finish is saved on this device, but it still needs one more play to be verified.')
  const finish = interruptionText({ kind: 'restart', completed: 25, forgiven: false, finished: true }, true)
  expect(finish).toEqual({ title: 'Your finish is verified', body: 'Reload, then open Career to get your score link.' })
})
