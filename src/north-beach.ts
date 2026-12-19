import * as T from 'three'
import type { City, Street } from './city'
import { distance, offset, randomSource } from './math'
import { label, placeBatch, Scenery } from './scenery'

const lombard = { x: 2776, z: -4677 }
const northBeach = { x: 3485, z: -4510 }

function paving(city: City, street: Street) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const steps = Math.ceil((street.length - 7) / 0.68)
  const columns = 8
  for (let i = 0; i <= steps; i++) {
    const s = 3.5 + (street.length - 7) * i / steps
    const p = street.sample(s)
    const a = street.sample(s - 0.68), b = street.sample(s + 0.68)
    const yaw = Math.atan2(b.x - a.x, a.z - b.z)
    for (let j = 0; j <= columns; j++) {
      const lateral = (2 * j / columns - 1) * (street.halfWidth - 0.16)
      const q = offset(p, yaw, 0, lateral)
      positions.push(q.x, city.height(q.x, q.z) + 0.038, q.z)
      uvs.push(lateral, s)
      if (i && j) {
        const n = i * (columns + 1) + j
        indices.push(n - columns - 2, n - 1, n, n - columns - 2, n, n - columns - 1)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  const brick = new T.MeshStandardMaterial({ roughness: 0.87, side: T.DoubleSide })
  brick.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 bricks;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbricks = uv;')
    shader.fragmentShader = 'varying vec2 bricks;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 grid = bricks / vec2(.26,.13);
      grid.x += .5 * mod(floor(grid.y),2.);
      vec2 edge = abs(fract(grid)-.5);
      vec2 aa = fwidth(grid);
      vec2 joints = 1.-smoothstep(vec2(.451)-aa*.5,vec2(.498)+aa*.5,edge);
      float shade = fract(sin(dot(floor(grid),vec2(117.1,71.7)))*43758.54);
      vec3 clay = mix(vec3(.24,.112,.075),vec3(.38,.203,.126),shade);
      float blend = clamp(max(aa.x,aa.y),0.,1.);
      clay = mix(clay,vec3(.31,.155,.105),blend);
      diffuseColor.rgb = mix(vec3(.12,.091,.073),clay,mix(joints.x*joints.y,.86,blend));
    `)
  }
  const mesh = new T.Mesh(geometry, brick)
  mesh.receiveShadow = true
  return mesh
}

function flowerbeds(city: City, street: Street) {
  const beds = new Scenery()
  const rand = randomSource(1268)
  const cluster = new T.IcosahedronGeometry(1)
  const flowers = [0xd28eb0, 0x8776bf, 0xb75383, 0xe7dad8]
  for (const [x, z] of [[2744, -4675], [2756, -4674], [2772, -4679], [2787, -4680], [2801, -4684], [2816, -4682]]) {
    for (let i = 0; i < 34; i++) {
      const angle = rand() * 2 * Math.PI, radius = Math.sqrt(rand())
      const p = { x: x + Math.cos(angle) * radius * 3.1, z: z + Math.sin(angle) * radius * 2 }
      if (street.closest(p).distance < street.halfWidth + 1.25) continue
      const y = city.ground(p)
      const size = 0.25 + 0.23 * rand()
      beds.solid(cluster, [p.x, y + 0.13, p.z], [size * 1.5, size * 0.71, size * 1.31], i % 2 ? 0x375c3f : 0x537649)
      for (const dx of [-0.22, 0.18, 0.05]) {
        beds.solid(cluster, [p.x + dx, y + 0.18 + size * 0.51, p.z + dx * 0.68],
          [size * 0.28, size * 0.22, size * 0.31], flowers[i % flowers.length])
      }
    }
  }
  return beds.build(undefined, false)
}

function districtBanners(city: City) {
  const group = new T.Group()
  const mounts = new Scenery()
  const transforms: T.Matrix4[] = []
  const node = new T.Object3D()
  const pennant = label(0.77, 1.27, 256, (c, w, h) => {
    c.fillStyle = '#294f42'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#e4d2a3'
    c.lineWidth = 4
    c.strokeRect(12, 12, w - 24, h - 24)
    c.fillStyle = '#f7e5b9'
    c.textAlign = 'center'
    c.font = '700 53px "Barlow Condensed", sans-serif'
    c.fillText('NORTH', w / 2, 178)
    c.fillText('BEACH', w / 2, 231)
    c.font = '600 19px Inter, sans-serif'
    c.fillText('SAN FRANCISCO', w / 2, 310)
    for (const [i, color] of ['#459065', '#f8e3bf', '#bc5b53'].entries()) {
      c.fillStyle = color
      c.fillRect(71 + i * 38, 82, 38, 10)
    }
  })
  for (const { corners } of city.nearby(northBeach, 148)) for (const p of corners) {
    if (p.control.phase < 0 || distance(p, northBeach) > 148) continue
    const spot = offset(p, p.yaw, 0, 0.51)
    const y = city.ground(p) + 4.73
    for (const sign of [-1, 1]) {
      const face = offset(spot, p.yaw, sign * 0.011)
      node.position.set(face.x, y, face.z)
      node.rotation.y = -p.yaw + (sign > 0 ? Math.PI : 0)
      node.updateMatrix()
      transforms.push(node.matrix.clone())
    }
    const tip = offset(p, p.yaw, 0, 0.94)
    for (const dy of [-0.64, 0.64]) mounts.beam([p.x, y + dy, p.z], [tip.x, y + dy, tip.z], 0.035, 0x55534a)
  }
  if (transforms.length) placeBatch(group, new T.Group().add(pennant), transforms, false)
  group.add(mounts.build(undefined, false))
  return group
}

export class NorthBeach {
  readonly hill: T.Group
  readonly neighborhood: T.Group

  constructor(city: City) {
    this.hill = new T.Group()
    const street = city.streets.get('8448000')
    if (street) this.hill.add(paving(city, street), flowerbeds(city, street))
    this.neighborhood = districtBanners(city)
  }

  update(p: { x: number, z: number }) {
    this.hill.visible = distance(p, lombard) < 245
    this.neighborhood.visible = distance(p, northBeach) < 296
  }
}
