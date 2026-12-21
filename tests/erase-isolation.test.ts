import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { Campaigns } from '../server/campaigns'
import { fundraises } from '../server/http'
import { digest, Ledger } from '../server/ledger'
import { eraseHistory, historyVersion, saveName } from '../src/player-history'

const key = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64')
const cleanup: Array<() => void> = []
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  for (const dispose of cleanup.splice(0).reverse()) dispose()
})

it.each(['normal', 'disabled verification', 'full local storage', 'read-only ledger'])(
  'keeps the returned outcome consistent with both players’ actual history: %s', async mode => {
    const dir = mkdtempSync(join(tmpdir(), 'history-test-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'scores.sqlite')
    vi.stubEnv('SCORE_DB', file)
    vi.stubEnv('SCORE_PRIVATE_KEY', undefined)
    vi.stubEnv('SCORE_VIEWER_ORIGIN', undefined)
    const ledger = new Ledger(join(dir, 'raises.sqlite'))
    const open = () => new Campaigns(key, 'https://scores.example', file)
    const scores = open()
    const now = Date.now()
    const seed = (cookie: string) => {
      const owner = digest(cookie)
      const campaign = scores.start(owner, now)
      const { id } = ledger.start(owner, 'SyncHole', now)
      for (const [step, moves] of Object.entries({ demo: 'U', traction: 'URD', model: 'URDLDL' })) {
        ledger.play(owner, id, step, moves, now)
      }
      ledger.play(owner, id, 'open', 0, now)
      for (let i = 0; i < 4; i++) ledger.play(owner, id, i, 0, now + (i + 1) * 1000)
      ledger.play(owner, id, 'sign', 1, now + 5000)
      expect(ledger.receipt(owner, id)?.owned).toBe(true)
      return { cookie: 'ro_founder=' + cookie, owner, campaign, receipt: id }
    }
    const a = seed('a'.repeat(64))
    const b = seed('b'.repeat(64))
    if (mode === 'disabled verification') scores.close()
    if (mode === 'read-only ledger') ledger['db'].exec('PRAGMA query_only = ON')
    const api = fundraises(undefined, ledger, mode === 'disabled verification' ? undefined : scores)
    cleanup.push(api.close)
    const server = createServer((req, res) => { void api.handle(req, res, () => res.end()) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    cleanup.push(() => { server.close() })
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No HTTP port')
    const base = 'http://127.0.0.1:' + address.port + '/'
    const store = new Map([[saveName, JSON.stringify({ campaign: a.campaign.id, receipt: a.receipt })], ['preference', 'night']])
    vi.stubGlobal('localStorage', {
      get length() { return store.size },
      key: (i: number) => [...store.keys()][i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (mode === 'full local storage' && !store.has(k) && store.has(saveName)) {
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
        store.set(k, v)
      },
      removeItem: (k: string) => store.delete(k),
    })
    const send = fetch
    let httpStatus = 0
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const headers = new Headers(init.headers)
      headers.set('cookie', a.cookie)
      headers.set('origin', new URL(base).origin)
      const response = await send(new URL(path, base), { ...init, headers })
      httpStatus = response.status
      return response
    })
    const success = await eraseHistory(null).then(() => true, () => false)
    const expected = mode === 'normal' || mode === 'disabled verification'
    expect(success).toBe(expected)
    expect(httpStatus).toBe(expected ? 200 : mode === 'full local storage' ? 0 : 500)
    const probe = open()
    cleanup.push(() => probe.close())
    expect(probe.read(b.owner, b.campaign.id)).toEqual(b.campaign)
    expect(ledger.receipt(b.owner, b.receipt)?.owned).toBe(true)
    expect(store.get('preference')).toBe('night')
    const result = {
      campaign: !!probe['db'].prepare('SELECT id FROM campaigns WHERE id = ?').get(a.campaign.id),
      receipt: !!ledger.receipt(a.owner, a.receipt), local: store.has(saveName),
    }
    expect(result).toEqual({ campaign: !success, receipt: !success, local: !success })
    if (success) expect(store.has(historyVersion)).toBe(true)
  },
)
