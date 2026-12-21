import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import sirv from 'sirv'
import score from '../score-viewer/api/score.ts'
import { Campaigns } from '../server/campaigns.ts'
import { fundraises } from '../server/http.ts'
import { Ledger } from '../server/ledger.ts'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return String(server.address().port)
}

// Use the production middleware and clock, but no deployed keys, users or saves.
export async function disposableCampaign() {
  execFileSync(process.execPath, ['build.mjs'], { cwd: new URL('../score-viewer/', import.meta.url) })
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const origin = 'https://scores.example'
  const key = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
  const api = fundraises(undefined, new Ledger(':memory:'), new Campaigns(key, origin, ':memory:'))
  const files = sirv('dist')
  const server = createServer((req, res) => { void api.handle(req, res, () => files(req, res)) })
  server.once('close', api.close)
  const port = await listen(server)
  process.env.SCORE_PUBLIC_KEY = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  const assets = sirv('score-viewer/dist')
  const viewer = createServer((req, res) => assets(req, res, () => score(req, res)))
  const local = 'http://127.0.0.1:' + await listen(viewer)
  return {
    port,
    close() { server.close(); viewer.close() },
    async check(browser, link, totals, out) {
      const { origin: host, pathname, search, searchParams } = new URL(link)
      assert.equal(host, origin)
      const [data, signature] = searchParams.get('proof').split('.')
      const record = JSON.parse(Buffer.from(data, 'base64url'))
      assert.deepEqual(record, { v: 1, id: pathname.slice(7), ...totals, missions: 25, finishedAt: record.finishedAt })
      const guest = await browser.newContext({ viewport: { width: 1080, height: 900 } })
      try {
        const page = await guest.newPage()
        const response = await page.goto(local + pathname + search)
        assert.equal(response.status(), 200)
        assert.equal(await page.locator('h1 strong').textContent(), totals.score.toLocaleString('en-US'))
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: out + '/public-score.png', fullPage: true })
      } finally { await guest.close() }
      const invalid = [pathname, pathname + search + '.', '/score/' + '0'.repeat(32) + search]
      for (const field of ['score', 'activeMs', 'errors', 'bonus', 'missions', 'finishedAt']) {
        const changed = JSON.stringify({ ...record, [field]: record[field] + 1 })
        invalid.push(pathname + '?proof=' + Buffer.from(changed).toString('base64url') + '.' + signature)
      }
      for (const path of invalid) assert.equal((await fetch(local + path)).status, 404)
      console.log('Verified public score and rejected', invalid.length, 'edited or incomplete links')
    },
  }
}
