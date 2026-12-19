import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import { foliageMaterial, Grove } from './groves'
import type { Site } from './landmarks'
import { clamp, randomSource, smoothstep } from './math'
import { Scenery, type XYZ } from './scenery'

// The west breakwater and the two rocky points enclosing
// the pools. The open cliff scans face out to sea with their backs buried.
export const baths: Site = {
  name: 'Sutro Baths', x: -5634, z: -2226, range: 1900,
  models: [
    ['outcrop', -5673, -3.8, -2088, 46, 16, 25, -1.28],
    ['headland', -5650.5, .2, -2114, 63, 12.6, 20, -1.29],
    ['outcrop', -5660, .9, -2110, 45, 13.5, 29, -1.95],
    ['outcrop', -5655, -.3, -2138, 23, 10.2, 19.8, -.9],
    ['stack', -5670, -5, -2072, 59, 21, 34, -.82],
    ['headland', -5657, -1.6, -2057, 54, 17, 19, -1.54],
    ['outcrop', -5672, -1.8, -2051, 47, 14, 21, -1.73],
    ['outcrop', -5648, -1.4, -2017, 48, 14.7, 31.5, -.41],
    ['outcrop', -5629, -3.1, -1996, 37, 16.6, 30, .6],
    ['stack', -5613, -2.7, -1984, 31, 13.5, 24, .21],
    ['riprap', -5589, -.4, -1962, 49, 7.7, 26, -.69],
    ['headland', -5657, 1, -2313, 71, 13.9, 18.1, .19],
    ['outcrop', -5647, 1.65, -2304, 42, 8.64, 17.4, -.18],
    ['outcrop', -5632, 2.35, -2301, 24, 5.39, 11.36, .52],
    ['riprap', -5664, 1.39, -2296, 44, 5.4, 16.1, -.18],
    ['riprap', -5633, 2.71, -2296, 28, 4.7, 11.13, .24],
    ['outcrop', -5678, -.45, -2308, 31, 10, 20, 2.18],
    ['outcrop', -5694, -4.7, -2326, 75, 19, 26, 1.19],
    ['stack', -5688, -3.4, -2348, 54, 17.2, 33, 2.83],
    ['riprap', -5707, -3.3, -2337, 96, 11, 39, 1.47],
    ['outcrop', -5650, -3.6, -2375, 53, 16, 29, .57],
    ['outcrop', -5612, -1.3, -2419, 72, 18, 23, 1],
    ['riprap', -5587, -1.7, -2475, 112, 21, 69, 1.15],
  ],
}

const random = randomSource(1896)
for (let z = -2277.5; z < -2153; z += 6.4) {
  const size = 7.8 + 5.9 * random()
  baths.models.push(['riprap', -5653 - random() * .75, 1.85, z, size, 1.6 + random() * 1.32,
    4.4 + random() * 1.6, (random() > .5 ? 1.52 : -1.63) + random() * .16])
}
for (let z = -2295; z < -2150; z += 7 + random() * 8) {
  baths.models.push(['riprap', -5654.8 - random() * 1.02, .51, z, 5.3 + random() * 6.4,
    1.4 + random() * 1.45, 4.9, Math.PI * .5 + (random() - .5) * .51])
}

// A cross section of a pour has two chipped shoulders. Extrude it along
// the wall, preserving horizontal grain on the cap and vertical runoff.
class Concrete {
  private vertices: number[] = []
  private uv: number[] = []
  private colors: number[] = []
  private indices: number[] = []
  private rng = randomSource(1966)

