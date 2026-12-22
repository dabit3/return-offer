import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import type { Site } from './landmarks'
import { bearing, distance, mix, offset, randomSource } from './math'
import { glazeLandmark, type WindowReflection } from './reflection'

export const crissyField: Site = {
  name: 'Warming Hut', x: -1840, z: -5380, range: 1160, models: [],
}

const store = { x: -1824.25, z: -5365.625, yaw: -1.9635 }
const pier = { x: -1819.3, z: -5385.6, yaw: .481 }
const base = 3.2
const edge = [
  { x: -1903, z: -5416.25 }, { x: -1863, z: -5409.2 },
  offset(pier, pier.yaw, 2, -3.4), offset(pier, pier.yaw, 2, 3.4),
  { x: -1792.5, z: -5371.2 }, { x: -1780, z: -5361.4 },
]

const random = randomSource(983)
for (const i of [0, 1, 3, 4]) {
  const a = edge[i], b = edge[i + 1]
  const yaw = bearing(a, b)
  const length = distance(a, b)
  for (let s = 2.7; s < length - 1; s += 4.13) {
    const p = offset(a, yaw, s, -1.29 - random() * 1.19)
    crissyField.models.push(['riprap', p.x, -.84, p.z, 4.62 + random() * 2.8, 1.61 + random() * 1.37,
      2.61 + random() * 1.61, Math.PI / 2 - yaw + random() * .38])
  }
}

// Local measurements on the model run across and then back from the origin.
function shop(x: number, z: number) {
  return offset(store, store.yaw, -z, x)
}

// The sheds' sashes share the zinc mesh and are told apart only by their blue-black
// vertex color. Measure each pane so the shader can place its glazing bars.
function measureSashes({ geometry, scale }: T.Mesh) {
  const { position, normal, color } = geometry.attributes
  const index = geometry.index!
  const sash = new Float32Array(position.count * 4)
  const p = new T.Vector3(), n = new T.Vector3()
  const seen = new Map<number, Set<number>>()
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const [a] = corners
    if (color.getZ(a) - color.getX(a) < .002 || color.getZ(a) > .019 || Math.abs(normal.getY(a)) > .1) continue
    const quad = corners.map(v => seen.get(v)).find(Boolean) ?? new Set<number>()
    for (const v of corners) {
      quad.add(v)
      seen.set(v, quad)
    }
  }
  for (const quad of new Set(seen.values())) {
    const points = [...quad].map(v => {
      p.fromBufferAttribute(position, v).multiply(scale)
      n.fromBufferAttribute(normal, v)
      return { v, x: p.x * n.z - p.z * n.x, y: p.y }
    })
    const left = Math.min(...points.map(q => q.x)), right = Math.max(...points.map(q => q.x))
    const bottom = Math.min(...points.map(q => q.y)), top = Math.max(...points.map(q => q.y))
    if (right - left < .3 || top - bottom < .3) continue
    for (const q of points) sash.set([q.x - left, q.y - bottom, right - left, top - bottom], q.v * 4)
  }
  geometry.setAttribute('sash', new T.BufferAttribute(sash, 4))
}

function glazeSheds(material: T.MeshStandardMaterial) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 sash;\nvarying vec4 lights;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nlights = sash;')
    shader.fragmentShader = 'varying vec4 lights;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float pane = step(.29,lights.z);
        vec2 size = max(lights.zw,.01);
        vec2 count = max(vec2(1.),floor(size/vec2(.36,.46)+.5));
        vec2 bar = abs(fract(lights.xy/size*count+.5)-.5)*size/count;
        vec2 soft = fwidth(lights.xy);
        vec2 wood = 1.-smoothstep(vec2(.013),vec2(.013)+soft+.002,bar);
        float muntin = pane*max(wood.x,wood.y);
        pane -= muntin;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.6,.57,.5),muntin);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor,.07,pane),.7,muntin);
      `)
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        metalnessFactor *= 1. - pane - muntin;
      `)
      .replace('#include <normal_fragment_maps>', `
        vec3 sheet = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(normal,sheet,pane));
      `)
      .replace('#include <opaque_fragment>', `
        vec3 facing = normalize(vViewPosition);
        vec3 bounce = transformDirectionByInverseViewMatrix(reflect(-facing,normal),viewMatrix);
        float fresnel = pow(1.-clamp(dot(normal,facing),0.,1.),3.);
        float heading = atan(bounce.z,bounce.x);
        float ridge = .07 + .035*sin(heading*11.) + .02*sin(heading*29.+1.) + .009*sin(heading*83.);
        vec3 outdoors = mix(vec3(.045,.052,.038),vec3(.36,.47,.58),smoothstep(ridge-.012,ridge+.012,bounce.y));
        outgoingLight += pane * outdoors * (.15+.62*fresnel);
        #include <opaque_fragment>
      `)
  }
}

