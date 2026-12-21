import { createHash, randomBytes, randomInt } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { companies, offers, openBook, takeBid, termSheet } from '../src/fundraising.ts'
import type { Book, Result } from '../src/fundraising.ts'
import { replaySeats } from '../src/meeting-seats.ts'

const expiry = 30 * 60_000
const proofLifetime = 10 * 60_000
const legacyDelay = { demo: 6800, traction: 8900, model: 9400, open: 5100 }
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export class Invalid extends Error {
  status: number
  constructor(status: number) {
    super('Invalid fundraise request')
    this.status = status
  }
}

interface Attempt {
  id: string
  company: string
  step: string
  previous: string | null
  choice: number
  book: string
  updated: number
  cash: number | null
}

export interface PitchTurn {
  step: string
  choice: number | string
  book: Book
}

interface StoredBook extends Book {
  moves?: string
  turns?: PitchTurn[]
}

export interface Receipt extends Result {
  equity: number
  lead: number
  checks: number
  bonus: number
  closed: number
  owned: boolean
}

export class Ledger {
  private db: DatabaseSync

  constructor(file = process.env.FUNDRAISE_DB || join(homedir(), '.local/share/return-offer/raises.sqlite')) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS raises (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, company TEXT NOT NULL,
        step TEXT NOT NULL, previous TEXT, choice INTEGER, book TEXT NOT NULL,
        updated INTEGER NOT NULL, cash INTEGER, proof TEXT, expires INTEGER
      ) STRICT;
      CREATE INDEX IF NOT EXISTS founder ON raises(owner, cash DESC);
      CREATE INDEX IF NOT EXISTS scores ON raises(cash, owner) WHERE cash IS NOT NULL;
      CREATE INDEX IF NOT EXISTS pending ON raises(updated) WHERE cash IS NULL;
    `)
  }

  close() { this.db.close() }

  erase(owner: string, scores?: DatabaseSync | string) {
    if (!scores) {
      this.db.prepare('DELETE FROM raises WHERE owner = ?').run(owner)
      return []
    }
    // Keep both deletes in the ledger's transaction, even for separate files.
    // A private in-memory database can't be attached; hold its changes until commit.
    const file = typeof scores === 'string' ? scores : scores.location()
    const attach = file && file !== this.db.location()
    const memory = typeof scores !== 'string' && !file ? scores : undefined
    if (attach) this.db.prepare('ATTACH DATABASE ? AS history').run(file)
    try {
      this.db.exec('BEGIN IMMEDIATE')
      memory?.exec('BEGIN')
      const schema = attach ? 'history' : 'main'
      // With verification off, the file may exist before the first campaign.
      const initialized = typeof scores !== 'string' ||
        this.db.prepare(`SELECT 1 FROM ${schema}.sqlite_schema WHERE name = 'campaigns' COLLATE NOCASE`).get()
      const removed = initialized ? (memory ?? this.db)
        .prepare(`DELETE FROM ${schema}.campaigns WHERE owner = ? RETURNING id`).all(owner) : []
      this.db.prepare('DELETE FROM raises WHERE owner = ?').run(owner)
      this.db.exec('COMMIT')
      memory?.exec('COMMIT')
      return removed.map(row => String(row.id))
    } finally {
      if (memory?.isTransaction) memory.exec('ROLLBACK')
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      if (attach) this.db.exec('DETACH DATABASE history')
    }
  }

  start(owner: string, company: unknown, now: number) {
    if (typeof company !== 'string' || !companies.includes(company)) throw new Invalid(400)
    this.db.prepare('DELETE FROM raises WHERE cash IS NULL AND updated < ?').run(now - expiry)
    const attempts = this.db.prepare('SELECT count(*) AS n FROM raises WHERE owner = ? AND updated > ?')
      .get(owner, now - 60_000)!
    if (Number(attempts.n) >= 12) throw new Invalid(429)
    const id = randomBytes(16).toString('hex')
    const book: Book = { extra: 0, bonus: 0 }
    // Keep new pitches distinct even before the first move, including on a rolling restart.
    this.db.prepare("INSERT INTO raises (id, owner, company, step, book, updated) VALUES (?, ?, ?, 'seats:demo', ?, ?)")
      .run(id, owner, company, JSON.stringify(book), now)
    return { id }
  }

  play(owner: string, id: string, input: unknown, choice: unknown, now: number) {
    const milestone = input === 'demo' || input === 'traction' || input === 'model'
    if (!milestone && typeof input !== 'number' && input !== 'open' && input !== 'sign') throw new Invalid(400)
    const puzzle = typeof choice === 'string'
    if (puzzle) {
      if (!milestone || !choice.length || choice.length > 512) throw new Invalid(400)
    } else if (choice !== 0 && choice !== 1) throw new Invalid(400)
    const step = puzzle ? 'seats:' + input : String(input)
    const row = this.db.prepare('SELECT * FROM raises WHERE id = ? AND owner = ?').get(id, owner) as unknown as Attempt
    if (!row) throw new Invalid(404)
    const elapsed = now - row.updated
    if (elapsed > expiry && row.cash === null) throw new Invalid(410)
    let { moves, turns = [], ...book }: StoredBook = JSON.parse(row.book)
    // A lost acknowledgement can be retried, but an offer can never be changed or paid twice.
    if (row.previous === step && (puzzle ? moves : row.choice) === choice) return { book, receipt: row.cash ? id : undefined }
    if (row.step !== step || elapsed < 0) throw new Invalid(409)
    let next: string
    let cash: number | null = null
    if (puzzle) {
      // Verify the same run across milestones, including any undos. No dialogue timers.
      if (!choice.startsWith(moves ?? '') || replaySeats(choice) !== input) throw new Invalid(409)
      moves = choice
      next = input === 'demo' ? 'seats:traction' : input === 'traction' ? 'seats:model' : 'open'
    } else if (milestone) {
      // Only pre-upgrade rows have unprefixed prompts. Keep their original timing and pass/fail rules.
      if (moves !== undefined || elapsed < legacyDelay[input]) throw new Invalid(409)
      next = input === 'demo' ? 'traction' : input === 'traction' ? 'model' : 'open'
      if (input === 'model' && choice === 0) next = 'declined'
    } else if (step === 'open') {
      if (moves === undefined && elapsed < legacyDelay.open) throw new Invalid(409)
      moves = undefined
      book = openBook(randomInt)
      next = '0'
    } else if (step === 'sign') {
      cash = termSheet(choice, book.extra).cash
      next = 'closed'
    } else {
      book = takeBid(book, choice, elapsed, randomInt)
      next = book.bid ? String(book.bid.index) : 'sign'
    }
    turns.push({ step, choice, book })
    // Compare-and-set keeps concurrent tabs or processes from advancing the same turn.
    const result = this.db.prepare(`UPDATE raises
      SET previous = step, step = ?, choice = ?, book = ?, updated = ?, cash = ?
      WHERE id = ? AND owner = ? AND step = ? AND cash IS NULL`)
      .run(next, puzzle ? null : choice, JSON.stringify({ ...book, moves, turns }), now, cash, id, owner, step)
    if (!result.changes) throw new Invalid(409)
    return { book, receipt: cash ? id : undefined }
  }

  pitch(owner: string, id: string) {
    const row = this.db.prepare('SELECT book FROM raises WHERE id = ? AND owner = ?')
      .get(id, owner) as unknown as Attempt
    if (!row) throw new Invalid(404)
    const { turns = [] }: StoredBook = JSON.parse(row.book)
    return { id, turns }
  }

  private result(row: Attempt): Result {
    const { company, cash, id } = row
    const above = this.db.prepare('SELECT count(DISTINCT owner) AS n FROM raises WHERE cash > ?').get(cash)!
    return { id, company, cash: cash!, rank: 1 + Number(above.n) }
  }

  scores(owner: string, id: string | null) {
    const current = this.db.prepare('SELECT id, company, cash FROM raises WHERE id = ? AND owner = ? AND cash IS NOT NULL')
      .get(id, owner) as unknown as Attempt | undefined
    const best = this.db.prepare(`SELECT id, company, cash FROM raises WHERE owner = ? AND cash IS NOT NULL
      ORDER BY cash DESC, updated DESC LIMIT 1`).get(owner) as unknown as Attempt | undefined
    return { best: best && this.result(best), current: current && this.result(current) }
  }

  receipt(owner: string, id: string): Receipt | undefined {
    const row = this.db.prepare('SELECT * FROM raises WHERE id = ? AND cash IS NOT NULL')
      .get(id) as unknown as (Attempt & { owner: string }) | undefined
    if (!row) return
    const { cash: lead, equity } = offers[row.choice]
    const book: Book = JSON.parse(row.book)
    const bonus = book.bonus * equity / 20
    return {
      ...this.result(row), equity, lead, bonus, checks: row.cash! - lead - bonus,
      closed: row.updated, owned: owner === row.owner,
    }
  }

  issue(owner: string, id: string, now: number) {
    const code = randomBytes(8).toString('hex')
    const result = this.db.prepare(`UPDATE raises SET proof = ?, expires = ?
      WHERE owner = ? AND id = ? AND cash IS NOT NULL`).run(digest(code), now + proofLifetime, owner, id)
    if (!result.changes) throw new Invalid(404)
    return { code }
  }

  verify(id: string, code: unknown, now: number) {
    if (typeof code !== 'string' || !/^[a-f0-9]{16}$/i.test(code)) throw new Invalid(400)
    const result = this.db.prepare(`UPDATE raises SET proof = NULL, expires = NULL
      WHERE id = ? AND proof = ? AND expires > ?`).run(id, digest(code.toLowerCase()), now)
    return { verified: Boolean(result.changes) }
  }
}
