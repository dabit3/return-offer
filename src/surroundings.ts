import { Texture } from 'three'
import type { Material, Object3D, WebGLRenderer } from 'three'

type Uniforms = Record<string, { value: unknown }>

// Graphics drivers finish a shader and decode an image on first use. Prepare what is
// behind the camera a little per frame, or the first shop window to reflect it stalls.
export class Surroundings {
  private steps: (() => void)[] = []

  get ready() { return !this.steps.length }

  collect(gl: WebGLRenderer, scene: Object3D, draw?: (part: Object3D, turn: number) => void) {
    const materials = new Set<Material>(), textures = new Set<Texture>()
    scene.traverseVisible(node => {
      if ('material' in node) for (const material of [node.material as Material | Material[]].flat()) materials.add(material)
    })
    for (const material of materials) {
      // Texture atlases reach the city's shaders through onBeforeCompile uniforms.
      const { uniforms = {} } = gl.properties.get(material) as { uniforms?: Uniforms }
      for (const value of [...Object.values(material), ...Object.values(uniforms).map(uniform => uniform?.value)]) {
        if (value instanceof Texture && value.image instanceof HTMLImageElement) textures.add(value)
      }
    }
    this.steps = [
      ...[...textures].map(texture => () => gl.initTexture(texture)),
      ...[...gl.info.programs ?? []].map(program => () => {
        if (gl.info.programs?.includes(program)) program.getUniforms()
      }),
      ...draw ? [0, Math.PI / 4, -Math.PI / 4].flatMap(turn => scene.children.map(part => () => {
        if (part.visible && part.parent === scene) draw(part, turn)
      })) : [],
    ].reverse()
  }

  advance(milliseconds = 4) {
    const end = performance.now() + milliseconds
    while (this.steps.length && performance.now() < end) this.steps.pop()!()
  }
}
