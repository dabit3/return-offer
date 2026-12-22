import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { offset, randomSource, type Point } from './math'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'

const origin = { x: -901.5, z: -1401 }
const yaw = .063
const base = 74.33
const at = (x: number, z: number) => offset(origin, -yaw, -z, x)
const title = 'Vertical-Farming AI Founder'
const ivory = 0xf6f0de
const trim = 0xfff8e8

export const isConservatory = (site: Site) => site.name === 'Conservatory of Flowers'

export function verticalFarmingFounder() {
  return new LandmarkFounder(at(3.1, 20), at(3.1, 22.4), {
    id: 'conservatory-vertical-farming', name: title, area: 'Golden Gate Park',
    keywords: 'Conservatory of Flowers Victorian glasshouse greenhouse microgreens arugula',
  }, title, 'Conservatory of Flowers · Seed Round', [
    'We raised $65M to grow arugula in a SoMa server rack. It’s $19 a leaf. It’s never seen the sun, and neither have our engineers.',
    'Our basil has an enterprise tier. The free plan gets one leaf and an ad for pesto.',
    'The Conservatory grows plants with sunlight. We put that on the roadmap after our Series B.',
  ])
}

class Glasshouse {
  readonly wood = new Scenery()
  private positions: number[] = []
  private colors: number[] = []
  private indices: number[] = []
  private random = randomSource(1879)

  pane(a: XYZ, b: XYZ, c: XYZ, d: XYZ, thickness = .10) {
    const i = this.positions.length / 3
    this.positions.push(...a, ...b, ...c, ...d)
    const color = new T.Color(0xeaa75f).lerp(new T.Color(0xffe3aa), this.random() ** 1.2)
    for (let j = 0; j < 4; j++) this.colors.push(color.r, color.g, color.b)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    for (const [from, to] of [[a, b], [b, c]] as const) this.wood.beam(from, to, thickness, ivory)
  }

  wall(ax: number, az: number, bx: number, bz: number, top: number, bays: number) {
    const edge = (i: number, y: number): XYZ => [ax + (bx - ax) * i / bays, y, az + (bz - az) * i / bays]
    for (let i = 0; i < bays; i++) {
      this.wood.beam(edge(i, -.15), edge(i + 1, -.15), .20, 0xddd6c6, 2.0)
      this.wood.beam(edge(i, .9), edge(i + 1, .9), .31, trim, .23)
      this.wood.beam(edge(i, top), edge(i + 1, top), .36, trim, .25)
      if (i % 2 === 0) {
        this.wood.beam(edge(i, .65), edge(i, top + .07), .23, trim, .23)
        this.wood.beam(edge(i, top - .42), edge(i, top - .14), .36, ivory, .34)
      }
      const levels = [1, 2.36, top - .9, top]
      for (let j = 0; j < levels.length - 1; j++) {
        this.pane(edge(i, levels[j]), edge(i, levels[j + 1]), edge(i + 1, levels[j + 1]), edge(i + 1, levels[j]), .115)
      }
    }
  }

  dome(x: number, z: number, rx: number, rz: number, bottom: number, rise: number, slices: number) {
    const rings = 7
    const point = (ring: number, slice: number): XYZ => {
      const arch = (ring / rings) * Math.PI * .475
      const a = (slice / slices) * Math.PI * 2
      return [x + rx * Math.cos(arch) * Math.cos(a), bottom + rise * Math.sin(arch), z + rz * Math.cos(arch) * Math.sin(a)]
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < slices; j++) {
        this.pane(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), i === 0 ? .17 : .11)
        if (j % 4 === 0) this.wood.beam(point(i, j), point(i + 1, j), .22, trim)
        if (i === 0) this.wood.beam(point(i, j), point(i, j + 1), .29, trim)
      }
    }
    this.wood.cylinder([x, bottom + rise, z], rx * .113, .26, ivory)
  }

  build() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const glass = new T.MeshStandardMaterial({
      vertexColors: true, emissive: 0xffd7a2, emissiveIntensity: .42,
      side: T.DoubleSide, roughness: .36, metalness: .08,
    })
    glass.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= diffuseColor.rgb;
      `)
    }
    const paintedWood = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0xc8cbd1, emissiveIntensity: .14 })
    paintedWood.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= diffuseColor.rgb;
      `)
    }
    const wood = this.wood.buildMerged([], paintedWood)
    wood.castShadow = wood.receiveShadow = true
    const panes = new T.Mesh(geometry, glass)
    panes.receiveShadow = true
    return { wood, panes, glass }
  }
}

