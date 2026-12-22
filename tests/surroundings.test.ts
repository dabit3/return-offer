import { Frustum, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { View } from '../src/render'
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

// Stands in for the render passes, which need a graphics card.
function inert(): object {
  const fields = new Map<PropertyKey, unknown>()
  return new Proxy(() => undefined, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => 0
      if (!fields.has(key)) fields.set(key, inert())
      return fields.get(key)
    },
    set(_, key, value) { fields.set(key, value); return true },
  })
}

it('pauses on Performance graphics and finishes after switching back', () => {
  for (const name of ['devicePixelRatio', 'innerWidth', 'innerHeight']) vi.stubGlobal(name, 1)
  const { scene, street, gl, kept, map, atlas, renderer } = setup()
  gl.info.programs = [kept]
  const windows = {
    view: () => ({ intersectsObject: (node: unknown) => node === street }) as unknown as Frustum,
    prepare: vi.fn(), draw: vi.fn(),
  }
  const surroundings = new Surroundings(), camera = new PerspectiveCamera()
  const passes = Object.fromEntries(['blend', 'uniforms', 'skylight', 'target', 'sun', 'lensHistory', 'metering', 'lamps', 'weather',
    'fixtures', 'lighting', 'diffuse', 'incident', 'air', 'mist', 'clouds', 'fogHistory', 'marine', 'post', 'channel', 'meters'].map(name => [name, inert()]))
  const view: View = Object.assign(Object.create(View.prototype), passes, {
    scene, camera, windows, surroundings, hidden: new Map(),
    gl: Object.assign(inert(), { getContext: () => ({ isContextLost: () => false }) }), projection: new Matrix4(), frustum: new Frustum(),
  })
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now += 3)
  const work = () => [gl.initTexture, kept.getUniforms, windows.prepare].map(step => step.mock.calls.length)

  view.resize(1)
  surroundings.start(renderer, scene, windows, camera)
  view.render()
  view.render()
  const paused = work()
  expect(paused[0]).toBe(1)

  view.resize(0.7)
  for (let frame = 0; frame < 30; frame++) view.render()
  expect(work()).toEqual(paused)
  expect(surroundings.ready).toBe(false)

  view.resize(1)
  expect(windows.draw).not.toHaveBeenCalled()
  for (let frame = 0; frame < 30; frame++) view.render()
  expect(surroundings.ready).toBe(true)
  expect(new Set(gl.initTexture.mock.calls.flat())).toEqual(new Set([map, atlas]))
  expect(work()).toEqual([2, 1, 3])
  expect(windows.draw).toHaveBeenCalled()
})
