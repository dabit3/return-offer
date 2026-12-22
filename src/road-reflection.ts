import * as T from 'three'
import type { Assets } from './assets'
import { sampleFacade } from './buildings'
import type { Block, City } from './city'
import { Grove } from './groves'
import type { Point } from './math'
import { distance } from './math'
import { atmosphericSky, SUN } from './sky'

const vertex = `
  varying vec3 point, surface, light;
  #ifndef TREE
    attribute vec4 tile;
    uniform vec3 sun;
  #endif
  void main() {
    point = position;
    #ifdef TREE
      surface = vec3(uv,0.);
      light = color * .68;
    #else
      surface = vec3(uv,tile.x);
      light = color * (.42 + vec3(1.6,1.28,1.) * max(dot(normal,sun),0.));
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
  }
`

const fragment = `
  varying vec3 point, surface, light;
  uniform sampler2D facades, shops, foundations, offices, sandstone, leaves;
  void main() {
    #ifdef TREE
      vec4 face = texture2D(leaves,surface.xy);
      if (face.a < .38) discard;
    #else
      ${sampleFacade}
    #endif
    float range = length(point-cameraPosition);
    vec3 color = mix(face.rgb*light,vec3(.5,.6,.7),smoothstep(72.,150.,range));
    gl_FragColor = vec4(color, 8./(8.+range));
  }
`

// One local probe for nearby traffic. Only draw the streamed shells and
// crossed tree cards. Reusing the main scene would recurse into its mirrors
// and render every parked car, shadow caster and pedestrian six times.
export class RoadReflection {
  readonly target = new T.WebGLCubeRenderTarget(192, {
    generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
  })
  private camera = new T.CubeCamera(.18, 153, this.target)
  private scene = new T.Scene()
  private walls: T.ShaderMaterial
  private leaves: T.ShaderMaterial
  private cached = new Map<Block, T.Group>()
  private last = new T.Vector3(Infinity, 0, Infinity)

  constructor(private gl: T.WebGLRenderer, private city: City, private assets: Assets) {
    const art = assets.textures
    const uniforms = {
      facades: { value: art.blocks }, shops: { value: art.shops },
      foundations: { value: art.foundations }, offices: { value: art.offices },
      sandstone: { value: art.stonewall }, leaves: { value: art.grove },
      sun: { value: SUN }, skyMap: { value: art.pacific }, dusk: { value: 0 }, fog: { value: 0 },
    }
    const shader = { uniforms, vertexShader: vertex, fragmentShader: fragment, vertexColors: true }
    this.walls = new T.ShaderMaterial(shader)
    this.leaves = new T.ShaderMaterial({ ...shader, side: T.DoubleSide, defines: { TREE: 1 } })
    const sky = new T.Mesh(new T.SphereGeometry(1, 18, 12), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, uniforms,
      vertexShader: `
        varying vec3 ray;
        void main() {
          ray = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position,1.);
          gl_Position.z = .5 * gl_Position.w;
        }`,
      fragmentShader: atmosphericSky + `
        varying vec3 ray;
        void main() {
          vec3 dir = normalize(ray);
          vec3 horizon = mix(vec3(.056,.052,.049),sky(dir),smoothstep(-.09,.03,dir.y));
          gl_FragColor = vec4(horizon,0.);
        }`,
    }))
    sky.frustumCulled = false
    sky.renderOrder = -1
    this.scene.add(sky)
  }

  get position() { return this.camera.position }

  get textures() {
    return Object.values(this.walls.uniforms).map(uniform => uniform.value).filter(value => value instanceof T.Texture)
  }

  update(p: Point, blocks: Map<number, { buildings?: T.Group }>, material: T.Material) {
    if (this.gl.getContext().isContextLost() ||
        (distance(this.last, p) < 5.5 && this.gl.properties.has(this.target))) return
    for (const [block, group] of this.cached) {
      if (distance(block,p) < 245) continue
      group.removeFromParent()
      group.traverse(part => {
        if (part instanceof T.Mesh && part.material === this.leaves) part.geometry.dispose()
      })
      this.cached.delete(block)
    }
    for (const block of this.city.nearby(p, 245)) {
      if (distance(block,p) >= 245 || this.cached.has(block)) continue
      const buildings = blocks.get(block.id)?.buildings
      if (block.buildings.length && !buildings) continue
      const trees = new Grove()
      for (const tree of block.trees) trees.tree(this.city, tree, false)
      const group = trees.build(this.assets, this.leaves, false)
      for (const mesh of buildings?.children ?? []) {
        if (mesh instanceof T.Mesh && mesh.material === material) group.add(new T.Mesh(mesh.geometry, this.walls))
      }
      this.scene.add(group)
      this.cached.set(block, group)
    }
    this.position.set(p.x, this.city.ground(p) + 1.35, p.z)
    const shadows = this.gl.shadowMap.autoUpdate
    this.gl.shadowMap.autoUpdate = false
    try {
      this.camera.update(this.gl, this.scene)
      this.last.copy(this.position)
    } finally {
      this.gl.shadowMap.autoUpdate = shadows
    }
  }
}
