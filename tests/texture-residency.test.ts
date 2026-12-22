import { Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { expect, it, vi } from 'vitest'
import { View } from '../src/render'
import { keepEncoded, releaseHiddenImageTextures, uploadTextures } from '../src/texture-residency'

it('releases only uploaded image textures no longer used by a visible scene group', () => {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  try {
    const source = new Image()
    const old = new Texture(source), shared = new Texture(source), cold = new Texture(source)
    const bitmap = new Texture({})
    const expired = new Group()
    expired.visible = false
    const mesh = (map: Texture) => new Mesh(undefined, new MeshStandardMaterial({ map }))
    expired.add(mesh(old), mesh(old), mesh(shared), mesh(cold), mesh(bitmap))
    const current = new Group()
    const lod = mesh(shared)
    lod.visible = false
    current.add(lod)
    const scene = new Scene()
    scene.add(expired, current)
    const disposals = [old, shared, cold, bitmap].map(texture => {
      const dispose = vi.fn()
      texture.addEventListener('dispose', dispose)
      return dispose
    })

    releaseHiddenImageTextures(scene, texture => texture !== cold)
    expect(disposals.map(dispose => dispose.mock.calls.length)).toEqual([1, 0, 0, 0])
    expect(old.image).toBe(source)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('does not evict textures during context loss or after restoration', () => {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  try {
    const map = new Texture(new Image())
    const dispose = vi.fn()
    map.addEventListener('dispose', dispose)
    const mesh = new Mesh(undefined, new MeshStandardMaterial({ map }))
    mesh.visible = false
    const scene = new Scene()
    scene.add(mesh)
    const has = vi.fn(() => true)
    let lost = false
    const context = { isContextLost: () => lost }
    const view = Object.assign(Object.create(View.prototype), {
      scene, gl: { getContext: () => context, properties: { has } }, contextRestored: false,
    })

    view.releaseHiddenTextures()
    expect(dispose).toHaveBeenCalledTimes(1)
    has.mockClear()
    dispose.mockClear()
    lost = true
    view.releaseHiddenTextures()
    lost = false
    view.contextRestored = true
    view.releaseHiddenTextures()
    expect(has).not.toHaveBeenCalled()
    expect(dispose).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('releases only the scenery left behind, including atlases bound as shader uniforms', () => {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  try {
    const map = new Texture(new Image()), atlas = new Texture(new Image()), shared = new Texture(new Image())
    const left = new Group(), near = new Group()
    const material = new MeshStandardMaterial({ map })
    const nearMaterial = new MeshStandardMaterial()
    left.add(new Mesh(undefined, material))
    near.add(new Mesh(undefined, nearMaterial))
    const scene = new Scene()
    scene.add(left, near)
    const uniforms = new Map<unknown, Record<string, { value: Texture }>>([[material, { atlas: { value: atlas }, shared: { value: shared } }], [nearMaterial, { shared: { value: shared } }]])
    const released: Texture[] = []
    for (const texture of [map, atlas, shared]) texture.addEventListener('dispose', () => released.push(texture))
    releaseHiddenImageTextures(scene, () => true, material => uniforms.get(material), root => root === left)
    expect(released).toEqual([map, atlas])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('uploads a background decode once and keeps the image as the restorable source', async () => {
  const bitmap = { close: vi.fn() }
  const decode = vi.fn(async () => bitmap)
  vi.stubGlobal('createImageBitmap', decode)
  try {
    const image = {}, failed = {}
    keepEncoded(image, async () => new Blob())
    keepEncoded(failed, async () => { throw new Error('offline') })
    const a = new Texture(image), b = new Texture(image), missing = new Texture(failed)
    const seen: unknown[] = [], uploaded = new Set<Texture>()
    const gl = {
      getContext: () => ({ isContextLost: () => false }),
      properties: { has: (texture: Texture) => uploaded.has(texture) },
      initTexture: (texture: Texture) => { seen.push(texture.image); uploaded.add(texture) },
    } as unknown as WebGLRenderer
    await uploadTextures(gl, [a, b, missing])
    await uploadTextures(gl, [a, b])
    expect(decode).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([bitmap, bitmap])
    expect(a.image).toBe(image)
    expect(uploaded.has(missing)).toBe(false)
    expect(bitmap.close).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
