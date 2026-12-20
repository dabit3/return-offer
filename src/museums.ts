import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { mix, randomSource, type Point } from './math'
import { deYoung, deYoungYaw, museumPoint, sfmoma, sfmomaYaw } from './museum-sites'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'

type Mass = [x: number, z: number, width: number, depth: number, height: number]
const brick: Mass = [74, 1.75, 54, 39.5, 19]
const brickFront = 21.5
const annex: Mass = [79.75, -27, 65.5, 26, 33]
const whiteWing: Mass = [104.25, 1.75, 16.5, 39.5, 29]
const gallery: Mass = [-50, -35, 116, 64, 12]
const towerBase: Mass = [23, -23, 23, 20, 43]
const somaPool: Mass = [139, 61, 19, 9, .85]
const parkPool: Mass = [12, 82, 14, 11, .74]

const artPitch = 'Zero-Knowledge Attribution for Prompts You Typed in a Coffee Shop'
const copperPitch = 'Copper-Patina Compute Enclosures for Sovereign Art Collectors'

export const artProvenanceFounder = () => new LandmarkFounder(
  museumPoint(sfmoma, sfmomaYaw, 66, 22.65), museumPoint(sfmoma, sfmomaYaw, 67.3, 24.5), {
    id: 'sfmoma-oculus', name: sfmoma.name, area: 'SoMa · 3rd St & Howard/Mission',
    keywords: 'San Francisco Museum of Modern Art SFMOMA Yerba Buena fountain AI art provenance curator',
    pitch: -.21,
  }, 'AI Art-Provenance Curator Founder', artPitch, [
    `${artPitch}. It’s a certificate of authenticity for an original thought we can’t verify you had.`,
    'The house roast has a longer chain of custody than the image, but the barista isn’t on the cap table.',
    'The museum gets the attribution, the model gets the royalties, and you get a receipt for the oat milk.',
  ],
)

export const copperArchitectureFounder = () => new LandmarkFounder(
  museumPoint(deYoung, deYoungYaw, 22, 4), museumPoint(deYoung, deYoungYaw, 21, 6.4), {
    id: 'de-young-copper-tower', name: deYoung.name, area: 'Golden Gate Park',
    keywords: 'de Young Museum Hamon observation tower copper Music Concourse spatial architecture brutalist',
    pitch: -.28,
  }, 'Spatial-Architecture Brutalist Founder', copperPitch, [
    `${copperPitch}. Each rack ages at the same rate as its owner’s conviction.`,
    'Air cooling is out. Our ventilation strategy is a site-specific critique of airflow.',
    'The verdigris is proof of work. You have to leave your Series A outside for eleven winters.',
  ],
)

export function museumObstacles(collision: Collision) {
  const add = (site: Site, yaw: number, [x, z, width, depth, height]: Mass) => collision.objects.add({
    ...museumPoint(site, yaw, x, z), yaw: -yaw, radius: width / 2, halfLength: depth / 2, height,
  })
  for (const part of [brick, annex, whiteWing, somaPool]) add(sfmoma, sfmomaYaw, part)
  for (const part of [gallery, towerBase, parkPool]) add(deYoung, deYoungYaw, part)
}

function building(batch: Scenery, [x, z, w, d, h]: Mass, color: number) {
  batch.box([x, (h - 2) / 2, z], [w, h + 2, d], color)
}

class Panels {
  private positions: number[] = []
  private colors: number[] = []

  quad(a: XYZ, b: XYZ, c: XYZ, d: XYZ, color: T.ColorRepresentation, edge = color, top = color) {
    const palette = [color, edge, top].map(value => new T.Color(value).toArray())
    for (const [p, shade] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 2]] as const) {
      this.positions.push(...p)
      this.colors.push(...palette[shade])
    }
  }

  geometry() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(Array.from({ length: this.positions.length / 3 }, (_, index) => index))
    geometry.computeVertexNormals()
    return geometry
  }
}

