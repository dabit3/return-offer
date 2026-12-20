import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Assets } from './assets'
import type { City, Street } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { distance, offset, randomSource, type Point } from './math'
import { freezeScenery, label, paintedSurface, placeBatch, Scenery } from './scenery'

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

export const literaryCorner: Site = { name: 'North Beach Neon Bookstore & Espresso Row', x: 3825, z: -4219.25, range: 162, models: [] }
const bookstoreYaw = .153
const atCorner = (x: number, z: number) => ({
  x: literaryCorner.x + x * Math.cos(bookstoreYaw) + z * Math.sin(bookstoreYaw),
  z: literaryCorner.z - x * Math.sin(bookstoreYaw) + z * Math.cos(bookstoreYaw),
})
const poetTitle = 'AI Beat-Poet Substack Founder'
const espressoTable = { x: 3.7, z: 1.8, radius: .42 }

export function beatPoetFounder() {
  return new LandmarkFounder(atCorner(-2.05, 2.55), atCorner(-.04, 3.55), {
    id: 'north-beach-literary-corner', name: poetTitle, area: 'North Beach',
    keywords: 'North Beach Neon Bookstore Espresso Row City Lights Columbus Broadway Beat poetry',
  }, poetTitle, 'North Beach · Bookstore & Espresso Row', [
    'I fine-tuned a 70B model on Kerouac and Sequoia memos — 40,000 paid subscribers for lowercase angst',
    'the entire beat generation fit in the context window. the espresso machine still refused to converge.',
    'our free verse is free tier. enjambment is a paid feature.',
  ])
}

function espressoChairs() {
  return [
    { x: espressoTable.x - .78, z: espressoTable.z - .11, yaw: -1.44 },
    { x: espressoTable.x + .78, z: espressoTable.z - .11, yaw: 1.44 },
  ]
}

export function literaryCornerObstacles(collision: Collision) {
  collision.objects.add({ ...atCorner(0, .05), yaw: -bookstoreYaw, radius: 5.4, halfLength: .29, height: 5.6 })
  collision.objects.add({ ...atCorner(espressoTable.x, espressoTable.z), yaw: 0,
    radius: espressoTable.radius, halfLength: espressoTable.radius, height: .85 })
  for (const chair of espressoChairs()) {
    collision.objects.add({ ...atCorner(chair.x, chair.z), yaw: -bookstoreYaw - chair.yaw, radius: .23, halfLength: .22, height: .88 })
  }
}

function storefront() {
  const front = new Scenery(), lit = new Scenery()
  const teal = 0x1d4946, crimson = 0x65342b, charcoal = 0x272c2e, bronze = 0xba8a4c
  front.box([0, 2.72, -.18], [10.8, 5.65, .8], 0x966b52)
  front.box([-1.65, 1.66, .21], [7.46, 3.6, .22], teal)
  front.box([3.9, 1.64, .21], [2.98, 3.56, .2], crimson)
  front.box([0, 3.81, .36], [10.8, 1.13, .34], charcoal)
  for (const y of [3.3, 4.36, 5.19, 5.52]) front.box([0, y, .46], [10.98, .14, .32], y === 4.36 ? bronze : 0xb69270)
  for (const x of [-5.32, -2.39, .12, 2.09, 5.32]) {
    front.box([x, 1.59, .36], [.18, 3.52, .31], x > 2 ? crimson : teal)
    front.box([x, .12, .41], [.25, .43, .38], charcoal)
  }
  for (let i = 0; i < 10; i++) {
    const x = i * 1.04 - 4.68
    front.box([x, 4.79, .25], [.83, .49, .06], 0x3b302a)
    front.box([x, 4.79, .29], [.69, .38, .04], 0x8d6c54)
  }
  const books = [0xd3a05d, 0x778571, 0xa85245, 0xac8375, 0x52697b, 0xe0c3a0]
  const random = randomSource(1953)
  for (const [x, w, bookstore] of [[-3.85, 2.68, 1], [-1.13, 2.31, 1], [1.11, 1.71, 0], [3.74, 2.6, 0]]) {
    const door = x === 1.11
    front.box([x, 1.81, .33], [w, door ? 2.78 : 2.33, .12], charcoal)
    lit.box([x, 1.82, .4], [w - .15, door ? 2.59 : 2.17, .033], bookstore ? 0xa46134 : 0xaa6a38)
    for (const y of [1.31, 2.04, 2.64, 2.99]) {
      front.box([x, y, .435], [w, y === 2.64 ? .043 : .075, .11], charcoal)
      if (!bookstore || y === 2.99) continue
      for (let dx = -w / 2 + .15; dx < w / 2 - .16;) {
        const breadth = .037 + random() * .085, height = .12 + random() * .34
        front.box([x + dx, y + height / 2 + .04, .462], [breadth, height, .065],
          books[Math.floor(random() * books.length)], 0, 0, random() * .18 - .09)
        dx += breadth + .02 + random() * .065
      }
    }
    front.box([x, 2.96, .46], [w + .06, .09, .18], bronze)
    if (!door) front.box([x, .66, .46], [w + .14, .14, .32], bookstore ? teal : crimson)
  }
  front.box([1.72, 1.38, .58], [.07, .24, .1], bronze)
  front.box([3.86, 3.11, .75], [2.83, .12, 1.03], crimson, 0, .14)
  for (let i = 0; i < 11; i++) front.box([2.57 + i * .257, 3.045, 1.27], [.255, .23, .06], i % 2 ? crimson : 0xd7bd9d)
  for (const x of [-5.05, -2.5, .25, 2.25, 5.07]) {
    front.box([x, 2.67, .56], [.22, .16, .27], charcoal)
    lit.sphere([x, 2.56, .62], [.072, .10, .072], 0xffbf6a)
  }
  front.box([-4.6, 5.06, 1.11], [.19, 3.95, 1.57], charcoal)
  for (const y of [3.48, 6.66]) front.box([-4.6, y, .76], [.17, .13, .8], charcoal)
  return { front, lit }
}

