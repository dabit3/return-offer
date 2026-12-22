import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Vehicle } from './actors'
import type { Assets, Car } from './assets'
import { Instruments } from './instruments'
import { angleDelta, clamp, damp, turn } from './math'
import type { View } from './render'
import type { Runner } from './runner'
import { Scenery, type XYZ } from './scenery'

const paint: Record<Car, number> = {
  coupe: 0xb71016, car: 0xdce0dc, sedan: 0x646568, hatch: 0xbfc2c5,
  pickup: 0x265044, wagon: 0x203447, van: 0xd3cdc1, bus: 0xab2c2f,
}

const rubber = new T.MeshStandardMaterial({ color: 0x16171a, roughness: 0.64 })
const alloy = new T.MeshStandardMaterial({ color: 0x807973, roughness: 0.39, metalness: 0.87 })

export function panel(root: T.Group, material: T.Material, position: XYZ, size: XYZ, radius: number) {
  const mesh = new T.Mesh(new RoundedBoxGeometry(...size, 3, radius), material)
  mesh.position.set(...position)
  mesh.receiveShadow = true
  root.add(mesh)
  return mesh
}

function dashboard(assets: Assets, root: T.Group) {
  const grain = assets.textures.vinyl
  grain.repeat.set(5, 1.9)
  const leather = new T.MeshStandardMaterial({
    color: 0x28292b, roughness: 0.62, bumpMap: grain, bumpScale: 0.00067,
  })
  const trim = new Scenery()
  const metal = new Scenery()
  panel(root, rubber, [0.4, -0.701, -0.84], [1.8, 0.846, 0.42], 0.046)
  trim.box([0.4, -1.056, -0.02], [1.81, 0.12, 1.8], 0x0e0f12)
  panel(root, leather, [0.406, -0.805, -0.125], [0.248, 0.391, 1.005], 0.055)
  const cushion = panel(root, leather, [0.81, -0.687, -0.083], [0.657, 0.175, 0.643], 0.08)
  cushion.rotation.x = 0.08
  panel(root, leather, [0.81, -0.293, 0.215], [0.635, 0.795, 0.19], 0.09).rotation.x = 0.17
  panel(root, leather, [0.81, 0.132, 0.287], [0.32, 0.204, 0.166], 0.062)
  panel(root, leather, [0.4, -0.29, -0.897], [1.82, 0.145, 0.461], 0.045)
  panel(root, leather, [0.39, -0.42, -0.728], [0.342, 0.314, 0.239], 0.034).rotation.y = -0.09
  panel(root, rubber, [0.398, -0.34, -0.62], [0.291, 0.099, 0.033], 0.014).rotation.y = -0.12
  const pod = panel(root, leather, [0, -0.278, -0.808], [0.411, 0.243, 0.312], 0.076)
  pod.rotation.x = -0.17
  panel(root, rubber, [0, -0.292, -0.72], [0.373, 0.199, 0.159], 0.052).rotation.x = -0.29
  for (const x of [-0.32, 0.32, 0.48, 1.105]) {
    const y = x > 0 && x < 1 ? -0.438 : -0.314
    const z = y < -0.4 ? -0.596 : -0.64
    panel(root, alloy, [x, y, z], [0.15, 0.08, 0.036], 0.015)
    panel(root, rubber, [x, y, z + 0.008], [0.145, 0.075, 0.034], 0.011)
    for (let i = -3; i <= 3; i++) trim.box([x, y + 0.008 * i, z + 0.026], [0.129, 0.004, 0.008], 0x313336, 0, 0.21)
    metal.box([x + 0.029, y, z + 0.031], [0.03, 0.009, 0.006], 0xededed)
  }
  for (const x of [-0.46, 1.26]) {
    panel(root, leather, [x, -0.642, -0.01], [0.119, 0.848, 1.64], 0.035)
    metal.box([x, -0.266, 0], [0.127, 0.006, 1.59], 0xb8aca3)
    const inside = x < 0 ? 0.11 : -0.11
    panel(root, rubber, [x + inside * 0.52, -0.34, -0.223], [0.039, 0.082, 0.239], 0.014)
    panel(root, alloy, [x + inside * 0.67, -0.333, -0.226], [0.022, 0.029, 0.155], 0.009)
    panel(root, leather, [x + inside * 0.72, -0.487, -0.038], [0.102, 0.103, 0.664], 0.03)
    const foot: XYZ = [x, -0.235, -0.82]
    const top: XYZ = [x + inside, 0.326, -0.28]
    trim.beam(foot, top, 0.057, 0x202124, 0.07)
    trim.tube([x + inside * 0.22, -0.23, -0.853], [x + inside * 1.22, 0.326, -0.313], 0.013, 0x080908)
    trim.beam(top, [x + inside, 0.326, 0.88], 0.089, 0x1e1e1f)
    trim.beam([x, -0.26, 0.49], [x + inside, 0.326, 0.49], 0.076, 0x232529, 0.146)
  }
  panel(root, leather, [0.4, 0.356, 0.197], [1.63, 0.091, 1.16], 0.031).castShadow = true
  trim.box([0.4, 0.311, -0.369], [1.574, 0.019, 0.052], 0x08090b)
  metal.box([0.87, -0.352, -0.618], [0.57, 0.008, 0.027], 0xbba897)
  for (const x of [-0.06, 0.715]) {
    // Vents against the windshield and the two parked wiper blades.
    for (let i = 0; i < 6; i++) trim.box([x, -0.218, -1.05 + i * 0.012], [0.49, 0.005, 0.006], 0x0d0d0c)
    trim.beam([x - 0.245, -0.209, -1.12], [x + 0.373, -0.204, -1.166], 0.015, 0x101013, 0.012)
    trim.beam([x - 0.25, -0.243, -1.113], [x + 0.135, -0.204, -1.146], 0.014, 0x202023, 0.013)
  }
  root.add(trim.build(undefined, false), metal.build(alloy, false))
}

