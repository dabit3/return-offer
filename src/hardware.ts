import * as T from 'three'
import type { City } from './city'
import type { Scenery, XYZ } from './scenery'
import { randomSource } from './math'

// The bottom row of the foundation sheet contains eight hardware faces.
// Use fixed physical sizes. A narrow bay should never squeeze a utility
// panel or shrink a letter slot to the width of a door handle.
const plates = {
  buzzer: [0, .137, .226, .024, 0x70573e],
  grille: [1, .322, .148, .029, 0x443e39],
  fusebox: [2, .337, .511, .12, 0x767772],
  meter: [3, .194, .194, .151, 0x545651],
  louvre: [4, .537, .24, .041, 0x978d7e],
  letters: [5, .288, .096, .015, 0x705638],
  standpipe: [6, .308, .131, .026, 0x762b24],
  keypad: [7, .163, .248, .036, 0x817e76],
} as const

export class Hardware {
  private positions: number[] = []
  private uvs: number[] = []
  private indices: number[] = []

  constructor(private parts: Scenery) {}

  mount(type: keyof typeof plates, p: T.Vector2, y: number, yaw: number) {
    const [tile, width, height, depth, color] = plates[type]
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const point = (d: number): XYZ => [p.x + s*d, y, p.y + c*d]
    const front = point(depth + .002)
    const index = this.positions.length / 3
    const vertex = (u: number, v: number) => {
      this.positions.push(front[0] + c*u*width, y + v*height, front[2] - s*u*width)
      this.uvs.push((tile + .5 + u*.956) / 8, (.5 + v*.956) / 5)
    }
    if (type === 'meter') {
      this.parts.tube(point(0), point(depth - .027), .102, color)
      this.parts.tube(point(depth - .027), point(depth), .098, 0x888479)
      vertex(0, 0)
      for (let i = 0; i <= 20; i++) {
        const t = Math.PI * i / 10
        vertex(.5 * Math.cos(t), .5 * Math.sin(t))
        if (i) this.indices.push(index, index + i, index + i + 1)
      }
    } else {
      this.parts.box(point(depth / 2), [width + .008, height + .008, depth], color, yaw)
      vertex(-.5, -.5)
      vertex(.5, -.5)
      vertex(.5, .5)
      vertex(-.5, .5)
      this.indices.push(index, index + 1, index + 2, index, index + 2, index + 3)
    }
  }

  // Sample under both ends of each fitting so the uphill corner can't
  // disappear into the pavement. Leave the top course clear of the sill.
  basement(city: City, a: T.Vector2, b: T.Vector2, top: number) {
    const length = a.distanceTo(b)
    if (length < 1.15) return
    const pick = randomSource(Math.imul(a.x * 8, 9719) ^ Math.imul(a.y * 8, 46349))
    const yaw = -Math.atan2(b.y - a.y, b.x - a.x)
    const point = (u: number) => a.clone().lerp(b, u / length)
    const ground = (u: number) => {
      const p = point(u)
      return city.height(p.x, p.y)
    }
    const low = ground(.38) < ground(length - .38) ? 1 : -1
    const start = low === 1 ? 0 : length
    const pos = start + low * (.46 + pick() * Math.min(.93, length - 1.1))
    const floor = Math.max(ground(pos - .35), ground(pos + .35))
    if (top - floor < .78) return
    const choice = pick()
    if (top - floor > 2.08 && choice < .62) {
      const y = floor + 1.41
      const box = point(pos)
      this.mount('fusebox', box, y, yaw)
      const meter = point(pos + low * .32)
      this.mount('meter', meter, y + .04, yaw)
      const conduit = (p: T.Vector2, bottom: number, upper: number) => {
        const x = p.x + Math.sin(yaw) * .055, z = p.y + Math.cos(yaw) * .055
        this.parts.cylinder([x, (bottom + upper) / 2, z], .019, upper - bottom, 0x756e61)
        this.parts.box([x, bottom + .16, z], [.071, .029, .114], 0x504d43, yaw)
      }
      conduit(meter, y + .12, top)
      conduit(box, ground(pos) - .06, y - .25)
      const elbow = point(pos + low * .21)
      this.parts.box([elbow.x, y + .04, elbow.y], [.17, .052, .128], 0x65645e, yaw)
    } else if (top - floor > 1.45 && choice < .73) {
      const p = point(pos)
      const stem = (d: number, y: number): XYZ => [p.x + Math.sin(yaw)*d, floor + y, p.y + Math.cos(yaw)*d]
      this.mount('standpipe', p, floor + 1.2, yaw)
      this.parts.tube(stem(0, .89), stem(.046, .89), .154, 0x582a20)
      this.parts.tube(stem(.046, .89), stem(.15, .89), .095, 0x973a2d)
      for (const side of [-1, 1]) {
        const outlet = point(pos + side*.112)
        const tip = (d: number): XYZ => [outlet.x + Math.sin(yaw)*d, floor + .84, outlet.y + Math.cos(yaw)*d]
        this.parts.tube(stem(.12, .89), tip(.19), .071, 0xa4442f)
        this.parts.tube(tip(.18), tip(.227), .081, 0xa08453)
        this.parts.tube(tip(.227), tip(.239), .071, 0x853025)
      }
    } else if (choice < .8) {
      this.mount(pick() < .56 ? 'grille' : 'louvre', point(pos), top - .39, yaw)
    }
  }

  build(group: T.Group, material: T.Material) {
    if (!this.indices.length) return
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    mesh.receiveShadow = true
    group.add(mesh)
  }
}
