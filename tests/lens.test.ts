import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { LensHistory } from '../src/lens'

it('reprojects a view-space sample into the preceding, moving camera', () => {
  const lens = new LensHistory()
  const camera = new PerspectiveCamera(55, 16 / 9, .12, 36000)
  camera.position.set(3260, 18, -450)
  camera.rotation.set(-.18, .43, 0, 'YXZ')
  camera.updateMatrixWorld()
  lens.update(camera, 2, 1)
  const pole = new Vector3(3257, 19, -474)
  const previous = pole.clone().project(camera)
  camera.position.add(new Vector3(-.2, 0, -.9))
  camera.rotateY(.03)
  camera.updateMatrixWorld()
  lens.update(camera, 2 + 1/30, 1)
  const projected = pole.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(lens.previousClip.value)
  expect(projected.distanceTo(previous)).toBeLessThan(1e-9)
  expect(lens.shutter.value / 30).toBeCloseTo(1 / 96)
  lens.update(camera, 2 + 1/20, 1)
  expect(lens.shutter.value / 60).toBeCloseTo(1 / 96)
})

it('holds the meter on pause, closes the shutter on foot and resets history on cuts', () => {
  const lens = new LensHistory()
  const camera = new PerspectiveCamera()
  function frame(time: number, speed = 1) {
    camera.updateMatrixWorld()
    lens.update(camera, time, speed)
    return [lens.elapsed.value, lens.shutter.value]
  }
  expect(frame(0)).toEqual([-1, 0])
  expect(frame(.03, 0)).toEqual([.03, 0])
  expect(frame(.03)).toEqual([0, 0])
  camera.position.x += 100
  expect(frame(.05)).toEqual([-1, 0])
  camera.rotateY(Math.PI)
  expect(frame(.07)).toEqual([-1, 0])
  camera.fov -= 22
  expect(frame(.09)).toEqual([-1, 0])
  expect(frame(3)).toEqual([-1, 0])
  expect(frame(0)).toEqual([-1, 0])
  lens.invalidate()
  expect(frame(.01)).toEqual([-1, 0])
})