  pour(x: number, z: number, width: number, depth: number, bottom: number, top: number, wear = .055) {
    const east = width > depth
    const length = Math.max(width, depth)
    const half = Math.min(width, depth) / 2
    const count = Math.ceil(length / .29)
    const shade = .77 + this.rng() * .29
    const u = this.rng() * 3, v = this.rng() * 3
    const vertex = ([w, y, d]: XYZ, face: number) => {
      this.vertices.push(x + (east ? d : w), y, z + (east ? -w : d))
      const along = face === -1 ? w : d
      this.uv.push((u + along) / 3.52, (v + (face === 3 ? w : y)) / 3.52)
      const tone = shade * (face === 3 ? 1 : .88) * (.62 + .38 * clamp((y - bottom) / .46, 0, 1))
      this.colors.push(tone, tone, tone)
    }
    let previous: XYZ[] = []
    for (let i = 0; i <= count; i++) {
      const d = length * (i / count - .5)
      const chip = Math.min(half * .4, (top - bottom) * .4, wear * (.2 + this.rng() ** 3 * 1.8))
      const right = half - chip * this.rng() * .64
      const left = -half + chip * this.rng() * .53
      const edge = top - chip * .19
      const ring: XYZ[] = [
        [-half, bottom, d], [half, bottom, d], [right, edge - chip, d],
        [right - chip, edge, d], [left + chip, edge, d], [left, edge - chip * .67, d],
      ]
      if (i === 0 || i === count) {
        const a = this.vertices.length / 3
        for (const p of ring) vertex(p, -1)
        for (let j = 1; j < ring.length - 1; j++) {
          if (i === 0) this.indices.push(a, a + j + 1, a + j)
          else this.indices.push(a, a + j, a + j + 1)
        }
      }
      if (i) for (let j = 1; j < ring.length; j++) {
        const k = (j + 1) % ring.length
        const a = this.vertices.length / 3
        vertex(previous[j], j)
        vertex(previous[k], j)
        vertex(ring[k], j)
        vertex(ring[j], j)
        this.indices.push(a, a + 1, a + 2, a, a + 2, a + 3)
      }
      previous = ring
    }
  }

  build(assets: Assets) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const material = new T.MeshStandardMaterial({
      map: assets.textures.brine, normalMap: assets.textures.pits, vertexColors: true,
      normalScale: new T.Vector2(.76, .76), roughness: .86,
    })
    material.onBeforeCompile = shader => {
      shader.uniforms.salt = { value: assets.textures.noise }
      shader.vertexShader = 'varying vec3 point;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\npoint = position;')
      shader.fragmentShader = 'varying vec3 point; uniform sampler2D salt;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `
          #include <map_fragment>
          vec3 mineral = texture2D(salt,point.xz*.086+point.y*.032).rgb;
          float streak = texture2D(salt,vec2((point.x+point.z)*.72,point.y*.16)).b;
          vec2 offset = texture2D(salt,point.xz*.27+point.y*.096).rg;
          vec3 exposed = texture2D(map,vMapUv.yx*.643+offset*.038).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb,exposed*vColor.rgb,smoothstep(.32,.71,mineral.r)*.66);
          float y = point.y + .25*(mineral.g-.5) + .091*(streak-.5) + .11*(diffuseColor.r-.4);
          float damp = 1.-smoothstep(2.94,3.27,y);
          float algae = 1.-smoothstep(2.8,3.15,y-.11*mineral.r);
          diffuseColor.rgb *= (.58 + .57*streak + .43*mineral.b) * mix(vec3(1.),vec3(.31,.365,.284),damp);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.35,.47,.22),algae);
        `)
        .replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor -= damp*.38;
        `)
    }
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}

