import * as T from 'three'
import { bearing, distance, mix } from './math'
import { Scenery, type XYZ } from './scenery'

const sf = { x: 5070, z: -3020 }
const island = { x: 7410, z: -5470 }
const length = distance(sf, island)
const steel = '#8a9296'
const darkSteel = '#626e76'
const concrete = '#8f8a80'
const cableOffset = 15.5
const deck = (x: number) => 59 + 14 * x / length

// The western crossing is two suspension bridges sharing one concrete anchorage.
const saddles = [
  [205, 70], [565, 157], [1235, 157], [1670, 84],
  [2110, 158], [2780, 158], [length - 115, 83],
]

function lights(centers: XYZ[], time: { value: number }, dusk: { value: number }) {
  const material = new T.ShaderMaterial({
    uniforms: { time, dusk },
    vertexShader: `
      uniform float time, dusk;
      varying vec2 disc;
      varying float glow;
      void main() {
        vec3 led = instanceMatrix[3].xyz;
        vec4 center = modelViewMatrix * vec4(led, 1.);
        disc = position.xy * 2.;
        float ripple = .5 + .5 * sin(led.x * .013 + led.y * .057 - time * 1.9
          + 1.8 * sin(led.x * .005 + time * .46));
        float glint = .5 + .5 * sin(led.x * .31 + led.y * .79 + time * 3.6);
        glow = (.14 + .84 * ripple * ripple + .22 * glint) * mix(1.3, 3.1, dusk);
        center.xy += disc * clamp(-center.z * .00095, .40, 3.7) * (.59 + .34 * ripple);
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      varying vec2 disc;
      varying float glow;
      void main() {
        float r = dot(disc, disc);
        if (r > 1.) discard;
        vec3 white = mix(vec3(1., .77, .53), vec3(1., .97, .89), 1. - r);
        gl_FragColor = vec4(white * glow * (1. - .51 * r), 1.);
      }
    `,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, centers.length)
  const matrix = new T.Matrix4()
  centers.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z)))
  mesh.computeBoundingSphere()
  mesh.boundingSphere!.radius += 4
  mesh.name = 'Bay Lights · GPU ripples'
  return mesh
}

export function bayBridge(time: { value: number }, dusk: { value: number }) {
  const bridge = new T.Group()
  bridge.name = 'San Francisco–Oakland Bay Bridge · Western Span'
  bridge.position.set(sf.x, 0, sf.z)
  bridge.rotation.y = Math.PI / 2 - bearing(sf, island)
  const structure = new Scenery()
  const leds: XYZ[] = []
  const deckStart = 70
  const deckEnd = length - 10
  for (const side of [-1, 1]) {
    const z = side * cableOffset
    structure.beam([deckStart, deck(deckStart), z], [deckEnd, deck(deckEnd), z], 2.1, steel, 2.4)
    structure.beam([deckStart, deck(deckStart) - 7, z], [deckEnd, deck(deckEnd) - 7, z], 1.9, darkSteel, 1.7)
    for (let x = deckStart; x + 18 < deckEnd; x += 18) {
      const next = x + 18
      const rise = (x - deckStart) % 36 === 0
      structure.beam([x, deck(x) - (rise ? 7 : 0), z], [next, deck(next) - (rise ? 0 : 7), z], 1.25, steel)
    }
  }
  structure.beam([deckStart, deck(deckStart) - 2, 0], [deckEnd, deck(deckEnd) - 2, 0], 30, darkSteel, 2.9)

  for (const [x, top] of saddles.slice(1, -1)) {
    if (x === 1670) {
      structure.box([x, 34, 0], [44, 86, 46], concrete)
      structure.box([x, 77, 0], [49, 6, 50], concrete)
      continue
    }
    for (const z of [-cableOffset, cableOffset]) {
      structure.box([x, 0, z], [23, 24, 16], concrete)
      structure.box([x, (top + 8) / 2, z], [10, top - 8, 7.5], steel)
      structure.box([x, top + 2, z], [11.7, 4.5, 10], darkSteel)
    }
    for (const [low, high] of [[24, 52], [76, 110], [110, top - 6]]) {
      structure.beam([x, high, -cableOffset], [x, high, cableOffset], 6, steel, 5)
      structure.beam([x, low, -cableOffset], [x, high, cableOffset], 4, steel)
      structure.beam([x, high, -cableOffset], [x, low, cableOffset], 4, steel)
    }
  }
  for (const [x, top] of [saddles[0], saddles[saddles.length - 1]]) {
    structure.box([x, top / 2, 0], [31, top, 38], concrete)
  }
  for (let span = 1; span < saddles.length; span++) {
    const [start, a] = saddles[span - 1]
    const [end, b] = saddles[span]
    const width = end - start
    const sag = width > 600 ? 72 : 28
    const cableY = (t: number) => mix(a, b, t) - 4 * t * (1 - t) * sag
    const divisions = Math.ceil(width / 18)
    for (const side of [-1, 1]) {
      const z = side * cableOffset
      for (let i = 1; i <= divisions; i++) {
        const from = (i - 1) / divisions, to = i / divisions
        structure.beam([start + width * from - .28, cableY(from), z],
          [start + width * to + .28, cableY(to), z], 1.9, steel)
      }
      for (let x = start + 13; x < end - 10; x += 13) {
        const bottom = deck(x) + .8, top = cableY((x - start) / width)
        if (top - bottom < 1) continue
        structure.beam([x, bottom, z], [x, top, z], .54, steel)
        for (let y = bottom + 2; y < top - .5; y += 3.1) leds.push([x, y, z + side * .65])
      }
    }
  }
  const batches = structure.build(new T.MeshLambertMaterial(), false)
  for (const batch of batches.children) batch.receiveShadow = false
  bridge.add(batches, lights(leds, time, dusk))
  return bridge
}
