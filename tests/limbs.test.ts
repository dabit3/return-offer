import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { expect, it } from 'vitest'
import { seatLimbs } from '../src/groves'

const trunk = () => new T.CylinderGeometry(.1, .1, 2, 24, 8, true)

it('leaves a limb with no open end where it is', () => {
  const shape = new T.BoxGeometry(.3, .1, .1).translate(.2, 0, 0)
  shape.deleteAttribute('normal')
  shape.deleteAttribute('uv')
  const limb = mergeVertices(shape)
  limb.computeVertexNormals()
  limb.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(limb.attributes.position.count * 2), 2))
  const tree = mergeGeometries([trunk(), limb])!
  const before = tree.attributes.position.array.slice()
  expect(() => seatLimbs(tree)).not.toThrow()
  expect(tree.attributes.position.array).toEqual(before)
})

it('draws an open limb end into the trunk', () => {
  const limb = new T.CylinderGeometry(.03, .03, .6, 12, 4, true).rotateZ(-Math.PI / 2).translate(.4, 0, 0)
  const tree = mergeGeometries([trunk(), limb])!
  const start = trunk().attributes.position.count
  const reach = () => {
    const { position } = tree.attributes
    let near = Infinity
    for (let i = start; i < position.count; i++) near = Math.min(near, Math.hypot(position.getX(i), position.getZ(i)))
    return near
  }
  expect(reach()).toBeGreaterThan(.09)
  seatLimbs(tree)
  expect(reach()).toBeLessThan(.07)
})
