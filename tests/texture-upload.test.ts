import { Group, LOD, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Uploads = typeof import('../src/texture-upload')
let keepEncoded: Uploads['keepEncoded']
let releaseEncoded: Uploads['releaseEncoded']
let uploadTextures: Uploads['uploadTextures']
let visibleTextures: Uploads['visibleTextures']

const close = vi.fn()
const decode = vi.fn(async () => ({ close }))

function renderer(initTexture: (texture: Texture) => void = () => {}) {
  const uploaded = new Set<Texture>()
  let lost = false
  return {
    lose: () => { lost = true },
    uploaded,
    gl: {
      properties: { has: (texture: Texture) => uploaded.has(texture) },
      getContext: () => ({ isContextLost: () => lost }),
      initTexture: (texture: Texture) => { initTexture(texture); uploaded.add(texture) },
    } as unknown as WebGLRenderer,
  }
}

function kept() {
  const image = {}
  keepEncoded(image, Promise.resolve(new Blob()))
  return image
}

beforeEach(async () => {
  vi.stubGlobal('createImageBitmap', decode)
  vi.resetModules()
  ;({ keepEncoded, releaseEncoded, uploadTextures, visibleTextures } = await import('../src/texture-upload'))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('decodes a shared image once and restores it as the source', async () => {
  const image = kept(), first = new Texture(image), second = new Texture(image)
  const sources: unknown[] = []
  const { gl, uploaded } = renderer(texture => sources.push(texture.image))
  await uploadTextures(gl, [first, second])
  expect(decode).toHaveBeenCalledOnce()
  expect(sources.every(source => source !== image)).toBe(true)
  expect(uploaded).toEqual(new Set([first, second]))
  expect(first.image).toBe(image)
  expect(close).toHaveBeenCalledOnce()
})

it('leaves an image that cannot be decoded to the renderer', async () => {
  decode.mockRejectedValueOnce(new Error('bad file'))
  const { gl, uploaded } = renderer()
  await uploadTextures(gl, [new Texture(kept()), new Texture({})])
  expect(uploaded.size).toBe(0)
})

it('closes the bitmap and restores the source when an upload throws', async () => {
  const image = kept(), texture = new Texture(image)
  const { gl } = renderer(() => { throw new Error('upload') })
  await expect(uploadTextures(gl, [texture])).rejects.toThrow('upload')
  expect(texture.image).toBe(image)
  expect(close).toHaveBeenCalledOnce()
})

it('uploads nothing once the context is lost', async () => {
  const { gl, lose, uploaded } = renderer()
  decode.mockImplementationOnce(async () => { lose(); return { close } })
  await uploadTextures(gl, [new Texture(kept())])
  expect(uploaded.size).toBe(0)
  expect(close).toHaveBeenCalledOnce()
})

it('keeps no copy of images loaded after startup', async () => {
  releaseEncoded()
  const { gl, uploaded } = renderer()
  await uploadTextures(gl, [new Texture(kept())])
  expect(decode).not.toHaveBeenCalled()
  expect(uploaded.size).toBe(0)
})

it('collects maps and shader uniforms only from meshes in view', () => {
  const mesh = (z: number) => {
    const map = new Texture({})
    const item = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ map }))
    item.position.z = z
    item.updateMatrixWorld()
    return { item, map }
  }
  const front = mesh(-5), behind = mesh(5), hidden = mesh(-5), always = mesh(5)
  hidden.item.visible = false
  always.item.frustumCulled = false
  const atlas = new Texture({})
  const root = new Group().add(front.item, behind.item, hidden.item, always.item)
  const textures = visibleTextures(root, new PerspectiveCamera(), material =>
    material === front.item.material ? { atlas: { value: atlas } } : undefined)
  expect(textures).toEqual(new Set([front.map, atlas, always.map]))
})

it('skips detail the camera is too far away to draw', () => {
  const near = new Texture({}), far = new Texture({})
  const level = (map: Texture) => new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ map }))
  const lod = new LOD().addLevel(level(near), 0).addLevel(level(far), 100)
  lod.position.z = -200
  lod.updateMatrixWorld()
  expect(visibleTextures(new Group().add(lod), new PerspectiveCamera(), () => undefined)).toEqual(new Set([far]))
})
