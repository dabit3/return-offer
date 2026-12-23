import { createPublicKey, verify, type KeyObject } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

type Finish = {
  v: 1
  id: string
  score: number
  bonus: number
  activeMs: number
  errors: number
  missions: 25
  finishedAt: number
}

function verificationKey() {
  const encoded = process.env.SCORE_PUBLIC_KEY?.trim()
  if (!encoded) return
  try {
    const format = { format: 'der', type: 'spki' } as const
    const key = createPublicKey({ ...format, key: Buffer.from(encoded, 'base64') })
    if (key.asymmetricKeyType === 'ed25519' && key.export(format).toString('base64') === encoded) return key
  } catch { /* Missing and invalid configuration both fail closed. */ }
}

export function verifiedFinish(url: string, key: KeyObject): Finish | undefined {
  // Only the path identifies a run. Never take the ID or score from query parameters.
  const path = /^\/score\/([0-9a-f]{32})\?/.exec(url)
  if (!path) return
  const proofs = new URLSearchParams(url.slice(path[0].length)).getAll('proof')
  if (proofs.length !== 1) return
  const match = /^([A-Za-z0-9_-]{1,1024})\.([A-Za-z0-9_-]{86})$/.exec(proofs[0])
  if (!match) return
  const [, payload, signature] = match
  const data = Buffer.from(payload, 'base64url')
  const sig = Buffer.from(signature, 'base64url')
  // Buffer.from accepts padding and non-canonical encodings; require the issuer's exact form.
  if (data.toString('base64url') !== payload || sig.toString('base64url') !== signature) return
  if (!verify(null, Buffer.from('return-offer:finish:v1:' + payload), key, sig)) return

  try {
    const run: Finish = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
    if (run?.v !== 1 || run.id !== path[1] || run.missions !== 25 || Object.keys(run).length !== 8) return
    const counts = [run.score, run.bonus, run.activeMs, run.errors, run.finishedAt]
    if (!counts.every(value => Number.isSafeInteger(value) && value >= 0)) return
    if (!run.finishedAt || !Number.isFinite(new Date(run.finishedAt).getTime())) return
    return run
  } catch { /* Invalid UTF-8 or JSON is not a receipt. */ }
}

function duration(ms: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const clock = [pad(ms / 3600000), pad(ms / 60000 % 60), pad(ms / 1000 % 60)].join(':')
  return clock + '.' + String(ms % 1000).padStart(3, '0')
}

function receipt(run: Finish) {
  const score = run.score.toLocaleString('en-US')
  const bonus = '$' + run.bonus.toLocaleString('en-US')
  const active = duration(run.activeMs)
  const date = new Date(run.finishedAt)
  const finished = date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
  return {
    title: score + ' points · Return Offer',
    description: `Verified run · ${run.missions} missions · ${active} active time · ${run.errors} ${run.errors === 1 ? 'error' : 'errors'} · ${bonus} performance bonus`,
    body: `
      <h1>Final score <strong class="${score.length > 15 ? 'small' : score.length > 10 ? 'medium' : ''}">${score}</strong></h1>
      <dl class="stats">
        <div><dt>Missions completed</dt><dd>${run.missions} / 25</dd></div>
        <div><dt>Active time</dt><dd>${active}</dd></div>
        <div><dt>Errors</dt><dd>${run.errors.toLocaleString('en-US')}</dd></div>
        <div><dt>Performance bonus</dt><dd>${bonus}</dd></div>
      </dl>
      <footer>
        <dl>
          <div><dt>Finished</dt><dd><time datetime="${date.toISOString()}">${finished} UTC</time></dd></div>
          <div><dt>Run ID</dt><dd><code>${run.id}</code></dd></div>
        </dl>
        <p>The game’s signature verifies this run, not the player’s identity.</p>
      </footer>`,
  }
}

function page(run: Finish | undefined, configured: boolean) {
  const { title, description, body } = run ? receipt(run) : {
    title: 'Score unavailable · Return Offer',
    description: 'This score could not be verified.',
    body: configured
      ? '<h1 class="error">Invalid score link</h1><p>We couldn’t verify this result. Ask the player to share the full link from the finish screen.</p>'
      : '<h1 class="error">Score unavailable</h1><p>We can’t check the game’s signature right now. Try this link again later.</p>',
  }
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
  const origin = host && /^[a-z0-9.-]+$/i.test(host) ? 'https://' + host : ''
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0a1215">
  <title>${title}</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${origin}/finish.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="/score.css">
</head>
<body>
  <main>
    <header>
      <span class="logo">Return <em>Offer</em></span>
      ${run ? '<span class="verified"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/><path d="m5 10 3 3 7-7" fill="none" stroke="#0a1215" stroke-width="2"/></svg> Verified run</span>' : ''}
    </header>
    ${body}
  </main>
</body>
</html>`
}

export default function score(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Robots-Tag', 'noindex')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    return res.end()
  }
  const key = verificationKey()
  const run = key && verifiedFinish(req.url ?? '', key)
  res.writeHead(!key ? 503 : run ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(req.method === 'HEAD' ? undefined : page(run, !!key))
}