function facade(house: Glasshouse) {
  // The plinth follows the existing surveyed Conservatory footprint in city data.
  const footprint = [[36, 6.5], [36, -8.2], [32.8, -11.5], [4.2, -15], [-4.3, -15.1],
    [-32.6, -11.6], [-36, -8.3], [-36, 6.7], [-32.7, 10], [-4.2, 15], [4.3, 15.1], [32.7, 9.8]]
  const { wood } = house
  for (let i = 0; i < footprint.length; i++) {
    const [x, z] = footprint[i]
    const [nx, nz] = footprint[(i + 1) % footprint.length]
    house.wall(x, z, nx, nz, 4.9, Math.ceil(Math.hypot(nx - x, nz - z) / 1.16))
  }
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      const eave = (i: number): XYZ => {
        const x = 6 + i * 1.35
        return [side * x, 4.9, face * (14.72 - (x - 4.2) * (face > 0 ? .173 : .125))]
      }
      const ridge = (i: number): XYZ => [side * (6 + i * 1.35), 7.3, -.4]
      for (let i = 0; i < 18; i++) {
        const a = eave(i), b = eave(i + 1), c = ridge(i + 1), d = ridge(i)
        const middle = (p: XYZ, q: XYZ): XYZ => [p[0], 6.25, (p[2] + q[2]) / 2]
        house.pane(a, b, middle(b, c), middle(a, d))
        house.pane(middle(a, d), middle(b, c), c, d)
        if (i % 2 === 0) {
          const x = a[0]
          wood.beam([x, 7.25, -.4], [x, 7.76, -.4], .13, trim)
          wood.sphere([x, 7.78, -.4], [.20, .20, .20], ivory)
        }
      }
    }
    wood.beam([side * 6, 7.32, -.4], [side * 31, 7.32, -.4], .20, ivory)
    house.dome(side * 29.8, -.4, 6.23, 9.64, 4.9, 5.3, 24)
    wood.cylinder([side * 29.8, 10.49, -.4], .18, .68, ivory)
    wood.sphere([side * 29.8, 10.88, -.4], [.29, .36, .29], trim)
  }

  const drum = (i: number, y: number): XYZ => {
    const a = i * Math.PI / 16
    return [8.2 * Math.cos(a), y, 11.8 * Math.sin(a)]
  }
  for (let i = 0; i < 32; i++) {
    house.pane(drum(i, 4.85), drum(i, 8.45), drum(i + 1, 8.45), drum(i + 1, 4.85), .21)
    for (const y of [5.1, 7.4, 8.45]) wood.beam(drum(i, y), drum(i + 1, y), .28, trim)
  }
  house.dome(0, 0, 8.2, 11.8, 8.45, 7.6, 32)
  const cupola = (i: number, y: number): XYZ => [1.13 * Math.cos(i * Math.PI / 6), y, 1.13 * Math.sin(i * Math.PI / 6)]
  for (let i = 0; i < 12; i++) {
    house.pane(cupola(i, 15.83), cupola(i, 17.45), cupola(i + 1, 17.45), cupola(i + 1, 15.83), .13)
    wood.beam(cupola(i, 17.45), cupola(i + 1, 17.45), .22, trim)
  }
  house.dome(0, 0, 1.24, 1.24, 17.45, 1.02, 12)
  wood.cylinder([0, 18.76, 0], .13, .72, ivory)
  wood.sphere([0, 19.18, 0], [.22, .46, .22], trim)

  const entry = (i: number, radius = 3.8): XYZ => [-radius * Math.cos(i * Math.PI / 12),
    4.13 + radius * .76 * Math.sin(i * Math.PI / 12), 15.31]
  for (let i = 0; i < 12; i++) {
    const a = entry(i), b = entry(i + 1)
    house.pane([a[0], 4.13, a[2]], a, b, [b[0], 4.13, b[2]], .12)
    wood.beam(a, b, .36, trim)
    if (i % 2 === 0) wood.beam(a, [a[0] * 1.10, a[1] + .42, a[2]], .12, ivory)
  }
  for (const x of [-3.25, -1.55, 1.55, 3.25]) {
    wood.box([x, 2.47, 15.04], [.33, 3.78, .37], ivory)
    wood.box([x, 4.14, 15.05], [.55, .35, .49], trim)
    wood.box([x, .84, 15.02], [.55, .27, .46], trim)
  }
  wood.box([0, 4.13, 15.08], [7.88, .26, .49], trim)
  wood.box([0, 2.33, 15.09], [3.0, 3.41, .12], 0x546459)
  for (let i = -2; i <= 2; i++) wood.box([i * .56, 2.66, 15.16], [.075, 2.2, .09], ivory)
  wood.box([0, 1.86, 15.19], [2.94, .12, .12], ivory)
}

