import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Car } from './assets'
import { materialScan, relief } from './patina'
import { Scenery, type XYZ } from './scenery'

interface Seat {
  hips: XYZ
  hub: XYZ
  rake: number
  scale: number
}

// H points and steering centres in chassis metres. The sports seats are
// lower and further back than the more upright bench in the van.
export const seats: Record<Car, Seat> = {
  coupe: { hips: [-.386, .542, .066], hub: [-.391, .833, -.443], rake: .277, scale: .95 },
  sedan: { hips: [-.405, .539, -.091], hub: [-.406, .832, -.455], rake: .18, scale: .938 },
  van: { hips: [-.513, .984, -.824], hub: [-.496, 1.272, -1.172], rake: .106, scale: .994 },
  bus: { hips: [-.596, 1.281, -3.836], hub: [-.594, 1.528, -4.332], rake: .088, scale: 1 },
  hatch: { hips: [-.39, .654, -.064], hub: [-.39, .968, -.571], rake: .178, scale: .977 },
  pickup: { hips: [-.45, .956, -.305], hub: [-.45, 1.254, -.786], rake: .136, scale: 1 },
  car: { hips: [-.423, .731, .021], hub: [-.423, 1.046, -.481], rake: .189, scale: .97 },
  wagon: { hips: [-.42, .742, -.105], hub: [-.42, 1.079, -.602], rake: .18, scale: 1 },
}

const leather = 0x302e2d
const trim = 0x1d1d21

// The rear rows are raised above the wheel wells. Keep a clear centre
// aisle, with stanchions and stop cords visible through the side windows.
export function busInterior() {
  const inside = new Scenery()
  const rail = 0xe7b645
  inside.box([0, 2.424, .48], [2.18, .046, 7.58], 0x8c8f88)
  inside.box([0, 1.024, .49], [2.14, .067, 7.62], 0x413a37)
  inside.box([0, 1.903, 4.208], [2.11, 1.065, .059], 0x646762)
  for (const side of [-1, 1]) {
    const aisle = side * .36
    inside.tube([aisle, 2.25, -3.38], [aisle, 2.25, 4.05], .019, rail)
    inside.tube([1.03 * side, 1.807, -3.226], [1.03 * side, 1.807, 4.048], .006, 0xf7d886)
    for (const z of [-3.27, -1.604, -.472, .684, 1.834, 2.984, 4.114]) {
      inside.box([side * 1.073, 1.882, z], [.045, 1.04, .073], trim)
    }
    for (let i = 0; i < 9; i++) {
      const z = -2.711 + .787 * i
      const y = i < 5 ? 1.404 : 1.662
      inside.box([side * .692, y, z], [.692, .1, .42], trim)
      inside.box([side * .692, y + .225, z + .155], [.69, .46, .056], 0x324454, 0, .1)
      inside.tube([side * .413, y + .495, z + .175], [side * .972, y + .495, z + .175], .019, 0x939597)
      if (i % 3 === 0) {
        inside.cylinder([aisle, 1.75, z + .183], .019, 1.3, rail)
        inside.cylinder([aisle, 1.644, z + .183], .034, .116, 0xb73822)
      } else {
        inside.tube([aisle, 2.248, z], [aisle, 2.035, z - .064], .012, trim)
        inside.tube([aisle, 2.248, z], [aisle, 2.035, z + .064], .012, trim)
        inside.tube([aisle, 2.035, z - .064], [aisle, 2.035, z + .064], .019, rail)
      }
    }
  }
  return inside.build(undefined, false)
}

