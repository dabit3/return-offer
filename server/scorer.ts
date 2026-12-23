import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { isAbsolute, join, resolve } from 'node:path'
import { Campaigns } from './campaigns.ts'
import { fundraises } from './http.ts'
import { Ledger } from './ledger.ts'
import { replayBuild } from './replay/build.ts'

function httpsOrigin(value: string | undefined) {
  if (!value?.startsWith('https://') || /[*,]/.test(value) || new URL(value).origin !== value) throw new Error('Expected an HTTPS origin')
  return value
}

export function scorer(env: NodeJS.ProcessEnv) {
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH
  if (!mount || !isAbsolute(mount) || resolve(mount) === '/' || env.SCORE_PRIVATE_KEY || env.SCORE_DB || env.FUNDRAISE_DB) {
    throw new Error('Dedicated scoring volume required; do not import another game’s configuration')
  }
  const games = new Set([httpsOrigin(env.SCORE_GAME_ORIGIN)])
  if (env.SCORE_GAME_ALIAS_ORIGIN !== undefined) games.add(httpsOrigin(env.SCORE_GAME_ALIAS_ORIGIN))
  const viewerOrigin = httpsOrigin(env.SCORE_VIEWER_ORIGIN)
  const build = replayBuild()
  const directory = join(mount, 'public-scorer')
  const file = join(directory, 'issuer.pk8')
  const pin = env.SCORE_PUBLIC_KEY
  // Only a new volume in enrollment mode can create an issuer. Never replace a missing key.
  if (!pin && !existsSync(directory)) {
    mkdirSync(directory, { mode: 0o700 })
    const { privateKey } = generateKeyPairSync('ed25519')
    writeFileSync(file, privateKey.export({ format: 'der', type: 'pkcs8' }), { flag: 'wx', mode: 0o600, flush: true })
  }
  const key = readFileSync(file)
  const privateKey = createPrivateKey({ key, format: 'der', type: 'pkcs8' })
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Invalid scoring issuer')
  const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).toString('base64')
  if (pin && pin !== publicKey) throw new Error('Wrong scoring volume or viewer key')
  const audience = env.SCORE_AUDIENCE ?? ''
  const until = Date.parse(env.SCORE_TEST_UNTIL ?? '')
  if (pin && audience !== 'public' && (!/^AutomatedNonEntrant\/[a-f0-9]{32}$/.test(audience) || !Number.isFinite(until))) {
    throw new Error('Set a test audience and expiry, or explicitly enable public scoring')
  }
  const campaigns = pin && new Campaigns(key.toString('base64'), viewerOrigin, join(directory, 'scores.sqlite'))
  const api = campaigns && fundraises(undefined, new Ledger(join(directory, 'raises.sqlite')), campaigns)
  const status = JSON.stringify({ build, viewerOrigin, publicKey })
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Permissions-Policy', 'unload=(self)')
    const active = audience === 'public' || Date.now() < until
    if (req.url === '/api/scoring/status') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return res.writeHead(api && active ? 200 : 503, { 'Content-Type': 'application/json' }).end(status)
    }
    if (!api || !active || !req.url?.startsWith('/') ||
      (audience !== 'public' && !req.headers['user-agent']?.split(' ').includes(audience))) {
      return res.writeHead(404).end()
    }
    if (req.method === 'POST') {
      const origin = req.headers.origin
      if (!origin || !games.has(origin)) return res.writeHead(403).end()
      // Restore the validated game host for the erase check behind the HTTPS proxy.
      req.headers.host = new URL(origin).host
      req.headers['x-forwarded-proto'] = 'https'
    }
    void api.handle(req, res, () => res.writeHead(404).end())
  })
  if (api) server.once('close', api.close)
  return server
}

if (import.meta.main) {
  const server = scorer(process.env)
  server.listen(Number(process.env.PORT || 3000))
  process.once('SIGTERM', () => server.close())
}
