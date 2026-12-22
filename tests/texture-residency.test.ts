import { Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { expect, it, vi } from 'vitest'
import { Landmarks } from '../src/landmarks'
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

class Image {}

// Real districts, eviction and uploads over a stand-in for the GPU.
function streaming(sites: { x: number, maps: Texture[] }[]) {
  const uploaded = new Set<unknown>()
  const scene = new Scene()
  const districts = sites.map(({ x, maps }) => {
    const root = new Group()
    root.add(...maps.map(map => new Mesh(undefined, new MeshStandardMaterial({ map }))))
    for (const map of new Set(maps)) map.addEventListener('dispose', () => uploaded.delete(map))
    scene.add(root)
    return { site: { x, z: 0, range: 100 }, root, built: true, resident: false, retry: 0 }
  })
  const turns: (() => void)[] = []
  const view = Object.assign(Object.create(View.prototype), {
    scene, uniformsOf: () => undefined, uploadTurn: () => new Promise<void>(resolve => turns.push(resolve)),
    gl: {
      getContext: () => ({ isContextLost: () => false }), getRenderTarget: () => null, setRenderTarget() {},
      compileAsync: async () => {},
      properties: { has: (key: unknown) => uploaded.has(key), get: () => ({}) },
      initTexture: (texture: Texture) => { uploaded.add(texture) },
    },
  })
  const landmarks = Object.assign(Object.create(Landmarks.prototype), { view, districts, paced: () => true })
  const settle = () => new Promise(resolve => setTimeout(resolve))
  return {
    uploaded, turns, settle,
    move: (x: number) => landmarks.update({ x, z: 0 }, 0),
    finish: async () => {
      await settle()
      while (turns.length) {
        for (const turn of turns.splice(0)) turn()
        await settle()
      }
    },
  }
}

function encodedTexture() {
  const image = new Image()
  keepEncoded(image, async () => new Blob())
  return new Texture(image as HTMLImageElement)
}

function stubImages() {
  vi.stubGlobal('HTMLImageElement', Image)
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }))
}

it('holds no scenery textures when the player leaves mid-preload, and restores them on return', async () => {
  stubImages()
  try {
    const maps = Array.from({ length: 6 }, encodedTexture)
    const { uploaded, turns, settle, move, finish } = streaming([{ x: 0, maps }])
    move(0)
    await settle()
    turns.shift()!()
    await settle()
    expect(uploaded.size).toBe(1)
    move(2000)
    await finish()
    expect(uploaded.size).toBe(0)

    move(0)
    await settle()
    move(2000)
    move(0)
    await finish()
    expect(uploaded.size).toBe(maps.length)
    move(2000)
    expect(uploaded.size).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('releases a texture shared by two districts once the player has left both', async () => {
  stubImages()
  try {
    const shared = encodedTexture()
    const { uploaded, move, finish } = streaming([{ x: 0, maps: [shared] }, { x: 200, maps: [shared] }])
    move(100)
    await finish()
    expect(uploaded.has(shared)).toBe(true)
    move(700)
    expect(uploaded.has(shared)).toBe(true)
    move(900)
    expect(uploaded.has(shared)).toBe(false)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('frees the decoded copy when an upload fails', async () => {
  const bitmap = { close: vi.fn() }
  vi.stubGlobal('createImageBitmap', async () => bitmap)
  try {
    const texture = encodedTexture(), image = texture.image
    const gl = {
      getContext: () => ({ isContextLost: () => false }), properties: { has: () => false },
      initTexture: () => { throw new Error('upload failed') },
    } as unknown as WebGLRenderer
    await expect(uploadTextures(gl, [texture])).rejects.toThrow('upload failed')
    expect(texture.image).toBe(image)
    expect(bitmap.close).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
