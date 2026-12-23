import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const workerFile = resolve('.replay/worker.js')

// The worker returns times and errors. The page and server score them
// separately, so scoring changes must also prompt old tabs to reload.
export function replayBuild(worker = workerFile, city = resolve('public/city')) {
  const hash = createHash('sha256').update(readFileSync(worker))
  hash.update(readFileSync(resolve('src/scoring.ts')))
  for (const file of readdirSync(city, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()) {
    hash.update(file.slice(city.length)).update(readFileSync(file))
  }
  return hash.digest('hex').slice(0, 16)
}