export function buildStore(group: T.Group, assets: Assets, windows: WindowReflection) {
  const hut = assets.models.warminghut.scene.clone()
  hut.position.set(crissyField.x, base, crissyField.z)
  const zinc = hut.getObjectByName('shell_zinc') as T.Mesh
  measureSashes(zinc)
  glazeSheds(zinc.material as T.MeshStandardMaterial)
  windows.addLandmark([shop(-5, 12.6), shop(5, 12.6), shop(5, -12.6), shop(-5, -12.6)])
  group.add(glazeLandmark(hut, windows, new T.Vector2(5, 3)))
  const birds = Array.from({ length: 7 }, (_, i) => assets.object('gull', 1.08 + i * .047))
  const boats = [assets.object('trawler', 11.7), assets.object('yacht', 13.78)]
  group.add(...birds, ...boats)
  return (time: number) => {
    for (const [i, gull] of birds.entries()) {
      const theta = time * (.185 + i * .016) + i * 1.76
      const r = 24 + 6 * Math.sin(i * 2.34)
      gull.position.set(-1834 + i * 18 + r * Math.sin(theta), 7.9 + i * .9 + Math.sin(theta * 2.11),
        -5417 - i * 11 + r * Math.cos(theta))
      gull.rotation.set(.12, theta, .23 + .14 * Math.sin(theta * 2), 'YXZ')
    }
    for (const [i, boat] of boats.entries()) {
      const a = time * (.026 - i * .009) + i * 2.67
      boat.position.set(-1796 + Math.sin(a) * 212, -.91 - i * .12 + .12 * Math.sin(1.45 * time + i),
        -5646 + Math.cos(a) * 89 - 52 * i)
      boat.rotation.set(.013 * Math.cos(time), Math.atan2(212 * Math.cos(a), -89 * Math.sin(a)),
        .048 * Math.sin(1.71 * time + i), 'YXZ')
    }
  }
}

function storeWalls(collision: Collision) {
  const walls: Wall[] = []
  function block(x: number, z: number, width: number, depth: number, height: number) {
    walls.push({ ...shop(x, z), radius: width / 2, halfLength: depth / 2, yaw: store.yaw, height })
  }
  block(0, -12.16, 10.12, 1.08, 5.68)
  block(-.08, -9.46, 4.09, .92, 1.48)
  for (const side of [-1, 1]) {
    block(side * 4.94, 0, .26, 25.4, 5.68)
    block(side * 3.21, 12.59, 3.72, .27, 5.68)
    block(side * 1.25, 11.9, .32, 1.67, 2.6)
    for (const z of [10.63, 6.42, 2.15, -2.1, -6.32, -10.58]) block(side * 4.51, z, .78, 2.34, 1.96)
    for (const z of [8.86, 3.63, -1.49, -6.74]) block(side * 2.32, z, 2.06, 1.33, 1.24)
    for (const z of [-8.94, -3.96, 1.1, 6.09, 11.1]) block(side * 2.46, z, .25, .25, 3.8)
  }
  collision.interiors.push({ ...store, radius: 5.1, halfLength: 12.71, ceiling: 3.63, walls })
  collision.interiors.push({ ...shop(0, 11.96), yaw: store.yaw, radius: 1.4, halfLength: .84, ceiling: 2.46, walls: [] })
}