function entrySign(stage: T.Group, [x, y, z]: XYZ, width: number, words: string, ink: string, face: string) {
  const sign = label(width, width * .16, 640, (ctx, w, h) => {
    ctx.fillStyle = face
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.font = 'bold 86px Arial'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText(words, w / 2, h * .52, w - 24)
  })
  sign.position.set(x, y, z)
  stage.add(sign)
}

function fountain(frame: Scenery, water: Scenery, x: number, y: number, z: number, w: number, d: number) {
  const stone = 0xb3a48e
  frame.box([x, y + .12, z], [w, .56, d], 0x746c5f)
  water.box([x, y + .43, z], [w - .6, .08, d - .6], 0x30615e)
  for (const edge of [-1, 1]) {
    frame.box([x + edge * (w / 2 - .24), y + .52, z], [.48, .27, d], stone)
    frame.box([x, y + .52, z + edge * (d / 2 - .24)], [w - .96, .27, .48], stone)
  }
  for (let j = -2; j <= 2; j++) {
    const px = x + j * w * .155
    const jet = 1.52 - Math.abs(j) * .25
    water.tube([px, y + .43, z], [px, y + jet, z], .047, 0xb3e2dc)
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const arc = (t: number): XYZ => [px + side * t * .68, y + .43 + 4 * jet * .55 * t * (1 - t), z + t * 1.16]
      water.tube(arc(i / 8), arc((i + 1) / 8), .026, 0x90c9c4)
    }
  }
}

function paving(panels: Panels, floor: (x: number, z: number) => number, x: number, z: number,
  columns: number, rows: number, step: number, rng: () => number) {
  const stones = [0x928776, 0x9c907c, 0xa49883, 0xada18a]
  const y = (px: number, pz: number) => floor(px, pz) + .028
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const a = x + i * step, b = z + j * step, c = a + step - .035, d = b + step - .035
    panels.quad([a, y(a, d), d], [c, y(c, d), d], [c, y(c, b), b], [a, y(a, b), b],
      stones[Math.floor(rng() * stones.length)])
  }
}

function oculus(panels: Panels) {
  const sides = 64
  const ring = (i: number, radius: number, y: number, tilt: number): XYZ => {
    const a = i * 2 * Math.PI / sides
    const z = radius * Math.cos(a)
    return [68 + radius * Math.sin(a), y + z * tilt, 8 + z]
  }
  const levels = [[19, 0], [24, 0], [25.5, .07], [27, .14], [28.5, .21], [30, .28], [31.5, .35]]
  for (let band = 0; band < levels.length - 1; band++) {
    const [bottom, lower] = levels[band], [top, upper] = levels[band + 1]
    for (let i = 0; i < sides; i++) {
      panels.quad(ring(i, 10.2, bottom, lower), ring(i + 1, 10.2, bottom, lower),
        ring(i + 1, 10.2, top, upper), ring(i, 10.2, top, upper), band % 2 ? 0xe5e2d7 : 0x22242a)
    }
  }
  for (let i = 0; i < sides; i++) {
    panels.quad(ring(i, 10.2, 31.5, .35), ring(i + 1, 10.2, 31.5, .35),
      ring(i + 1, 7.55, 31.02, .35), ring(i, 7.55, 31.02, .35), 0xf5f0de)
    panels.quad(ring(i, 7.55, 31.02, .35), ring(i + 1, 7.55, 31.02, .35),
      ring(i + 1, .02, 30.94, .35), ring(i, .02, 30.94, .35), i % 7 < 3 ? 0x628a8e : 0x3c585c)
  }
}