function steering(assets: Assets) {
  const hub = new T.Group()
  const hands = assets.object('steering', 0.614)
  hands.rotation.y = -Math.PI / 2
  hands.position.set(0, -0.263, 0.025)
  const empty = new T.Group()
  empty.add(new T.Mesh(new T.TorusGeometry(0.186, 0.018, 10, 48), rubber))
  panel(empty, rubber, [0, 0, 0], [0.149, 0.096, 0.07], 0.022)
  for (const angle of [-1.44, 0, 1.44]) {
    panel(empty, alloy, [0.097 * Math.sin(angle), -0.097 * Math.cos(angle), -0.008],
      [0.039, 0.178, 0.024], 0.011).rotation.z = angle
  }
  hub.add(hands, empty)
  const mount = new T.Group()
  mount.position.set(0, -0.313, -0.456)
  mount.rotation.x = -0.345
  mount.add(hub)
  const shaft = new T.Mesh(new T.CylinderGeometry(0.056, 0.064, 0.269, 32), rubber)
  shaft.rotation.x = Math.PI / 2
  shaft.position.z = -0.142
  mount.add(shaft)
  return { mount, hub, hands, empty }
}

// Crop all three mirrors from the same wide rear view. A car overtaking
// on the left moves out of the center mirror and across the left one.
function glass(frame: T.Group, texture: T.Texture, width: number, height: number, center: number, span: number) {
  const shape = new T.PlaneGeometry(width, height)
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, center - span * (uv.getX(i) - 0.5), 0.5 + (uv.getY(i) - 0.5) * 4 * span * height / width)
  }
  const pane = new T.Mesh(shape, new T.MeshBasicMaterial({ map: texture, color: 0xbcc9c9 }))
  pane.position.z = 0.0184
  frame.add(pane)
}

function mirrors(root: T.Group, texture: T.Texture, paint: T.Material) {
  const frame = new T.Group()
  frame.position.set(0.371, 0.167, -0.611)
  frame.rotation.set(-0.13, -0.235, -0.018, 'YXZ')
  root.add(frame)
  panel(frame, rubber, [0, 0, 0], [0.281, 0.082, 0.036], 0.015)
  panel(frame, rubber, [0, 0.044, -0.025], [0.021, 0.082, 0.024], 0.009).rotation.x = 0.49
  panel(frame, rubber, [0, -0.04, 0], [0.041, 0.017, 0.023], 0.005)
  glass(frame, texture, 0.263, 0.068, 0.5, 0.57)
  for (const sign of [-1, 1]) {
    const housing = new T.Group()
    housing.position.set(0.4 + sign * 1.03, -0.135, -0.481)
    housing.rotation.y = sign < 0 ? 0.498 : -0.77
    root.add(housing)
    panel(housing, rubber, [-sign * 0.098, -0.062, -0.053], [0.136, 0.043, 0.072], 0.017)
    panel(root, paint, [0.4 + sign * 0.92, -0.259, -0.457], [0.117, 0.077, 1.33], 0.028)
    panel(root, rubber, [0.4 + sign * 0.938, -0.225, -0.46], [0.072, 0.117, 0.081], 0.021)
    panel(housing, paint, [0, 0, -0.052], [0.193, 0.116, 0.113], 0.038)
    panel(housing, rubber, [0, 0, 0], [0.18, 0.106, 0.036], 0.015)
    glass(housing, texture, 0.16, 0.088, 0.5 - sign * 0.278, 0.417)
  }
}

// Local origin is the driver's eye, with the windshield towards -Z. The
// interior moves with the chassis while the camera can turn independently.
export class Cockpit {
  private root = new T.Group()
  private cluster = new Instruments()
  private wheel: T.Group
  private hands: T.Group
  private empty: T.Group
  private duck: T.Group
  private hood = new T.MeshStandardMaterial({ metalness: 0.49, roughness: 0.24 })
  private rear = new T.WebGLRenderTarget(896, 224)
  private rearView = new T.PerspectiveCamera(29.6, 4, 0.2, 36000)
  private lastMirror = -Infinity
  private elapsed = 0
  private lean = 0
  private surge = 0

