import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { turn, type Point } from './math'

const hubs = [-.52, .52] as const
const flashInterval = 3.35
const flashDuration = .19

function flashSprite() {
  const size = 48
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) / size * 2 - 1
    const y = (Math.floor(i / size) + .5) / size * 2 - 1
    const r = x * x + y * y
    const star = Math.exp(-74 * Math.abs(x) - 4 * y * y) + Math.exp(-74 * Math.abs(y) - 4 * x * x)
    pixels.fill(255, i * 4, i * 4 + 3)
    pixels[i * 4 + 3] = 255 * Math.min(1, Math.exp(-10 * r) + star * .55) * Math.max(0, 1 - r)
  }
  const map = new T.DataTexture(pixels, size, size)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return new T.Sprite(new T.SpriteMaterial({
    color: 0xe1f5ff, map, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }))
}

export class PressDrone {
  readonly root = new T.Group()
  private readonly rotors: T.InstancedMesh
  private readonly tally: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>
  private readonly burst = flashSprite()
  private readonly rotorPose = new T.Object3D()
  private readonly aim = new T.Vector3()
  private clock = 0
  private heading = 0
  private untilFlash = 0
  private burstLeft = 0
  flash = 0

  constructor(scene: T.Scene, private readonly ground: (at: Point) => number, private readonly shutter: () => void) {
    this.root.name = 'Tech Press paparazzi drone'
    this.root.visible = false
    scene.add(this.root)
    const graphite = new T.MeshStandardMaterial({ color: 0x222a32, metalness: .48, roughness: .42 })
    const pearl = new T.MeshStandardMaterial({ color: 0xd9e7ed, metalness: .27, roughness: .39 })
    const orange = new T.MeshStandardMaterial({ color: 0xff5b23, emissive: 0x4d1108, roughness: .58 })
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) =>
      new T.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z)
    const dark: T.BufferGeometry[] = [
      box(.45, .15, .57, 0, .013, 0),
      box(.24, .16, .19, 0, -.15, .24),
      box(.1, .1, .12, 0, -.08, .18),
    ]
    const rings: T.BufferGeometry[] = []
    const accents: T.BufferGeometry[] = []
    for (const x of hubs) {
      for (const z of hubs) {
        dark.push(box(.07, .064, .52, x * .58, 0, z * .58, x * z > 0 ? Math.PI / 4 : -Math.PI / 4))
        dark.push(new T.CylinderGeometry(.098, .08, .12, 12).translate(x, .046, z))
        rings.push(new T.TorusGeometry(.248, .016, 5, 24).rotateX(Math.PI / 2).translate(x, .11, z))
        accents.push(box(.093, .031, .043, x, .035, z + Math.sign(z) * .102))
      }
    }
    this.root.add(new T.Mesh(mergeGeometries(dark), graphite), new T.Mesh(mergeGeometries(accents), orange))
    this.root.add(new T.Mesh(mergeGeometries([
      ...rings, new T.SphereGeometry(1, 16, 8).scale(.245, .10, .32).translate(0, .10, -.014),
    ]), pearl))
    const lens = new T.Mesh(new T.CylinderGeometry(.072, .084, .063, 16).rotateX(Math.PI / 2),
      new T.MeshStandardMaterial({ color: 0x131b37, emissive: 0x172054, metalness: .55, roughness: .18 }))
    lens.position.set(0, -.15, .353)
    this.tally = new T.Mesh(new T.SphereGeometry(.044, 10, 6), new T.MeshBasicMaterial({ color: 0x6a110b }))
    this.tally.position.set(.135, .099, .258)
    this.burst.position.set(-.13, .07, .29)
    this.burst.visible = false
    this.root.add(lens, this.tally, this.burst)
    this.rotors = new T.InstancedMesh(mergeGeometries([
      box(.438, .012, .038, 0, 0, 0), box(.049, .012, .422, 0, 0, 0),
    ]), graphite, 4)
    this.rotors.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.rotors.frustumCulled = false
    this.root.add(this.rotors)
  }

  hide() {
    this.root.visible = this.burst.visible = false
    this.flash = this.burstLeft = 0
  }

  update(dt: number, stars: number, suppressed: boolean, player: T.Vector3, yaw: number, speed: number) {
    if (suppressed || stars < 3) {
      this.hide()
      return
    }
    if (!this.root.visible) {
      this.clock = 0
      this.heading = yaw
      this.untilFlash = .85
      this.root.visible = true
    }
    this.clock += dt
    this.heading = turn(this.heading, yaw, 5, dt)
    const angle = 1.12 + this.clock * 1.36
    const side = Math.sin(angle) * 3.4
    const lead = 3.8 + Math.cos(angle) * 1.4 + Math.min(2.1, Math.abs(speed) * .085)
    const c = Math.cos(this.heading), s = Math.sin(this.heading)
    const at = this.root.position
    at.set(player.x + s * lead + c * side, player.y, player.z - c * lead + s * side)
    at.y = Math.max(this.ground(at) + 1.9, player.y + 2.65) + Math.sin(angle * 2.1) * .20
    this.root.lookAt(this.aim.copy(player).setY(player.y + 1.25))
    this.tally.material.color.setHex(this.clock % .76 < .31 ? 0xff1710 : 0x62110a)
    let i = 0
    for (const x of hubs) {
      for (const z of hubs) {
        this.rotorPose.position.set(x, .109, z)
        this.rotorPose.rotation.y = this.clock * (x * z > 0 ? 42 : -42) + i
        this.rotorPose.updateMatrix()
        this.rotors.setMatrixAt(i++, this.rotorPose.matrix)
      }
    }
    this.rotors.instanceMatrix.needsUpdate = true
    this.burstLeft = Math.max(0, this.burstLeft - dt)
    this.untilFlash -= dt
    if (this.untilFlash <= 0) {
      this.untilFlash += flashInterval
      this.burstLeft = flashDuration
      this.shutter()
    }
    const pulse = (this.burstLeft / flashDuration) ** 2
    this.burst.visible = pulse > 0
    this.burst.material.opacity = pulse
    this.burst.scale.setScalar(.9 + (1 - pulse) * .45)
    this.flash = .38 * pulse
  }
}