function brickFacade(frame: Scenery, glow: Scenery, floor: (x: number, z: number) => number) {
  const rng = randomSource(1995)
  const colors = [0xa24e39, 0xac5640, 0x984c3a, 0xb46448, 0x8e4638]
  for (let row = 0; row < 28; row++) {
    const y = .45 + row * .67
    for (let x = 47.18 - (row % 2) * .85; x < 100.95; x += 1.72) {
      const a = Math.max(47, x), b = Math.min(101, x + 1.685)
      if (b <= a) continue
      frame.box([(a + b) / 2, y, brickFront + .008], [b - a, .622, .084], colors[Math.floor(rng() * colors.length)])
    }
  }
  frame.box([73, 20.3, .5], [49, 2.6, 38], 0xa0523d)
  frame.box([72, 22.7, -.5], [43, 2.2, 35], 0xb76950)
  frame.box([73.5, 3.4, brickFront + .13], [18, 6.8, .2], 0x302c2a)
  for (let i = -4; i <= 4; i++) {
    frame.box([73.5 + i * 1.86, 3.18, brickFront + .26], [1.74, 5.64, .12], 0x394d52)
    glow.box([73.5 + i * 1.86, 1.2, brickFront + .33], [1.59, 1.4, .028], 0x93714b)
  }
  frame.box([73.5, 6.8, brickFront + .38], [21, .44, .72], 0x4e382e)
  glow.box([73.5, 6.63, brickFront + .75], [20.2, .09, .06], 0xffba6e)
  for (const x of [51, 57, 87, 94, 100]) {
    const y = floor(x, brickFront + .5)
    glow.box([x, y + .06, brickFront + .5], [1.14, .1, .46], 0xffb56b)
  }
}

function ripples(panels: Panels) {
  const tones = [0xb4b4aa, 0xd3d2c8, 0xe6e3d9, 0xf3f0e7, 0xf4f1e8, 0xe5e1d7]
  for (const [part, start, bottom] of [[whiteWing, 101, 1], [annex, 78, 22]] as const) {
    const [x, center, w, depth, top] = part
    const end = x + w / 2, z = center + depth / 2
    const rowCount = Math.round((top - bottom) / .51)
    for (let j = 0; j < rowCount; j++) {
      const p = (i: number, ridge: number): XYZ => {
        const x = mix(start, end, i / 44)
        const y = mix(bottom, top, (j + ridge) / rowCount)
        const wave = Math.sin(x * .14 + y * .21)
        return [x, y + .42 * wave, z + .18 + .45 * (1 + wave) + (ridge === .56 ? .33 : 0)]
      }
      for (let i = 0; i < 44; i++) {
        const color = tones[(Math.floor(i / 8) + Math.floor(j / 9)) % tones.length]
        panels.quad(p(i, 0), p(i + 1, 0), p(i + 1, .56), p(i, .56), color)
        panels.quad(p(i, .56), p(i + 1, .56), p(i + 1, 1), p(i, 1), 0xd2cec3)
      }
    }
  }
}

