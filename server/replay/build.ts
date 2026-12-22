import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const workerFile = resolve('.replay/worker.js')

// Identifies the simulation a replay runs on: the bundled story and physics,
// plus the city it collides with. Changes to art or menus keep the same build.
export function replayBuild(worker = workerFile, city = resolve('public/city')) {
  const hash = createHash('sha256').update(readFileSync(worker))
  for (const file of readdirSync(city, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name)).sort()) {
    hash.update(file.slice(city.length)).update(readFileSync(file))
  }
  return hash.digest('hex').slice(0, 16)
}
