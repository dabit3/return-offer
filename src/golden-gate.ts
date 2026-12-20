import * as T from 'three'
import { Scenery, type XYZ } from './scenery'

const orange = 0xc14325
const dark = 0x8c301f
const bright = 0xd3512b
const stone = 0x8b8176
const pier = 0x665e56
export const bridgeCenter = { x: -2519.5, z: -6607 }
const angle = 0.1005
const towerLeg = 13.9
const towerSpan = 640

export function bridgeBeacons(bridge: T.Group, dusk: { value: number }, fog: { value: number }) {
  const size = 32
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / (size / 2)
      const core = 1 - T.MathUtils.smoothstep(r, .10, .25)
      const halo = (1 - T.MathUtils.smoothstep(r, .12, 1)) ** 2
      pixels.set([255, 64 * core + 7, 31 * core + 4, 255 * Math.max(core, .36 * halo)], (y * size + x) * 4)
    }
  }
  const map = new T.DataTexture(pixels, size, size)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const materials = [-1, 1].map(tower => {
    const material = new T.SpriteMaterial({ map, toneMapped: false, depthWrite: false })
    for (const side of [-1, 1]) {
      const lamp = new T.Sprite(material)
      lamp.position.set(side * towerLeg, 232, tower * towerSpan)
      lamp.scale.setScalar(34)
      bridge.add(lamp)
    }
    return material
  })
  return (time: number) => {
    for (const [i, light] of materials.entries()) {
      const phase = (time + i * .18) % 1.6
      const pulse = 1 - T.MathUtils.smoothstep(phase, .29, .49)
      light.opacity = .06 + .94 * pulse
      light.color.setRGB(1.6 + 1.8 * dusk.value + 10 * fog.value, .52, .37)
    }
  }
}

export function deck(y: number) {
  return 76.2 - 13.4 * (y / 1060) ** 2
}

function cable(s: number) {
  if (Math.abs(s) <= 640) return 81.2 + 144.8 * (s / 640) ** 2
  const u = (Math.abs(s) - 640) / 420
  return 226 - u * 196 + 38 * u * u
}

function mainCables() {
  const group = new T.Group()
  const steel = new T.MeshStandardMaterial({ color: orange, metalness: .24, roughness: .54 })
  class Span extends T.Curve<T.Vector3> {
    constructor(private start: number, private end: number) { super() }

    override getPoint(t: number, point = new T.Vector3()) {
      const z = T.MathUtils.lerp(this.start, this.end, t)
      return point.set(0, cable(z), z)
    }
  }
  for (const [start, end] of [[-1060, -640], [-640, 640], [640, 1060]]) {
    const geometry = new T.TubeGeometry(new Span(start, end), Math.ceil((end - start) / 10), 1.04, 8)
    for (const s of [-1, 1]) {
      const rope = new T.Mesh(geometry, steel)
      rope.position.x = s * 13.9
      group.add(rope)
    }
  }
  return group
}

