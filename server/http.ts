import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { digest, Invalid, Ledger } from './ledger.ts'
import { renderReceipt } from './receipt.ts'

type Page = () => Promise<string>

async function body(req: IncomingMessage) {
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new Invalid(403)
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Invalid(415)
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 1024) throw new Invalid(413)
  }
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch { /* Invalid JSON and non-object payloads have the same response. */ }
  throw new Invalid(400)
}

const api = '/api/fundraises'

export function fundraises(template: Page = () => readFile('dist/receipt.html', 'utf8'), ledger = new Ledger()) {
  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL('http://game' + (req.url ?? '/'))
    const path = url.pathname
    if (path === '/receipt.html') {
      res.writeHead(302, { Location: '/' })
      return res.end()
    }
    if (!path.startsWith(api) && !path.startsWith('/raise/')) return next()
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)ro_founder=([a-f0-9]{64})(?:;|$)/)?.[1]
    const owner = cookie ? digest(cookie) : ''
    const json = (data: object, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    try {
      if (path.startsWith('/raise/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new Invalid(405)
        const id = path.match(/^\/raise\/([a-f0-9]{32})$/)?.[1]
        const result = id ? ledger.receipt(owner, id) : undefined
        const html = renderReceipt(await template(), result)
        res.writeHead(result ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' })
        return res.end(html)
      }
      if (req.method === 'GET' && path === api) {
        return json(owner ? ledger.scores(owner, url.searchParams.get('receipt')) : {})
      }
      if (req.method !== 'POST') throw new Invalid(405)
      const payload = await body(req)
      const now = Date.now()
      if (path === api) {
        if (Object.keys(payload).some(key => key !== 'company')) throw new Invalid(400)
        const secret = cookie ?? randomBytes(32).toString('hex')
        const run = ledger.start(digest(secret), payload.company, now)
        const secure = 'encrypted' in req.socket || req.headers['x-forwarded-proto'] === 'https'
        res.setHeader('Set-Cookie', 'ro_founder=' + secret +
          '; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000' + (secure ? '; Secure' : ''))
        return json(run, 201)
      }
      const match = path.match(/^\/api\/fundraises\/([a-f0-9]{32})(?:\/(proof|verify))?$/)
      if (!match) throw new Invalid(404)
      const [, id, operation] = match
      if (operation === 'verify') return json(ledger.verify(id, payload.code, now))
      if (!owner) throw new Invalid(404)
      if (operation === 'proof') return json(ledger.issue(owner, id, now))
      if (Object.keys(payload).some(key => key !== 'step' && key !== 'choice')) throw new Invalid(400)
      return json(ledger.play(owner, id, payload.step, payload.choice, now))
    } catch (error) {
      json({ error: 'Fundraise unavailable' }, error instanceof Invalid ? error.status : 500)
    }
  }
  return { handle, close: () => ledger.close() }
}