function neonSigns() {
  const width = 1024, height = 1024
  const bands = [
    { x: 4, y: 4, w: 1008, h: 150, border: '#36c9c8', lines: ['NORTH BEACH BOOKS'], color: '#67eee4', size: .072 },
    { x: 4, y: 162, w: 470, h: 151, border: '#eb457f', lines: ['ESPRESSO'], color: '#ff6699', size: .13 },
    { x: 4, y: 321, w: 248, h: 646, border: '#ff5487', lines: [...'BOOKS'], color: '#ff699b', size: .39 },
  ]
  const material = paintedSurface(width, height, ctx => {
    ctx.fillStyle = '#17141e'
    ctx.fillRect(0, 0, width, height)
    for (const { x, y, w, h, border, lines, color, size } of bands) {
      const scale = w / 512
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.strokeStyle = border
      ctx.lineWidth = 3 * scale
      ctx.shadowColor = border
      ctx.shadowBlur = 18 * scale
      const inset = Math.max(7, 12 * scale)
      ctx.strokeRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset)
      for (const [i, line] of lines.entries()) {
        const baseline = y + h * (lines.length === 1 ? .53 : (i + .54) / 5.1)
        ctx.font = `700 ${w * size}px sans-serif`
        ctx.shadowColor = color
        ctx.shadowBlur = 23 * scale
        ctx.strokeStyle = color
        ctx.lineWidth = 5 * scale
        ctx.strokeText(line, x + w / 2, baseline)
        ctx.shadowBlur = 6 * scale
        ctx.fillStyle = '#fff2de'
        ctx.fillText(line, x + w / 2, baseline)
      }
    }
  })
  material.emissive.setHex(0xffffff)
  material.emissiveMap = material.map
  material.emissiveIntensity = .78
  const panel = (band: number, w: number, h: number, x: number, y: number, z: number, yaw = 0) => {
    const plane = new T.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z)
    const uv = plane.attributes.uv
    const rect = bands[band]
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (rect.x + uv.getX(i) * rect.w) / width, 1 - (rect.y + (1 - uv.getY(i)) * rect.h) / height)
    }
    return plane
  }
  return new T.Mesh(mergeGeometries([
    panel(0, 7.06, 1.05, -1.63, 3.82, .553),
    panel(1, 2.87, .92, 3.73, 3.82, .553),
    panel(2, 1.46, 3.8, -4.704, 5.06, 1.11, -Math.PI / 2),
    panel(2, 1.46, 3.8, -4.496, 5.06, 1.11, Math.PI / 2),
  ]), material)
}

function patio(furniture: Scenery, city: City, ground: number) {
  const { x, z, radius } = espressoTable
  const y = city.ground(atCorner(x, z)) - ground
  furniture.cylinder([x, y + .74, z], radius, .072, 0x32534a)
  furniture.cylinder([x, y + .36, z], .06, .72, 0x251f20)
  furniture.cylinder([x, y + .047, z], .23, .09, 0x251f20)
  for (const [dx, dz] of [[-.12, -.084], [.16, .13]]) {
    furniture.cylinder([x + dx, y + .785, z + dz], .07, .016, 0xffe3b2)
    furniture.cylinder([x + dx, y + .82, z + dz], .045, .066, 0xffeee0)
    furniture.cylinder([x + dx, y + .855, z + dz], .038, .009, 0x563729)
  }
  furniture.box([x - .06, y + .784, z + .17], [.15, .015, .12], 0x94705a, .29)
  for (const chair of espressoChairs()) {
    const foot = city.ground(atCorner(chair.x, chair.z)) - ground
    const frame = (x: number, y: number, z: number): [number, number, number] => [
      chair.x + x * Math.cos(chair.yaw) + z * Math.sin(chair.yaw), foot + y,
      chair.z - x * Math.sin(chair.yaw) + z * Math.cos(chair.yaw),
    ]
    for (const x of [-.162, .162]) for (const z of [-.165, .165]) {
      furniture.beam(frame(x, .025, z), frame(x, z < 0 ? .86 : .43, z), .041, 0x294942)
    }
    furniture.box(frame(0, .425, 0), [.39, .07, .39], 0xb8844d, chair.yaw)
    furniture.box(frame(0, .77, -.17), [.37, .125, .047], 0xb8844d, chair.yaw)
  }
}

export function buildLiteraryCorner(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const ground = city.ground(literaryCorner)
  const stage = new T.Group()
  stage.position.set(literaryCorner.x, ground, literaryCorner.z)
  stage.rotation.y = bookstoreYaw
  root.add(stage)
  const { front, lit } = storefront()
  patio(front, city, ground)
  const solids = front.buildMerged()
  solids.receiveShadow = true
  const windows = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0xffa650, emissiveIntensity: .22 })
  const signs = neonSigns()
  stage.add(solids, lit.buildMerged([], windows), signs)
  freezeScenery(stage)
  const animateFounder = founder.build(root, assets, city, 'juno', 0x784054, { lightweight: true })
  let previous = -1
  return (time: number, point: Point) => {
    if (dusk.value !== previous) {
      previous = dusk.value
      windows.emissiveIntensity = .22 + .86 * previous
      signs.material.emissiveIntensity = .78 + 1.30 * previous
    }
    animateFounder(time, point)
  }
}
