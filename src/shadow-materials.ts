import * as T from 'three'

// Three.js draws every opaque shadow with one depth material. Its shader is
// looked up again whenever a skinned, instanced or plain mesh follows another
// kind, which costs more than the draw itself. Give each kind its own copy.
const variants = new Map<string, T.MeshDepthMaterial>()

const cutout = (material: T.Material & { displacementMap?: T.Texture | null }) =>
  material.alphaTest > 0 || material.alphaToCoverage || !!material.displacementMap

export function separateShadowMaterials(root: T.Object3D) {
  root.traverseVisible(node => {
    if (!(node instanceof T.Mesh) || !node.castShadow || node.customDepthMaterial) return
    const instanced = node instanceof T.InstancedMesh
    const morphs = node.geometry.morphAttributes.position?.length ?? 0
    if (!instanced && !morphs && !(node instanceof T.SkinnedMesh)) return
    if ([node.material].flat().some(cutout)) return
    const key = [instanced, instanced && !!node.instanceColor, node instanceof T.SkinnedMesh, morphs,
      !!node.geometry.morphAttributes.normal].join()
    let material = variants.get(key)
    if (!material) variants.set(key, material = new T.MeshDepthMaterial())
    node.customDepthMaterial = material
  })
}