function copperTower(panels: Panels, glow: Panels) {
  // Lower and upper rings rotate in opposite directions around an offset shaft.
  const rings = [
    [23, -23, 0, 23, 20, 0],
    [23, -23, 12, 23, 20, 0],
    [27, -22, 30, 28, 24, -.115],
    [33, -20, 37, 35, 28, -.21],
    [34, -20, 40.3, 35.3, 28, -.23],
    [35, -20, 44, 36, 28.6, -.255],
  ]
  const colors = [0x726856, 0x86735a, 0x765e49, 0x656d59, 0x697c69, 0x526d60, 0x826752, 0x957a60]
  const rng = randomSource(2005)
  const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
  const vertex = ([x, z, y, w, d, yaw]: number[], corner: number): XYZ => {
    const [sx, sz] = corners[corner % 4]
    return [x + Math.cos(yaw) * w * sx / 2 + Math.sin(yaw) * d * sz / 2,
      y, z + Math.cos(yaw) * d * sz / 2 - Math.sin(yaw) * w * sx / 2]
  }
  const interpolate = (a: XYZ, b: XYZ, t: number): XYZ => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
  for (let level = 0; level < rings.length - 1; level++) for (let face = 0; face < 4; face++) {
    const a = vertex(rings[level], face), b = vertex(rings[level], face + 1)
    const c = vertex(rings[level + 1], face + 1), d = vertex(rings[level + 1], face)
    const point = (u: number, v: number) => interpolate(interpolate(a, b, u), interpolate(d, c, u), v)
    const glazed = level === 3
    const columns = glazed ? 15 : 13, rows = glazed ? 1 : Math.ceil((d[1] - a[1]) / 1.5)
    for (let x = 0; x < columns; x++) for (let y = 0; y < rows; y++) {
      const base = (i: number, j: number) => point((x + i) / columns, (y + j) / rows)
      panels.quad(base(0, 0), base(1, 0), base(1, 1), base(0, 1), 0x3a3933)
      const p = (i: number, j: number) => {
        const v = base(i, j)
        v[0] += face % 2 ? (face === 1 ? .047 : -.047) : 0
        v[2] += face % 2 ? 0 : (face === 0 ? .047 : -.047)
        return v
      }
      const color = glazed ? (x % 4 === 1 ? 0x6d5440 : 0x4b6260) : colors[Math.floor(rng() * colors.length)]
      const surface = glazed && (x + face) % 3 !== 1 ? glow : panels
      surface.quad(p(.018, .02), p(.982, .02), p(.982, .98), p(.018, .98), color)
    }
  }
  const roof = rings[rings.length - 1]
  panels.quad(vertex(roof, 0), vertex(roof, 1), vertex(roof, 2), vertex(roof, 3), 0x657467)
}

function stageAt(root: T.Group, city: City, site: Site, yaw: number) {
  const stage = new T.Group()
  const base = city.ground(site)
  stage.position.set(site.x, base, site.z)
  stage.rotation.y = yaw
  root.add(stage)
  const floor = (x: number, z: number) => city.ground(museumPoint(site, yaw, x, z)) - base
  return { stage, floor }
}

function wallWash(wash: Panels, x: number, y: number, z: number, width: number) {
  const spread = [0x000000, 0x33140a, 0x9c4218, 0xff893a, 0x9c4218, 0x33140a, 0x000000]
  for (let i = 0; i < spread.length - 1; i++) {
    const left = x + (i - 3) * width / 6, right = left + width / 6
    wash.quad([left, y, z], [right, y, z], [right, y + 5.8, z], [left, y + 5.8, z],
      spread[i], spread[i + 1], 0x000000)
  }
}

function finish(stage: T.Group, frame: Scenery, panels: Panels, water: Scenery, glow: Scenery, dusk: { value: number },
  wash: Panels, litPanels?: Panels) {
  const stone = frame.buildMerged([panels.geometry()])
  stone.castShadow = stone.receiveShadow = true
  const waterMaterial = new T.MeshPhongMaterial({ vertexColors: true, shininess: 88, specular: 0xa7d6cd })
  const lightMaterial = new T.MeshStandardMaterial({ vertexColors: true, emissive: 0xff9c56, roughness: .7 })
  const uplight = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
  stage.add(stone, water.buildMerged([], waterMaterial), glow.buildMerged(litPanels ? [litPanels.geometry()] : [], lightMaterial),
    new T.Mesh(wash.geometry(), uplight))
  freezeScenery(stage)
  return () => {
    lightMaterial.emissiveIntensity = .17 + dusk.value * .6
    uplight.opacity = .12 + dusk.value * .55
  }
}

