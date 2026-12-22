import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { Courier } from './courier'
import { lensTan, robotHalf, screenAt, square, tripod, type KeynoteShot, type Spot } from './keynote-shot'
import { bearing, offset, turn, type Point } from './math'
import { Scenery } from './scenery'

const navy = 0x15243a, steel = 0x76889b, gold = 0xffc33d, lavender = 0xb49cff, mint = 0x61ffbe, red = 0xff3148
const ringRadius = .84

function robot(assets: Assets, assigned: boolean) {
  const courier = new Courier(assets)
  const color = assigned ? gold : lavender
  courier.bag.scale.multiplyScalar(1.35)
  courier.bag.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    const material = (node.material as T.MeshStandardMaterial).clone()
    material.color?.set(color)
    material.emissive?.set(color)
    material.emissiveIntensity = .3
    node.material = material
  })
  const ring = new T.Mesh(new T.RingGeometry(.72, ringRadius, 40),
    new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = .05
  courier.root.add(ring)
  courier.signal(assigned ? 'keynote' : 'keynoteCopy')
  return courier
}

function cameraRig() {
  const parts = new Scenery()
  for (const [x, z] of [[-.42, .3], [.42, .3], [0, -.46]] as const) parts.tube([x, 0, z], [0, 1.2, 0], .024, navy)
  parts.cylinder([0, 1.22, 0], .1, .07, steel)
  const rig = parts.build()
  parts.box([0, 0, .06], [.25, .27, .52], navy)
  parts.tube([0, 0, -.2], [0, 0, -.46], .1, 0x0b121c)
  parts.tube([0, 0, -.46], [0, 0, -.48], .083, 0x79c8ff)
  parts.box([0, .19, .06], [.05, .05, .36], steel)
  const head = parts.build()
  head.position.y = 1.42
  rig.add(head)
  const tally = new T.Mesh(new T.BoxGeometry(.09, .06, .04), new T.MeshBasicMaterial({ toneMapped: false }))
  tally.position.set(0, .17, .33)
  head.add(tally)
  rig.position.set(tripod.side, 0, -tripod.forward)
  return { rig, head, tally }
}

