import { Texture } from 'three'
import type { Material, Object3D, Scene } from 'three'

type Uniforms = Record<string, { value: unknown }>
// Texture atlases reach the city's shaders through onBeforeCompile uniforms.
export type UniformsOf = (material: Material) => Uniforms | undefined

function collect(root: Object3D, uniformsOf: UniformsOf, textures: Set<Texture>) {
  const materials = new Set<Material>()
  root.traverse(node => {
    if (!('material' in node)) return
    for (const material of [node.material as Material | Material[]].flat()) materials.add(material)
  })
  const add = (value: unknown) => {
    if (value instanceof Texture && value.image instanceof HTMLImageElement) textures.add(value)
  }
  for (const material of materials) {
    for (const value of Object.values(material)) add(value)
    for (const uniform of Object.values(uniformsOf(material) ?? {})) add(uniform?.value)
  }
}

// Release the image textures used only by the given scene groups.
export function releaseHiddenImageTextures(scene: Scene, uploaded: (texture: Texture) => boolean,
  uniformsOf: UniformsOf = () => undefined, expired = (root: Object3D) => !root.visible) {
  const keep = new Set<Texture>(), hidden = new Set<Texture>()
  for (const root of scene.children) collect(root, uniformsOf, expired(root) ? hidden : keep)
  for (const texture of hidden) {
    if (!keep.has(texture) && uploaded(texture)) texture.dispose()
  }
}
