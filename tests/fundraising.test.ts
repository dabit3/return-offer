import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Invalid, Ledger } from '../server/ledger'
import { fundraises } from '../server/http'
import { Fundraiser } from '../src/fundraiser'
import { speedBonus } from '../src/fundraising'
import type { Book } from '../src/fundraising'

function highBid(book: Book) {
  const [a, b] = book.bid!.quotes
  return Number(b.cash > a.cash)
}

describe('Seed rounds', () => {
  let ledger: Ledger
  beforeEach(() => { ledger = new Ledger(':memory:') })
  afterEach(() => ledger.close())

  function finish(owner: string, deal = 1, reaction = 1000) {
    const { id } = ledger.start(owner, 'SyncHole', 0)
    ledger.play(owner, id, 'demo', 0, 10_000)
    ledger.play(owner, id, 'traction', 1, 23_000)
    ledger.play(owner, id, 'model', 1, 36_000)
    let { book } = ledger.play(owner, id, 'open', 0, 45_000)
    let now = 45_000
    for (let i = 0; i < 4; i++) {
      now += reaction
      const choice = highBid(book)
      const turn = ledger.play(owner, id, i, choice, now)
      expect(ledger.play(owner, id, i, choice, now + 1)).toEqual(turn)
      expect(() => ledger.play(owner, id, i, 1 - choice, now + 1)).toThrow(Invalid)
      book = turn.book
    }
    expect(book.bid).toBeUndefined()
    expect(ledger.receipt(owner, id)).toBeUndefined()
    const signed = ledger.play(owner, id, 'sign', deal, now + 3000)
    expect(signed.receipt).toBe(id)
    expect(ledger.play(owner, id, 'sign', deal, now + 3100)).toEqual(signed)
    expect(() => ledger.play(owner, id, 'sign', 1 - deal, now + 3200)).toThrow(Invalid)
    return id
  }

  it('queues a fast demo after skipping the pitch intro without losing the verified receipt', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const { company, step, choice } = JSON.parse(String(init.body))
      const now = Date.now()
      return Response.json(company ? ledger.start('owner', company, now) :
        ledger.play('owner', url.split('/').at(-1)!, step, choice, now))
    })
    try {
      const raise = new Fundraiser('SyncHole')
      raise.play('demo')
      await vi.advanceTimersByTimeAsync(1000)
      expect(raise.pending).toBe(true)
      raise.play('traction')
      raise.play('model', 1)
      raise.play('open')
      await vi.advanceTimersByTimeAsync(30_000)
      expect(raise.pending).toBe(false)
      for (let i = 0; i < 4; i++) {
        raise.play(i, highBid(raise.book))
        await vi.advanceTimersByTimeAsync(500)
      }
      raise.play('sign', 1)
      await vi.advanceTimersByTimeAsync(1)
      expect(raise.receipt).toBeDefined()
      expect(ledger.receipt('owner', raise.receipt!)?.cash).toBe(8_000_000)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('prices both deals from the four server bids and the elapsed time', () => {
    expect(speedBonus(12_000)).toBe(0)
    expect(speedBonus(500)).toBe(50_000)
    const first = finish('one')
    expect(ledger.receipt('two', first)).toMatchObject({
      cash: 8_000_000, lead: 4_000_000, checks: 3_800_000, bonus: 200_000, equity: 20, owned: false,
    })
    const second = finish('one', 0, 2000)
    expect(ledger.receipt('one', second)).toMatchObject({
      cash: 3_480_000, lead: 1_500_000, checks: 1_900_000, bonus: 80_000, equity: 10, owned: true,
    })
    expect(ledger.scores('one', second)).toMatchObject({ current: { id: second }, best: { id: first } })
    expect(ledger.scores('two', second).current).toBeUndefined()
    const other = finish('two', 0, 6000)
    expect(ledger.receipt('two', other)?.rank).toBe(2)
    const tied = finish('three')
    expect(ledger.receipt('one', tied)?.rank).toBe(1)
  })

  it('requires a successful pitch and ordered decisions from the same founder', () => {
    expect(() => ledger.start('owner', 'invalid', 0)).toThrow(Invalid)
    const { id } = ledger.start('owner', 'OOO Labs', 0)
    const play = (step: string, now: number) => ledger.play('owner', id, step, 0, now)
    expect(() => play('sign', 70_000)).toThrow(Invalid)
    expect(() => play('demo', 1000)).toThrow(Invalid)
    expect(() => ledger.play('other', id, 'demo', 0, 9000)).toThrow(Invalid)
    expect(() => ledger.play('owner', id, 'demo', 99, 9000)).toThrow(Invalid)
    play('demo', 9000)
    play('traction', 21_000)
    play('model', 35_000)
    expect(() => play('open', 45_000)).toThrow(Invalid)
    expect(() => play('sign', 46_000)).toThrow(Invalid)
    expect(ledger.receipt('owner', id)).toBeUndefined()
    const stale = ledger.start('owner', 'OOO Labs', 47_000)
    expect(() => ledger.play('owner', stale.id, 'demo', 0, 2_000_000)).toThrow(Invalid)
  })

  it('binds one-use proof to its receipt and original browser and expires it', () => {
    const id = finish('original')
    const other = finish('other')
    expect(() => ledger.issue('other', id, 60_000)).toThrow(Invalid)
    const old = ledger.issue('original', id, 60_000)
    const { code } = ledger.issue('original', id, 70_000)
    expect(ledger.verify(id, old.code, 71_000).verified).toBe(false)
    expect(ledger.verify(other, code, 71_000).verified).toBe(false)
    expect(ledger.verify(id, code, 71_000).verified).toBe(true)
    expect(ledger.verify(id, code, 71_000).verified).toBe(false)
    const next = ledger.issue('original', id, 72_000)
    expect(ledger.verify(id, next.code, 672_000).verified).toBe(false)
  })

  it('renders a public receipt without a login and ignores score edits in a shared URL', async () => {
    const scores = fundraises(() => readFile('receipt.html', 'utf8'), ledger)
    const server = createServer((req, res) => { void scores.handle(req, res, () => res.end()) })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing test port')
    const base = 'http://127.0.0.1:' + address.port
    const endpoint = base + '/api/fundraises'
    let cookie = ''
    const post = (url: string, data: object) => fetch(url, {
      method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    })
    try {
      const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
      const start = await post(endpoint, { company: 'SyncHole' })
      expect(start.status).toBe(201)
      cookie = start.headers.get('set-cookie')!.split(';')[0]
      const { id } = await start.json()
      const run = endpoint + '/' + id
      const link = base + '/raise/' + id
      expect((await fetch(link)).status).toBe(404)
      expect((await post(run, { step: 'demo', choice: 0, cash: 99 })).status).toBe(400)
      let book: Book = { extra: 0, bonus: 0 }
      let time = 1000
      for (const step of ['demo', 'traction', 'model', 'open', 0, 1, 2, 3, 'sign']) {
        time += typeof step === 'number' ? 1000 : 12_000
        now.mockReturnValue(time)
        const response = await post(run, { step, choice: book.bid ? highBid(book) : 1 })
        expect(response.status).toBe(200)
        book = (await response.json()).book
      }
      const publicPage = await fetch(link + '?cash=10')
      expect(publicPage.status).toBe(200)
      expect(publicPage.headers.get('cache-control')).toContain('no-store')
      const html = await publicPage.text()
      expect(html).toContain('<h1>$8,000,000</h1>')
      expect(html).not.toContain('id="issue"')
      expect(await (await fetch(link, { headers: { cookie } })).text()).toContain('id="issue"')
      expect((await fetch(link + 'a')).status).toBe(404)
      cookie = ''
      expect((await post(run + '/proof', {})).status).toBe(404)
    } finally {
      vi.restoreAllMocks()
      server.close()
    }
  })
})
