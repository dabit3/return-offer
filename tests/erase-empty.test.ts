import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, vi } from 'vitest'
import { fundraises } from '../server/http'
import { digest, Ledger } from '../server/ledger'
import { eraseHistory, saveName } from '../src/player-history'

it.each(['absent', 'empty', 'shared with raises', 'malformed table'])(
  'skips only absent campaign history with verification disabled: %s', async mode => {
    const dir = mkdtempSync(join(tmpdir(), 'history-empty-'))
    const raises = join(dir, 'raises.sqlite')
    const scoreFile = mode === 'shared with raises' ? raises : join(dir, 'scores.sqlite')
    if (mode === 'empty') new DatabaseSync(scoreFile).close()
    if (mode === 'malformed table') {
      const db = new DatabaseSync(scoreFile)
      db.exec('CREATE TABLE campaigns (id TEXT PRIMARY KEY)')
      db.close()
    }
    vi.stubEnv('SCORE_DB', scoreFile)
    vi.stubEnv('SCORE_PRIVATE_KEY', undefined)
    vi.stubEnv('SCORE_VIEWER_ORIGIN', undefined)
    const ledger = new Ledger(raises)
    const api = fundraises(undefined, ledger)
    const server = createServer((req, res) => { void api.handle(req, res, () => res.end()) })
    try {
      const cookie = 'a'.repeat(64)
      const a = digest(cookie)
      const b = digest('b'.repeat(64))
      const mine = ledger.start(a, 'SyncHole', Date.now())
      const other = ledger.start(b, 'SyncHole', Date.now())
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw Error('No HTTP port')
      const base = 'http://127.0.0.1:' + address.port
      const store = new Map([[saveName, JSON.stringify({ completed: [], discovered: [] })]])
      vi.stubGlobal('localStorage', {
        get length() { return store.size },
        key: (i: number) => [...store.keys()][i] ?? null,
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      })
      const send = fetch
      let status = 0
      vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
        const headers = new Headers(init.headers)
        headers.set('cookie', 'ro_founder=' + cookie)
        headers.set('origin', base)
        const response = await send(new URL(path, base), { ...init, headers })
        status = response.status
        return response
      })
      const erased = await eraseHistory(null).then(() => true, () => false)
      const pitch = !!ledger['db'].prepare('SELECT id FROM raises WHERE id = ?').get(mine.id)
      expect(ledger.pitch(b, other.id).id).toBe(other.id)
      const failure = mode === 'malformed table'
      expect({ status, erased, pitch, save: store.has(saveName) }).toEqual({
        status: failure ? 500 : 200, erased: !failure, pitch: failure, save: failure,
      })
    } finally {
      server.close()
      api.close()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
