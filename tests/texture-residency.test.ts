import { Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import { expect, it, vi } from 'vitest'
import { Landmarks } from '../src/landmarks'
import { View } from '../src/render'
import { releaseHiddenImageTextures } from '../src/texture-residency'

it('warms up initial districts together and precompiles districts that arrive later', async () => {
  const scene = new Scene(), camera = {}, target = {}
  const compileAsync = vi.fn().mockResolvedValue(undefined)
  const gl = {
    compileAsync, getContext: () => ({ isContextLost: () => false }),
    getRenderTarget: () => target, setRenderTarget: vi.fn(),
  }
  const view = Object.assign(Object.create(View.prototype), { scene, camera, gl, target, marine: { render: vi.fn() } })
  const district = new Group()
  expect(view.compile(district)).toBeUndefined()
  scene.add(district)
  expect(compileAsync).not.toHaveBeenCalled()

  const warming = view.warmup()
  expect(compileAsync).toHaveBeenCalledWith(scene, camera)
  const next = new Group()
  await view.compile(next)
  expect(compileAsync).toHaveBeenCalledWith(next, camera, scene)
  await warming
  const last = new Group()
  await view.compile(last)
  expect(compileAsync).toHaveBeenCalledWith(last, camera, scene)
  expect(compileAsync).toHaveBeenCalledTimes(3)
})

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

it('releases a texture shared by two districts once the player has left both', () => {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  try {
    const shared = new Texture(new Image()), own = new Texture(new Image())
    const uploaded = new Set<unknown>()
    for (const map of [shared, own]) map.addEventListener('dispose', () => uploaded.delete(map))
    const scene = new Scene()
    const districts = [{ x: 0, maps: [shared, own] }, { x: 200, maps: [shared] }].map(({ x, maps }) => {
      const root = new Group()
      root.add(...maps.map(map => new Mesh(undefined, new MeshStandardMaterial({ map }))))
      scene.add(root)
      return { site: { x, z: 0, range: 100 }, root, built: true, resident: false, retry: 0 }
    })
    const view = Object.assign(Object.create(View.prototype), {
      scene, uniformsOf: () => undefined, gl: { getContext: () => ({ isContextLost: () => false }), properties: { has: (key: unknown) => uploaded.has(key) } },
    })
    const landmarks = Object.assign(Object.create(Landmarks.prototype), { view, districts })
    const move = (x: number) => {
      landmarks.update({ x, z: 0 }, 0)
      // Drawing uploads the textures of visible scenery.
      for (const { root } of districts) {
        if (root.visible) root.traverse(node => { if (node instanceof Mesh) uploaded.add(node.material.map) })
      }
    }
    move(0)
    move(200)
    expect(uploaded).toEqual(new Set([own, shared]))
    move(700)
    expect(uploaded).toEqual(new Set([shared]))
    move(900)
    expect(uploaded.size).toBe(0)
    move(0)
    expect(uploaded).toEqual(new Set([own, shared]))
    move(900)
    expect(uploaded.size).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
