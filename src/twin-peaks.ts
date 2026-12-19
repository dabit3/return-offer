import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Controls } from './controls'
import { bearing, clamp, damp, distance, offset, randomSource } from './math'
import type { Point } from './math'
import { label, Scenery } from './scenery'
import type { Line, Sound } from './sound'

const center = { x: 292, z: 576 }
const radius = 19.35
const heading = .815
const viewer = offset(center, heading, radius - 1.48)
const downtown = bearing(viewer, { x: 4678.6, z: -3308 })
const eyeHeight = 1.565
const skylinePitch = -.014
export const headshotSpot = offset(center, .44, radius - 1.6)
const tripodSpot = offset(headshotSpot, .44, -2.15)

export const founderLines: Line[] = [
  { speaker: 'Stealth Founder', text: 'Could you move half a step? You’re blocking my addressable skyline.', audio: '', duration: 3.9 },
  { speaker: 'Stealth Founder', text: 'I need it to say “I just raised a seed round,” without being legally discoverable.', audio: '', duration: 4.6 },
  { speaker: 'Stealth Founder', text: 'No product yet. But I do have a headshot in three aspect ratios.', audio: '', duration: 4.1 },
]

export function nearHeadshots(p: Point & { y: number }, elevation: number) {
  return Math.abs(p.y - elevation) < .65 && distance(p, headshotSpot) < 3.65
}

function portraitTripod() {
  const rig = new Scenery()
  const charcoal = 0x202831, silver = 0x96a0a5
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3
    rig.tube([Math.sin(a) * .38, .03, Math.cos(a) * .38], [0, 1.22, 0], .018, silver)
  }
  rig.tube([0, .88, 0], [0, 1.56, 0], .022, charcoal)
  rig.box([0, 1.55, -.03], [.117, .216, .031], charcoal)
  rig.box([0, 1.55, -.05], [.103, .188, .01], 0x72bbdd)
  rig.box([-.034, 1.62, -.014], [.028, .028, .012], 0x091014)
  const root = rig.build()
  const ring = new T.Mesh(new T.TorusGeometry(.165, .019, 9, 36), new T.MeshBasicMaterial({ color: 0xffecd5 }))
  ring.position.set(0, 1.55, .022)
  root.add(ring)
  return { root, ring }
}

// A curved parapet with continuous fieldstone and individual coping slabs.
function parapet(assets: Assets, collision: Collision) {
  const stone = new T.MeshStandardMaterial({
    map: assets.textures.chert, normalMap: assets.textures.relief, roughness: .94,
  })
  const group = new T.Group()
  const start = -.56, end = 1.427
  const angle = end - start
  const cap = new Scenery()
  const random = randomSource(1699)
  for (const side of [-1, 1]) {
    const r = radius + side * .265
    const geometry = new T.CylinderGeometry(r, r, 1.35, 76, 1, true, Math.PI - end, angle)
    if (side < 0) {
      geometry.scale(-1, 1, 1).rotateY(-start - end)
      geometry.computeVertexNormals()
    }
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * r * angle / 3.4, .31 + uv.getY(i) * 1.35 / 3.4)
    }
    const wall = new T.Mesh(geometry, stone)
    wall.position.y = .075
    wall.castShadow = wall.receiveShadow = true
    group.add(wall)
  }
  const count = 48
  const width = 2 * Math.tan(angle / (2 * count)) * radius
  for (let i = 0; i < count; i++) {
    const yaw = start + angle * (i + .5) / count
    const { x, z } = offset({ x: 0, z: 0 }, yaw, radius)
    const shade = .84 + .24 * random()
    cap.box([x, .795, z], [width - .007, .118, .601], new T.Color(0xb1aba0).multiplyScalar(shade), -yaw)
    cap.box([x, .72, z], [width + .018, .042, .555], 0x665e53, -yaw)
  }
  for (const yaw of [start, end]) {
    const { x, z } = offset({ x: 0, z: 0 }, yaw, radius)
    cap.box([x, .37, z], [.13, .84, .57], 0x827767, -yaw)
  }
  group.add(cap.build(new T.MeshStandardMaterial({ map: assets.textures.cliff, color: new T.Color(3.5, 3.6, 3.7), roughness: .89 })))
  const section = angle / 16
  for (let i = 0; i < 16; i++) {
    const a = start + section * (i + .5)
    const p = offset(center, a, radius - .02)
    collision.objects.add({ ...p, yaw: a, halfLength: .295, radius: section * radius / 2 + .06, height: .86 })
  }
  return group
}

