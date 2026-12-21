import * as T from 'three'
import { contact } from './actors'
import type { Assets } from './assets'
import { label, Scenery } from './scenery'
import type { XYZ } from './scenery'

const black = '#1b1a1b'
const graphite = '#343538'
const metal = '#9a9c96'
const walnut = '#71422a'
export const seatX = 1.13
export const seatZ = -7.68
export const toeIn = 0.21
export const micX = { Grinder: -1.92, Miles: -1.04, Toni: 1.04 }
export const pickupRadius = .36

function coffeeGrinder() {
  const parts = new Scenery()
  const enamel = '#e65f38'
  parts.cylinder([0, .91, 0], .36, .055, walnut)
  parts.cylinder([0, .46, 0], .058, .88, graphite)
  parts.cylinder([0, .033, 0], .29, .038, black)
  parts.box([0, .967, 0], [.34, .06, .39], black)
  parts.box([0, 1.17, -.073], [.27, .37, .2], enamel)
  parts.cylinder([0, 1.31, .033], .145, .15, enamel)
  parts.cylinder([0, 1.39, .033], .126, .04, graphite)
  parts.cylinder([0, 1.48, .033], .11, .15, '#552e1f')
  for (let i = 0; i < 25; i++) {
    parts.sphere([.112 * Math.cos(i * 2.4), 1.423 + i * .005, .033 + .112 * Math.sin(i * 2.4)],
      [.022, .015, .021], i % 2 ? walnut : '#3b2014')
  }
  parts.cylinder([0, 1.566, .033], .14, .032, black)
  parts.tube([0, 1.25, .086], [0, 1.19, .132], .039, metal)
  parts.cylinder([0, 1.064, .12], .07, .13, '#fff1d3')
  parts.cylinder([0, 1.13, .12], .062, .006, walnut)
  const cart = parts.buildMerged()
  cart.position.x = micX.Grinder
  return cart
}

function liveBoom(root: T.Group) {
  const grinder = coffeeGrinder()
  const parts = new Scenery()
  parts.cylinder([0, 1.98, 0], .023, 2, graphite)
  parts.cylinder([0, 1.08, 0], .047, .16, metal)
  parts.cylinder([0, .93, 0], .068, .24, black)
  parts.cylinder([0, .98, 0], .071, .04, '#f4a843')
  parts.cylinder([0, .76, 0], .103, .25, graphite)
  parts.sphere([0, .635, 0], [.103, .075, .103], graphite)
  const pole = parts.buildMerged()
  const cone = new T.Mesh(new T.CylinderGeometry(.055, pickupRadius, .57, 40, 1, true),
    new T.MeshBasicMaterial({ transparent: true, opacity: .22, depthWrite: false, side: T.DoubleSide, toneMapped: false }))
  cone.position.y = .285
  pole.add(cone)
  const target = new T.Mesh(new T.RingGeometry(pickupRadius - .017, pickupRadius, 64),
    new T.MeshBasicMaterial({ toneMapped: false }))
  root.add(grinder, pole, target)
  return (aim: number, x: number, locked: boolean, time: number) => {
    // Pivot above the desk, with the wide end of the cone at mouth height.
    pole.position.set(aim, 1.27, .25)
    pole.rotation.z = Math.atan2(aim + .55, 2.04)
    target.position.set(x, 1.27, .25)
    target.scale.setScalar(locked ? 1 : 1 + .055 * Math.sin(time * 8))
    target.material.color.set(locked ? 0x77ffc6 : 0xffbc47)
    cone.material.color.copy(target.material.color)
    grinder.rotation.z = x === micX.Grinder && locked ? .006 * Math.sin(time * 47) : 0
  }
}

