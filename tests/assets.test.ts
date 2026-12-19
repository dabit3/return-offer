import * as T from 'three'
import { expect, it, vi } from 'vitest'
import { releaseBitmap, runPool } from '../src/assets'

it('bounds concurrent tasks while processing every item in runPool', async () => {
  const items = [0, 1, 2, 3, 4, 5, 6, 7]
  let active = 0
  let peak = 0
  const seen: number[] = []

  await runPool(items, 3, async item => {
    active++
    peak = Math.max(peak, active)
    await new Promise(resolve => setTimeout(resolve, 10))
    seen.push(item)
    active--
  })

  expect(peak).toBeLessThanOrEqual(3)
  expect(seen.sort((a, b) => a - b)).toEqual(items)
})

it('closes an ImageBitmap texture source when releasing bitmaps', () => {
  class FakeBitmap {
    close = vi.fn()
  }
  vi.stubGlobal('ImageBitmap', FakeBitmap)
  try {
    const bitmap = new FakeBitmap()
    const tex = new T.Texture(bitmap as unknown as ImageBitmap)
    releaseBitmap(tex)
    expect(bitmap.close).toHaveBeenCalledTimes(1)

    const empty = new T.Texture()
    expect(() => releaseBitmap(empty)).not.toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})
