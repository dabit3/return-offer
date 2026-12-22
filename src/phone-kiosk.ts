import * as T from 'three'
import { label, Scenery } from './scenery'

const ink = '#142732', mint = '#65f3bb', gold = '#ffcf58', coral = '#ff815e'
export type KioskState = 'ringing' | 'connected' | 'risk' | 'closed'

export function floorRing(color = gold) {
  const ring = new T.Mesh(new T.RingGeometry(.8, .94, 48), new T.MeshBasicMaterial({ color }))
  ring.rotation.x = -Math.PI / 2
  return ring
}

export function phoneKiosk(name: string) {
  const root = new T.Group()
  const booth = new Scenery()
  booth.box([0, .06, 0], [1.24, .12, .74], ink)
  booth.box([0, 1.05, -.22], [1.02, 2, .12], '#214843')
  for (const x of [-.56, .56]) {
    booth.box([x, 1.14, 0], [.1, 2.16, .56], ink)
    booth.box([x, 1.14, .29], [.05, 2.08, .03], gold)
  }
  booth.box([0, 2.32, .02], [1.36, .4, .72], ink)
  booth.box([0, 1.32, -.08], [.52, .7, .18], '#dfe8e4')
  booth.box([.08, 1.42, .02], [.24, .16, .02], '#1c3340')
  for (let i = 0; i < 9; i++) booth.box([(i % 3) * .08, 1.22 - Math.floor(i / 3) * .08, .02], [.05, .05, .02], ink)
  const sign = label(1.3, .33, 512, (ctx, w, h) => {
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + Math.floor(h * .68) + 'px sans-serif'
    ctx.fillText(name, w / 2, h * .53, w * .92)
  })
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(.65)
  sign.position.set(0, 2.32, .39)
  const receiver = new Scenery()
  receiver.box([0, 0, 0], [.07, .4, .06], coral)
  for (const y of [-.17, .17]) receiver.box([0, y, .04], [.1, .1, .1], coral)
  const handset = receiver.buildMerged()
  handset.position.set(-.17, 1.34, .06)
  const light = new T.MeshBasicMaterial({ color: gold })
  const beacon = new T.Mesh(new T.SphereGeometry(.12, 16, 10), light)
  beacon.position.set(0, 2.6, .02)
  const target = floorRing()
  root.add(booth.buildMerged(), sign, handset, beacon, target)

  function animate(time: number, state: KioskState) {
    const color = state === 'risk' ? coral : state === 'connected' ? mint : state === 'closed' ? '#40545c' : gold
    light.color.set(color)
    target.material.color.set(color)
    target.visible = state !== 'closed'
    handset.visible = state !== 'connected'
    // Two short rings, then a pause.
    const beat = time % 1.6
    const shake = (state === 'ringing' || state === 'risk') && beat < .8 && beat % .4 < .28
    handset.rotation.z = shake ? Math.sin(time * 70) * .13 : 0
    beacon.scale.setScalar(shake ? 1.45 : 1)
  }
  return { root, target, animate }
}
