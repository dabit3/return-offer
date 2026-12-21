import { Mesh, PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three'
import { expect, it } from 'vitest'
import type { City } from '../src/city'
import { BayReflection } from '../src/reflection'

it.each([false, true])('recovers a reflected hit from oblique depth (reversed: %s)', reverse => {
  const bay = new BayReflection()
  const eye = new PerspectiveCamera(60, 16/9, .12, 36000)
  Object.defineProperty(eye, 'reversedDepth', { value: reverse })
  eye.updateProjectionMatrix()
  eye.position.set(-1986, 4, -5443)
  eye.lookAt(-1986, 0, -5480)
  eye.updateMatrixWorld()
  const city = { nearby: () => [], height: () => -1 } as unknown as City
  const water = new Mesh()
  const tower = new Vector3(-2014, 24, -5643)
  const sample = new Vector3()
  const gl = {
    getRenderTarget: () => ({ width: 1440 }), setRenderTarget: () => {},
    shadowMap: { autoUpdate: true },
    render(_: Scene, mirror: PerspectiveCamera) {
      expect(water.visible).toBe(false)
      expect(mirror.reversedDepth).toBe(reverse)
      sample.copy(tower).project(mirror)
      expect(sample.z).toBeGreaterThan(reverse ? 0 : -1)
      expect(sample.z).toBeLessThan(1)
      const below = tower.clone().setY(-2).project(mirror)
      expect(reverse ? below.z : -below.z).toBeGreaterThan(1)
    },
  } as unknown as WebGLRenderer
  expect(bay.draw(gl, new Scene(), eye, water, city)).toBe(0)
  expect(sample.applyMatrix4(bay.unproject).distanceTo(tower)).toBeLessThan(.00001)
  expect(water.visible).toBe(true)
  expect(gl.shadowMap.autoUpdate).toBe(true)
})
