import * as T from 'three'
import { expect, it } from 'vitest'
import { separateShadowMaterials } from '../src/shadow-materials'

it('shares one shadow material per kind of mesh and leaves cutouts to the renderer', () => {
  const root = new T.Group()
  const add = <M extends T.Mesh>(mesh: M) => {
    mesh.castShadow = true
    root.add(mesh)
    return mesh
  }
  const box = new T.BoxGeometry(), solid = new T.MeshStandardMaterial()
  const plain = add(new T.Mesh(box, solid))
  const instanced = add(new T.InstancedMesh(box, solid, 2))
  const other = add(new T.InstancedMesh(box, new T.MeshLambertMaterial(), 5))
  const colored = add(new T.InstancedMesh(box, solid, 2))
  colored.setColorAt(0, new T.Color())
  const skinned = add(new T.SkinnedMesh(box, solid))
  const leaves = add(new T.InstancedMesh(box, new T.MeshStandardMaterial({ alphaTest: .4 }), 2))
  const custom = add(new T.InstancedMesh(box, solid, 2))
  const own = custom.customDepthMaterial = new T.MeshDepthMaterial()
  separateShadowMaterials(root)

  expect(plain.customDepthMaterial).toBeUndefined()
  expect(leaves.customDepthMaterial).toBeUndefined()
  expect(custom.customDepthMaterial).toBe(own)
  expect(instanced.customDepthMaterial).toBeInstanceOf(T.MeshDepthMaterial)
  expect(other.customDepthMaterial).toBe(instanced.customDepthMaterial)
  expect(new Set([instanced, colored, skinned].map(mesh => mesh.customDepthMaterial)).size).toBe(3)
})