// Build the permanent collision and walkable surfaces before restoring a
// save. Only the larger rock scans need to wait on the district loader.
export function buildBaths(assets: Assets, city: City, collision: Collision) {
  const concrete = new Concrete()
  const iron = new Scenery()
  const rng = randomSource(2454)
  const walls: Wall[] = []
  const block = (x: number, z: number, width: number, depth: number, top: number, yaw = 0) => {
    const height = top - city.terrainHeight(x, z)
    if (height > .25) walls.push({ x, z, radius: width / 2, halfLength: depth / 2, height, yaw })
  }
  for (const [name, x, y, z, width, height, depth, yaw] of baths.models) {
    if (x < -5700) continue
    const halfScale = name === 'riprap' ? .295 : .39
    walls.push({ x, z, radius: width * halfScale, halfLength: depth * halfScale, top: y + height, yaw: -yaw })
  }
  const wall = (x: number, z: number, width: number, depth: number, top: number, base = 2.38) => {
    concrete.pour(x, z, width, depth, base, top, .106)
    block(x, z, width, depth, top)
  }
  const path = (x: number, z: number, width: number, depth: number, level: number) => {
    concrete.pour(x, z, width, depth, 1.94, level, .042)
    const left = x - width / 2, right = x + width / 2
    const north = z - depth / 2, south = z + depth / 2
    city.addSurface(left - .34, north - .34, right + .34, south + .34, {
      height(px, pz, terrain) {
        const edge = Math.max(left - px, px - right, north - pz, pz - south)
        if (edge > .34) return 0
        const rise = level - terrain
        return edge <= 0 ? rise : rise > .34 ? 0 : rise * (1 - edge / .34)
      },
    })
  }

  // Walks around the small northern tank and the old diving pool.
  path(-5644.47, -2231.85, 2.42, 90.7, 3.49)
  path(-5646.48, -2232.42, 1.62, 90.3, 3.487)
  path(-5633.14, -2275.78, 20.24, 2.36, 3.494)
  path(-5630.84, -2264.04, 24.92, 2.04, 3.494)
  path(-5623.85, -2269.83, 1.72, 9.59, 3.49)
  path(-5641.38, -2187.12, 3.8, 1.81, 3.494)
  wall(-5640.7, -2258.21, .82, 10.08, 3.98)
  wall(-5641.1, -2269.55, .62, 5.15, 3.64)
  wall(-5642.14, -2272.21, 2.78, .59, 3.73)
  wall(-5645.79, -2271.37, .73, 8.09, 4.29)
  for (let j = 0; j < 5; j++) {
    concrete.pour(-5631.8, -2262.83 + j * .35, 3.36, .365, 2.31, 3.39 - .149 * j, .029)
  }
  city.addSurface(-5633.48, -2263.05, -5630.12, -2261.25, {
    height(x, z, terrain) {
      if (Math.abs(x + 5631.8) > 1.68 || z < -2263.05 || z > -2261.25) return 0
      return 3.48 - (z + 2263.05) * .43 - terrain
    },
  })
  for (let i = 0; i < 21; i++) {
    const z = -2261.8 + i * 3.56
    const height = i === 6 || i === 13 ? 3.52 : 3.66 + .11 * rng()
    concrete.pour(-5643.43, z, .42, 3.538, 2.63, height)
    block(-5643.43, z, .42, 3.538, height)
    if (i % 2 === 1) {
      iron.cylinder([-5643.45, height + .028, z], .061, .128, 0x534535)
      iron.cylinder([-5643.45, height + .092, z], .041, .006, 0x231f1c)
    }
  }
  // The remains of the channels on the eastern side of the tank.
  wall(-5621.81, -2270.34, .68, 11.7, 5.84)
  wall(-5612.83, -2270.36, .78, 10.66, 6.29)
  wall(-5617.44, -2275.74, 9.53, .82, 6.06)
  wall(-5617.44, -2265.27, 9.47, .82, 5.67)
  for (let i = 0; i < 3; i++) {
    wall(-5619.65 + 2.26 * i, -2270.4, .42, 10.23, 5.18 + rng() * .36)
  }
  for (let j = 0; j < 2; j++) wall(-5617.29, -2272.38 + j * 3.5, 8.62, .53, 5.27 + j * .22)
  for (let i = 0; i < 26; i++) {
    const z = -2275.38 + i * .387
    const w = .12 + .32 * rng()
    concrete.pour(-5612.54 + w * .5, z, w + .18, .362, 4.15, 5.13 + rng() * .86, .14)
  }
  wall(-5612.12, -2270.33, .96, 10.82, 4.55, 3.11)
  for (let i = 0; i < 7; i++) {
    const x = -5619.45 + i * .31
    const z = -2264.3
    concrete.pour(x, z, .325, 1.67, 2.38, 3.65 + .146 * i, .035)
  }
  concrete.pour(-5616.35, -2264.4, 2.15, 1.6, 2.38, 4.67)
  city.addSurface(-5619.7, -2265.14, -5615.27, -2263.46, {
    height(x, z, terrain) {
      if (x < -5619.7 || x > -5615.27 || Math.abs(z + 2264.3) > .84) return 0
      return Math.min(4.67, 3.494 + (x + 5619.7) * .5) - terrain
    },
  })
  // The sea-facing side has broken courses and short exposed runs of
  // oxidized iron where the coping has fallen away.
  for (let i = 0; i < 30; i++) {
    const z = -2278 + i * 3.95
    const top = 3.66 + rng() * .79
    if (i === 1 || i === 23) continue
    wall(-5651.36, z, 1.65, 3.93, top, 1.14)
    if (rng() < .42) continue
    const h = top + .18 + rng() * .32
    for (const s of [-1, 1]) {
      iron.tube([-5651.28, top - .08, z + s * 1.46], [-5651.33, h, z + s * 1.58], .023, 0x563426)
    }
    iron.tube([-5651.33, h, z - 1.58], [-5651.33, h, z + 1.58], .022, 0x573e29)
  }
  for (let i = 0; i < 5; i++) {
    const z = -2157.5 + i * 4.6
    wall(-5650.12, z, 1.55, 3.2, 4.27 + .31 * i, 1.72)
    wall(-5645.8, z, 7.2, 1.1, 4.09 + .73 * i, 2.3)
  }
  collision.interiors.push({
    x: -5644, z: -2235, yaw: 0, radius: 145, halfLength: 310, ceiling: Infinity, walls,
  })
  const group = new T.Group()
  group.add(concrete.build(assets), iron.build())
  return group
}