function telescope() {
  const metal = new Scenery()
  const green = 0x355a55, black = 0x272c2d, silver = 0xd5d4cc, brass = 0xbe945a
  metal.cylinder([0, .041, 0], .26, .09, black)
  metal.cylinder([0, .102, 0], .188, .045, green)
  metal.cylinder([0, .64, 0], .088, 1.1, green)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    metal.cylinder([.212 * Math.cos(a), .092, .212 * Math.sin(a)], .014, .026, silver)
  }
  for (const y of [.139, .18, .244, .913, .951, 1.17]) {
    metal.cylinder([0, y, 0], .106, .023, y === .951 ? brass : black)
  }
  metal.cylinder([0, 1.22, 0], .142, .08, green)
  metal.sphere([0, 1.29, 0], [.211, .085, .084], green)
  metal.tube([-.242, eyeHeight, 0], [.242, eyeHeight, 0], .037, silver)
  for (const side of [-1, 1]) {
    const x = side * .21
    metal.tube([side * .149, 1.302, 0], [x, eyeHeight, 0], .034, green)
    metal.tube([x, eyeHeight, 0], [1.13 * x, eyeHeight, 0], .082, green)
    metal.tube([x, 1.47, 0], [x * 1.33, 1.44, .127], .022, silver)
    metal.tube([x * 1.33, 1.44, .12], [x * 1.33, 1.27, .18], .024, black)
    metal.tube([x * .35, eyeHeight, -.1], [x * .35, eyeHeight, -.264], .061, green)
    metal.tube([x * .35, eyeHeight, -.26], [x * .35, eyeHeight, -.269], .047, 0x14354b)
    metal.tube([x * .223, eyeHeight, .193], [x * .223, eyeHeight, .253], .039, brass)
    metal.tube([x * .223, eyeHeight, .248], [x * .223, eyeHeight, .28], .038, black)
    metal.tube([x * .223, eyeHeight, .28], [x * .223, eyeHeight, .282], .021, 0x24546a)
    for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6
      const y = eyeHeight + Math.sin(a) * .061
      const z = Math.cos(a) * .061
      metal.tube([x * 1.12, y, z], [x * 1.157, y, z], .006, brass)
    }
    for (let j = 0; j < 10; j++) {
      const y = 1.426 - j * .015
      const z = .125 + j * .0053
      metal.tube([x * 1.33, y, z], [x * 1.33, y - .005, z + .002], .026, 0x404746)
    }
  }
  metal.box([0, 1.052, .093], [.153, .168, .055], black)
  const body = metal.build(new T.MeshStandardMaterial({ metalness: .43, roughness: .33 }))
  const casing = new T.SphereGeometry(1, 40, 28)
  const enamel = new T.MeshStandardMaterial({ color: green, metalness: .39, roughness: .34 })
  const steel = new T.MeshStandardMaterial({ color: silver, metalness: .79, roughness: .24 })
  const head = new T.Mesh(casing, steel)
  head.position.y = eyeHeight
  head.scale.set(.196, .211, .195)
  const face = new T.Mesh(casing, enamel)
  face.position.set(0, eyeHeight, .081)
  face.scale.set(.165, .172, .154)
  head.castShadow = head.receiveShadow = face.castShadow = face.receiveShadow = true
  body.add(head, face)
  const plate = label(.138, .15, 256, (c, w, h) => {
    c.fillStyle = '#272d2d'
    c.fillRect(0, 0, w, h)
    c.fillStyle = c.strokeStyle = '#e4d6ba'
    c.lineWidth = 6
    c.strokeRect(5, 5, w - 10, h - 10)
    c.textAlign = 'center'
    c.font = '600 30px Inter'
    c.fillText('TWIN PEAKS', w / 2, 59)
    c.font = '600 62px "Barlow Condensed"'
    c.fillText('4 – 12×', w / 2, 145)
    c.font = '600 22px Inter'
    c.fillText('FREE TO USE', w / 2, 208)
    c.fillText('SAN FRANCISCO', w / 2, 240)
  })
  plate.position.set(0, 1.052, .121)
  body.add(plate)
  body.rotation.y = -downtown
  return body
}

