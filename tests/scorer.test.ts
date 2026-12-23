import { createPublicKey } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { replayBuild } from '../server/replay/build'
import { scorer } from '../server/scorer'

const marker = 'AutomatedNonEntrant/' + '1'.repeat(32)
const game = 'https://game.example'
const alias = 'https://www.other.example'
const viewer = 'https://viewer.example'
const cleanup: (() => void)[] = []
afterEach(() => { for (const dispose of cleanup.splice(0).reverse()) dispose() })

function volume() {
  const mount = mkdtempSync(join(tmpdir(), 'public-scorer-'))
  cleanup.push(() => rmSync(mount, { recursive: true, force: true }))
  return { RAILWAY_VOLUME_MOUNT_PATH: mount, SCORE_GAME_ORIGIN: game, SCORE_VIEWER_ORIGIN: viewer }
}

async function open(env: NodeJS.ProcessEnv) {
  const server = scorer(env)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(() => { if (server.listening) server.close() })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing listener')
  const base = 'http://127.0.0.1:' + address.port
  const headers = { origin: game, 'user-agent': 'Browser ' + marker, 'content-type': 'application/json' }
  return {
    close: () => server[Symbol.asyncDispose](),
    get: (path: string, cookie = '') => fetch(base + path, { headers: { ...headers, cookie } }),
    post: (path: string, data: object, extra: Record<string, string> = {}) => fetch(base + path, {
      method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(data),
    }),
  }
}

const status = '/api/scoring/status'
const runs = '/api/campaigns'
const raises = '/api/fundraises'

it('requires a dedicated volume and pinned issuer before accepting play', async () => {
  const config = volume()
  expect(() => scorer({ ...config, RAILWAY_VOLUME_MOUNT_PATH: undefined })).toThrow()
  expect(() => scorer({ ...config, RAILWAY_VOLUME_MOUNT_PATH: '/data/..' })).toThrow()
  expect(() => scorer({ ...config, RAILWAY_VOLUME_MOUNT_PATH: 'data' })).toThrow()
  expect(() => scorer({ ...config, SCORE_PRIVATE_KEY: 'foreign' })).toThrow()
  expect(() => scorer({ ...config, SCORE_DB: 'foreign.sqlite' })).toThrow()
  expect(() => scorer({ ...config, FUNDRAISE_DB: 'foreign.sqlite' })).toThrow()
  expect(() => scorer({ ...config, SCORE_VIEWER_ORIGIN: 'http://viewer.example' })).toThrow()
  for (const origin of ['', 'http://www.other.example', alias + '/', alias + '/game', 'https://*.other.example', game + ',' + alias]) {
    expect(() => scorer({ ...config, SCORE_GAME_ALIAS_ORIGIN: origin })).toThrow()
  }
  const setup = await open(config)
  const response = await setup.get(status)
  expect(response.status).toBe(503)
  const info = await response.json()
  expect(info).toEqual({ build: replayBuild(), viewerOrigin: viewer, publicKey: expect.any(String) })
  const key = createPublicKey({ key: Buffer.from(info.publicKey, 'base64'), format: 'der', type: 'spki' })
  expect(key.asymmetricKeyType).toBe('ed25519')
  expect((await setup.post(runs, {})).status).toBe(404)
  await setup.close()
  const folder = join(config.RAILWAY_VOLUME_MOUNT_PATH, 'public-scorer')
  expect(readdirSync(folder)).toEqual(['issuer.pk8'])
  const file = join(folder, 'issuer.pk8')
  expect(statSync(file).mode & 0o777).toBe(0o600)
  expect(() => scorer({ ...config, SCORE_PUBLIC_KEY: 'other' })).toThrow()
  expect(() => scorer({ ...config, SCORE_PUBLIC_KEY: info.publicKey })).toThrow()
  rmSync(file)
  expect(() => scorer(config)).toThrow()
  expect(() => scorer({ ...config, SCORE_PUBLIC_KEY: info.publicKey, SCORE_AUDIENCE: 'public' })).toThrow()
})