export async function shoreline(group: T.Group, assets: Assets, city: City) {
  const rng = randomSource(1894)
  const time = { value: 0 }
  const leaves = foliageMaterial(await assets.artTexture('saltmarsh', false, true, 4), time)
  // The stacks and the surf distance field share the same waterline.
  const islands = assets.models.sealrocks.scene.clone()
  islands.position.set(-5800, 0, -2100)
  group.add(islands)
  // Sage, coyote brush, yarrow, reeds, rushes, sedge, ice plant, rye,
  // sand verbena, buckwheat, Pacific reedgrass and cattails.
  const saltGrass = new Grove([1.63, 1.32, .94, .66, .88, .94, 2.13, .84, 1.63, 1.54, 1.17, .45])
  const scrub = [0, 1, 0, 9, 1, 7, 10, 2]
  const fringe = [4, 5, 3, 4, 11, 5, 4, 7]
  // Reeds grow in colonies extending into the water. Root each stem at
  // its own depth to break up the straight edges of the elevation grid.
  for (let i = 0; i < 9200; i++) {
    const x = -5642 + rng() * 51, z = -2261.7 + rng() * 76
    const y = city.terrainHeight(x, z)
    if (y < 2.46 || y > 3.68 || x < -5623 && z < -2253) continue
    const bed = Math.sin(x * .37 - z * .44) + Math.sin(x * .19 + z * .23)
    const h = (.34 + rng() * .51) * (.67 + .29 * bed)
    const count = 2 + 2 * bed
    const type = fringe[Math.floor(rng() * fringe.length)]
    for (let j = 0; j < count; j++) {
      const u = x + rng() * 1.26 - .63, v = z + rng() * 1.26 - .63
      saltGrass.add(u, city.terrainHeight(u, v) - .07, v, h * (.72 + .62 * rng()), type, rng() * Math.PI, .77, 2)
    }
  }
  for (let i = 0; i < 17500; i++) {
    const x = -5642 + rng() * 129, z = -2326 + rng() * 197
    const y = city.terrainHeight(x, z)
    const trail = Math.abs(x + 5580 - .18 * (z + 2230) - 6 * Math.sin(z * .036))
    const cover = Math.sin(x * .41 + z * .23) + Math.cos(z * .61) + Math.sin(z * .21 - x * .72)
    if (x < -5640 || z < -2261 && z > -2287 || y < 3.24 || cover < -.13 || trail < 2.45) continue
    const height = (.31 + rng() * .82) * (.52 + .76 * smoothstep(3.6, 9, y)) * (.79 + .26 * cover)
    const type = scrub[Math.floor(rng() * scrub.length)]
    saltGrass.add(x, y - height * .21, z, height, type, rng() * Math.PI, .51 + .46 * rng(), 2)
  }
  for (let i = 0; i < 591; i++) {
    const x = -5623 + rng() * 13.31, z = -2277.35 + rng() * 12
    if (x > -5622.33 && x < -5611.67 && z > -2276.21) continue
    saltGrass.add(x, city.terrainHeight(x, z) - .053, z, .14 + .39 * rng(), rng() < .78 ? 6 : 8, i, .76, 2)
  }
  const plants = new T.LOD()
  plants.position.set(baths.x, 0, baths.z)
  const patch = saltGrass.build(assets, leaves, true)
  patch.position.copy(plants.position).negate()
  plants.addLevel(patch, 0)
  plants.addLevel(new T.Group(), 610, .12)
  group.add(plants)
  const gulls = Array.from({ length: 10 }, () => assets.object('gull', 1.06 + .39 * rng()))
  group.add(...gulls)
  return (elapsed: number) => {
    time.value = elapsed
    gulls.forEach((gull, i) => {
      const theta = elapsed * (.146 + i * .004) + i * 2.52
      const radius = 35 + 13 * Math.sin(i * 7.1)
      const center = i < 4 ? -5659 : -5704
      gull.position.set(center + radius * Math.sin(theta), 6.1 + i * 1.32 + Math.sin(theta * 2.29),
        -2266 + i * 11.1 + Math.cos(theta) * radius)
      gull.rotation.set(.13, theta, .19 + Math.sin(theta * 2) * .16, 'YXZ')
    })
  }
}
