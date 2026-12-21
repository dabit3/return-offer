import * as T from 'three'
import { BLOCK, gridId } from './city'
import type { Building, City } from './city'
import type { Assets } from './assets'
import type { Point } from './math'
import { SUN } from './sky'

// At street level the skyline towers are enough. Above the rooftops the
// missing lower stories leave a visible gap between the hills and downtown.
// Group oriented envelopes into 1 km cells for frustum and range culling.
const span = 8 * BLOCK
export const localRange = 1180

function envelope(city: City, house: Building, values: number[]) {
  const { polygon, height, x, z } = house
  let longest = 0, u = 1, v = 0
  for (let i = 0; i < polygon.length; i += 2) {
    const j = (i + 2) % polygon.length
    const dx = polygon[j] - polygon[i]
    const dz = polygon[j + 1] - polygon[i + 1]
    const length2 = dx * dx + dz * dz
    if (length2 > longest) {
      longest = length2
      u = dx / Math.sqrt(longest)
      v = dz / Math.sqrt(longest)
    }
  }
  let left = Infinity, right = -Infinity, front = Infinity, back = -Infinity
  for (let i = 0; i < polygon.length; i += 2) {
    const dx = polygon[i] * .25 - x
    const dz = polygon[i + 1] * .25 - z
    const along = dx * u + dz * v
    const across = dz * u - dx * v
    left = Math.min(left, along)
    right = Math.max(right, along)
    front = Math.min(front, across)
    back = Math.max(back, across)
  }
  if (right - left < 3 || back - front < 3) return
  const top = city.terrainHeight(x, z) + height
  const length = (right - left) * .47
  values.push(x, top, z, height, u * length, v * length, (back - front) * .47, Math.abs((x * 17 + z * 83) % 79) / 79)
}

export class Neighborhoods extends T.Group {
  private origin = new T.Vector2()
  private range = { value: -1 }
  private cells: T.Mesh[] = []

