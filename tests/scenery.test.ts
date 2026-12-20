import { Float32BufferAttribute, Group, MeshLambertMaterial, PlaneGeometry, Vector2, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { freezeScenery, Scenery } from '../src/scenery'

it('batches differently shaped static props without shadow casters', () => {
  const scenery = new Scenery()
  scenery.box([0, 1, 0], [2, 2, 2], '#ad6939')
  scenery.cylinder([3, 1, 0], .5, 2, '#50291d')
  const mesh = scenery.buildMerged()
  mesh.geometry.computeBoundingBox()
  expect(mesh.geometry.boundingBox?.min.toArray()).toEqual([-1, 0, -1])
  expect(mesh.geometry.boundingBox?.max).toMatchObject({ y: 2, z: 1 })
  expect(mesh.geometry.boundingBox?.max.x).toBeCloseTo(3 + .5 * Math.cos(Math.PI / 10))
  const { position, color } = mesh.geometry.attributes
  expect(color.count).toBe(position.count)
  expect(color.getX(0)).toBeGreaterThan(color.getX(position.count - 1))
  expect(mesh.castShadow).toBe(false)

  const parent = new Group()
  parent.position.x = 5
  parent.add(mesh)
  mesh.position.z = 2
  freezeScenery(parent)
  expect(mesh.getWorldPosition(new Vector3()).toArray()).toEqual([5, 0, 2])
  expect(mesh.matrixAutoUpdate).toBe(false)
  expect(mesh.matrixWorldAutoUpdate).toBe(false)
})

it('lets colored solids share a single material and atlas tile with textured geometry', () => {
  const scenery = new Scenery()
  scenery.box([0, 0, 0], [1, 1, 1], '#ecd6ad')
  const panel = new PlaneGeometry()
  panel.setAttribute('color', new Float32BufferAttribute(new Float32Array(12).fill(1), 3))
  const material = new MeshLambertMaterial({ vertexColors: true })
  const mesh = scenery.buildMerged([panel], material, new Vector2(.25, .75))
  const { uv } = mesh.geometry.attributes
  expect(mesh.material).toBe(material)
  expect(Array.from(uv.array.slice(0, 8))).toEqual(Array.from(panel.attributes.uv.array))
  expect(Array.from(uv.array.slice(8))).toEqual(Array.from({ length: uv.count - 4 }, () => [.25, .75]).flat())
})
