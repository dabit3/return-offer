import * as T from 'three'
import type { Assets, Prop } from './assets'
import type { City } from './city'
import type { Obstacle } from './collision'
import { offset, randomSource } from './math'
import { label, ModelBatch, Scenery } from './scenery'
import { roadPose } from './streets'

const radius = 7.8
const exit = 14
const entry = -25
const quarter = Math.PI * radius / 2
const gold = '#edaa31'
const ivory = '#ebe9d8'
const steel = '#353f43'

export function entrance(city: City) {
  return roadPose(city.streets.get('9507000')!, 108, -2 * radius)
}

type Gate = ReturnType<typeof entrance>

// Distance along the lane. Mirror the two bends on each end of the block.
// Use the same curve for the road mesh, lane markings and steering.
export function driveway(gate: Gate, at: number) {
  if (at >= entry && at <= exit) return { ...offset(gate, gate.yaw, at), yaw: gate.yaw }
  const direction = at < entry ? -1 : 1
  const origin = at < entry ? entry : exit
  const distance = Math.abs(at - origin)
  if (distance >= 2 * quarter) {
    const along = origin + direction * (2 * radius + distance - 2 * quarter)
    return { ...offset(gate, gate.yaw, along, 2 * radius), yaw: gate.yaw }
  }
  const sign = distance < quarter ? 1 : -1
  const angle = Math.min(distance, 2 * quarter - distance) / radius
  const forward = origin + direction * radius * (1 + sign * (Math.sin(angle) - 1))
  const right = radius - sign * radius * Math.cos(angle)
  return { ...offset(gate, gate.yaw, forward, right), yaw: gate.yaw + direction * angle }
}

function pavement(gate: Gate, city: City, assets: Assets) {
  const geometry = new T.PlaneGeometry(1, 1, 4, 84)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const at = -5.5 + position.getY(i) * 84
    const side = position.getX(i) * 4.6
    const centre = driveway(gate, at)
    const p = offset(centre, centre.yaw, 0, side)
    position.setXYZ(i, p.x, city.ground(p) + 0.013, p.z)
    uv.setXY(i, side / 6, at / 7)
  }
  geometry.computeVertexNormals()
  const material = new T.MeshStandardMaterial({ map: assets.textures.street, roughness: 0.91 })
  const road = new T.Mesh(geometry, material)
  road.receiveShadow = true
  return road
}

function booth() {
  const frame = new Scenery()
  frame.box([0, 0.08, 0], [2.65, 0.27, 3.55], '#989692')
  frame.box([0, 1.46, 0], [2.13, 2.57, 3.08], '#a79e8a')
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      frame.box([side * 1.078, 1.79, i], [0.065, 1.44, 0.96], steel)
      frame.box([side * 1.12, 1.07, i], [0.15, 0.05, 1], '#989891')
    }
    for (const x of [-0.51, 0.51]) {
      frame.box([x, 1.79, side * 1.55], [0.994, 1.44, 0.07], steel)
    }
    for (let i = 0; i < 7; i++) {
      const y = 2.38 - 0.053 * i
      frame.box([0, y, 1.615 * side], [2.07, 0.024, 0.074], '#b3b8b7', 0, side * 0.32)
      frame.box([1.138 * side, y, 0], [0.068, 0.024, 3.05], '#b3b8b7', 0, 0, -side * 0.32)
    }
    frame.box([0, 1.07, 1.622 * side], [2.24, 0.067, 0.17], '#949794')
    frame.box([0, 0.217, 1.59 * side], [2.24, 0.066, 0.06], steel)
    frame.box([1.125 * side, 0.66, 0], [0.047, 0.75, 3.06], '#8d7860')
    for (let i = -11; i <= 11; i++) {
      frame.box([i * 0.092, 0.64, 1.56 * side], [0.076, 0.85, 0.04], i % 3 ? '#88603b' : '#906646')
    }
    frame.box([side * 1.08, 1.46, 1.54], [0.085, 2.62, 0.09], steel)
  }
  frame.box([0, 2.74, 0], [2.96, 0.25, 3.92], steel)
  frame.box([0, 2.9, 0], [3.04, 0.075, 4], '#7a8080')
  frame.box([0, 3.09, -0.66], [1.24, 0.38, 1.05], '#787a78')
  for (let i = 0; i < 6; i++) frame.box([0, 2.96 + i * 0.052, -0.13], [1.13, 0.022, 0.022], steel)
  const root = frame.build()
  const windows = new Scenery()
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) windows.box([1.12 * side, 1.79, i], [0.025, 1.31, 0.86], '#60737f')
    for (const x of [-0.51, 0.51]) windows.box([x, 1.79, 1.59 * side], [0.894, 1.31, 0.025], '#60737f')
  }
  root.add(windows.build(new T.MeshStandardMaterial({ roughness: 0.15, metalness: 0.32 })))
  const sign = label(2.48, 0.22, 768, (c, w, h) => {
    c.fillStyle = steel
    c.fillRect(0, 0, w, h)
    c.fillStyle = ivory
    c.font = '600 41px "Inter"'
    c.fillText('NATOMA   /   EMPLOYEE ACCESS', 34, 49)
  })
  sign.position.set(0, 2.74, 1.968)
  root.add(sign)
  return root
}