function gardens(city: City) {
  const plants = new Scenery()
  const foliage = new T.IcosahedronGeometry(1, 1)
  const random = randomSource(415)
  const flowers = [0xaf2e6e, 0xe15a84, 0xffb5bf, 0xffe7bb, 0xc283dc, 0xef774c]
  const leaves = [0x335237, 0x59713a, 0x284e3f, 0x7c8c46, 0x455f30]
  const height = (x: number, z: number) => city.ground(at(x, z)) - base
  for (const sign of [-1, 1]) {
    for (const [cx, cz, rx, rz] of [[8.3, 23.2, 3.7, 2.1], [16, 21.7, 3.5, 2.1], [23.9, 20.65, 3.9, 2.1]]) {
      for (let i = 0; i < 33; i++) {
        const angle = i / 33 * 2 * Math.PI
        const x = sign * cx + rx * Math.cos(angle), z = cz + rz * Math.sin(angle)
        plants.solid(foliage, [x, height(x, z) + .17, z], [.66, .43, .62], leaves[i % 3], angle)
      }
      for (let i = 0; i < 102; i++) {
        const angle = random() * 2 * Math.PI, r = Math.sqrt(random()) * .91
        const x = sign * cx + r * rx * Math.cos(angle), z = cz + r * rz * Math.sin(angle)
        const y = height(x, z), h = .25 + random() * .54
        const petal = flowers[Math.floor((i / 14 + cx) % flowers.length)]
        plants.solid(foliage, [x, y + h * .32, z], [.35, .26 + .24 * h, .41], leaves[i % leaves.length], angle)
        plants.solid(foliage, [x, y + h, z], [.12 + .10 * random(), .08 + .07 * random(), .16], petal, angle)
      }
    }
  }
  return plants.build(undefined, false)
}

export function buildConservatory(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const stage = new T.Group()
  stage.position.set(origin.x, base, origin.z)
  stage.rotation.y = yaw
  root.add(stage)
  const house = new Glasshouse()
  facade(house)
  const { wood, panes, glass } = house.build()
  const nameplate = label(5.4, .45, 512, (ctx, w, h) => {
    ctx.fillStyle = '#456153'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff1cb'
    ctx.font = 'bold 27px Georgia'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CONSERVATORY OF FLOWERS', w / 2, h / 2)
  })
  nameplate.position.set(0, 4.13, 15.39)
  stage.add(wood, panes, nameplate, gardens(city))
  freezeScenery(stage)
  const animate = founder.build(root, assets, city, 'juno', 0x527f55, { lightweight: true })
  return (time: number, point: Point) => {
    glass.emissiveIntensity = .42 + 1.23 * dusk.value
    animate(time, point)
  }
}