it('limits a rehearsal to the selected browser and retains both ledgers and issuer on restart', async () => {
  const config = volume()
  const setup = await open(config)
  const info = await (await setup.get(status)).json()
  await setup.close()
  const pinned = { ...config, SCORE_PUBLIC_KEY: info.publicKey, SCORE_AUDIENCE: marker,
    SCORE_TEST_UNTIL: new Date(Date.now() + 60000).toISOString() }
  const test = await open(pinned)
  const response = await test.get(status)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(response.headers.has('set-cookie')).toBe(false)
  expect(await response.json()).toEqual(info)
  expect((await test.post(status, {})).status).toBe(405)
  for (const path of ['/', '/issuer.pk8', '/public-scorer/scores.sqlite', '/.replay/worker.js']) {
    expect((await test.get(path)).status).toBe(404)
  }
  expect((await test.post(runs, {}, { origin: alias })).status).toBe(403)
  expect((await test.post(runs, {}, { 'user-agent': marker + 'x' })).status).toBe(404)
  const start = await test.post(runs, {})
  expect(start.status).toBe(201)
  const set = start.headers.get('set-cookie')!
  expect(set).toContain('HttpOnly; SameSite=Lax; Path=/')
  expect(set).toContain('; Secure')
  const cookie = set.split(';')[0]
  const campaign = await start.json()
  expect(campaign.build).toBe(info.build)
  const path = runs + '/' + campaign.id
  const pitch = await (await test.post(raises, { company: 'SyncHole' }, { cookie })).json()
  const begin = { action: 'begin', sequence: 0, frames: [[0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0]] }
  const result = await test.post(path, begin, { cookie, 'x-replay-build': info.build })
  expect(await result.json()).toMatchObject({ sequence: 1, link: null })
  await test.close()

  const off = await open({ ...pinned, SCORE_TEST_UNTIL: new Date(0).toISOString() })
  expect((await off.get(status)).status).toBe(503)
  expect((await off.get(path, cookie)).status).toBe(404)
  await off.close()
  const live = await open({ ...pinned, SCORE_AUDIENCE: 'public' })
  expect(await (await live.get(status)).json()).toEqual(info)
  expect((await live.get(path)).status).toBe(404)
  expect(await (await live.get(path, cookie)).json()).toMatchObject({ sequence: 1, id: campaign.id })
  const bid = { step: 'demo', choice: 'U' }
  expect((await live.post(raises + '/' + pitch.id, bid, { cookie, 'user-agent': 'Browser' })).status).toBe(200)
  expect((await live.post('/api/history/erase', { confirm: 'erase' }, { cookie })).status).toBe(200)
  expect((await live.get(path, cookie)).status).toBe(404)
  expect((await live.post(raises + '/' + pitch.id, bid, { cookie })).status).toBe(404)
}, 20000)

it('accepts only the configured game origins and keeps their host-only cookies independent', async () => {
  const config = volume()
  const setup = await open(config)
  const { publicKey } = await (await setup.get(status)).json()
  await setup.close()
  const live = await open({ ...config, SCORE_GAME_ALIAS_ORIGIN: alias, SCORE_PUBLIC_KEY: publicKey, SCORE_AUDIENCE: 'public' })
  for (const origin of ['', 'null', 'https://other.example', alias + '.invalid', alias + ':444', game + '/', viewer]) {
    const response = await live.post(runs, {}, { origin, 'x-forwarded-host': new URL(game).host })
    expect(response.status).toBe(403)
    expect(response.headers.has('set-cookie')).toBe(false)
  }
  const players = []
  for (const origin of [game, alias]) {
    expect((await live.post(runs, {}, { origin, 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    const start = await live.post(runs, {}, { origin, 'sec-fetch-site': 'same-origin' })
    expect(start.status).toBe(201)
    const set = start.headers.get('set-cookie')!
    expect(set).not.toMatch(/domain=/i)
    expect(set).toContain('; Secure')
    const cookie = set.split(';')[0]
    const path = runs + '/' + (await start.json()).id
    expect((await live.get(path, cookie)).status).toBe(200)
    players.push({ origin, cookie, path })
  }
  const [first, second] = players
  expect((await live.get(first.path, second.cookie)).status).toBe(404)
  expect((await live.get(second.path, first.cookie)).status).toBe(404)
  for (const { origin, cookie, path } of players.reverse()) {
    // Without Fetch Metadata the erase check compares the original Origin and restored host.
    expect((await live.get(path, cookie)).status).toBe(200)
    expect((await live.post('/api/history/erase', { confirm: 'erase' }, { origin, cookie })).status).toBe(200)
    expect((await live.get(path, cookie)).status).toBe(404)
  }
})