// The closed-body scans have no geometry behind the windows. Share a
// single upholstered interior mesh between all copies of a given model.
export function interior(kind: 'car' | 'pickup' | 'wagon' | 'hatch', atlas: T.Texture) {
  const pieces: T.BufferGeometry[] = []
  function add(g: T.BufferGeometry, color: number, position: XYZ, pitch = 0) {
    const c = new T.Color(color)
    const rgb = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, c.r, c.g, c.b)
    g.setAttribute('color', rgb)
    g.rotateX(pitch)
    g.translate(...position)
    pieces.push(g)
  }
  function pad(p: XYZ, size: XYZ, color = leather, pitch = 0, bevel = .038) {
    add(new RoundedBoxGeometry(...size, 1, bevel), color, p, pitch)
  }
  const { hips: [x, y, z], hub, rake } = seats[kind]
  const width = kind === 'hatch' ? 1.42 : 1.585
  const dash = hub[2] - .118
  pad([0, hub[1] - .063, dash], [width, .202, .276], trim, .1)
  pad([x, hub[1] + .058, dash], [.41, .118, .196], 0x161719)
  pad([0, y + .055, z - .25], [.184, .264, .683], trim)
  pad([0, y + .197, z - .158], [.173, .048, .339], 0x48423c)
  const [top, mirror] = {
    car: [1.526, -.307], pickup: [1.77, -.598], wagon: [1.553, -.323], hatch: [1.428, -.307],
  }[kind]
  pad([0, top - .044, mirror], [.258, .071, .034], trim, -.21, .014)
  pad([0, top - .012, mirror - .03], [.027, .076, .025], trim, -.72)
  const bulkhead = kind === 'pickup' ? z + .31 : z + 1.27
  pad([0, y + .06, bulkhead], [width, .563, .058], trim)
  pad([0, top + .003, (bulkhead + mirror) * .5], [width * .656, .019, bulkhead - mirror], 0x514d48)
  for (const side of [-1, 1]) {
    const centre = x * side
    pad([(width * .5 - .079) * side, y + .034, (bulkhead + dash) * .5],
      [.057, .526, bulkhead - dash], trim)
    pad([(width * .5 - .099) * side, y + .465, z + .311],
      [.062, .544, .117], 0x242325, .084)
    pad([centre, y - .115, z - .166], [.493, .113, .498])
    pad([centre, y + .187, z + .134], [.492, .598, .121], leather, rake)
    pad([centre, y + .612, z + .198], [.3, .21, .133], leather, rake, .055)
    for (const s of [-1, 1]) {
      pad([centre + s * .079, y + .496, z + .185], [.015, .128, .015], 0x8f8f89, rake)
      pad([centre + s * .197, y + .159, z + .069], [.097, .526, .14], trim, rake)
    }
    if (kind !== 'pickup') pad([centre, y + .578, z + 1.066], [.268, .189, .159], trim, .09)
  }
  if (kind !== 'pickup') {
    pad([0, y + .23, z + .967], [width, .536, .166], leather, .166)
    pad([0, kind === 'wagon' ? .828 : y - .044, z + .655], [width, .184, .646])
  }
  const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: .54 })
  surface.onBeforeCompile = shader => {
    shader.uniforms.textiles = { value: atlas }
    shader.vertexShader = 'varying vec3 cabin;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncabin = position;')
    shader.fragmentShader = materialScan + relief + 'uniform sampler2D textiles; varying vec3 cabin;\n' +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 uv = vec2(cabin.x + cabin.z * .69,cabin.y + cabin.z * .42);
        float hide = scan(textiles,vec2(0.,0.),uv*4.6).g - .5;
        diffuseColor.rgb *= .97 + hide * .55;
        normal = grainNormal(-vViewPosition,normal,hide*.00048);
      `)
  }
  const cabin = new T.Mesh(mergeGeometries(pieces), surface)
  cabin.name = 'upholstery'
  cabin.receiveShadow = true
  pieces.length = 0
  add(new T.TorusGeometry(.164, .017, 8, 32).toNonIndexed(), trim, [0, 0, 0])
  pad([0, 0, 0], [.124, .116, .057], trim)
  pad([0, 0, 0], [.308, .033, .019], trim)
  pad([0, -.096, 0], [.039, .133, .022], trim)
  const wheel = new T.Mesh(mergeGeometries(pieces), surface)
  wheel.name = 'steering'
  wheel.position.set(...hub)
  wheel.rotation.x = -.246
  wheel.receiveShadow = true
  cabin.add(wheel)
  return cabin
}
