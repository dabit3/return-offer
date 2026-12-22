import { Frustum, LOD, Matrix4, Texture } from 'three'
import type { Camera, Material, Object3D, WebGLRenderer } from 'three'
import { runPool } from './pool'

// The encoded file behind each image. WebGL decodes an HTMLImageElement on the
// main thread, so the first upload decodes this copy in the background instead.
// Startup only: later images would hold their copy for as long as they are cached.
let encoded: WeakMap<object, Promise<Blob | undefined>> | undefined = new WeakMap()

export const keepingEncoded = () => !!encoded

export function keepEncoded(image: object, file: Promise<Blob | undefined>) {
  encoded?.set(image, file)
}

export function releaseEncoded() {
  encoded = undefined
}

type Uniforms = Record<string, { value: unknown }>

// Only what the camera can see: uploading the rest would hold graphics memory early.
export function visibleTextures(root: Object3D, camera: Camera,
  uniformsOf: (material: Material) => Uniforms | undefined) {
  const materials = new Set<Material>(), textures = new Set<Texture>()
  camera.updateMatrixWorld()
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    camera.coordinateSystem, camera.reversedDepth)
  root.traverseVisible(node => {
    // The renderer picks the level of detail as it draws, so pick it here first.
    if (node instanceof LOD && node.autoUpdate) node.update(camera)
    if (!('material' in node) || (node.frustumCulled && !frustum.intersectsObject(node))) return
    for (const material of [node.material as Material | Material[]].flat()) materials.add(material)
  })
  for (const material of materials) {
    // Texture atlases reach the city's shaders through onBeforeCompile uniforms.
    const uniforms = Object.values(uniformsOf(material) ?? {}).map(uniform => uniform?.value)
    for (const value of [...Object.values(material), ...uniforms]) if (value instanceof Texture) textures.add(value)
  }
  return textures
}

// Keep the image element as the texture's source. Three.js reads it again if
// the context is lost, so no decoded copy has to stay in memory.
export async function uploadTextures(gl: WebGLRenderer, textures: Iterable<Texture>) {
  const pending = (texture: Texture) => !gl.properties.has(texture)
  const lost = () => gl.getContext().isContextLost()
  const sources = new Map<object, Texture[]>()
  for (const texture of textures) {
    const image = texture.image as object
    if (!encoded?.has(image) || !pending(texture)) continue
    const users = sources.get(image)
    if (users) users.push(texture)
    else sources.set(image, [texture])
  }
  await runPool([...sources], 4, async ([image, users]) => {
    const { flipY } = users[0]
    let bitmap: ImageBitmap
    try {
      const file = await encoded?.get(image)
      if (!file || lost()) return
      bitmap = await createImageBitmap(file, {
        imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
      })
    } catch { return } // The renderer still has the image element.
    try {
      for (const texture of users) {
        if (lost() || texture.flipY !== flipY || !pending(texture)) continue
        texture.source.data = bitmap
        try {
          gl.initTexture(texture)
        } finally {
          texture.source.data = image
        }
      }
    } finally {
      bitmap.close()
    }
  })
}
