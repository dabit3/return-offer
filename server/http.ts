import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { digest, Invalid, Ledger } from './ledger.ts'
import { renderReceipt } from './receipt.ts'
import { Campaigns } from './campaigns.ts'

type Page = () => Promise<string>

async function body(req: IncomingMessage, limit = 1024) {
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new Invalid(403)
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Invalid(415)
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > limit) throw new Invalid(413)
  }
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch { /* Invalid JSON and non-object payloads have the same response. */ }
  throw new Invalid(400)
}

const api = '/api/fundraises'
const campaignApi = '/api/campaigns'
const eraseApi = '/api/history/erase'

export function fundraises(template: Page = () => readFile('dist/receipt.html', 'utf8'),
  ledger = new Ledger(), campaigns = Campaigns.configured()) {
  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL('http://game' + (req.url ?? '/'))
    const path = url.pathname
    if (path === '/receipt.html') {
      res.writeHead(302, { Location: '/' })
      return res.end()
    }
    const campaign = path.startsWith(campaignApi)
    if (!path.startsWith(api) && !path.startsWith('/raise/') && !campaign && path !== eraseApi) return next()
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
      const campaignId = path.match(/^\/api\/campaigns\/([a-f0-9]{32})$/)?.[1]
      if (req.method === 'GET' && campaignId) {
        if (!campaigns) return json({ enabled: false })
        return json(await campaigns.resume(owner, campaignId))
      }
      if (req.method !== 'POST') throw new Invalid(405)
      const payload = await body(req, campaignId ? 64 * 1024 : 1024)
      if (path === eraseApi) {
        const site = req.headers['sec-fetch-site']
        if (site && site !== 'same-origin') throw new Invalid(403)
        if (!site && req.headers.origin) {
          const protocol = 'encrypted' in req.socket || req.headers['x-forwarded-proto'] === 'https' ? 'https:' : 'http:'
          if (req.headers.origin !== protocol + '//' + req.headers.host) throw new Invalid(403)
        }
        if (url.search || Object.keys(payload).length !== 1 || payload.confirm !== 'erase') throw new Invalid(400)
        // No account IDs from the client. A local-only player may have no cookie.
        if (owner) {
          if (campaigns) campaigns.erase(owner, ledger)
          else ledger.erase(owner, Campaigns.existingFile())
        }
        return json({ erased: true, scope: owner ? 'player' : 'local' })
      }
      const now = Date.now()
      if (campaign && !campaigns) return json({ enabled: false })
      if (campaignId) return json(await campaigns!.play(owner, campaignId, payload, now, ledger,
        String(req.headers['x-replay-build'] ?? '')))
      if (path === api || path === campaignApi) {
        if (Object.keys(payload).some(key => campaign || key !== 'company')) throw new Invalid(400)
        const secret = cookie ?? randomBytes(32).toString('hex')
        const run = campaign ? campaigns!.start(digest(secret), now) : ledger.start(digest(secret), payload.company, now)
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
      json({ error: campaign ? 'Campaign unavailable' : 'Fundraise unavailable' }, error instanceof Invalid ? error.status : 500)
    }
  }
  return { handle, close: () => { campaigns?.close(); ledger.close() } }
}
