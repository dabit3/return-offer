import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { distance, randomSource } from './math'
import type { Point } from './math'

const radius = 11
const span = radius * 2 + 1
type Tiles = ReadonlyMap<string, { texture: T.Texture<ImageBitmap> }>

// Each instance covers a square metre. Keep blades rooted in the same triangle
// as the terrain, even where a cell straddles the diagonal of the height grid.
const grass = `
  attribute vec4 cell;
  attribute vec4 elevation;
  attribute vec2 blade;
  uniform vec2 center;
  uniform vec4 pressure[5];
  uniform float elapsed;
  uniform sampler2D lawns;
  uniform sampler2D coarse;
  void grow(out vec3 point, out vec3 tint) {
    vec2 local = fract(position.xz + cell.zw);
    vec2 root = cell.xy + local;
    vec2 gradient = elevation.yz - elevation.xx;
    float floorY = elevation.x + dot(gradient,local);
    if (local.x + local.y > 1.) {
      gradient = elevation.ww - elevation.zy;
      floorY = elevation.w + dot(gradient,local-1.);
    }
    float range = length(root - center);
    float cover = 1. - smoothstep(uv.y*.6, uv.y, range);
    float free = 1.;
    for(int i=0; i<5; ++i) {
      vec4 p = pressure[i];
      vec3 delta = vec3(root.x, floorY, root.y) - p.xyz;
      delta.y *= 1.8;
      free = min(free, smoothstep(p.w*.7, p.w*1.26, length(delta)));
    }
    vec3 patchColor = textureLod(lawns,root/5.2,2.4).rgb;
    vec3 wash = textureLod(coarse,root/258.,0.).rgb;
    vec3 tuft = textureLod(coarse,root/8.,1.).rgb;
    float dry = smoothstep(.3,.83,wash.r*.74+tuft.r*.3);
    tint = patchColor * mix(vec3(.36,.86,.54),vec3(1.19,1.08,.68),dry);
    tint *= (.62 + .65*wash.b) * (.56 + 1.14*tuft.g);
    tint *= mix(.46,1.61,uv.x) * (.53 + .47*free);
    float height = position.y * cover * (.57 + .81*tuft.b) * (.12 + .88*free);
    float gust = sin(elapsed*1.91 - root.x*.52 + root.y*.31);
    float ripple = sin(elapsed*4.13 + root.y*2.64 + root.x*1.72);
    vec2 wind = vec2(1.,-.56)*(.18*gust + .09*ripple)*height*uv.x;
    vec2 offset = blade * cover + wind;
    point = vec3(root.x, floorY - .003 + height + dot(gradient,offset), root.y);
    point.xz += offset;
  }
`

// The near layer uses curved strips, the longer-range layer one triangle
// per blade. Both shrink into the underlying turf before their cells retire.
function layer(material: T.Material, close: boolean) {
  const random = randomSource(close ? 7553 : 301)
  const positions: number[] = [], normals: number[] = [], colors: number[] = []
  const blades: number[] = [], uvs: number[] = [], indices: number[] = []
  for (let cluster = 0; cluster < (close ? 560 : 76); cluster++) {
    const x = random(), z = random(), length = .023 + random() * .033
    const pale = random() < 0.057
    const range = (close ? 2 : 9) * (.73 + random() * .27)
    for (let i = 0; i < 4; i++) {
      const s = x + random() * .058, t = z + random() * .058
      const angle = random() * Math.PI * 2
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const width = (close ? .003 : .0042) * (.48 + random())
      const height = length * (.59 + random() * .64)
      const lean = height * (.22 + random() * .84)
      const brightness = .66 + random() * .78
      const vertex = (side: number, tip: number) => {
        positions.push(s, tip * height, t)
        normals.push(dx * .38, 1, dz * .38)
        const bend = tip * tip * lean
        blades.push(dx * bend - dz * width * side, dz * bend + dx * width * side)
        uvs.push(tip, range)
        colors.push(brightness * (pale ? 2.13 : 1), brightness * (pale ? 1.28 : 1), brightness)
      }
      const n = positions.length / 3
      vertex(-1, 0)
      vertex(1, 0)
      if (close) {
        vertex(-.65, .57)
        vertex(.65, .57)
        indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4)
      } else indices.push(n, n + 1, n + 2)
      vertex(0, 1)
    }
  }
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('blade', new T.Float32BufferAttribute(blades, 2))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  const cells = new T.InstancedBufferAttribute(new Float32Array(span * span * 4), 4)
  const elevation = cells.clone()
  geometry.setAttribute('cell', cells.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('elevation', elevation.setUsage(T.DynamicDrawUsage))
  geometry.instanceCount = 0
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  return { mesh, cells, elevation, geometry }
}

export class Lawn {
  readonly contacts = new Map<T.Object3D, number>()
  private pressure = Array.from({ length: 5 }, () => new T.Vector4())
  private center = new T.Vector2()
  private last = { x: Infinity, z: Infinity }
  private sample = new T.Vector3()
  private mask: CanvasRenderingContext2D
  private cover?: ImageData
  private layers: ReturnType<typeof layer>[]
  private detailed: { value: boolean }

