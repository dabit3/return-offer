import * as T from 'three'
import { distance, type Point } from './math'
import { Scenery, type XYZ } from './scenery'

interface Course extends Point {
  span: number
  beam: number
  rate: number
  phase: number
  weave: number
}

const courses: readonly Course[] = [
  { x: -2100, z: -5715, span: 175, beam: 38, rate: .030, phase: 0.1, weave: 21 },
  { x: -1960, z: -5850, span: 205, beam: 46, rate: .024, phase: -1.1, weave: 19 },
  { x: -2260, z: -5990, span: 118, beam: 52, rate: .035, phase: 1.3, weave: 15 },
  { x: -1670, z: -6240, span: 650, beam: 136, rate: .017, phase: -.68, weave: 0 },
]
const lookout = { x: -2000, z: -5900 }
const canvas = new T.MeshStandardMaterial({
  color: 0xfffbec, emissive: 0xd7e1e4, emissiveIntensity: .39, roughness: .83, side: T.DoubleSide,
})

function sail(geometry: T.BufferGeometry, points: XYZ[]) {
  geometry.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1])
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, canvas)
}

export function hull(width: number, length: number, height: number, color: number) {
  const shape = new T.Shape()
  shape.moveTo(0, length * .54)
  shape.quadraticCurveTo(width * .52, length * .29, width * .5, -.18 * length)
  shape.lineTo(width * .43, -.46 * length)
  shape.lineTo(-width * .43, -.46 * length)
  shape.lineTo(-width * .5, -.18 * length)
  shape.quadraticCurveTo(-width * .52, length * .29, 0, length * .54)
  const mesh = new T.Mesh(new T.ExtrudeGeometry(shape, {
    depth: height, bevelEnabled: false, curveSegments: 6,
  }), new T.MeshLambertMaterial({ color }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -height * .48
  return mesh
}

function sailboat(color: number, scale: number) {
  const model = new T.Group()
  model.scale.setScalar(scale)
  const rigging = new Scenery()
  rigging.box([0, .89, .2], [1.78, .45, 3.6], 0xe9e9d6)
  rigging.tube([0, .6, -.55], [0, 12.3, -.17], .095, 0xd6d6cd)
  rigging.tube([-.012, 12.1, -.17], [0, .62, -4.9], .035, 0xc0c0b7)
  const boom = new T.Group()
  boom.position.z = -.55
  boom.add(sail(new T.BufferGeometry(), [
    [.52, 5, .96], [0, 12.1, .38], [.06, 1.72, 4.42], [0, 1.59, 0], [0, 9.6, .27],
  ]))
  const spar = new Scenery()
  spar.tube([0, 1.59, 0], [.06, 1.7, 4.43], .064, 0xc7cbc4)
  boom.add(spar.build(undefined, false))
  model.add(hull(3.1, 10.2, 1.54, color), rigging.build(undefined, false), boom,
    sail(new T.BufferGeometry(), [
      [.3, 3.4, -1.91], [0, 10.09, -.27], [0, 1.28, -.73], [0, 1.06, -4.58], [0, 4.45, -3.04],
    ]))
  return { model, boom }
}

function goldenGateFerry() {
  const model = new T.Group()
  const cabin = new Scenery()
  cabin.box([0, 1.47, .5], [8.5, .56, 33.4], 0xce531d)
  cabin.box([0, 2.16, 1.38], [8.0, 1.54, 27.6], 0xf3ead8)
  cabin.box([0, 3.51, 1.82], [8.4, .42, 27.88], 0xf6efdf)
  cabin.box([0, 4.23, 2.04], [6.7, 1.22, 19.24], 0xece5d5)
  cabin.box([0, 5.06, 2.04], [7.12, .43, 19.8], 0xcf561f)
  cabin.box([0, 7.41, -1.17], [.13, 4.6, .13], 0xebe4d7)
  cabin.box([0, 8.43, -1.17], [3.52, .13, .13], 0xebe4d7)
  for (const side of [-1, 1]) {
    cabin.box([side * 2.32, 6.05, 9.96], [.59, 1.9, 1.24], 0xce531d)
    cabin.box([side * 4.03, 2.79, 1.36], [.09, 1.11, 25.7], 0x293f48)
    cabin.box([side * 3.36, 4.41, 2.04], [.09, .75, 18.9], 0x293f48)
    for (let z = -10.9; z <= 13.7; z += 2.05)
      cabin.box([side * 4.1, 2.79, z], [.13, 1.13, .17], 0xf3ead8)
    for (let z = -6.87; z <= 11.1; z += 1.77)
      cabin.box([side * 3.42, 4.41, z], [.13, .79, .16], 0xece5d5)
  }
  cabin.box([0, 2.8, -12.43], [6.6, 1.11, .08], 0x293f48)
  cabin.box([0, 4.42, -7.59], [5.4, .75, .08], 0x293f48)
  const paintedCabin = new T.MeshStandardMaterial({ roughness: .76, emissive: 0x7a6550, emissiveIntensity: .26 })
  model.add(hull(10.4, 41, 2.59, 0x182930), cabin.build(paintedCabin, false))
  model.name = 'Golden Gate Ferry'
  return { model, boom: undefined }
}

const foam = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `
    varying vec2 st;
    void main() {
      st = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    varying vec2 st;
    void main() {
      float x = abs(st.x - .5);
      float edge = abs(x - (.12 + .35 * st.y));
      float crest = 1. - smoothstep(.01, .061, edge);
      float wash = (1. - smoothstep(0., .12 + .30 * st.y, x)) * .23;
      float ripple = .63 + .37 * cos(st.y * 101. + x * 33.);
      float fade = 1. - smoothstep(.09, 1., st.y);
      gl_FragColor = vec4(.64, .82, .86, fade * (crest * ripple * .41 + wash));
    }`,
})

export function wake(width: number, length: number, stern: number) {
  const mesh = new T.Mesh(new T.PlaneGeometry(width, length), foam)
  mesh.rotation.x = Math.PI * -0.5
  mesh.rotation.z = Math.PI
  mesh.position.set(0, .18, stern + length * .5)
  return mesh
}

export class BayTraffic extends T.Group {
  private vessels = courses.map((course, i) => {
    const ferry = i === 3
    const boat = ferry ? goldenGateFerry() : sailboat([0x264f64, 0xb2513a, 0x366b61][i], [1.12, .92, 1][i])
    const root = new T.Group()
    root.add(boat.model, ferry ? wake(34, 100, 16) : wake(11, 35, 5))
    this.add(root)
    return { course, root, ...boat }
  })

  update(viewer: Point, time: number) {
    this.visible = distance(viewer, lookout) < 5200
    if (!this.visible) return
    for (const { course, root, model, boom } of this.vessels) {
      const t = time * course.rate + course.phase
      const { span, beam, weave } = course
      root.position.set(course.x + span * Math.sin(t), 0, course.z + beam * Math.cos(t) + weave * Math.sin(3 * t))
      const dx = span * Math.cos(t)
      const dz = -beam * Math.sin(t) + 3 * weave * Math.cos(3 * t)
      root.rotation.y = Math.atan2(-dx, -dz)
      model.position.y = Math.sin(time * 1.35 + course.phase) * (boom ? .15 : .09)
      const tack = Math.tanh(3.8 * Math.cos(t))
      model.rotation.z = (boom ? .145 * tack : 0) + Math.sin(time * 1.21 + t) * (boom ? .033 : .009)
      if (boom) boom.rotation.y = tack * .43
    }
  }
}
