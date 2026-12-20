import { Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import { expect, it, vi } from 'vitest'
import { View } from '../src/render'
import { releaseHiddenImageTextures } from '../src/texture-residency'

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
