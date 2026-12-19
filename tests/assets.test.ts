import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, it, vi } from 'vitest'
import { Assets, releaseBitmap, runPool } from '../src/assets'

it('keeps the playable model without retaining its glTF loader state', async () => {
  const scene = new T.Group()
  const animations = [new T.AnimationClip('idle', 1, [])]
  const decoded = { scene, animations, parser: {} } as Awaited<ReturnType<GLTFLoader['loadAsync']>>
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue(decoded)
  vi.stubGlobal('Image', class {})
  try {
    const assets = new Assets()
    await assets.loadModel('miles')
    expect(assets.models.miles).toEqual({ scene, animations })
    expect(assets.models.miles.scene).toBe(scene)
  } finally {
    load.mockRestore()
    vi.unstubAllGlobals()
  }
})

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

it.each([false, true])('keeps a reusable atlas source for compact = %s', async compact => {
  const decode = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('Image', class {
    src = ''
    decode = decode
  })
  try {
    const atlas = await new Assets(compact).artTexture('pacific', true, true, 4)
    const image = atlas.image
    expect(image.src).toBe(compact ? '/mobile/art/pacific.webp' : '/art/pacific.webp')
    expect(decode).toHaveBeenCalledOnce()
    expect(atlas.flipY).toBe(true)
    expect(atlas.wrapS).toBe(T.RepeatWrapping)
    expect(atlas.colorSpace).toBe(T.SRGBColorSpace)
    expect(atlas.anisotropy).toBe(4)
    expect(atlas.version).toBeGreaterThan(0)
    atlas.dispose()
    expect(atlas.image).toBe(image)
  } finally {
    vi.unstubAllGlobals()
  }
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
