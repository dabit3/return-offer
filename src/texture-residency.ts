import { Texture } from 'three'
import type { Material, Object3D, Scene, WebGLRenderer } from 'three'
import { runPool } from './pool'

// The encoded file behind each image. WebGL decodes an HTMLImageElement on the
// main thread, so uploads decode this copy in the background instead.
const encoded = new WeakMap<object, () => Promise<Blob>>()

export function keepEncoded(image: object, load: () => Promise<Blob>) {
  encoded.set(image, load)
}

type Uniforms = Record<string, { value: unknown }>
// Texture atlases reach the city's shaders through onBeforeCompile uniforms.
export type UniformsOf = (material: Material) => Uniforms | undefined

function collect(root: Object3D, uniformsOf: UniformsOf, visibleOnly: boolean, textures = new Set<Texture>()) {
  const materials = new Set<Material>()
  const visit = (node: Object3D) => {
    if (!('material' in node)) return
    for (const material of [node.material as Material | Material[]].flat()) materials.add(material)
  }
  if (visibleOnly) root.traverseVisible(visit)
  else root.traverse(visit)
  const add = (value: unknown) => {
    if (value instanceof Texture && value.image instanceof HTMLImageElement) textures.add(value)
  }
  for (const material of materials) {
    for (const value of Object.values(material)) add(value)
    for (const uniform of Object.values(uniformsOf(material) ?? {})) add(uniform?.value)
  }
  return textures
}

export function imageTextures(root: Object3D, uniformsOf: UniformsOf, visibleOnly = false) {
  return collect(root, uniformsOf, visibleOnly)
}

// Release the image textures used only by the given scene groups.
export function releaseHiddenImageTextures(scene: Scene, uploaded: (texture: Texture) => boolean,
  uniformsOf: UniformsOf = () => undefined, expired = (root: Object3D) => !root.visible) {
  const keep = new Set<Texture>(), hidden = new Set<Texture>()
  for (const root of scene.children) collect(root, uniformsOf, false, expired(root) ? hidden : keep)
  for (const texture of hidden) {
    if (!keep.has(texture) && uploaded(texture)) texture.dispose()
  }
}

// Keep the image element as the texture's source. Three.js reads it again if
// the context is lost, so no decoded copy has to stay in memory.
export async function uploadTextures(gl: WebGLRenderer, textures: Iterable<Texture>,
  turn?: () => Promise<unknown>, wanted = () => true) {
  const pending = (texture: Texture) => !gl.properties.has(texture)
  const sources = new Map<unknown, Texture[]>()
  for (const texture of textures) {
    if (!encoded.has(texture.image as object) || !pending(texture)) continue
    const shared = sources.get(texture.image)
    if (shared) shared.push(texture)
    else sources.set(texture.image, [texture])
  }
  const lost = () => gl.getContext().isContextLost()
  await runPool([...sources], 4, async ([image, users]) => {
    let bitmap: ImageBitmap
    try {
      const blob = await encoded.get(image as object)!()
      if (lost() || !wanted()) return
      bitmap = await createImageBitmap(blob, {
        imageOrientation: users[0].flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
      })
    } catch { return } // The renderer still has the image element.
    try {
      await turn?.()
      if (!lost() && wanted()) {
        for (const texture of users) {
          if (texture.flipY !== users[0].flipY || !pending(texture)) continue
          texture.source.data = bitmap
          try {
            gl.initTexture(texture)
          } finally {
            texture.source.data = image
          }
        }
      }
    } finally {
      bitmap.close()
    }
  })
}
