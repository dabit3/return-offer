import * as T from 'three'
import { roadPose } from './city'
import type { City, StreetSection } from './city'
import { clamp, offset } from './math'
import type { Point } from './math'
import type { Scenery, XYZ } from './scenery'

// Expand each segment in screen space. Sharply foreshortened copper wire
// otherwise drops in and out of individual pixels as the camera moves.
const resolution = new T.Vector2()
const wireMaterial = new T.ShaderMaterial({
  uniforms: { resolution: { value: resolution } },
  side: T.DoubleSide, transparent: true, depthWrite: false,
  vertexShader: `
    uniform vec2 resolution;
    attribute vec3 other;
    attribute float side;
    varying float across;
    varying float strength;
    void main() {
      vec3 a = (modelViewMatrix * vec4(position, 1.)).xyz;
      vec3 b = (modelViewMatrix * vec4(other, 1.)).xyz;
      if (a.z > -0.1 && b.z > -0.1) {
        gl_Position = vec4(0., 0., 2., 1.);
        return;
      }
      if (a.z > -0.1) a = mix(a, b, (-0.1-a.z)/(b.z-a.z));
      if (b.z > -0.1) b = mix(b, a, (-0.1-b.z)/(a.z-b.z));
      vec4 p = projectionMatrix * vec4(a,1.);
      vec4 q = projectionMatrix * vec4(b,1.);
      vec2 tangent = (q.xy/q.w-p.xy/p.w)*resolution;
      vec2 normal = vec2(-tangent.y,tangent.x)/max(0.001,length(tangent));
      float diameter = 0.013*projectionMatrix[1][1]*resolution.y/p.w;
      p.xy += normal*side*(1.48+diameter)*p.w/resolution;
      gl_Position = p;
      across = side*p.w;
      strength = min(0.94, 0.45+diameter*0.35)*(1.-smoothstep(115.,270.,p.w));
    }`,
  fragmentShader: `
    varying float across;
    varying float strength;
    void main(){
      float edge = abs(across*gl_FragCoord.w);
      gl_FragColor = vec4(0.034,0.029,0.021,strength*(1.-smoothstep(0.33,1.,edge)));
    }`,
})

export class Wires {
  private vertices: number[] = []
  private others: number[] = []
  private sides: number[] = []
  private indices: number[] = []

  segment(a: XYZ, b: XYZ) {
    const i = this.sides.length
    this.vertices.push(...a, ...a, ...b, ...b)
    this.others.push(...b, ...b, ...a, ...a)
    this.sides.push(-1, 1, 1, -1)
    this.indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
  }

  build() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geo.setAttribute('other', new T.Float32BufferAttribute(this.others, 3))
    geo.setAttribute('side', new T.Float32BufferAttribute(this.sides, 1))
    geo.setIndex(this.indices)
    const mesh = new T.Mesh(geo, wireMaterial)
    mesh.onBeforeRender = renderer => { renderer.getDrawingBufferSize(resolution) }
    return mesh
  }
}

// The city uses two contact wires per trolleybus, one supply and one return.
export function trolleybus(city: City, section: StreetSection, props: Scenery, wires: Wires) {
  const { road: street, start, end } = section
  const span = street.halfWidth + 0.49
  const lane = clamp(street.halfWidth * 0.46, 1.54, 3.55)
  const lanes = street.oneWay ? [0] : [-lane, lane]
  const high = (p: Point, height: number): XYZ => [p.x, city.ground(p) + height, p.z]
  const contactHeight = 5.85
  let previous = 0
  for (const s of [...street.supports, street.length]) {
    // The midpoint owns the complete drooping span and its far support.
    const mid = (s + previous) / 2
    if (mid >= end) break
    if (mid < start) {
      previous = s
      continue
    }
    const sections = Math.max(3, Math.ceil((s - previous) / 7))
    for (const side of lanes) {
      for (const shift of [-0.32, 0.32]) {
        let a = high(roadPose(street, previous, side + shift), contactHeight)
        for (let step = 1; step <= sections; step++) {
          const t = step / sections
          const p = roadPose(street, previous + (s - previous) * t, side + shift)
          const b = high(p, contactHeight - Math.min(.88, (s - previous) * .023) * t * (1 - t))
          wires.segment(a, b)
          a = b
        }
      }
    }
    if (s === street.length) break
    previous = s
    const center = roadPose(street, s)
    const split = high(center, 6.37)
    for (const sign of [-1, 1]) {
      const pole = offset(center, center.yaw, 0, sign * span)
      const y = city.ground(pole)
      props.cylinder([pole.x, y + 3.51, pole.z], 0.097, 7.07, 0x59605b)
      props.cylinder([pole.x, y + 0.58, pole.z], 0.152, 1.2, 0x393f3c)
      wires.segment(high(pole, 6.83), split)
      const insulator = offset(pole, center.yaw, 0, -sign * 0.39)
      props.sphere(high(insulator, 6.8), [0.133, 0.074, 0.133], 0x312f26)
    }
    for (const side of lanes) {
      const p = offset(center, center.yaw, 0, side)
      wires.segment(high(p, contactHeight + .04), high(p, 6.37 + Math.abs(side) / span * .46))
      props.beam(high(offset(p, center.yaw, 0, -0.42), contactHeight + .02),
        high(offset(p, center.yaw, 0, 0.42), contactHeight + .02),
        0.051, 0x35352e)
      for (const shift of [-.32, .32]) {
        const clip = offset(p, center.yaw, 0, shift)
        props.cylinder(high(clip, contactHeight + .065), .047, .13, 0x716854)
      }
    }
  }
}
