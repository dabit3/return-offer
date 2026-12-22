import { Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three'
import type { Frustum, WebGLRenderer } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Surroundings } from '../src/surroundings'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function setup() {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  const map = new Texture(new Image()), atlas = new Texture(new Image()), hidden = new Texture(new Image()), unseen = new Texture(new Image())
  const street = new Mesh(undefined, new MeshStandardMaterial({ map, normalMap: new Texture({}) }))
  const away = new Mesh(undefined, new MeshStandardMaterial({ map: hidden }))
  away.visible = false
  const distant = new Mesh(undefined, new MeshStandardMaterial({ map: unseen }))
  const scene = new Scene()
  const offscreen = new Mesh(undefined, new MeshStandardMaterial())
  scene.add(street, away, offscreen)
  street.add(distant)
  const kept = { getUniforms: vi.fn() }, destroyed = { getUniforms: vi.fn() }
  const gl = {
    info: { programs: [kept, destroyed] },
    initTexture: vi.fn(),
    properties: { get: (material: unknown) => material === street.material ? { uniforms: { atlas: { value: atlas } } } : {} },
  }
  return { scene, street, gl, kept, destroyed, map, atlas, renderer: gl as unknown as WebGLRenderer }
}

it('prepares images in reflected view, shaders and reflections over several frames', () => {
  const { scene, street, gl, kept, destroyed, map, atlas, renderer } = setup()
  const surroundings = new Surroundings()
  const view = { intersectsObject: (node: unknown) => node === street } as unknown as Frustum
  const windows = { view: () => view, prepare: vi.fn() }
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now += 3)
  expect(surroundings.ready).toBe(true)
  surroundings.start(renderer, scene, windows, new PerspectiveCamera())
  expect(surroundings.ready).toBe(false)
  surroundings.advance()
  gl.info.programs = [kept]

  const before = gl.initTexture.mock.calls.length
  surroundings.advance()
  expect(surroundings.ready).toBe(false)
  expect(gl.initTexture.mock.calls.length - before).toBeLessThanOrEqual(1)

  for (let frame = 0; frame < 20; frame++) surroundings.advance()
  expect(surroundings.ready).toBe(true)
  expect(new Set(gl.initTexture.mock.calls.flat())).toEqual(new Set([map, atlas]))
  expect(kept.getUniforms).toHaveBeenCalledOnce()
  expect(destroyed.getUniforms).not.toHaveBeenCalled()
  expect(windows.prepare.mock.calls.map(call => call[3])).toEqual([street, street, street])
})
