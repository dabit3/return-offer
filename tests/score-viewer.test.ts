import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import sirv from 'sirv'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import score from '../score-viewer/api/score'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const spki = { format: 'der', type: 'spki' } as const
const run = {
  v: 1, id: '0123456789abcdef0123456789abcdef', score: 1475328, bonus: 368832,
  activeMs: 3723004, errors: 2, missions: 25, finishedAt: Date.UTC(2026, 11, 18, 22, 31, 55),
}

function proof(data = JSON.stringify(run), prefix = 'return-offer:finish:v1:') {
  const payload = Buffer.from(data).toString('base64url')
  return payload + '.' + sign(null, Buffer.from(prefix + payload), privateKey).toString('base64url')
}

const token = proof()
const path = '/score/' + run.id
const link = path + '?proof=' + token

describe('public score receipts', () => {
  const server = createServer()
  let origin: string
  beforeAll(async () => {
    execFileSync(process.execPath, ['build.mjs'], { cwd: new URL('../score-viewer/', import.meta.url) })
    const assets = sirv('score-viewer/dist')
    server.on('request', (req, res) => assets(req, res, () => { score(req, res) }))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener')
    origin = 'http://127.0.0.1:' + address.port
  })
  afterAll(() => { server.close() })
  beforeEach(() => {
    vi.stubEnv('SCORE_PUBLIC_KEY', publicKey.export(spki).toString('base64'))
  })
  afterEach(() => { vi.unstubAllEnvs() })

  it('serves instructions at the root without a key, a score or a link to the game', async () => {
    vi.stubEnv('SCORE_PUBLIC_KEY', undefined)
    const response = await fetch(origin + '/')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    const html = await response.text()
    expect(html).toContain('open the full link')
    expect(html).toContain('Share score')
    expect(html).toContain('Copy link')
    expect(html).toContain('Career')
    expect(html).not.toMatch(/<a\b|<form|<script|sign in|Verified run|Final score|Run ID|\/score\//i)
    const proofOnly = await fetch(origin + '/?proof=' + token)
    expect(await proofOnly.text()).toBe(html)
  })

  it('shows only signed values in the page and link preview without a game session', async () => {
    const response = await fetch(origin + link + '&score=777777&bonus=888888')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.has('set-cookie')).toBe(false)
    const html = await response.text()
    expect(html).toContain('property="og:title" content="1,475,328 points · Return Offer"')
    expect(html).toContain('Verified run')
    expect(html).toContain('>1,475,328</strong>')
    expect(html).toContain('>25 / 25</dd>')
    expect(html).toContain('>01:02:03.004</dd>')
    expect(html).toContain('>2</dd>')
    expect(html).toContain('Performance bonus</dt><dd>$368,832')
    expect(html).toContain('2026-12-18T22:31:55.000Z')
    expect(html).toContain(run.id)
    expect(html).not.toMatch(/777777|888888|<script|<form/)
    expect(html).not.toContain(token)
  })

  it('shows a clean run and does not wrap active time at 24 hours', async () => {
    const data = { ...run, activeMs: 90000000, score: 20650, bonus: 5163, errors: 0 }
    const response = await fetch(origin + path + '?proof=' + proof(JSON.stringify(data)))
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain('25:00:00.000')
    expect(html).toContain('Errors</dt><dd>0')
    expect(html).toContain('Performance bonus</dt><dd>$5,163')
  })

  it('shows every digit of a high-precision score in the same signed format', async () => {
    const data = { ...run, score: 54_000_003_703 }
    const response = await fetch(origin + path + '?proof=' + proof(JSON.stringify(data)))
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain('>54,000,003,703</strong>')
    expect(html).toContain('54,000,003,703 points · Return Offer')
  })

  async function rejected(url: string, status = 404) {
    const response = await fetch(origin + url)
    expect(response.status).toBe(status)
    const html = await response.text()
    expect(html).toContain('Score unavailable · Return Offer')
    expect(html).not.toMatch(/Verified run|Final score|1,475,328|<script|Performance bonus/)
    expect(html).not.toContain(run.id)
  }

  it('rejects missing, ambiguous, malformed and mismatched links', async () => {
    await rejected('/score/')
    await rejected(path)
    await rejected(path + '?score=1475328')
    await rejected(link + '&proof=' + token)
    await rejected(link + '=')
    await rejected(link + '.extra')
    await rejected(link.replace(run.id, run.id.toUpperCase()))
    await rejected(link.replace(run.id, 'a'.repeat(32)) + '&id=' + run.id)
    await rejected('/api/score?id=' + run.id + '&proof=' + token)
    await rejected(path + '?proof=%3Cscript%3E')
  })

  it('rejects altered payloads, wrong signatures, wrong domains and unrelated signers', async () => {
    const altered = Buffer.from(JSON.stringify({ ...run, score: 0 })).toString('base64url')
    const [payload, signature] = token.split('.')
    await rejected(link.replace(payload, altered))
    await rejected(link.replace(signature, 'A'.repeat(86)))
    await rejected(path + '?proof=' + proof(JSON.stringify(run), ''))
    vi.stubEnv('SCORE_PUBLIC_KEY', generateKeyPairSync('ed25519').publicKey.export(spki).toString('base64'))
    await rejected(link)
  })

  it('rejects even signed records outside the completed-run schema', async () => {
    for (const fields of [
      { v: 2 }, { missions: 24 }, { score: '9000' }, { bonus: -1 }, { activeMs: 0.5 },
      { errors: null }, { errors: undefined }, { score: Number.MAX_SAFE_INTEGER + 1 },
      { finishedAt: Number.MAX_SAFE_INTEGER }, { extra: '<script>' },
    ]) {
      await rejected(path + '?proof=' + proof(JSON.stringify({ ...run, ...fields })))
    }
    await rejected(path + '?proof=' + proof('not JSON'))
  })

  it('fails closed without the expected Ed25519 key', async () => {
    const wrongType = generateKeyPairSync('x25519').publicKey.export(spki).toString('base64')
    for (const key of [undefined, 'invalid', wrongType]) {
      vi.stubEnv('SCORE_PUBLIC_KEY', key)
      await rejected(link, 503)
    }
  })

  it('verifies HEAD like GET and has no write route', async () => {
    const head = await fetch(origin + link, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect((await fetch(origin + path, { method: 'HEAD' })).status).toBe(404)
    const post = await fetch(origin + link, { method: 'POST' })
    expect(post.status).toBe(405)
    expect(post.headers.get('allow')).toBe('GET, HEAD')
  })
})