function boom(detail: Scenery, side: number) {
  // Clamp the two spring-loaded arms to the far edge. Leave the near side open to the cameras.
  const foot: XYZ = [side * 0.43, 0.815, -0.427]
  const joint: XYZ = [side * 0.25, 1.21, -0.294]
  const cradle: XYZ = [side * 0.649, 1.074, -0.007]
  const tip: XYZ = [side * 0.788, 1.154, 0.044]
  const end: XYZ = [side * 0.591, 1.051, -0.027]
  detail.box([foot[0], 0.751, foot[2]], [0.075, 0.11, 0.078], graphite)
  detail.cylinder(foot, 0.024, 0.084, black)
  for (const [a, b] of [[foot, joint], [joint, cradle]]) {
    for (const y of [-0.016, 0.016]) {
      detail.beam([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], 0.02, graphite, 0.016)
    }
    detail.tube(a, b, 0.005, black)
    detail.sphere(b, [0.031, 0.032, 0.024], black)
    detail.sphere([b[0], b[1], b[2] + 0.019], [0.012, 0.012, 0.01], metal)
  }
  const axis = new T.Vector3(...tip).sub(new T.Vector3(...end)).normalize()
  const at = (u: number): XYZ => new T.Vector3(...end).addScaledVector(axis, u).toArray()
  detail.tube(end, at(0.149), 0.041, graphite)
  for (let i = 0; i < 6; i++) {
    detail.tube(at(0.009 + 0.007 * i), at(0.011 + 0.007 * i), 0.042, black)
  }
  detail.tube(at(0.117), at(0.138), 0.044, black)
  detail.tube(at(0.137), at(0.143), 0.047, '#8b7968')
  const pivot: XYZ = [cradle[0], cradle[1], 0.04]
  detail.tube(cradle, pivot, 0.018, black)
  detail.sphere(pivot, [0.008, 0.008, 0.005], metal)
  const foam = new T.Mesh(
    new T.CapsuleGeometry(0.048, 0.062, 8, 32),
    new T.MeshStandardMaterial({ color: '#232328', roughness: 1 }),
  )
  foam.position.set(...at(0.191))
  foam.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis)
  foam.castShadow = foam.receiveShadow = true
  const lead: XYZ[] = [
    end, [side * 0.529, 1.026, -0.069], [side * 0.472, 1.06, -0.131],
    [side * 0.274, 1.185, -0.287], [side * 0.238, 1.206, -0.322],
    [side * 0.354, 1.002, -0.411], [side * 0.433, 0.77, -0.466],
    [side * 0.342, 0.74, -0.386], [side * 0.141, 0.762, -0.218],
  ]
  const path = new T.CatmullRomCurve3(lead.map(p => new T.Vector3(...p)))
  const cable = new T.Mesh(new T.TubeGeometry(path, 51, 0.005, 6), new T.MeshStandardMaterial({ color: black }))
  cable.castShadow = true
  cable.add(foam)
  return cable
}

function studioSign() {
  const sign = label(2.03, 0.834, 1024, (c, w, h) => {
    c.fillStyle = '#142420'
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.fillStyle = '#fcba71'
    c.font = 'italic bold 111px Georgia, serif'
    c.fillText('In Residence', w / 2, 218, w - 110)
    c.font = '500 28px "IBM Plex Mono", monospace'
    c.fillStyle = '#efe2c3'
    c.fillText('M E R I D I A N    H O U S E     /     S F', w / 2, 308, w - 84)
    c.lineWidth = 3
    c.strokeStyle = '#d6a46a'
    c.strokeRect(17, 17, w - 34, h - 34)
  })
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setRGB(1.45, 1.07, 0.84)
  sign.position.set(0, 1.905, -1.892)
  return sign
}