export function buildSfmoma(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const { stage, floor } = stageAt(root, city, sfmoma, sfmomaYaw)
  const frame = new Scenery(), water = new Scenery(), glow = new Scenery(), panels = new Panels(), wash = new Panels()
  building(frame, brick, 0x824536)
  building(frame, annex, 0xcccac0)
  building(frame, whiteWing, 0xdad7cd)
  brickFacade(frame, glow, floor)
  for (const x of [51, 57, 87, 94, 100]) wallWash(wash, x, floor(x, brickFront + .5) - .13, brickFront + .069, 6)
  oculus(panels)
  ripples(panels)
  const [x, z, width, depth] = somaPool
  paving(panels, floor, x - 10, z - 12, 9, 12, 2.2, randomSource(93))
  const y = floor(x, z)
  fountain(frame, water, x, y, z, width, depth)
  for (const side of [-1, 1]) {
    const bank = x + side * (width / 2 - 3.3)
    frame.box([bank, y + .58, z - 3.8], [6.2, 1.4, .6], 0xb6a28a)
    for (let i = 0; i < 10; i++) {
      const px = bank + (i - 4.5) * .59
      water.tube([px, y + 1.14, z - 3.45], [px, y + .42, z - 2.66], .034, 0xa8d7d3)
    }
  }
  entrySign(stage, [73.5, 8.05, brickFront + .09], 12, 'SFMOMA', '#f8f0dd', '#282626')
  entrySign(stage, [x, y + .75, z + depth / 2 + .09], 10.4, 'YERBA BUENA GARDENS', '#332b23', '#ccbaa1')
  const light = finish(stage, frame, panels, water, glow, dusk, wash)
  const animate = founder.build(root, assets, city, 'juno', 0x8b3e59, { lightweight: true })
  return (time: number, point: Point) => { light(); animate(time, point) }
}

export function buildDeYoung(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder, dusk: { value: number }) {
  const { stage, floor } = stageAt(root, city, deYoung, deYoungYaw)
  const frame = new Scenery(), water = new Scenery(), glow = new Scenery(), panels = new Panels(), windows = new Panels()
  const wash = new Panels()
  building(frame, gallery, 0x625949)
  building(frame, [23, -23, 23, 20, .1], 0x766e59)
  copperTower(panels, windows)
  const rng = randomSource(2005)
  const copper = [0x806b52, 0x947c5d, 0x8b765d, 0x675f50, 0x827761, 0x6a7b69]
  for (let j = 0; j < 8; j++) for (let x = -108; x < 7; x += 1.8) {
    frame.box([x + .89, 5 + j * .88, -2.92], [1.77, .85, .19], copper[Math.floor(rng() * copper.length)])
  }
  frame.box([-50, 12.17, -35], [118, .35, 65], 0x777763)
  frame.box([-22, 2.2, -2.85], [22, 4.3, .24], 0x293a36)
  for (let x = -32; x <= -12; x += 2.5) {
    frame.box([x, 2.05, -2.69], [.09, 4.2, .13], 0x827967)
    glow.box([x + .43, 1.2, -2.71], [.61, 1.05, .028], 0x8d6846)
  }
  for (const x of [-98, -84, -70, -56, -42, -8, 3, 19, 27, 32]) {
    const z = x < 8 ? -2.34 : -12.52
    const y = floor(x, z)
    glow.box([x, y + .055, z], [.9, .09, .36], 0xffbc77)
    wallWash(wash, x, y - .13, x < 8 ? -2.8 : -12.932, 6)
  }
  paving(panels, floor, -30, 43, 23, 29, 2.5, rng)
  paving(panels, floor, -7, -2.1, 17, 11, 2.6, rng)
  const [x, z, width, depth] = parkPool
  const y = floor(x, z)
  fountain(frame, water, x, y, z, width, depth)
  frame.cylinder([x, y + .89, z], .85, 1.25, 0x6e6f60)
  water.cylinder([x, y + 1.49, z], 1.82, .24, 0x8baba0)
  water.tube([x, y + 1.57, z], [x, y + 2.9, z], .064, 0xa9ccc4)
  entrySign(stage, [-22, 6.2, -2.79], 12, 'de Young', '#fff3d7', '#39332b')
  entrySign(stage, [x, y + .75, z + depth / 2 + .08], 8, 'MUSIC CONCOURSE', '#38312a', '#c0ae91')
  const light = finish(stage, frame, panels, water, glow, dusk, wash, windows)
  const animate = founder.build(root, assets, city, 'gabe', 0x4e6e64, { lightweight: true })
  return (time: number, point: Point) => { light(); animate(time, point) }
}
