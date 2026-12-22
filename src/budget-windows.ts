import * as T from 'three'
import type { Actor } from './actors'
import { clamp, damp } from './math'
import { gripBar } from './reach'
import { label, Scenery } from './scenery'

const ink = '#142732', mint = '#65f3bb', gold = '#ffcf58', coral = '#ff815e'

function sign(width: number, height: number, text: string, color = gold) {
  const face = label(width, height, 768, (ctx, w, h) => {
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + Math.floor(h * .7) + 'px sans-serif'
    ctx.fillText(text, w / 2, h * .53, w * .91)
  })
  face.material.emissiveMap = face.material.map
  face.material.emissive.setScalar(.65)
  return face
}

export function reportBanner() {
  return sign(4.9, .53, '100% of staffed windows staffed.', mint)
}

function headset() {
  const kit = new Scenery()
  kit.solid(new T.TorusGeometry(.19, .029, 8, 24, Math.PI), [0, -.19, 0], [1, 1, 1], gold)
  for (const side of [-1, 1]) {
    kit.sphere([side * .18, -.21, 0], [.067, .1, .09], ink)
    kit.sphere([side * .228, -.21, 0], [.03, .076, .074], gold)
  }
  kit.tube([.225, -.21, 0], [.1, -.28, -.19], .013, gold)
  kit.sphere([.1, -.28, -.19], [.045, .032, .032], ink)
  return kit.buildMerged()
}

function token() {
  const chip = new Scenery()
  chip.cylinder([0, 0, 0], .16, .06, gold)
  chip.cylinder([0, 0, 0], .125, .065, ink)
  chip.box([0, 0, 0], [.043, .07, .17], gold)
  chip.box([0, 0, 0], [.17, .07, .043], gold)
  return chip.buildMerged()
}

export class HandProp {
  private grip?: ReturnType<typeof gripBar>
  private held = new T.Group()

  carry(runner: Actor, items: T.Object3D[]) {
    this.remove(runner)
    if (!items.length) return
    this.grip ??= gripBar(runner.model, 'Right', new T.Vector3())
    runner.root.add(this.held)
    this.held.position.set(.38, 1.06, -.32)
    for (const [i, item] of items.entries()) {
      this.held.add(item)
      item.position.set(0, -i * .09, 0)
    }
    runner.rightGrip = () => this.grip!(this.held)
  }

  remove(runner: Actor) {
    if (this.held.parent) runner.rightGrip = undefined
    this.held.removeFromParent()
    this.held.clear()
  }
}

export class BudgetKit extends HandProp {
  readonly headset = headset()
  readonly tokens = [token(), token()]
}

export function serviceWindow(team: string, customers: readonly string[]) {
  const root = new T.Group()
  const counter = new Scenery()
  counter.box([0, .44, 0], [3.4, .98, 1], ink)
  counter.box([0, .95, 0], [3.53, .1, 1.16], '#eed6ae')
  counter.box([0, 1.69, -.5], [3.4, 1.62, .1], '#214843')
  for (const x of [-1.64, 1.64]) {
    counter.box([x, 1.7, .3], [.12, 1.66, .13], gold)
    counter.box([x, .46, .51], [.06, .88, .04], '#bd9b60')
  }
  for (const y of [.12, .78, 2.29, 2.93]) {
    counter.box([0, y, y > 1 ? .61 : .51], [y > 1 ? 3.64 : 3.4, .045, .05], gold)
  }
  counter.box([0, 2.61, 0], [3.64, .62, 1.24], ink)
  const shutter = new Scenery()
  for (let i = 0; i < 10; i++) shutter.box([0, -.065 - i * .13, 0], [3.14, .12, .065], '#55737b')
  const blind = shutter.buildMerged()
  blind.position.set(0, 2.3, .32)
  const heading = sign(3.5, .59, team.toUpperCase(), '#ffffff')
  heading.position.set(0, 2.61, .63)
  const names = customers.map(name => sign(2.45, .62, name))
  for (const name of names) name.position.set(.31, 1.69, .4)
  const faces = {
    fund: sign(3, .6, 'STAFF HERE'),
    covered: sign(3, .6, 'STAFFED', mint),
    miles: sign(3, .6, 'DELIVERED', mint),
    waiting: sign(3, .6, 'WAITING', coral),
    open: sign(3, .6, 'HEADSET'),
  }
  for (const face of Object.values(faces)) face.position.set(0, .45, .515)
  const light = new T.MeshBasicMaterial({ color: gold })
  const ring = new T.Mesh(new T.RingGeometry(.19, .285, 64), light)
  ring.position.set(-1.21, 1.69, .41)
  ring.rotation.z = Math.PI / 2
  const target = new T.Mesh(new T.RingGeometry(.84, .96, 48), new T.MeshBasicMaterial({ color: gold }))
  target.rotation.x = -Math.PI / 2
  target.position.z = 1.78
  root.add(counter.buildMerged(), blind, heading, ring, target, ...names, ...Object.values(faces))
  let raised = false

  function display(state: 'covered' | 'open' | 'miles' | 'waiting', wave: number, funding: boolean, report: boolean) {
    raised = state === 'covered' || state === 'miles'
    const current = funding && !raised ? faces.fund : faces[state]
    heading.visible = !report
    for (const face of Object.values(faces)) face.visible = !report && current === face
    names.forEach((name, i) => {
      name.visible = !report && !funding && wave === i
      if (raised) name.position.set(0, 1.43, -.38)
      else name.position.set(.31, 1.69, .4)
    })
    ring.visible = !funding && state === 'open'
    target.visible = funding || state === 'open'
  }

  function animate(dt: number, remaining: number) {
    blind.scale.y = damp(blind.scale.y, raised ? .04 : 1, 9, dt)
    const fraction = clamp(remaining, 0, 1)
    ring.geometry.setDrawRange(0, Math.ceil(fraction * 64) * 6)
    light.color.set(fraction < .35 ? coral : gold)
  }

  return { root, target, display, animate }
}
