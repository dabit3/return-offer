import * as T from 'three'
import type { Assets } from './assets'
import type { City, Tree } from './city'
import { clamp, offset, randomSource, smoothstep } from './math'
import { fadeNear, fadeWhole } from './near-fade'
import { alphaFringe, ModelBatch } from './scenery'

const trees = ['cypress', 'hillcedar', 'eucalyptus', 'palmtree', 'sycamore', 'laurel'] as const

// Heavy limbs start on the trunk's axis but are nearly as wide as the trunk, so
// their open lower ends break through its far side. Tuck those ends inside.
export function seatLimbs(geometry: T.BufferGeometry) {
  const { position, normal, color, uv } = geometry.attributes
  const index = geometry.index!
  const parent = Array.from({ length: position.count }, (_, i) => i)
  const root = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = root(index.getX(i))
    parent[root(index.getX(i + 1))] = a
    parent[root(index.getX(i + 2))] = a
  }
  const parts = new Map<number, number[]>()
  const points: T.Vector3[] = []
  for (let i = 0; i < position.count; i++) {
    points.push(new T.Vector3().fromBufferAttribute(position, i))
    const part = parts.get(root(i))
    if (part) part.push(i)
    else parts.set(root(i), [i])
  }
  const [trunk, ...limbs] = [...parts.values()].sort((a, b) => b.length - a.length)
  const heights = 128
  const rings = Array.from({ length: heights + 1 }, (): T.Vector3[] => [])
  const wood = root(trunk[0])
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i)
    if (root(a) !== wood) continue
    const b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
    const [low, high] = points[a].y < points[b].y ? [points[a], points[b]] : [points[b], points[a]]
    for (let k = Math.ceil((low.y + 1) / 2 * heights); k <= Math.min(heights, (high.y + 1) / 2 * heights); k++) {
      if (k < 0 || high.y === low.y) continue
      rings[k].push(low.clone().lerp(high, (k / heights * 2 - 1 - low.y) / (high.y - low.y)))
    }
  }
  const slices = rings.map(ring => {
    const x = ring.reduce((sum, p) => sum + p.x, 0) / ring.length
    const z = ring.reduce((sum, p) => sum + p.z, 0) / ring.length
    return { x, z, radius: ring.reduce((sum, p) => sum + Math.hypot(p.x - x, p.z - z), 0) / ring.length }
  })
  // The trunk stops short of the crown's top. Reuse its last slice above that.
  const sections = slices.filter(slice => slice.radius > 0)
  const first = slices.indexOf(sections[0])
  const section = (y: number) => sections[clamp(Math.round((y + 1) / 2 * heights) - first, 0, sections.length - 1)]
  // Seams duplicate vertices along each limb. Match them by position so that
  // edges used by a single triangle only occur around the open ends.
  const welded = new Map<string, number>()
  const weld = points.map((p, i) => {
    const key = p.toArray().join()
    if (!welded.has(key)) welded.set(key, i)
    return welded.get(key)!
  })
  const edges = new Map<string, number>()
  for (let i = 0; i < index.count; i++) {
    const a = weld[index.getX(i)]
    const b = weld[index.getX(i % 3 === 2 ? i - 2 : i + 1)]
    if (a === b) continue
    const edge = Math.min(a, b) + ',' + Math.max(a, b)
    edges.set(edge, (edges.get(edge) ?? 0) + 1)
  }
  const open = new Set([...edges].filter(([, uses]) => uses === 1).flatMap(([edge]) => edge.split(',').map(Number)))
  const spread = (i: number) => {
    const { x, z, radius } = section(points[i].y)
    return Math.hypot(points[i].x - x, points[i].z - z) / radius
  }
  for (const limb of limbs) {
    // One wide or slanted end can straddle the trunk, so seat all of it.
    const ends = limb.filter(i => open.has(weld[i]))
    if (!ends.length) continue
    const nearest = ends.reduce((a, b) => spread(b) < spread(a) ? b : a, ends[0])
    const reach = Math.max(...limb.map(i => points[i].distanceTo(points[limb[0]]))) * .25
    const base = new Set(ends.filter(i => points[i].distanceTo(points[nearest]) < reach))
    const seated = limb.filter(i => points[i].y > -.75 && (spread(i) < 1.4 || (base.has(i) && spread(nearest) < 1)))
    if (!seated.length || seated.length === limb.length) continue
    // Upright limbs leave the trunk slowly, so their joint covers more bark.
    const heading = limb.reduce((sum, i) => sum.add(points[i]), new T.Vector3())
      .divideScalar(limb.length).sub(points[nearest]).normalize()
    const rise = heading.y
    const fade = 2.6 + 4 * smoothstep(.6, .95, rise)
    // Slide the limb's bark so its light and dark streaks run on from the trunk's.
    const { x: ax, z: az } = section(points[nearest].y)
    const outward = (i: number) => (points[i].x - ax) * heading.x + (points[i].z - az) * heading.z
    const front = seated.reduce((a, b) => outward(b) > outward(a) ? b : a)
    const beside = trunk.reduce((a, b) => points[b].distanceToSquared(points[front]) < points[a].distanceToSquared(points[front]) ? b : a)
    const du = uv.getX(beside) - uv.getX(front)
    const dv = uv.getY(beside) - uv.getY(front)
    for (const i of limb) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv)
    for (const i of limb) {
      const point = points[i]
      const { x, z, radius } = section(point.y)
      const blend = point.y > -.75 ? 1 - smoothstep(1.4, fade, spread(i)) : 0
      if (!blend) continue
      // Shade and tint the joint like the bark beside it, or the shallow angle
      // of an upright limb leaves a hard-edged end lying on the trunk.
      const bark = trunk.reduce((a, b) => points[b].distanceToSquared(point) < points[a].distanceToSquared(point) ? b : a)
      const facing = new T.Vector3().fromBufferAttribute(normal, i)
        .lerp(new T.Vector3(point.x - x, 0, point.z - z).normalize(), blend).normalize()
      normal.setXYZ(i, facing.x, facing.y, facing.z)
      if (color) for (let k = 0; k < 3; k++) {
        color.setComponent(i, k, color.getComponent(i, k) + (color.getComponent(bark, k) - color.getComponent(i, k)) * blend)
      }
      if (!seated.includes(i)) continue
      const scale = Math.min(1, radius * (base.has(i) ? .35 : .6) / Math.hypot(point.x - x, point.z - z))
      position.setXYZ(i, x + (point.x - x) * scale, point.y, z + (point.z - z) * scale)
    }
  }
  if (color) color.needsUpdate = true
  uv.needsUpdate = true
  normal.needsUpdate = true
  position.needsUpdate = true
}

