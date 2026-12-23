import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { City, type Intersection } from '../src/city'
import controlPlan from '../src/control-plan.json'

const load = async (path: string) => new Response(await readFile('public/' + path))

// Preserve iteration order and shared controls, not just fixture counts.
function layout(city: City) {
  const hash = createHash('sha256')
  const owners = new Map<Intersection, [string, number]>()
  for (const street of city.streets.values()) {
    for (const [end, control] of street.controls.entries()) {
      if (control && street.mergedEnd !== end) owners.set(control, [street.id, end])
    }
    hash.update(JSON.stringify([street.id, street.controls, street.mergedEnd, street.supports, street.reserved]))
  }
  for (const [id, block] of city.blocks) {
    const links = [...block.crosswalks, ...block.corners].map(p => owners.get(p.control))
    hash.update(JSON.stringify([id, block.fixtures, block.crosswalks, block.corners, links, block.poles, block.trees]))
  }
  return hash.digest('hex')
}

it('reproduces the full curb search with the bundled control plan', async () => {
  const plan = { inputs: [], setbacks: {}, mounts: {} }
  const searched = layout(await City.load(load, plan))
  expect(plan, 'Regenerate with npm run plan:controls').toEqual(controlPlan)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    expect(layout(await City.load(load))).toBe(searched)
    expect(warn).not.toHaveBeenCalled()
    // Re-encode a source without changing any geometry.
    const changed = await City.load(async path => {
      if (path !== 'city/streetscape.gz') return load(path)
      return new Response(gunzipSync(await readFile('public/' + path)).toString() + ' ')
    })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('searching for street controls'))
    expect(layout(changed)).toBe(searched)
  } finally {
    warn.mockRestore()
  }
}, 30000)

it('falls back on a rejected placement digest but fails generation', async () => {
  const expected = layout(await City.load(load))
  const error = new DOMException('Digest failed', 'OperationError')
  const digest = vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(error)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    expect(layout(await City.load(load))).toBe(expected)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('searching for street controls'))
    await expect(City.load(load, { inputs: [], setbacks: {}, mounts: {} })).rejects.toBe(error)
  } finally {
    digest.mockRestore()
    warn.mockRestore()
  }
}, 30000)

it('cannot generate a plan without Web Crypto', async () => {
  vi.stubGlobal('crypto', undefined)
  try {
    await expect(City.load(load, { inputs: [], setbacks: {}, mounts: {} })).rejects.toThrow(/Web Crypto/)
  } finally {
    vi.unstubAllGlobals()
  }
}, 30000)