  constructor(city: City, assets: Assets, dusk: { value: number }, fog: { value: number }) {
    super()
    const visibility = {
      origin: { value: this.origin },
      reach: this.range,
      dusk, fog,
    }
    const material = new T.ShaderMaterial({
      uniforms: { ...visibility, sun: { value: SUN }, facades: { value: assets.textures.blocks } },
      vertexShader: `
        uniform vec2 origin;
        uniform float reach;
        attribute vec4 roof, plan;
        varying vec3 point;
        varying float variety, floorLevel;
        varying vec3 local;
        flat varying vec3 size;
        void main() {
          vec2 axis = plan.xy;
          vec2 normal = normalize(vec2(-axis.y, axis.x));
          vec2 block = (floor(roof.xz / ${BLOCK}.) + .5) * ${BLOCK}.;
          float d = length(block - origin);
          float fade = 1. - smoothstep(reach * .7, reach, d);
          float rise = roof.w * fade;
          vec2 p = roof.xz + axis * position.x + normal * plan.z * position.z;
          point = vec3(p.x, roof.y - roof.w - 5. + position.y * (rise + 5.), p.y);
          size = vec3(length(axis)*2.,roof.w,plan.z*2.);
          local = vec3(position.x*.5+.5,position.y-1.,position.z*.5+.5) * vec3(size.x,rise+5.,size.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
          if (d <= ${localRange}. || d >= reach) gl_Position = vec4(2.,2.,2.,1.);
          variety = plan.w;
          floorLevel = position.y;
        }`,
      fragmentShader: `
        uniform vec3 sun;
        uniform float dusk, fog;
        uniform sampler2D facades;
        varying vec3 point;
        varying float variety, floorLevel;
        varying vec3 local;
        flat varying vec3 size;
        void main() {
          vec3 n = normalize(cross(dFdx(point), dFdy(point)));
          bool house = size.y < 14.5 && min(size.x,size.z) < 14.;
          float index = house ? 16.+floor(variety*12.) : floor(variety*22.);
          float tile = n.y > .5 ? 29. : index >= 16. && !house ? index+18. : index;
          float length = house ? 9.3 : 8.;
          vec2 panels = max(vec2(1.),floor(size.xz / length + .5));
          vec2 coord = local.xz * panels / size.xz;
          vec2 st = n.y > .5 ? point.xz / 10. : vec2(coord.x + coord.y,local.y/(house ? size.y : 6.7));
          vec2 origin = vec2(mod(tile,8.),4.-floor(tile/8.));
          vec2 dims = vec2(8.,5.);
          vec2 uv = (origin + .044 + .912 * fract(st)) / dims;
          vec2 grad = min(fwidth(st)*.68,vec2(.135));
          float mip = clamp(log2(512.*max(grad.x,grad.y)),1.,6.1);
          vec4 facade = textureLod(facades,uv,mip);
          vec3 sky = mix(vec3(.42,.50,.59),vec3(.089,.13,.23),dusk) + vec3(.17,.15,.13)*fog;
          float direct = max(0.,dot(n,sun))*(1.-.966*dusk)*(1.-.87*fog);
          vec3 light = sky + direct*vec3(1.81,1.28,.8);
          float shade = (.52 + variety * .77) * mix(.1,1.,floorLevel);
          // At a few pixels per house use the filtered glass mask, not
          // individual windows that shimmer under camera movement.
          float lit = smoothstep(.24,.94,variety) * max(0.,facade.a-.046) * dusk;
          vec3 rooms = n.y > .5 ? vec3(0.) : vec3(1.,.51,.21)*lit;
          gl_FragColor = vec4(facade.rgb * light * shade + rooms, 1.);
        }`,
    })
    const leaves = new T.ShaderMaterial({
      uniforms: { ...visibility, atlas: { value: assets.textures.grove } },
      vertexShader: `
        uniform vec2 origin;
        uniform float reach;
        attribute vec4 tree;
        varying vec2 coord;
        void main() {
          vec2 block = (floor(tree.xz / ${BLOCK}.) + .5) * ${BLOCK}.;
          float d = length(block - origin);
          vec2 right = vec2(viewMatrix[0][0],viewMatrix[2][0]);
          float size = tree.w * (1. - smoothstep(reach * .64, reach, d));
          vec3 p = tree.xyz + vec3(right.x * position.x, position.y, right.y * position.x) * size;
          coord = (position.xy * .9 + vec2(.5,2.05)) / vec2(4.,3.);
          gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
          if (d <= ${localRange}. || d >= reach) gl_Position = vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `
        uniform sampler2D atlas;
        uniform float dusk;
        varying vec2 coord;
        void main() {
          vec4 c = texture2D(atlas,coord);
          if(c.a < .32) discard;
          gl_FragColor = vec4(c.rgb * mix(vec3(.91,.92,.69),vec3(.18,.23,.34),dusk),1.);
        }`,
    })
    const regions = new Map<number, { houses: number[], trees: number[] }>()
    for (const block of city.blocks.values()) {
      if (!block.buildings.length && !block.trees.length) continue
      const id = gridId(Math.floor(block.x / span), Math.floor(block.z / span))
      const cell = regions.get(id) ?? { houses: [], trees: [] }
      for (const house of block.buildings) {
        if (house.height < 4.8 || house.height > 39 || house.code === 4) continue
        envelope(city, house, cell.houses)
      }
      for (const tree of block.trees) {
        if (tree.height > 5) cell.trees.push(tree.x, city.terrainHeight(tree.x, tree.z) - .4, tree.z, tree.height)
      }
      regions.set(id, cell)
    }
    for (const [id, { houses, trees }] of regions) {
      const x = Math.round(id / 1024)
      const z = id - x * 1024
      const center = new T.Vector3((x + .5) * span, 150, (z + .5) * span)
      const bounds = new T.Sphere(center, span * .82)
      if (trees.length) {
        const quad = new T.InstancedBufferGeometry()
        quad.setAttribute('position', new T.Float32BufferAttribute([-.5,0,0, .5,0,0, .5,1,0, -.5,1,0], 3))
        quad.setIndex([0,1,2, 0,2,3])
        quad.setAttribute('tree', new T.InstancedBufferAttribute(new Float32Array(trees), 4))
        quad.instanceCount = trees.length / 4
        quad.boundingSphere = bounds
        this.cells.push(new T.Mesh(quad, leaves))
      }
      if (!houses.length) continue
      const geometry = new T.InstancedBufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute([
        -1,0,-1, 1,0,-1, 1,0,1, -1,0,1, -1,1,-1, 1,1,-1, 1,1,1, -1,1,1,
      ], 3))
      geometry.setIndex([
        4,6,5, 4,7,6, 0,4,1, 4,5,1, 1,5,2, 5,6,2, 2,6,3, 6,7,3, 3,7,0, 7,4,0,
      ])
      const data = new T.InstancedInterleavedBuffer(new Float32Array(houses), 8)
      geometry.setAttribute('roof', new T.InterleavedBufferAttribute(data, 4, 0))
      geometry.setAttribute('plan', new T.InterleavedBufferAttribute(data, 4, 4))
      geometry.instanceCount = data.count
      geometry.boundingSphere = bounds
      this.cells.push(new T.Mesh(geometry, material))
    }
    this.add(...this.cells)
  }

  update(p: Point, elevation: number) {
    const reach = Math.min(7900, Math.max(0, (elevation - 24) * 62))
    if (this.range.value === reach && p.x === this.origin.x && p.z === this.origin.y) return
    this.origin.set(p.x, p.z)
    this.range.value = reach
    this.visible = reach > localRange
    if (!this.visible) return
    for (const cell of this.cells) {
      const { center, radius } = cell.geometry.boundingSphere!
      const d = Math.hypot(center.x - p.x, center.z - p.z)
      cell.visible = d + radius > localRange && d - radius < reach
    }
  }
}