  constructor(scene: T.Scene, assets: Assets, time: { value: number }, detailed: { value: boolean }) {
    this.detailed = detailed
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = span
    this.mask = canvas.getContext('2d', { willReadFrequently: true })!
    // The texture loader has already flipped the land tiles for WebGL.
    this.mask.setTransform(1, 0, 0, -1, 0, span)
    const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        elapsed: time, pressure: { value: this.pressure }, center: { value: this.center },
        lawns: { value: assets.textures.turf }, coarse: { value: assets.textures.noise },
      })
      shader.vertexShader = grass + shader.vertexShader.replace('#include <begin_vertex>', `
        vec3 transformed, tint;
        grow(transformed,tint);
        vColor.rgb *= tint;
      `)
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `)
    }
    this.layers = [layer(material, false), layer(material, true)]
    for (const l of this.layers) scene.add(l.mesh)
  }

  invalidate() {
    this.last.x = Infinity
  }

  // Reuse the land sample beneath the grass instead of reading the texture
  // again for each stride. Match the sand and roadside bands in the terrain.
  sandAt(p: Point) {
    const x = Math.round(p.x) - Math.round(this.last.x) + radius
    const z = Math.round(p.z) - Math.round(this.last.z) + radius
    if (!this.cover || x < 0 || x >= span || z < 0 || z >= span) return false
    const i = (z * span + x) * 4
    const cover = this.cover.data[i + 1]
    return this.cover.data[i] < 99 && cover >= 68 && cover < 104
  }

  update(p: Point, city: City, tiles: Tiles) {
    this.center.set(p.x, p.z)
    if (distance(p, this.last) > 0.74) this.scatter(p, city, tiles)
    this.layers[1].mesh.visible = this.detailed.value && this.layers[1].geometry.instanceCount > 0
    if (!this.layers[0].mesh.visible) return
    let n = 0
    for (const [body, extent] of this.contacts) {
      if (!body.visible || n === this.pressure.length) continue
      const v = body.getWorldPosition(this.sample)
      this.pressure[n++].set(v.x, v.y, v.z, extent)
    }
    while (n < this.pressure.length) this.pressure[n++].set(0, -100, 0, 1)
  }

  private scatter(p: Point, city: City, tiles: Tiles) {
    this.last = { x: p.x, z: p.z }
    const x0 = Math.round(p.x) - radius, z0 = Math.round(p.z) - radius
    this.mask.clearRect(0, 0, span, span)
    for (let x = Math.floor(x0 / 1024); x <= Math.floor((x0 + span - 1) / 1024); x++) {
      for (let z = Math.floor(z0 / 1024); z <= Math.floor((z0 + span - 1) / 1024); z++) {
        const tile = tiles.get(x + '_' + z)
        if (!tile) continue
        const image = tile.texture.image
        const dx = x * 1024 - x0 - 2, dz = z * 1024 - z0 - 2
        this.mask.drawImage(image, dx, span - image.height - dz)
      }
    }
    this.cover = this.mask.getImageData(0, 0, span, span)
    const pixels = this.cover.data
    // Red measures distance inside the road edge in sixteenths of a metre.
    // Leave a two-metre buffer for the curb and sidewalk, even inside a park.
    const grassAt = (i: number) => pixels[4 * i + 1] >= 143 && pixels[4 * i] < 96
    for (const l of this.layers) l.geometry.instanceCount = 0
    for (let j = 0; j < span - 1; j++) {
      for (let i = 0; i < span - 1; i++) {
        const k = j * span + i
        if (!grassAt(k) || !grassAt(k + 1) || !grassAt(k + span) || !grassAt(k + span + 1)) continue
        const x = x0 + i, z = z0 + j
        const d = Math.hypot(x + .5 - p.x, z + .5 - p.z)
        if (d > 10.5) continue
        const a = city.terrainHeight(x, z), b = city.terrainHeight(x + 1, z)
        const c = city.terrainHeight(x, z + 1), e = city.terrainHeight(x + 1, z + 1)
        if (a < 1.5 || Math.max(a, b, c, e) - Math.min(a, b, c, e) > .58) continue
        const random = randomSource(Math.imul(x, 73856093) ^ Math.imul(z, 19349663))
        // Include the cell diagonal and movement between updates in each radius.
        const count = d < 3.5 ? 2 : 1
        for (let m = 0; m < count; m++) {
          const l = this.layers[m]
          const n = l.geometry.instanceCount++
          l.cells.setXYZW(n, x, z, random(), random())
          l.elevation.setXYZW(n, a, b, c, e)
        }
      }
    }
    for (const l of this.layers) {
      l.mesh.visible = l.geometry.instanceCount > 0
      l.cells.needsUpdate = l.elevation.needsUpdate = true
    }
  }
}