export class TwinPeaks {
  readonly root = new T.Group()
  private elevation: number
  private tourist: Actor
  private tripod = portraitTripod()
  private shutterTime = 0
  private yaw = downtown
  private pitch = skylinePitch
  private zoom = 4
  private targetZoom = 4

  constructor(city: City, assets: Assets, collision: Collision) {
    this.elevation = city.ground(viewer)
    const wall = parapet(assets, collision)
    wall.position.set(center.x, city.ground(center), center.z)
    const scope = telescope()
    scope.position.set(viewer.x, this.elevation, viewer.z)
    this.root.add(wall, scope)
    collision.objects.add({ ...viewer, yaw: downtown, radius: .24, halfLength: .24, height: 1.79 })
    this.tourist = new Actor(assets, 'kyle')
    const portraitYaw = bearing(headshotSpot, tripodSpot)
    this.tourist.place(city, headshotSpot, portraitYaw)
    this.tourist.pose('wave', 0, 0, .58)
    this.tourist.animate(.016)
    this.tripod.root.position.set(tripodSpot.x, city.ground(tripodSpot), tripodSpot.z)
    this.tripod.root.rotation.y = Math.PI - portraitYaw
    this.tourist.root.visible = this.tripod.root.visible = false
    this.root.add(this.tourist.root, this.tripod.root)
  }

  near(p: T.Vector3) {
    return Math.abs(p.y - this.elevation) < .22 && distance(p, viewer) < 2.05 && distance(p, center) < radius
  }

  headshots(p: T.Vector3, sound: Sound) {
    if (!this.near(p) && nearHeadshots(p, this.tourist.position.y)) return {
      title: 'Stealth Founder', goal: 'Twin Peaks · LinkedIn headshots', prompt: 'Photobomb the headshot',
      interact: () => {
        this.shutterTime = .22
        sound.play('take', .6)
        sound.say(...founderLines)
      },
    }
  }

  updateTourist(p: T.Vector3, dt: number, sound: Sound) {
    const nearby = distance(p, headshotSpot) < 60
    this.tourist.root.visible = this.tripod.root.visible = nearby
    if (!nearby) return
    const talking = sound.line?.speaker === 'Stealth Founder'
    if (talking) this.tourist.pose('talk')
    else this.tourist.pose('wave', .22, 0, .58)
    this.tourist.animate(dt, sound, talking ? p : tripodSpot)
    this.shutterTime = Math.max(0, this.shutterTime - dt)
    this.tripod.ring.scale.setScalar(this.shutterTime ? 1.16 : 1)
  }

  reset() {
    this.yaw = downtown
    this.pitch = skylinePitch
    this.zoom = this.targetZoom = 4
  }

  aim(camera: T.PerspectiveCamera, controls: Controls, dt: number) {
    this.targetZoom = clamp(this.targetZoom + dt * 4 * controls.forward - controls.zoom, 4, 12)
    this.zoom = damp(this.zoom, this.targetZoom, 6.8, dt)
    const turn = controls.turn + controls.side
    const dx = (controls.lookX + 1.7 * dt * turn) / this.zoom
    this.yaw = clamp(this.yaw + dx, -.72, 2.31)
    this.pitch = clamp(this.pitch - controls.lookY / this.zoom, -.27, .115)
    const p = offset(viewer, this.yaw, .41)
    camera.position.set(p.x, this.elevation + eyeHeight, p.z)
    camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ')
    camera.fov = 54 / this.zoom * Math.max(1, 1 / camera.aspect)
    camera.updateProjectionMatrix()
  }

  get reading() {
    return { bearing: (360 + this.yaw * 180 / Math.PI) % 360, power: this.zoom }
  }
}