export function studio(assets: Assets) {
  const root = new T.Group()
  root.position.z = seatZ
  const detail = new Scenery()
  const deskMics = new T.Group()
  const deskArms = new Scenery()
  const rig = new T.Group()
  const pointMic = liveBoom(rig)
  root.add(deskMics, rig)
  const oak = new T.MeshStandardMaterial({ map: assets.textures.oak, color: '#cd9671', roughness: 0.5 })
  const top = new T.Mesh(new T.BoxGeometry(1.23, 0.067, 0.91), oak)
  top.position.y = 0.708
  top.castShadow = top.receiveShadow = true
  root.add(top)
  const rug = new T.Mesh(new T.PlaneGeometry(4.96, 3.31), new T.MeshStandardMaterial({
    map: assets.textures.flatweave, roughness: 0.985,
  }))
  rug.rotation.x = -Math.PI / 2
  rug.position.y = 0.009
  rug.receiveShadow = true
  root.add(rug)
  const shadeOnDesk = (x: number, z: number, w: number, d: number) => {
    const shade = contact(w, d, 0.75)
    shade.position.set(x, 0.7424, z)
    root.add(shade)
  }
  for (const side of [-1, 1]) {
    const chair = assets.object('studiochair', 0.81, true)
    chair.rotation.y = side === -1 ? -toeIn : Math.PI + toeIn
    chair.position.set(side * (seatX - 0.078), 0.005, 0.015)
    const shade = contact(1.36, 1.36, 0.89)
    shade.position.x = chair.position.x
    root.add(chair, shade)
    deskMics.add(boom(deskArms, side))
    shadeOnDesk(side * 0.43, -0.402, 0.27, 0.167)
    shadeOnDesk(side * 0.4, 0.26, 0.255, 0.195)
    for (const z of [0.357, -0.357]) {
      detail.box([side * 0.49, 0.342, z], [0.051, 0.686, 0.048], graphite)
    }
    detail.box([side * 0.49, 0.039, 0], [0.05, 0.059, 0.749], graphite)
    const mug = side < 0 ? '#b8aaa1' : '#23514c'
    const glaze = new T.MeshStandardMaterial({ color: mug, roughness: 0.23 })
    const ceramic = new T.Mesh(new T.CylinderGeometry(0.046, 0.042, 0.109, 32), glaze)
    ceramic.position.set(side * 0.4, 0.797, 0.26)
    ceramic.castShadow = ceramic.receiveShadow = true
    root.add(ceramic)
    detail.cylinder([side * 0.4, 0.852, 0.26], 0.041, 0.002, '#251a13')
    const handle = new T.Mesh(new T.TorusGeometry(0.028, 0.006, 7, 20), glaze)
    handle.position.set(side * 0.454, 0.798, 0.26)
    handle.castShadow = true
    root.add(handle)
    // Walnut diffusers to either side of the fabric panel.
    detail.box([side * 1.79, 1.7, -2.025], [1.058, 3.4, 0.085], black)
    for (let i = 0; i < 16; i++) {
      detail.box([side * (1.309 + 0.064 * i), 1.69, -1.954], [0.044, 3.38, 0.07 + i % 3 * 0.017],
        i % 3 ? walnut : '#92603b')
    }
  }
  detail.box([0, 1.71, -2.029], [2.54, 3.42, 0.117], '#16312c')
  detail.box([0, 1.905, -1.936], [2.1, 0.904, 0.08], walnut)
  const recorder = assets.object('fieldrecorder', 0.415)
  recorder.position.set(0.079, 0.743, -0.052)
  recorder.rotation.y = Math.PI * 0.5
  root.add(recorder)
  shadeOnDesk(0.079, -0.052, 0.879, 0.528)
  shadeOnDesk(0, 0.299, 0.327, 0.182)
  const led = new T.Mesh(new T.BoxGeometry(0.065, 0.028, 0.028), new T.MeshBasicMaterial())
  led.position.set(0, 0.763, 0.299)
  detail.box([0, 0.755, 0.297], [0.147, 0.027, 0.077], graphite)
  deskMics.add(deskArms.build())
  root.add(led, detail.build(), studioSign())
  function live(on: boolean) {
    rig.visible = on
    deskMics.visible = !on
    if (on) led.material.color.setRGB(5, 0.039, 0.012)
    else led.material.color.setRGB(0.08, 0.06, 0.052)
  }
  live(false)
  return { root, live, pointMic }
}
