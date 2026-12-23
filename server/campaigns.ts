import { createPrivateKey, randomBytes, sign, type KeyObject } from 'node:crypto'
import { mkdirSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { verifiedFinish } from '../score-viewer/api/score.ts'
import { allSideJobsPoints, campaignScore, missionCents, pointsPerCent, sideJobCount, totalScore } from '../src/scoring.ts'
import { batchSize, tick, validFrame } from '../src/story-input.ts'
import { digest, Invalid, type Ledger } from './ledger.ts'
import { Replay } from './replay/client.ts'
import { settleAttempts, type Batch, type ReplayState } from './replay/protocol.ts'

const uid = () => randomBytes(16).toString('hex')
const validId = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
const missionCount = 25
const expiry = 90 * 86400_000
// A server restart ends live missions. Don't charge players who were in one.
const restartGrace = 10 * 60_000
// Uploads pile up while a new worker loads the city, for up to 30 seconds.
// The game sends a batch every three seconds, plus one when the page closes.
const maxPending = 12
const defaultFile = join(homedir(), '.local/share/return-offer/scores.sqlite')

interface Row {
  id: string
  sequence: number
  state: string
  last: string | null
  due: number
  updated: number
  link: string | null
}

function parseBatch(payload: Record<string, unknown>): Batch {
  const { action, frames, sequence, pitch, job } = payload
  if (Object.keys(payload).some(key => !['action', 'frames', 'sequence', 'pitch', 'job'].includes(key)) ||
      (action !== 'begin' && action !== 'play' && action !== 'retry') ||
      typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 0 ||
      !Array.isArray(frames) || !frames.length || frames.length > batchSize || !frames.every(validFrame) ||
      (pitch !== undefined && !validId(pitch)) ||
      (job !== undefined && (action !== 'begin' || typeof job !== 'string' || !job || job.length > 40))) throw new Invalid(400)
  return { action, sequence, frames, pitch: pitch as string | undefined, ...(job !== undefined && { job: job as string }) }
}

function summary(row: Row, state: ReplayState, restart: boolean, forgiven: boolean) {
  const { progress, phase } = state
  const attempts = settleAttempts(state, forgiven)
  const performance = campaignScore(Object.values(progress.runs ?? {}))
  const { company, renewal, sprint, outcome, terms } = progress
  return { id: row.id, sequence: row.sequence, completed: progress.completed.length, phase, link: row.link, performance,
    choices: { company, renewal, sprint, outcome, terms }, failed: progress.failed, side: attempts.side,
    restart: restart ? attempts.attempt : undefined,
    forgiven: forgiven && phase !== 'ready' }
}

type Status = ReturnType<typeof summary> & { build: string, update?: true }

export class Campaigns {
  private db: DatabaseSync
  private key: KeyObject
  private origin: string
  private replay = new Replay()
  private since: number
  private busy = new Map<string, { sequence: number, result: Promise<Status> }>()

  static configured() {
    const { SCORE_PRIVATE_KEY: key, SCORE_VIEWER_ORIGIN: origin, SCORE_DB: file } = process.env
    if (!key || !origin) return
    return new Campaigns(key, origin, file)
  }

  // Disabling new signatures doesn't remove the campaigns saved on disk.
  static existingFile() {
    const file = process.env.SCORE_DB ?? defaultFile
    if (file !== ':memory:' && statSync(file, { throwIfNoEntry: false })) return realpathSync(file)
  }

  constructor(key: string, origin: string, file = defaultFile, since = Date.now()) {
    this.since = since
    this.key = createPrivateKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8' })
    const url = new URL(origin)
    if (this.key.asymmetricKeyType !== 'ed25519' || url.protocol !== 'https:' ||
        (origin !== url.origin && origin !== url.origin + '/')) throw new Error('Invalid score signing configuration')
    this.origin = url.origin
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, sequence INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL, last TEXT, due REAL NOT NULL, updated INTEGER NOT NULL, link TEXT UNIQUE
      ) STRICT;
      CREATE INDEX IF NOT EXISTS campaigns_owner ON campaigns(owner, updated);
      CREATE INDEX IF NOT EXISTS unfinished ON campaigns(updated) WHERE link IS NULL;
    `)
  }

  close() {
    this.replay.close()
    this.db.close()
  }

  erase(owner: string, ledger: Ledger) {
    this.replay.forget(ledger.erase(owner, this.db))
  }

  start(owner: string, now: number) {
    this.db.prepare('DELETE FROM campaigns WHERE link IS NULL AND updated < ?').run(now - expiry)
    const total = this.db.prepare('SELECT COUNT(*) AS n FROM campaigns WHERE owner = ? AND updated >= ?')
      .get(owner, now - 60_000)!
    if (Number(total.n) >= 12) throw new Invalid(429)
    const id = uid()
    const state: ReplayState = { phase: 'ready', progress: { completed: [], discovered: [] } }
    this.db.prepare('INSERT INTO campaigns(id, owner, state, due, updated) VALUES (?, ?, ?, ?, ?)')
      .run(id, owner, JSON.stringify(state), now, now)
    return this.read(owner, id)
  }

  private find(owner: string, id: string) {
    const row = this.db.prepare('SELECT * FROM campaigns WHERE owner = ? AND id = ?').get(owner, id)
    if (!row) throw new Invalid(404)
    return row as unknown as Row
  }

  private status(row: Row, restart = false): Status {
    const state: ReplayState = JSON.parse(row.state)
    const status = summary(row, state, restart, this.interrupted(row, state))
    if (row.link) status.link = this.currentLink(row.link, state.progress)
    return { ...status, build: this.replay.build }
  }

  // The next accepted batch replaces both the displacement flag and the timestamp.
  private interrupted(row: Row, state: ReplayState) {
    return !!state.displaced || (row.updated < this.since && this.since - row.updated < restartGrace)
  }

  read(owner: string, id: string) {
    return this.status(this.find(owner, id))
  }

  async resume(owner: string, id: string) {
    this.find(owner, id)
    await this.busy.get(id)?.result
    const row = this.find(owner, id)
    const status = this.status(row, true)
    // A page that loads during a side job goes back to the campaign, which isn't running.
    return (JSON.parse(row.state) as ReplayState).side ? { ...status, phase: 'ready' as const } : status
  }

  private finalScore(progress: ReplayState['progress'], scale: 'current' | 'v62') {
    const ids = progress.completed
    const runs = ids.map(id => progress.runs?.[id])
    if (ids.length !== missionCount || new Set(ids).size !== missionCount ||
        ids[0] !== 'localhost' || ids.at(-1) !== 'returnoffer' ||
        runs.some(run => !run || !Number.isSafeInteger(run.activeMs) || run.activeMs <= 0 ||
          !Number.isSafeInteger(run.errors) || run.errors < 0)) throw new Invalid(422)
    const missions = runs.map(run => run!)
    const total = totalScore(missions, progress.side)
    if (scale === 'current') return total

    // v62 serves the stored link verbatim. It rounded each clear, not the final total.
    const jobs = Object.values(progress.side?.runs ?? {})
    const sweep = jobs.length >= sideJobCount ? allSideJobsPoints / pointsPerCent : 0
    const score = [...missions, ...jobs].reduce((sum, run) => sum + missionCents(run), sweep)
    return { ...total, score }
  }

  private receipt(link: string) {
    const url = URL.parse(link)
    if (url?.protocol === 'https:') return verifiedFinish(url.pathname + url.search, this.key)
  }

  // Side jobs finished after the campaign sign a higher score for the same run ID.
  private finish({ progress, phase }: ReplayState, finishedAt: number, previous: string | null) {
    if (progress.completed.length < missionCount) return null
    if (phase !== 'ready') throw new Invalid(422)
    const id = previous ? this.receipt(previous)?.id : uid()
    if (!id) throw new Invalid(422)
    return this.signedLink(id, this.finalScore(progress, 'v62'), finishedAt)
  }

  // Rescore a previously signed finish from the server's first clears only.
  // Preserve the public ID and time, and leave the stored proof untouched.
  private currentLink(link: string, progress: ReplayState['progress']) {
    const prior = this.receipt(link)
    if (!prior) return null
    const score = this.finalScore(progress, 'current')
    if (prior.activeMs !== score.activeMs || prior.errors !== score.errors || prior.bonus !== score.bonus) return null
    if (prior.score === score.score && link.startsWith(this.origin + '/score/')) return link
    return this.signedLink(prior.id, score, prior.finishedAt)
  }

  private signedLink(id: string, score: ReturnType<typeof totalScore>, finishedAt: number) {
    const record = { v: 1, id, ...score, missions: missionCount, finishedAt }
    const payload = Buffer.from(JSON.stringify(record)).toString('base64url')
    const signature = sign(null, Buffer.from('return-offer:finish:v1:' + payload), this.key).toString('base64url')
    return this.origin + '/score/' + id + '?proof=' + payload + '.' + signature
  }

  async play(owner: string, id: string, payload: Record<string, unknown>, now: number, ledger: Ledger,
    build?: string): Promise<Status> {
    const batch = parseBatch(payload)
    const row = this.find(owner, id)
    const hash = digest(JSON.stringify(batch))
    if (batch.sequence === row.sequence - 1 && hash === row.last) return this.status(row)
    // An outdated page plays by older rules, so its inputs can't be replayed here.
    // Commit nothing.
    if (build && build !== this.replay.build) return { ...this.status(row, true), update: true }
    // Batches may queue behind a slow replay, but only in order and without gaps.
    const previous = this.busy.get(id)
    if (batch.sequence !== (previous ? previous.sequence + 1 : row.sequence) ||
        batch.sequence >= row.sequence + maxPending) throw new Invalid(409)
    const result = previous
      ? previous.result.then(() => this.accept(owner, this.find(owner, id), batch, hash, now, ledger, build))
      : this.accept(owner, row, batch, hash, now, ledger, build)
    this.busy.set(id, { sequence: batch.sequence, result })
    try { return await result } finally {
      if (this.busy.get(id)?.result === result) this.busy.delete(id)
    }
  }

  private async accept(owner: string, row: Row, batch: Batch, hash: string, now: number, ledger: Ledger,
    build?: string): Promise<Status> {
    const { id } = row
    // Batches queued behind the one that found the newer worker are outdated too.
    if (build && build !== this.replay.build) return { ...this.status(row, true), update: true }
    if (batch.sequence !== row.sequence) throw new Invalid(409)
    // Signed careers are kept for good, and can still add side jobs.
    if (!row.link && now - row.updated > expiry) throw new Invalid(410)
    // Spend one server-clock tick per input. Bound both catch-up after a
    // pause and how far a jittery connection can run ahead of real time.
    const due = Math.max(now - 10_000, row.due) + batch.frames.length * tick * 1000
    if (due > now + 750) throw new Invalid(429)
    const funding = batch.pitch ? ledger.pitch(owner, batch.pitch) : undefined
    const state: ReplayState = JSON.parse(row.state)
    if (row.link && !batch.job && !state.side) throw new Invalid(409)
    const reply = await this.replay.play({ id, ...state, batch, funding, now, forgiven: this.interrupted(row, state) }, build)
    if (reply === 'update') return { ...this.status(row, true), update: true }
    if (reply === 'restart') {
      // A page from before builds were named can't be told to reload. Restarting
      // it would replay old rules in a loop, adding an error each time. Refuse, so it
      // plays on locally and its next load catches up.
      if (build === '') throw new Invalid(422)
      const { side } = state
      // Another batch may have reclaimed this slot while we waited in the queue.
      const status = this.status(this.find(owner, id), true)
      return side ? { ...status, restart: { id: side, ...status.side.attempts[side] } } : status
    }
    const { evicted, ...result } = reply
    if (evicted) {
      this.db.prepare(`UPDATE campaigns SET state = json_set(state, '$.displaced', json('true'))
        WHERE id = ? AND sequence = ?`).run(evicted.id, evicted.sequence)
    }
    const scored = result.phase === 'ready' && (!row.link || !!state.side || !!batch.job)
    const link = scored ? this.finish(result, now, row.link) : row.link
    const write = this.db.prepare(`UPDATE campaigns SET sequence = sequence + 1,
      state = ?, last = ?, due = ?, updated = ?, link = ?
      WHERE id = ? AND owner = ? AND sequence = ? AND link IS ?`)
      .run(JSON.stringify(result), hash, due, now, link, id, owner, row.sequence, row.link)
    if (!write.changes) throw new Invalid(409)
    return this.read(owner, id)
  }
}
