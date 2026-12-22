import { Mesh, MeshStandardMaterial, Scene, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Surroundings } from '../src/surroundings'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function setup() {
  class Image {}
  vi.stubGlobal('HTMLImageElement', Image)
  const map = new Texture(new Image()), atlas = new Texture(new Image()), hidden = new Texture(new Image())
  const street = new Mesh(undefined, new MeshStandardMaterial({ map, normalMap: new Texture({}) }))
  const away = new Mesh(undefined, new MeshStandardMaterial({ map: hidden }))
  away.visible = false
  const scene = new Scene()
  scene.add(street, away)
  const kept = { getUniforms: vi.fn() }, destroyed = { getUniforms: vi.fn() }
  const gl = {
    info: { programs: [kept, destroyed] },
    initTexture: vi.fn(),
    properties: { get: (material: unknown) => material === street.material ? { uniforms: { atlas: { value: atlas } } } : {} },
  }
  return { scene, street, gl, kept, destroyed, map, atlas, renderer: gl as unknown as WebGLRenderer }
}

it('prepares visible images, shaders and reflections over several frames', () => {
  const { scene, street, gl, kept, destroyed, map, atlas, renderer } = setup()
  const surroundings = new Surroundings(), draw = vi.fn()
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now += 3)
  expect(surroundings.ready).toBe(true)
  surroundings.collect(renderer, scene, draw)
  gl.info.programs = [kept]

  surroundings.advance()
  expect(surroundings.ready).toBe(false)
  expect(gl.initTexture).toHaveBeenCalledTimes(1)

  for (let frame = 0; frame < 20; frame++) surroundings.advance()
  expect(surroundings.ready).toBe(true)
  expect(new Set(gl.initTexture.mock.calls.flat())).toEqual(new Set([map, atlas]))
  expect(kept.getUniforms).toHaveBeenCalledOnce()
  expect(destroyed.getUniforms).not.toHaveBeenCalled()
  expect(draw.mock.calls.map(([part]) => part)).toEqual([street, street, street])
})

it('skips the reflections when windows are not drawn', () => {
  const { scene, renderer } = setup(), surroundings = new Surroundings()
  surroundings.collect(renderer, scene)
  surroundings.advance(Infinity)
  expect(surroundings.ready).toBe(true)
})
