import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { seams } from '../src/tailoring'

test('Every cloth repair still has its one place in the fabric shader', () => {
  const source = readFileSync('src/assets.ts', 'utf8')
  for (const seam of Object.values(seams)) expect(source.split(seam)).toHaveLength(2)
})