export function keynoteStage(station: T.Group, panel: T.Mesh, assets: Assets, city: City, yaw: number, world: (spot: Spot) => Point) {
  const height = (spot: Spot) => city.ground(world(spot)) - station.position.y
  const place = (object: T.Object3D, spot: Spot) => object.position.set(spot.side, height(spot), -spot.forward)

  // Lay the runway on the plaza's gentle fall instead of floating one end of it.
  const deck = new T.Group()
  const middle = { forward: square.forward, side: 0 }
  place(deck, middle)
  const pitch = Math.atan2(height({ forward: square.forward + 2.5, side: 0 }) - height({ forward: square.forward - 2.5, side: 0 }), 5)
  const roll = Math.atan2(height({ ...middle, side: 9 }) - height({ ...middle, side: -9 }), 18)
  deck.rotation.set(pitch, 0, roll, 'YXZ')
  const parts = new Scenery()
  parts.box([0, -.09, 0], [20, .22, 5], navy)
  for (const z of [-2.44, 2.44]) parts.box([0, .023, z], [20, .012, .1], 0x7ce0ff)
  deck.add(parts.build())
  const paint = new T.MeshBasicMaterial({ toneMapped: false })
  for (const x of [-1, 1]) {
    parts.box([x * square.halfWidth, .03, 0], [.13, .012, 4], 0xffffff)
    parts.box([0, .03, x * square.halfDepth], [square.halfWidth * 2, .012, .13], 0xffffff)
  }
  const frame = parts.build(paint, false)
  deck.add(frame)
  station.add(deck)

  const wall = { forward: screenAt.forward, side: 0 }
  const base = height(wall)
  panel.scale.setScalar(2.9)
  panel.position.set(0, base + 2.2, -screenAt.forward + .1)
  parts.box([0, base + 2.2, -screenAt.forward - .02], [6.62, 3.42, .18], navy)
  for (const x of [-3.42, 3.42]) {
    parts.box([x, base + 2.1, -screenAt.forward], [.16, 4.5, .22], steel)
    parts.box([x, base + .06, -screenAt.forward + .2], [.5, .12, 1.3], navy)
    parts.box([x, base + 4.42, -screenAt.forward + .12], [.42, .26, .34], 0xffedba)
  }
  parts.box([0, .98, -.1], [.52, .06, .42], gold)
  station.add(parts.build())
  const button = new T.Mesh(new T.CylinderGeometry(.15, .17, .09, 28), new T.MeshStandardMaterial({ roughness: .4 }))
  station.add(button)
  const camera = cameraRig()
  station.add(camera.rig)

  // Subdivided so it can lie on the sloping plaza and the deck instead of cutting through them.
  const reach = 10, rows = 10
  // Drawn just inside the judged lens, so a clean shot never shows the copy's ring touching the cone.
  const inset = ringRadius * Math.hypot(1, lensTan.walk) - robotHalf + .1
  const wedge = new T.PlaneGeometry(2, 1, rows, rows)
  const wedgeUv = wedge.getAttribute('uv'), wedgeAt = wedge.getAttribute('position')
  function drape(shot: KeynoteShot) {
    const sin = Math.sin(shot.yaw), cos = Math.cos(shot.yaw)
    for (let i = 0; i < wedgeAt.count; i++) {
      const along = wedgeUv.getY(i) * reach, across = (wedgeUv.getX(i) * 2 - 1) * Math.max(0, along * lensTan.walk - inset)
      const spot = { forward: shot.eye.forward + along * cos - across * sin, side: shot.eye.side + along * sin + across * cos }
      wedgeAt.setXYZ(i, spot.side, height(spot) + .14, -spot.forward)
    }
    wedgeAt.needsUpdate = true
  }
  const cone = new T.Mesh(wedge, new T.MeshBasicMaterial({
    transparent: true, opacity: .34, depthWrite: false, toneMapped: false, side: T.DoubleSide,
  }))
  cone.frustumCulled = false
  station.add(cone)

  // Shows where the copy is while the screen hides it.
  const marker = new T.Mesh(new T.ConeGeometry(.42, .7, 4),
    new T.MeshBasicMaterial({ color: lavender, toneMapped: false, depthTest: false, transparent: true }))
  marker.rotation.x = Math.PI
  marker.renderOrder = 10
  station.add(marker)

  const pair = { gold: robot(assets, true), copy: robot(assets, false) }
  const last = { gold: { forward: 0, side: 0 }, copy: { forward: 0, side: 0 } }
  station.add(pair.gold.root, pair.copy.root)

  function snap(shot: KeynoteShot) {
    for (const name of ['gold', 'copy'] as const) {
      Object.assign(last[name], shot[name])
      pair[name].root.rotation.y = 0
    }
  }

  function update(dt: number, time: number, shot: KeynoteShot, lens: boolean, curtain?: Spot) {
    const live = shot.live && !shot.issue
    for (const name of ['gold', 'copy'] as const) {
      const spot = name === 'copy' && curtain || shot[name]
      const { root } = pair[name], before = last[name]
      const moved = Math.hypot(spot.forward - before.forward, spot.side - before.side)
      place(root, spot)
      // Courier fronts face local +z. Turn toward the camera when parked.
      const to = moved > .002 ? bearing({ x: before.side, z: -before.forward }, { x: spot.side, z: -spot.forward }) : Math.PI
      root.rotation.y = -turn(-root.rotation.y + Math.PI, to, moved > .002 ? 7 : 4, dt) + Math.PI
      pair[name].animate(time + (name === 'copy' ? 1 : 0), dt ? moved / dt : 0, 0)
      Object.assign(before, spot)
    }
    pair.copy.signal(shot.dodging ? 'escape' : 'keynoteCopy')
    const marked = shot.kind === 'block' || shot.kind === 'cut'
    frame.visible = marked
    paint.color.set(shot.trespass ? red : shot.live && !shot.incoming ? mint : gold)
    marker.visible = shot.sneaking
    if (marker.visible) {
      place(marker, shot.copy)
      marker.position.y += 2 + Math.sin(time * 9) * .12
    }
    cone.visible = shot.kind === 'walk'
    if (cone.visible) {
      drape(shot)
      ;(cone.material as T.MeshBasicMaterial).color.set(!shot.issue ? mint : shot.live && shot.issue === 'Two robots' ? red : gold)
    }
    camera.rig.visible = !lens && shot.kind !== 'walk'
    camera.head.rotation.y = -shot.yaw
    ;(camera.tally.material as T.MeshBasicMaterial).color.set(live ? red : 0x31404f)
    const pressed = shot.kind === 'cut' && shot.onAir
    button.position.set(0, pressed ? 1.02 : 1.05, -.1)
    const material = button.material as T.MeshStandardMaterial
    material.color.set(red)
    material.emissive.set(red)
    material.emissiveIntensity = pressed ? 1.6 : .25
  }

  return { snap, update, lensHeight: (spot: Spot) => city.ground(offset(station.position, yaw, spot.forward, spot.side)) + 1.42 }
}