  constructor(scene: T.Scene, assets: Assets) {
    const { root } = this
    dashboard(assets, root)
    mirrors(root, this.rear.texture, this.hood)
    this.cluster.root.position.set(0, -0.284, -0.621)
    this.cluster.root.rotation.x = -0.295
    const { mount, hub, hands, empty } = steering(assets)
    this.hands = hands
    this.empty = empty
    this.wheel = hub
    this.duck = assets.object('driverduck', 0.098, true)
    this.duck.position.set(0.35, -0.201, -0.812)
    this.duck.rotation.y = 2.178
    panel(root, rubber, [0.35, -0.213, -0.812], [0.102, 0.016, 0.103], 0.008).castShadow = true
    panel(root, this.hood, [0.4, -0.349, -1.557], [1.76, 0.172, 1.15], 0.082).rotation.x = -0.104
    for (const x of [-0.304, 1.104]) {
      panel(root, this.hood, [x, -0.314, -1.494], [0.313, 0.174, 1.159], 0.086).rotation.x = -0.113
    }
    root.add(mount, this.duck, this.cluster.root)
    root.visible = false
    scene.add(root)
  }

  camera(camera: T.PerspectiveCamera, car: Vehicle, runner: Runner, dt: number,
    steer: number, gear: number, revs: number, jolt: number, passenger: boolean) {
    const { root } = this
    this.elapsed += dt
    const speed = clamp(Math.abs(car.speed) / 32, 0, 1)
    const height = car.kind === 'van' || car.kind === 'pickup' ? 1.625 : car.kind === 'coupe' ? 1.161 : 1.309
    root.position.set(-0.391, height, 0.055).applyQuaternion(car.root.quaternion).add(car.root.position)
    root.quaternion.copy(car.root.quaternion).multiply(car.body.quaternion)
    this.hood.color.setHex(paint[car.kind])
    this.cluster.update(dt, car.speed, gear, revs, jolt)
    this.wheel.rotation.z = -steer * 1.1
    this.hands.visible = !passenger
    this.empty.visible = passenger
    const vibration = Math.sin(this.elapsed * 15.1) * speed
    this.duck.rotation.z = steer * 0.65 - vibration * 0.047
    this.duck.rotation.x = Math.sin(this.elapsed * 12) * (jolt * 0.77 + 0.039 * speed) - car.body.rotation.x * 5
    if (runner.lastLook > 1.4 && speed > 0.01) {
      runner.yawView = turn(runner.yawView, car.yaw, 4.9, dt)
      runner.pitch = damp(runner.pitch, -0.112, 5, dt)
    }
    const pan = clamp(angleDelta(car.yaw, runner.yawView), -1.5, 1.54)
    runner.yawView = car.yaw + pan
    runner.pitch = clamp(runner.pitch, -0.49, 0.29)
    const kick = Math.sin(73 * jolt) * jolt
    // The dashboard follows the suspension. The driver's head lags behind
    // the lateral load and counters some of the body's roll and dive.
    const bank = car.body.rotation.z
    const pitch = car.body.rotation.x
    this.lean = damp(this.lean, -.61 * bank - .025 * steer * speed, 7.4, dt)
    this.surge = damp(this.surge, .81 * pitch, 9.2, dt)
    camera.position.set((passenger ? .782 : 0) + this.lean, kick*.024 + vibration*.002,
      this.surge).applyQuaternion(root.quaternion).add(root.position)
    camera.rotation.set(runner.pitch + kick*.024 - this.surge*.49, -pan, this.lean*.88, 'YXZ')
    camera.quaternion.premultiply(root.quaternion)
    camera.fov = 66 + 5 * speed + 5 * runner.zoom + 15 * clamp(1.25 - camera.aspect, 0, 1)
    camera.updateProjectionMatrix()
  }

  render(view: View, car: Vehicle, time: number) {
    const { gl, scene } = view
    const shadows = gl.shadowMap.autoUpdate
    const frame = gl.getRenderTarget()
    const exterior = car.model.visible
    car.model.visible = false
    try {
      if (time - this.lastMirror >= 1 / 30 || !gl.properties.has(this.rear)) {
        const back = this.rearView
        back.position.set(0, 0.07, car.halfLength - 0.3).applyQuaternion(this.root.quaternion).add(this.root.position)
        back.quaternion.copy(this.root.quaternion)
        back.rotateY(Math.PI)
        back.rotateX(-0.067)
        view.updateMatrices()
        gl.shadowMap.autoUpdate = false
        gl.setRenderTarget(this.rear)
        gl.render(scene, back)
        gl.setRenderTarget(frame)
        gl.shadowMap.autoUpdate = shadows
        this.lastMirror = time
      }
      this.root.visible = true
      view.render()
    } finally {
      this.root.visible = false
      car.model.visible = exterior
      gl.shadowMap.autoUpdate = shadows
      gl.setRenderTarget(frame)
    }
  }
}