export function prepareTrees(assets: Assets, time: { value: number }) {
  const leaves = new T.MeshLambertMaterial({
    map: assets.textures.branches,
    side: T.DoubleSide, alphaTest: 0.32, vertexColors: true,
  })
  leaves.shadowSide = T.DoubleSide
  // Sway in world space so a gust passes through adjacent crowns. The base
  // of each spray stays attached to its branch in both the light and depth passes.
  const wind: T.Material['onBeforeCompile'] = shader => {
    shader.uniforms.elapsed = time
    shader.vertexShader = 'uniform float elapsed;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        mat4 tree = modelMatrix;
        #ifdef USE_INSTANCING
          tree *= instanceMatrix;
        #endif
        vec3 p = (tree*vec4(position,1.)).xyz;
        float tip = fract(3.*uv.y);
        float gust = sin(elapsed*1.91 - p.x*.52 + p.z*.31);
        float ripple = sin(elapsed*4.13 + p.z*2.64 + p.y*1.72);
        vec3 sway = vec3(.06*gust+.018*ripple, .018*ripple, -.036*gust)*tip*tip;
        mat3 basis = mat3(tree);
        vec3 scale2 = vec3(dot(basis[0],basis[0]), dot(basis[1],basis[1]), dot(basis[2],basis[2]));
        transformed += (sway*basis) / scale2;
      `)
  }
  const depth = new T.MeshDepthMaterial()
  depth.onBeforeCompile = wind
  leaves.userData.depthMaterial = depth
  leaves.onBeforeCompile = (shader, renderer) => {
    wind(shader, renderer)
    fadeNear(shader)
    // Both sides of a spray share the crown's outward normal. Low sunlight
    // through the back of the leaves picks up their yellow-green tint.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        #if NUM_SUN_LIGHTS == 1 && NUM_DIR_LIGHTS == 0
          float facing = dot(normal,directLight.direction);
          float backlit = max(0.,-dot(geometryViewDir,directLight.direction));
          float through = (1. - smoothstep(-.9,.25,facing))*(.12+.27*backlit*backlit);
          reflectedLight.directDiffuse += diffuseColor.rgb*directLight.color*through*vec3(1.1,.91,.53);
        #endif
      `)
  }
  alphaFringe(leaves, 24)
  for (const name of [...trees, 'ficus'] as const) {
    const root = assets.models[name].scene
    if (name !== 'palmtree') root.userData.trunkOrigin = true
    root.traverse(node => {
      if (!(node instanceof T.Mesh)) return
      if (node.material.name === 'Canopy') node.material = leaves
      else {
        if (node.material.name === 'Bark') seatLimbs(node.geometry)
        node.material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => fadeNear(shader)
      }
      fadeWhole(node.material)
    })
  }
  return new T.MeshLambertMaterial({ map: assets.textures.mulch, vertexColors: true })
}