function apronWalls(city: City, collision: Collision) {
  const walls: Wall[] = []
  // Span the last terrain cell where the bank falls away beneath the slab.
  city.addSurface(-1903, -5417, -1780, -5355, {
    height(x, z, ground) {
      if (ground >= base || x < edge[0].x) return 0
      for (let i = 1; i < edge.length; i++) {
        const a = edge[i - 1], b = edge[i]
        if (x > b.x) continue
        const inland = z - mix(a.z, b.z, (x - a.x) / (b.x - a.x))
        return inland >= 0 && inland <= (i === edge.length - 1 ? 5 : 12) ? base - ground : 0
      }
      return 0
    },
  })
  for (const i of [0, 1, 3, 4]) {
    const start = edge[i], end = edge[i + 1]
    const yaw = bearing(start, end)
    const halfLength = distance(start, end) / 2
    walls.push({ ...offset(start, yaw, halfLength, .23), yaw, radius: .32, halfLength, height: .43 })
  }
  for (const [x, z] of [[-1828.9, -5357.72], [-1824.67, -5359.43], [-1819.79, -5361.63], [-1814.95, -5363.81]]) {
    walls.push({ x, z, yaw: store.yaw, radius: 1.02, halfLength: .9, height: .78 })
  }
  for (const [x, z] of [[-1811.6, -5363.41], [-1836.37, -5354.41], [-1822.9, -5385.87], [-1854.78, -5399.53]]) {
    walls.push({ x, z, yaw: 0, radius: .35, halfLength: .35, height: 1.21 })
  }
  for (let i = 0; i < 7; i++) {
    walls.push({ x: -1839.25 - .72 * i, z: -5353.75 - 2.44 * i, yaw: 0, radius: .11, halfLength: .11, height: 1 })
  }
  walls.push({ ...shop(3.71, 14.4), yaw: store.yaw + .33, radius: .36, halfLength: .32, height: 1.17 })
  walls.push({ ...shop(-6.43, 11.35), yaw: store.yaw, radius: .34, halfLength: 1.15, height: .86 })
  collision.interiors.push({ x: -1841, z: -5382, yaw: 0, radius: 64, halfLength: 36, ceiling: Infinity, walls })
}

export function wharfWalk(city: City, collision: Collision) {
  storeWalls(collision)
  apronWalls(city, collision)
  // The L-shaped deck spans open water. Preserve the bay floor under the
  // piles and raise the walking surface only inside the deck perimeter.
  const c = Math.cos(pier.yaw), s = Math.sin(pier.yaw)
  city.addSurface(-1824, -5495, -1713, -5384, {
    height(x, z, ground) {
      const u = (x - pier.x) * c + (z - pier.z) * s
      const along = (x - pier.x) * s - (z - pier.z) * c
      if (along < 2 || along > 121 || u < -3.4 || u > (along < 100 ? 3.4 : 56)) return 0
      return base + .022 * Math.min(1, (along - 2) * 3) - ground
    },
  })
  const walls: Wall[] = []
  function block(x: number, along: number, width: number, length: number, height: number) {
    walls.push({ ...offset(pier, pier.yaw, along, x), yaw: pier.yaw, radius: width / 2, halfLength: length / 2, height })
  }
  block(-3.15, 61.5, .31, 119, .49)
  block(3.15, 51, .31, 98, .49)
  block(29.44, 100.28, 52.55, .31, .49)
  block(26.34, 120.74, 59, .31, .49)
  block(55.74, 110.5, .31, 20.4, .49)
  for (const x of [-1.31, 1.31]) block(x, 3.15, .22, .22, 1)
  block(-2.78, 6.84, 1.12, .32, 1.96)
  block(2.78, 10, .8, .34, 1.65)
  for (const [x, along] of [[-2.31, 102.84], [54.19, 114.32], [17.47, 101.63]]) block(x, along, .71, .71, 1.21)
  for (const [x, along] of [[2, 48.12], [6.23, 119.88], [31.11, 119.84], [54.82, 107.41], [42.92, 101.08]]) {
    block(x, along, .95, .64, .6)
  }
  block(3.65, 115.11, 2.1, 2.1, .6)
  block(53, 109.69, .64, .64, .6)
  collision.interiors.push({ ...offset(pier, pier.yaw, 61, 26), yaw: pier.yaw, radius: 31, halfLength: 62, ceiling: Infinity, walls })
}