function reserved() {
  const lines = new Scenery()
  for (const side of [-1, 1]) lines.box([side * 1.38, 0.022, 0], [0.1, 0.012, 5.48], ivory)
  lines.box([0, 0.022, -2.69], [2.84, 0.012, 0.1], ivory)
  lines.box([0, 0.065, -1.96], [1.83, 0.13, 0.17], '#bcb499')
  lines.cylinder([0, 1.1, -2.84], 0.038, 2.2, '#73787a')
  lines.box([0, 1.88, -2.78], [0.86, 0.78, 0.04], steel)
  const root = lines.build()
  const sign = label(0.84, 0.76, 480, (c, w, h) => {
    c.fillStyle = ivory
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#164938'
    c.fillRect(8, 8, w - 16, 159)
    c.textAlign = 'center'
    c.font = '800 110px "Barlow Condensed"'
    c.fillText('PARKING', w / 2, 367)
    c.font = '700 98px "Barlow Condensed"'
    c.fillText('EMPLOYEE', w / 2, 263)
    c.fillStyle = ivory
    c.fillText('RESERVED', w / 2, 121)
  })
  sign.position.set(0, 1.88, -2.753)
  root.add(sign)
  return root
}

// Keep the cafe tables, bike racks and commuters on the pedestrian side
// of the planters, outside the turning radius at both curb cuts.
function plaza(gate: Gate, city: City, props: ModelBatch, obstacles: Obstacle[]) {
  const point = (at: number, side: number) => offset(gate, gate.yaw, at, side)
  function put(model: Prop, height: number, at: number, side: number, radius: number, halfLength = radius, angle = 0) {
    const p = point(at, side)
    const yaw = gate.yaw + angle
    props.add(model, [p.x, city.ground(p) - 0.014, p.z], height, -yaw)
    obstacles.push({ ...p, yaw, radius, halfLength })
  }
  for (const at of [-25.7, -7.5, 10.5, 27.8]) {
    put('lamp', 4.57, at, -8.72, 0.16)
  }
  for (const at of [-22, -19.65, -17.3, -14.95, -12.6]) {
    city.addFixture('bike', point(at, -6.93), gate.yaw)
  }
  put('parkbench', 0.91, -4.1, -7.44, 0.45, 0.98)
  put('parkbench', 0.91, -1.85, -7.44, 0.45, 0.98)
  city.addFixture('bin', point(-5.88, -7.44), gate.yaw)
  city.addFixture('box', point(3.68, -4.8), gate.yaw)
  put('kiosk', 3.47, -15.16, -14.43, 0.95, 1.16, -Math.PI / 2)
  city.addFixture('chalk', point(-13.31, -13.14), gate.yaw + 0.24)
  for (const at of [-9.3, -3.7, 7.4]) {
    put('canopy', 2.83, at, -13.91, 0.18)
    for (const sign of [-1, 1]) put('cafe', 0.93, at, -13.91 + sign * 1.18, 0.5, 0.77, 0.19 * sign)
  }
  for (const at of [-22, -2, 18, 38]) {
    put('lamp', 5.39, at, 20.96, 0.17)
    put('sycamore', 10.8 + Math.sin(at), at - 5, 23.17, 0.48)
    put('laurel', 7.3 + Math.cos(at), at + 3, 23.17, 0.41)
    put('parkbench', 0.91, at, 23.1, 0.45, 0.98, Math.PI)
  }
  put('foodtruck', 3.07, 11.4, 25.24, 1.18, 3.22)
  city.addFixture('bin', point(7.64, 24.23), gate.yaw)
  city.addFixture('chalk', point(10.4, 23.19), gate.yaw - 0.18)
}

