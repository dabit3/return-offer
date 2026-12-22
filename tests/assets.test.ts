import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { expect, it, vi } from 'vitest'
import { Assets, releaseBitmap } from '../src/assets'
import { runPool } from '../src/pool'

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

it('keeps streetwear shader variants separate from the original outfit', () => {
  vi.stubGlobal('Image', class {})
  try {
    const assets = new Assets()
    const scene = new T.Group()
    const original = new T.MeshStandardMaterial()
    original.name = 'Material_0'
    const mesh = new T.SkinnedMesh(new T.BufferGeometry(), original)
    mesh.bind(new T.Skeleton())
    scene.add(mesh)
    assets.models.casey = { scene, animations: [] }
    const material = (color?: number) =>
      (assets.character('casey', color).children[0] as typeof mesh).material
    const teal = material(0x65a9ae), gold = material(0xc69e57)
    expect(material()).toBe(original)
    expect(teal.customProgramCacheKey()).not.toBe(original.customProgramCacheKey())
    expect(teal.customProgramCacheKey()).toBe(gold.customProgramCacheKey())
    expect(teal.userData.clothingTone).not.toEqual(gold.userData.clothingTone)
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([false, true])('keeps a reusable atlas source for compact = %s', async compact => {
  const request = vi.fn(async () => new Response(new Blob(['webp'])))
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('Image', class {
    onload?: () => void
    set src(_: string) { queueMicrotask(() => this.onload?.()) }
  })
  try {
    const atlas = await new Assets(compact).artTexture('pacific', true, true, 4)
    const image = atlas.image
    expect(request).toHaveBeenCalledExactlyOnceWith(compact ? '/mobile/art/pacific.webp' : '/art/pacific.webp')
    expect(revoke).toHaveBeenCalledOnce()
    expect(atlas.flipY).toBe(true)
    expect(atlas.wrapS).toBe(T.RepeatWrapping)
    expect(atlas.colorSpace).toBe(T.SRGBColorSpace)
    expect(atlas.anisotropy).toBe(4)
    expect(atlas.version).toBeGreaterThan(0)
    atlas.dispose()
    expect(atlas.image).toBe(image)
  } finally {
    revoke.mockRestore()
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
