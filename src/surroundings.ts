import { Texture } from 'three'
import type { Frustum, Material, Object3D, PerspectiveCamera, WebGLRenderer } from 'three'
import type { WindowReflection } from './reflection'

type Uniforms = Record<string, { value: unknown }>

function inView(part: Object3D, view: Frustum) {
  let found = false
  part.traverseVisible(node => {
    found ||= 'material' in node && (!node.frustumCulled || view.intersectsObject(node))
  })
  return found
}

// Graphics drivers finish a shader and decode an image on first use. Prepare what is
// behind the camera a little per frame, or the first shop window to reflect it stalls.
export class Surroundings {
  private steps: (() => void)[] = []

  get ready() { return !this.steps.length }

  // Wait for the first frame, when the renderer has picked each level of detail.
  start(gl: WebGLRenderer, scene: Object3D, windows: Pick<WindowReflection, 'prepare' | 'view'>, eye: PerspectiveCamera) {
    this.steps = [() => { this.steps = this.plan(gl, scene, windows, eye) }]
  }

  private plan(gl: WebGLRenderer, scene: Object3D, windows: Pick<WindowReflection, 'prepare' | 'view'>, eye: PerspectiveCamera) {
    const turns = [0, Math.PI / 4, -Math.PI / 4]
    const views = turns.map(turn => windows.view(eye, turn))
    const materials = new Set<Material>(), textures = new Set<Texture>()
    scene.traverseVisible(node => {
      if (!('material' in node) || node.frustumCulled && !views.some(view => view.intersectsObject(node))) return
      for (const material of [node.material as Material | Material[]].flat()) materials.add(material)
    })
    for (const material of materials) {
      // Texture atlases reach the city's shaders through onBeforeCompile uniforms.
      const { uniforms = {} } = gl.properties.get(material) as { uniforms?: Uniforms }
      for (const value of [...Object.values(material), ...Object.values(uniforms).map(uniform => uniform?.value)]) {
        if (value instanceof Texture && value.image instanceof HTMLImageElement) textures.add(value)
      }
    }
    return [
      ...[...textures].map(texture => () => gl.initTexture(texture)),
      ...[...gl.info.programs ?? []].map(program => () => {
        if (gl.info.programs?.includes(program)) program.getUniforms()
      }),
      ...turns.flatMap(turn => scene.children.map(part => () => {
        if (part.parent === scene && inView(part, windows.view(eye, turn))) windows.prepare(gl, scene, eye, part, turn)
      })),
    ].reverse()
  }

  advance(milliseconds = 4) {
    const end = performance.now() + milliseconds
    while (this.steps.length && performance.now() < end) this.steps.pop()!()
  }
}