// Preserve a hairline silhouette when an individual vertical suspender is narrower
// than a screen pixel. Rasterizing cylinders at these distances leaves gaps.
function suspenders() {
  const position: number[] = []
  const offset: number[] = []
  const indices: number[] = []
  for (const s of [-1, 1]) {
    for (let z = -1050; z < 1060; z += 14) {
      if (Math.abs(Math.abs(z) - 640) <= 6) continue
      const x = 13.9 * s
      const i = offset.length
      position.push(x, deck(z), z, x, cable(z), z, x, deck(z), z, x, cable(z), z)
      offset.push(-1, -1, 1, 1)
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('lateral', new T.Float32BufferAttribute(offset, 1))
  geo.setIndex(indices)
  const resolution = new T.Vector2()
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    uniforms: { resolution: { value: resolution } },
    vertexShader: `
      attribute float lateral;
      uniform vec2 resolution;
      varying float edge;
      void main(){
        vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.);
        edge=lateral;
        p.x+=lateral*max(0.17*projectionMatrix[0][0],p.w*2.15/resolution.x);
        gl_Position=p;
      }`,
    fragmentShader: `
      varying float edge;
      void main(){
        float coverage=1.-smoothstep(0.12,1.,abs(edge));
        if (coverage < 0.015) discard;
        gl_FragColor=vec4(0.29,0.059,0.025,0.76*coverage);
      }`,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.onBeforeRender = renderer => { renderer.getDrawingBufferSize(resolution) }
  return mesh
}

function tower(frame: Scenery, z: number) {
  const roadway = deck(z)
  frame.box([0, 3, z], [51, 16, 26], pier)
  frame.box([0, 12, z], [47, 4, 22], stone)
  frame.box([0, 15, z], [45, 2.3, 20], 0xb1a194)
  for (const side of [-1, 1]) {
    const x = towerLeg * side
    for (let i = 0; i < 9; i++) {
      const a = 16 + i * 23.3
      const w = 7.4 - i * 0.31
      const depth = 14 - i * 0.67
      frame.box([x, a + 11.65, z], [w, 23.35, depth], orange)
      for (const s of [-1, 1]) {
        for (const t of [-1, 1]) {
          frame.box([x + s * w * 0.45, a + 11.65, z + t * depth * 0.492], [1.1, 23.45, 0.75], bright)
          frame.box([x + s * w * 0.504, a + 11.65, z + t * depth * 0.23], [0.38, 23.4, 1.45], dark)
        }
        frame.box([x, a + 11.65, z + s * depth * 0.503], [w * 0.38, 22.8, 0.4], dark)
      }
      frame.box([x, a, z], [w + 0.5, 0.44, depth + 0.48], bright)
    }
    frame.box([x, 225.7, z], [5.7, 3.1, 10], orange)
    frame.box([x, 227.6, z], [4.9, 0.78, 8.5], bright)
    frame.box([x, 228.15, z], [4.4, 0.36, 7.9], dark)
    frame.cylinder([x, 230, z], 0.43, 3, 0xe35f45)
  }
  for (const h of [40, roadway - 9, 106, 138, 169, 197, 222]) {
    const y = h > 100 ? 4.7 : 5.2
    frame.box([0, h, z], [27.9, y, 6.5], orange)
    frame.box([0, h + y * 0.5, z], [28, 0.55, 7.1], bright)
    frame.box([0, h - y * 0.5, z], [28, 0.58, 7.1], dark)
    for (const s of [-1, 1]) {
      for (const v of [-1, 1]) {
        const a: XYZ = [12.5 * s, h + v * (y / 2 + 3.7), z]
        const b: XYZ = [8.3 * s, h + v * y / 2, z]
        frame.beam(a, b, 6.45, orange, 1.45)
        for (const face of [-1, 1]) {
          frame.beam([a[0], a[1], z + face * 3.3], [b[0], b[1], z + face * 3.3],
            0.32, v > 0 ? bright : dark, 0.47)
        }
      }
    }
  }
}

// The southern approach spans Fort Point on two braced steel arches. Their
// four bearings sit on the granite plinths at either side of the fort.
function fortArch() {
  const steel = new Scenery()
  const panels = 16
  const span = 51
  const center = 1003
  const rib = (t: number) => {
    const z = center + span * t
    const high = deck(z) - 9
    const low = 47.15 - 35.2 * t * t
    return { z, low, inner: center + (span + 2.82) * t, top: 54.22 - 42.22 * t * t, high }
  }
  for (let i = 0; i <= panels; i++) {
    const a = rib(2 * i / panels - 1)
    const b = rib(2 * (i + 1) / panels - 1)
    steel.box([0, a.high, a.z], [27.3, .64, .77], dark)
    steel.box([0, a.low, a.z], [24, .58, .57], orange)
    for (const side of [-1, 1]) {
      const x = side * 12
      steel.box([x, a.low, a.z], [1.42, 1.21, 1.37], orange)
      steel.box([x, a.top, a.inner], [1.24, 1.04, 1.37], bright)
      steel.beam([x, a.low, a.z], [x, a.top, a.inner], .59, orange)
      if (a.high - a.top > .61) {
        steel.beam([x, a.top, a.inner], [x, a.high, a.inner], .78, orange)
        steel.box([x, a.high, a.inner], [1.37, .85, 1.68], dark)
      }
      if (i === panels) continue
      steel.beam([x, a.low, a.z], [x, b.low, b.z], 1.09, dark, 1.24)
      steel.beam([x, a.top, a.inner], [x, b.top, b.inner], .92, orange, 1.1)
      for (const flange of [-.55, .55]) {
        steel.beam([x, a.low + flange, a.z], [x, b.low + flange, b.z], 1.36, bright, .22)
        steel.beam([x, a.top + flange, a.inner], [x, b.top + flange, b.inner], 1.22, bright, .16)
      }
      const [from, to] = i < panels / 2 ? [a, b] : [b, a]
      steel.beam([x, from.top, from.inner], [x, to.low, to.z], .54, orange)
      if (from.high - from.top > 5) {
        steel.beam([x, from.high, from.inner], [x, to.top, to.inner], .36, dark)
      }
      steel.beam([x, a.low, a.z], [-x, b.low, b.z], .34, orange)
      steel.beam([x, a.high, a.z], [-x, b.high, b.z], .29, dark)
      steel.beam([x, a.high, a.z], [x, b.high, b.z], .55, orange)
    }
  }
  return steel.build()
}

export function goldenGate() {
  const root = new T.Group()
  root.position.set(bridgeCenter.x, 0, bridgeCenter.z)
  root.rotation.y = angle
  const frame = new Scenery()
  for (const s of [-1, 1]) {
    tower(frame, towerSpan * s)
    if (s < 0) {
      frame.box([0, 35, -1060], [42, 68, 36], stone)
      frame.box([0, 62, -1060], [37, 15, 34], 0xa4977f)
    }
    for (let i = 1; i < 6; i++) {
      const z = s * (640 + i * 70)
      if (z > 950) break
      const h = deck(z)
      for (const side of [-1, 1]) {
        frame.box([side * 11.5, h / 2, z], [2.5, h - 5, 3.9], dark)
        frame.box([side * 11.5, 2, z], [7, 10, 8], stone)
        for (let y = 9; y < h - 12; y += 13) {
          frame.beam([side * 11, y, z], [-side * 11, y + 13, z], 0.96, orange)
        }
      }
    }
    for (let z = -1050; z < 1060; z += 14) {
      if (Math.abs(Math.abs(z) - 640) <= 6) continue
      const x = s * 13.9
      frame.tube([x, cable(z - .29), z - .29], [x, cable(z + .29), z + .29], 1.18, dark)
    }
  }
  for (let z = -1200; z < 1200; z += 20) {
    const a = deck(z)
    const b = deck(z + 20)
    frame.beam([0, a - 0.65, z], [0, b - 0.65, z + 20.12], 28.2, 0x5b5d59, 1.3)
    frame.beam([0, a + 0.34, z], [0, b + 0.34, z + 20], 0.46, 0xaba594, 0.76)
    for (const s of [-1, 1]) {
      const x = 13.5 * s
      frame.beam([x, a - 1, z], [x, b - 1, z + 20.15], 1.4, bright, 2.05)
      frame.beam([x, a - 8.8, z], [x, b - 8.8, z + 20.15], 0.94, orange, 1.3)
      frame.beam([x, a - 9, z], [x, a, z], 0.84, dark)
      frame.beam([x, a - 1, z], [x, b - 9, z + 10], 0.82, orange)
      frame.beam([x, b - 9, z + 10], [x, b - 1, z + 20], 0.82, orange)
      frame.beam([x, a + 1.17, z], [x, b + 1.17, z + 20.25], 0.29, orange, 0.38)
      if (z % 60 === 0) {
        frame.cylinder([s * 11, a + 4.8, z], 0.16, 9.6, orange)
        frame.tube([s * 11, a + 9.6, z], [s * 8, a + 10, z], 0.13, orange)
        frame.box([s * 8, a + 10, z], [1.34, 0.28, 0.46], 0x44342b)
      }
    }
    frame.box([0, a - 8.8, z], [27, 0.86, 1.12], dark)
  }
  // Back the detailed masonry with simple silhouettes beyond the site's streaming radius.
  frame.box([0, 28, 1067.8], [37.3, 56, 16.5], stone)
  for (const side of [-1, 1]) {
    for (const z of [952, 1054]) frame.box([12 * side, 5.4, z], [7.1, 11.6, 9.4], stone)
    frame.box([13.9 * side, 61, 1064], [6.55, 13.44, 9.7], 0x948879)
    frame.box([13.9 * side, 67.96, 1064], [7.14, .84, 10.35], 0xb1a590)
  }
  root.add(frame.build(undefined, false), fortArch(), mainCables(), suspenders())
  return root
}
