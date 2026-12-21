import { Group, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { DrivingEffects } from '../src/driving-effects'
import { Lamps } from '../src/lamps'

it('lights the vault by day and tracks streamed roadside fixtures at dusk', () => {
  const lamps = new Lamps()
  const eye = new Vector3(-1200, 5, 610)
  lamps.interior = [new Vector3(-1199, 7, 608)]
  const block = { lamps: [new Vector3(-1192, 10, 623), new Vector3(-1050, 10, 640)] }
  lamps.blocks = new Map([[1, block]])
  lamps.update(eye, 0)
  expect(lamps.count.value).toBe(1)
  expect(lamps.points.value[0].toArray()).toEqual([1, 2, -2, 1])
  lamps.update(eye, .5)
  expect(lamps.count.value).toBe(2)
  expect(lamps.points.value[0].toArray()).toEqual([8, 5, 13, 4.5])
  block.lamps = []
  lamps.update(eye, 1)
  expect(lamps.count.value).toBe(1)
  eye.z += 50
  lamps.update(eye, 1)
  expect(lamps.count.value).toBe(0)
})

it('fades the outer pair to zero where their distance ranking flips', () => {
  const lamps = new Lamps()
  const fixtures = Array.from({ length: 11 }, (_, i) => new Vector3(0, 7, i))
  fixtures.unshift(new Vector3(20, 7, 0), new Vector3(-20, 7, 0))
  lamps.blocks = new Map([[1, { lamps: fixtures }]])
  for (const x of [-.001, 0, .001]) {
    lamps.update(new Vector3(x, 0, 0), 1)
    expect(lamps.count.value).toBe(12)
    const last = lamps.points.value[11]
    expect(last.w).toBeLessThan(.00001)
    if (x) expect(Math.sign(last.x)).toBe(Math.sign(x))
    expect(lamps.points.value[0].w).toBe(9)
  }
})

it('moves cabin lights with the grade and retires them with the car', () => {
  const lamps = new Lamps()
  const car = new Group()
  lamps.addCar(car, false)
  const eye = new Vector3(3800, 17, -3610)
  car.position.copy(eye)
  car.rotation.set(.19, -1.43, 0, 'YXZ')
  car.updateMatrixWorld()
  lamps.update(eye, 1)
  expect(lamps.count.value).toBe(3)
  const first = lamps.points.value[0]
  expect(first.w).toBeLessThan(0)
  expect(first.y).toBeGreaterThan(lamps.points.value[2].y)
  const before = first.x
  car.position.x += 1
  car.updateMatrixWorld()
  lamps.update(eye, 1)
  expect(first.x - before).toBeCloseTo(1)
  car.visible = false
  lamps.update(eye, 1)
  expect(lamps.count.value).toBe(0)
})

it('projects from both front lenses in the cockpit and stops on exit', () => {
  const effects = new DrivingEffects(new Scene())
  const lamps = new Lamps()
  lamps.headlights = effects.beams
  const car = { root: new Group(), model: new Group(), body: new Group(), kind: 'coupe', yaw: 1.8 } as const
  car.root.position.set(2300, 71, -4100)
  car.root.rotation.set(-.19, -car.yaw, 0, 'YXZ')
  car.model.visible = false
  car.body.rotation.set(.04, 0, -.065)
  effects.lights(car, 0, 1)
  car.root.updateMatrixWorld()
  lamps.update(car.root.position, 0)
  expect(lamps.beamSpan.value).toBeGreaterThan(0)
  for (const [i, lens] of effects.beams.children.entries()) {
    const p = lens.getWorldPosition(new Vector3()).applyMatrix4(lamps.beamSpace.value)
    expect(p.x).toBeCloseTo((2*i - 1) * lamps.beamSpan.value)
    expect(Math.hypot(p.y, p.z)).toBeLessThan(1e-8)
  }
  effects.lights(car, 0, 0)
  lamps.update(car.root.position, 0)
  expect(lamps.beamSpan.value).toBe(0)
  effects.lights(undefined, 1, 0)
  lamps.update(car.root.position, 1)
  expect(lamps.beamSpan.value).toBe(0)
})