export function checkpoint(gate: Gate, city: City, assets: Assets) {
  const root = new T.Group()
  const trim = new Scenery()
  const props = new ModelBatch()
  const obstacles: Obstacle[] = []
  const random = randomSource(1193)
  plaza(gate, city, props, obstacles)
  const point = (at: number, side: number) => offset(gate, gate.yaw, at, side)
  const place = (obj: T.Object3D, at: number, side: number, height = 0) => {
    const p = point(at, side)
    obj.position.set(p.x, city.ground(p) + height, p.z)
    obj.rotation.y = -gate.yaw
    root.add(obj)
  }
  const block = (at: number, side: number, radius: number, halfLength: number) => {
    obstacles.push({ ...point(at, side), yaw: gate.yaw, radius, halfLength })
  }
  root.add(pavement(gate, city, assets))
  for (let at = -43; at < 33; at++) {
    const p = driveway(gate, at)
    for (const side of [-2.04, 2.04]) {
      if (side > 0 && at > 3 && at < 9) continue
      const a = offset(p, p.yaw, 0, side)
      const next = driveway(gate, at + 1)
      const b = offset(next, next.yaw, 0, side)
      trim.beam([a.x, city.ground(a) + 0.021, a.z], [b.x, city.ground(b) + 0.021, b.z], 0.081, ivory, 0.006)
      if (at > -25 && at < 13 && (side < 0 || at !== 3 && at !== 9)) {
        const c = offset(p, p.yaw, 0, side * 1.14)
        const d = offset(next, next.yaw, 0, side * 1.14)
        trim.beam([c.x, city.ground(c) + 0.048, c.z], [d.x, city.ground(d) + 0.048, d.z],
          0.19, at % 4 ? '#a7a298' : '#aaa79d', 0.12)
      }
    }
  }
  for (const f of [-1.02, -1.27]) {
    const p = point(f, 0)
    trim.box([p.x, city.ground(p) + 0.027, p.z], [2.93, 0.012, 0.107], ivory, -gate.yaw, 0, 0.009)
  }
  for (const at of [-21, -12, -3, 6, 15]) {
    for (const side of [-8.7, 8.9]) {
      const p = point(at, side)
      const y = city.ground(p)
      trim.box([p.x, y + 0.21, p.z], [1.7, 0.5, 6.8], '#959594', -gate.yaw)
      trim.box([p.x, y + 0.472, p.z], [1.45, 0.05, 6.54], '#554639', -gate.yaw)
      const tree = point(at + 1.2 - 2.4 * random(), side)
      props.add(at === -12 || at === 6 ? 'laurel' : 'sycamore', [tree.x, y + 0.46, tree.z], 6.48 + 3.03 * random(), random() * 6)
      for (let i = -5; i <= 5; i++) {
        const leaf = point(at + i * 0.58, side + (random() - 0.5) * 0.68)
        props.add(i % 3 ? 'sedge' : 'bush', [leaf.x, y + 0.44, leaf.z], 0.35 + random() * 0.53, i)
      }
      block(at, side, 0.84, 3.4)
    }
  }
  place(booth(), 1.45, -4.26)
  block(1.45, -4.26, 1.27, 1.68)
  const spot = reserved()
  place(spot, 6, 5)
  const slope = (f: number, s: number) => city.ground(point(6 + f, 5 + s)) - city.ground(point(6 - f, 5 - s))
  spot.rotation.set(Math.atan(slope(0, 2.7) / 5.4), -gate.yaw - Math.PI / 2, -Math.atan(slope(1.38, 0) / 2.76), 'YXZ')
  block(6, 7.56, 0.41, 0.95)
  for (const f of [5, 7]) {
    place(assets.object('cone', 0.67, true), f, 2.96)
    block(f, 2.96, 0.19, 0.19)
  }
  for (const f of [-4.52, -1.27, 0.82]) {
    const p = point(f, -1.86)
    const y = city.ground(p)
    trim.cylinder([p.x, y + 0.455, p.z], 0.084, 0.91, gold)
    trim.cylinder([p.x, y + 0.795, p.z], 0.086, 0.07, ivory)
    trim.sphere([p.x, y + 0.91, p.z], [0.084, 0.038, 0.084], steel)
  }
  const mechanism = new Scenery()
  mechanism.box([0, 0.6, 0], [0.43, 1.2, 0.45], gold)
  mechanism.box([0, 0.5, 0.225], [0.34, 0.81, 0.019], '#363b42')
  mechanism.box([0, 1.129, 0], [0.46, 0.26, 0.49], steel)
  for (let i = 0; i < 5; i++) mechanism.box([0, 0.78 + i * 0.028, 0.245], [0.25, 0.011, 0.02], '#090e14')
  place(mechanism.build(), 0, -1.86)
  const boom = new Scenery()
  boom.box([1.69, 0, 0], [3.85, 0.087, 0.085], ivory)
  for (let i = 0; i < 6; i++) boom.box([0.33 + 0.61 * i, 0, 0], [0.285, 0.09, 0.089], '#c13623')
  const arm = boom.build()
  place(arm, -0.3, -1.86, 1.1)
  const reader = point(-3.21, -1.64)
  const y = city.ground(reader)
  trim.cylinder([reader.x, y + 0.56, reader.z], 0.069, 1.12, steel)
  trim.box([reader.x, y + 1.12, reader.z], [0.27, 0.37, 0.31], '#151c21', -gate.yaw)
  const led = new T.Mesh(new T.BoxGeometry(0.296, 0.066, 0.331), new T.MeshBasicMaterial())
  place(led, -3.21, -1.64, 1.23)
  block(-1.87, -1.8, 0.25, 2.78)
  const barrier = { ...point(-0.27, 0.09), yaw: gate.yaw, radius: 1.79, halfLength: 0.074 }
  root.add(trim.build(), props.build(assets))
  // Employees cross the Natoma sidewalk before merging into traffic.
  const crossing = { ...driveway(gate, exit + quarter), radius: 4.4, halfLength: 6.4 }
  return { root, obstacles, arm, led, reader, barrier, crossing }
}
