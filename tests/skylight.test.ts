import { Color, MeshBasicMaterial, Scene, Vector3, WebGLRenderTarget, type Camera, type WebGLRenderer } from 'three'
import { expect, it } from 'vitest'
import { roofLayer, Skylight } from '../src/skylight'

it('snaps roof coverage to the street grid, restores the view and rebuilds a lost target', () => {
  const sky = new Skylight()
  const eye = new Vector3(2339, 18, -3684)
  const scene = new Scene()
  const original = new MeshBasicMaterial()
  scene.overrideMaterial = original
  const frame = new WebGLRenderTarget(100, 60)
  let target = frame
  const clear = new Color(0x468ac2)
  let alpha = .64
  let draws = 0
  let resident = false
  const gl = {
    properties: { has: () => resident },
    getRenderTarget: () => target,
    setRenderTarget: (next: WebGLRenderTarget) => { target = next },
    getClearColor: (value: Color) => value.copy(clear),
    getClearAlpha: () => alpha,
    setClearColor(color: number | Color, a: number) { clear.set(color); alpha = a },
    render(_: Scene, camera: Camera) {
      expect(target.texture).toBe(sky.uniforms.roofs.value)
      expect(scene.overrideMaterial).not.toBe(original)
      expect(alpha).toBe(0)
      expect(camera.layers.isEnabled(roofLayer)).toBe(true)
      expect(camera.layers.isEnabled(0)).toBe(false)
      camera.updateMatrixWorld()
      const centre = sky.uniforms.roofCenter.value
      const ndc = centre.clone().add(new Vector3(32, 0, 16)).project(camera)
      expect(ndc.x).toBeCloseTo(.5)
      expect(ndc.y).toBeCloseTo(-.25)
      resident = true
      draws++
    },
  } as unknown as WebGLRenderer
  sky.update(gl, scene, eye)
  expect(sky.uniforms.roofCenter.value.toArray()).toEqual([2336, 16, -3680])
  expect(scene.overrideMaterial).toBe(original)
  expect(target).toBe(frame)
  expect(clear.getHex()).toBe(0x468ac2)
  expect(alpha).toBe(.64)
  eye.x += 6
  sky.update(gl, scene, eye)
  expect(draws).toBe(1)
  eye.x += 5
  sky.update(gl, scene, eye)
  expect(draws).toBe(2)
  resident = false
  sky.update(gl, scene, eye)
  expect(draws).toBe(3)
})
