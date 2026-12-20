import { Mesh, Texture } from 'three'
import type { Material, Scene } from 'three'

export function releaseHiddenImageTextures(scene: Scene, uploaded: (texture: Texture) => boolean) {
  const visible = new Set<Material>(), hidden = new Set<Material>()
  for (const root of scene.children) {
    const materials = root.visible ? visible : hidden
    root.traverse(node => {
      if (!(node instanceof Mesh)) return
      if (Array.isArray(node.material)) {
        for (const material of node.material) materials.add(material)
      } else materials.add(node.material)
    })
  }
  const images = (materials: Set<Material>) => {
    const textures = new Set<Texture>()
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture && value.image instanceof HTMLImageElement && uploaded(value)) textures.add(value)
      }
    }
    return textures
  }
  const keep = images(visible)
  for (const texture of images(hidden)) {
    if (!keep.has(texture)) texture.dispose()
  }
}