// Cut square planting beds into the sidewalk, following the grade at every
// sample. Keep the street edge inside the curb even for off-centre trunks.
export function treeWells(city: City, trees: Tree[], material: T.Material) {
  const positions: number[] = []
  const colors: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (const tree of trees) {
    if (tree.kind < 3 || city.ground(tree) < 1.1) continue
    const near = city.closestStreet(tree, undefined, 24)
    if (!near) continue
    const { street, s } = near
    const curb = near.distance - street.halfWidth
    if (curb < 0.25 || curb > street.sidewalk - 0.48 || s < 2 || s > street.length - 2) continue
    const road = street.sample(s)
    const sign = Math.sign((tree.x - road.x) * Math.cos(road.yaw) + (tree.z - road.z) * Math.sin(road.yaw))
    const width = clamp(tree.height * 0.083, 0.5, 0.77)
    const length = width + 0.14
    const shift = Math.max(0, width + 0.06 - curb) * sign
    const soil = tree.kind === 4 ? 0 : 0.5
    for (let i = 0; i <= 6; i++) {
      for (let j = 0; j <= 6; j++) {
        const along = length * (i / 3 - 1)
        const across = width * (j / 3 - 1) + shift
        const p = offset(tree, road.yaw, along, across)
        const d = Math.hypot(along, across)
        const edge = Math.min(i, j, 6 - i, 6 - j) === 0
        const shade = (edge ? 0.51 : 1.32) * clamp((d - width * 0.35) / (0.76 * width), 0.19, 1)
        const n = positions.length / 3
        positions.push(p.x, city.ground(p) + 0.014, p.z)
        colors.push(shade, shade, shade)
        uvs.push(soil + 0.006 + 0.488 * j / 6, 0.01 + 0.98 * i / 6)
        if (i && j) indices.push(n - 8, n - 7, n, n - 8, n, n - 1)
      }
    }
  }
  if (!indices.length) return
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

export function foliageMaterial(map: T.Texture, time: { value: number }) {
  const material = new T.MeshLambertMaterial({
    map,
    alphaTest: 0.36,
    side: T.DoubleSide,
    vertexColors: true,
  })
  material.shadowSide = T.DoubleSide
  material.onBeforeCompile = shader => {
    shader.uniforms.elapsed = time
    shader.vertexShader = 'uniform float elapsed;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float weight = fract(uv.y*3.);
        float breeze = sin(elapsed*1.78+position.x*0.51+position.z*0.71);
        transformed.x += weight*weight*(breeze*0.069 + sin(elapsed+position.z*0.2)*0.044);
      `)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        float leaf = dot(diffuseColor.rgb,vec3(.28,.60,.12));
        diffuseColor.rgb *= mix(vec3(.82,.93,.95),vec3(1.13,1.05,.79),smoothstep(.055,.28,leaf));
      `)
      .replace('#include <alphatest_fragment>', `
        diffuseColor.a *= smoothstep(0.4, 2.2, length(vViewPosition));
        #include <alphatest_fragment>
      `)
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal = normalize(normal*0.16+mat3(viewMatrix)*vec3(0.,0.87,0.));
      `)
  }
  alphaFringe(material, 24)
  return material
}

const treeWidths = [1.02, 0.76, 0.8, 0.54, 0.81, 1.08, 1.48, 1, 1.08, 1.29, 1.55, 0.45]

export class Grove {
  private positions: number[] = []
  private uvs: number[] = []
  private rgb: number[] = []
  private indices: number[] = []
  private trunks = new ModelBatch()

  constructor(private widths = treeWidths) {}

  private sprig(x: number, y: number, z: number, height: number, kind: number, yaw: number, shade: number, tilt = 0) {
    const i = this.positions.length / 3
    const w = this.widths[kind] * height * 0.5
    const dx = Math.cos(yaw) * w
    const dz = Math.sin(yaw) * w
    const u = (kind % 4 + 0.005) / 4
    const v = (2 - Math.floor(kind / 4) + 0.005) / 3
    const right = u + 0.99 / 4
    const top = v + 0.99 / 3
    const lean = height * tilt
    this.positions.push(x - dx, y, z - dz, x + dx, y, z + dz,
      x + dx + lean, y + height, z + dz, x - dx + lean, y + height, z - dz)
    this.uvs.push(u, v, right, v, right, top, u, top)
    for (const light of [0.5, 0.5, 1.21, 1.21]) {
      const k = shade * light
      this.rgb.push(k * 0.88, k, k * 0.91)
    }
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  add(x: number, y: number, z: number, size: number, kind: number, yaw: number, shade = 1, planes = 3) {
    for (let i = 0; i < planes; i++) this.sprig(x, y, z, size, kind, yaw + Math.PI * i / planes, shade)
  }

  tree(city: City, tree: Tree, close: boolean) {
    const { x, z, kind, height } = tree
    const y = city.height(x, z)
    if (y < 1.1 || (z < -5378 && x < -1870 && x > -2360 && y < 4.1)) return
    const rng = randomSource(Math.round(x * 8282 + z * 427))
    const rot = rng() * Math.PI
    const shade = 0.79 + 0.39 * rng()
    if (!close) {
      this.add(x, y - 0.16, z, height, kind, rot, shade, 2)
      return
    }
    const breadth = [1.06, 1.07, 1.08, 0.72, 0.94, 1.03][kind] * (0.83 + 0.29 * rng())
    this.trunks.add(tree.ficus ? 'ficus' : trees[kind], [x, y - height * 0.015, z], height, rot * 2, breadth)
  }

  brush(city: City, plants: Tree[], close: boolean) {
    for (const { x, z, height, kind } of plants) {
      if (!close && height < .78) continue
      const rng = randomSource(x * 26044 + z * 3868)
      const rot = rng() * Math.PI
      const shade = .72 + .44 * rng()
      this.add(x, city.height(x, z) - height * .15, z, height, kind, rot, shade, close ? 3 : 2)
      if (!close) continue
      // Each surveyed patch leaves a two-metre clearance around trails.
      // Root the satellite tufts separately so they follow the hillside.
      for (let i = 0; i < 6; i++) {
        const angle = rot + i * 2.4
        const radius = .24 + rng() * 1.02
        const u = x + Math.cos(angle) * radius
        const v = z + Math.sin(angle) * radius
        const size = .18 + rng() * .66 * height
        const type = rng() < .44 ? kind : rng() < .82 ? 7 : 8
        this.add(u, city.height(u, v) - size * .14, v, size, type, angle, shade, 2)
      }
    }
  }

  build(assets: Assets, material: T.Material, close: boolean) {
    const group = this.trunks.build(assets)
    if (!this.positions.length) return group
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = close
    mesh.receiveShadow = true
    group.add(mesh)
    if (close && material.userData.fringe) {
      const edge = new T.Mesh(geometry, material.userData.fringe)
      edge.renderOrder = 1
      edge.receiveShadow = true
      group.add(edge)
    }
    return group
  }
}
