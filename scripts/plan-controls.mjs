import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const { City } = await server.ssrLoadModule('/src/city.ts')
  const plan = {}
  await City.load(async path => new Response(await readFile('public/' + path)), plan)
  const file = 'src/control-plan.json'
  const data = JSON.stringify(plan, null, 2) + '\n'
  if (process.argv.includes('--check')) {
    const checkedIn = await readFile(file, 'utf8')
    if (checkedIn.replaceAll('\r\n', '\n') !== data) throw new Error('Stale street controls: run npm run plan:controls')
  } else await writeFile(file, data)
} finally {
  await server.close()
}
