import * as T from 'three'
import { Scenery } from './scenery'

// Deck coordinates: the pagers are on the far rail, the crossed feeds on the near one.
export const rail = 2.15
export const gate = 5.5
export const circuits = [
  { owner: 'Kim', alert: 'Jobs', post: -3.6, box: 0 },
  { owner: 'Toni', alert: 'Audit', post: 0, box: 3.6 },
  { owner: 'Dev', alert: 'Outage', post: 3.6, box: -3.6 },
]
const amber = '#ffc440'
const fault = '#ff4435'
const mint = '#26ffb4'
const dark = '#142433'

export function nextPosts(backups: number[], lost: number) {
  const posts = circuits.map((_, i) => i)
  if (lost < 0) return { options: posts.filter(i => backups[i] < 0), swap: false }
  const others = posts.filter(i => i !== lost)
  const free = others.filter(i => !backups.includes(i))
  return { options: free.length ? free : others, swap: !free.length }
}

const chevron = new T.ShapeGeometry(new T.Shape()
  .moveTo(-0.16, 0.33).lineTo(0.18, 0).lineTo(-0.16, -0.33)
  .lineTo(-0.16, -0.1).lineTo(-0.05, 0).lineTo(-0.16, 0.1).closePath())

function panel(width: number, name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(new T.PlaneGeometry(width, width / 2), new T.MeshBasicMaterial({ map }))
  const arrows = [-1, 1].map(side => {
    const outline = new T.Mesh(chevron, new T.MeshBasicMaterial({ color: dark }))
    const fill = new T.Mesh(chevron, new T.MeshBasicMaterial({ color: amber }))
    fill.position.z = 0.015
    fill.scale.setScalar(0.73)
    outline.rotation.z = side > 0 ? Math.PI : 0
    outline.add(fill)
    mesh.add(outline)
    return outline
  })
  function point(time: number) {
    const x = width / 2 + 0.29 + 0.09 * Math.cos(time * 7)
    arrows[0].position.set(-x, 0, 0.05)
    arrows[1].position.set(x, 0, 0.05)
  }
  function paint(color: string, status: string, active: boolean) {
    for (const arrow of arrows) arrow.visible = active
    point(0)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 512, 256)
    ctx.fillStyle = active ? '#fff6cc' : dark
    ctx.fillRect(9, 9, 494, 153)
    ctx.textAlign = 'center'
    ctx.font = '800 141px "Barlow Condensed", sans-serif'
    ctx.fillStyle = active ? dark : '#ffffff'
    ctx.fillText(name.toUpperCase(), 256, 135, 476)
    ctx.font = '800 70px "Barlow Condensed", sans-serif'
    ctx.fillStyle = dark
    ctx.fillText(status.toUpperCase(), 256, 234, 484)
    map.needsUpdate = true
  }
  return { mesh, paint, point }
}

function hardware(frame: Scenery, root: T.Group, { post, box, alert, owner }: typeof circuits[number]) {
  const upper = panel(2.1, owner)
  upper.mesh.position.set(post, 1.62, -rail + 0.16)
  upper.mesh.rotation.x = -0.46
  const lower = panel(1.82, alert)
  lower.mesh.position.set(box, 0.58, rail)
  lower.mesh.rotation.x = -0.95
  const beacon = new T.Mesh(new T.CylinderGeometry(0.12, 0.15, 0.23, 12), new T.MeshBasicMaterial())
  beacon.position.set(post, 2.26, -rail - 0.13)
  root.add(upper.mesh, lower.mesh, beacon)
  frame.box([post, 0.09, -rail], [1.62, 0.18, 0.86], dark)
  frame.box([post, 0.64, -rail], [1.25, 1.1, 0.58], '#345064')
  frame.box([post, 1.57, -rail + 0.06], [2.21, 1.15, 0.19], dark, 0, -0.46)
  frame.box([box, 0.18, rail], [1.93, 0.36, 0.93], dark)
  frame.box([box, 0.5, rail - 0.06], [1.94, 1.02, 0.18], '#35464f', 0, -0.95)
  for (const side of [-1, 1]) {
    frame.tube([post + side * 0.36, 0.71, -rail + 0.28], [post + side * 0.36, 0.71, -rail + 0.43], 0.16, dark)
    frame.tube([post + side * 0.36, 0.71, -rail + 0.42], [post + side * 0.36, 0.71, -rail + 0.46], 0.11, side < 0 ? amber : mint)
    frame.box([post + side * 0.56, 0.64, -rail + 0.29], [0.05, 0.86, 0.03], '#adc2cc')
  }
  return { upper, lower, beacon }
}

const bead = new T.SphereGeometry(0.12, 12, 8)
function cable(root: T.Group, box: number, post: number, primary: boolean) {
  const side = primary ? -1 : 1
  const x = box + side * 0.34
  const end = post + side * 0.36
  const y = primary ? 0.09 : 0.19
  const bend = (end - x) * 0.04
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(x, 0.25, rail - 0.33), new T.Vector3(x, y, 1.39),
    new T.Vector3(x + bend, y, 1.17), new T.Vector3((x + end) / 2, y, 0),
    new T.Vector3(end - bend, y, -0.95), new T.Vector3(end, y, -1.23),
    new T.Vector3(end, 0.71, -rail + 0.46),
  ])
  const tube = new T.Mesh(new T.TubeGeometry(curve, 40, 0.055, 8), new T.MeshBasicMaterial())
  const light = new T.Mesh(bead, new T.MeshBasicMaterial())
  tube.add(light)
  root.add(tube)
  let reverse = false
  return {
    set(connected: boolean, failed: boolean) {
      tube.visible = connected
      reverse = primary && failed
      tube.material.color.set(reverse ? fault : primary ? '#223849' : '#009870')
      light.material.color.set(reverse ? '#fff0d3' : primary ? amber : mint)
      light.scale.setScalar(reverse ? 1.7 : 1)
    },
    animate(t: number) {
      if (tube.visible) curve.getPointAt(reverse ? 1 - t : t, light.position)
    },
  }
}

// Reuse a short chain of cylinders as the loose lead sags from Miles's hand.
function patchLead() {
  const root = new T.Group()
  const segment = new T.CylinderGeometry(0.058, 0.058, 1, 8)
  const material = new T.MeshBasicMaterial({ color: amber })
  const links = Array.from({ length: 8 }, () => new T.Mesh(segment, material))
  const plug = new T.Mesh(bead, material)
  root.add(...links, plug)
  const up = new T.Vector3(0, 1, 0)
  const start = new T.Vector3()
  const a = new T.Vector3()
  const b = new T.Vector3()
  const delta = new T.Vector3()
  function hold(hand: T.Object3D) {
    root.worldToLocal(hand.getWorldPosition(plug.position))
    a.copy(start)
    for (const [i, link] of links.entries()) {
      const t = (i + 1) / links.length
      b.lerpVectors(start, plug.position, t)
      b.y = Math.max(0.17, b.y - 3 * t * (1 - t))
      link.position.lerpVectors(a, b, 0.5)
      link.scale.y = delta.subVectors(b, a).length() + 0.035
      link.quaternion.setFromUnitVectors(up, delta.normalize())
      a.copy(b)
    }
  }
  return { root, start, hold }
}

export function buildPagerDeck() {
  const root = new T.Group()
  const frame = new Scenery()
  for (const x of [-gate, gate]) {
    for (const z of [-2.65, 2.65]) {
      frame.cylinder([x, 0.49, z], 0.09, 0.98, dark)
      frame.cylinder([x, 0.93, z], 0.1, 0.12, amber)
    }
    frame.box([x, 0.76, 0], [0.04, 0.14, 5.3], amber)
    for (let z = -2.5; z < 2.6; z += 0.38) frame.box([x, 0.76, z], [0.05, 0.13, 0.15], dark, 0, 0.41)
  }
  const terminals = circuits.map(line => hardware(frame, root, line))
  const wires = circuits.map(({ box }, i) => circuits.map(({ post }, j) => cable(root, box, post, i === j)))
  const lead = patchLead()
  root.add(frame.build(), lead.root)
  function refresh(backups: number[], lost: number, carrying: boolean) {
    const { options, swap } = nextPosts(backups, lost)
    lead.root.visible = carrying
    if (carrying) lead.start.set(circuits[lost].box + 0.34, 0.25, rail - 0.33)
    for (const [i, { upper, lower, beacon }] of terminals.entries()) {
      const failed = i === lost
      const spare = backups.indexOf(i)
      const backup = circuits[backups[i]]
      const unplug = lost < 0 && !backup
      const patch = carrying && options.includes(i)
      const pickup = failed && !carrying
      const color = failed ? fault : backup ? mint : amber
      beacon.material.color.set(color)
      const status = failed ? 'OFFLINE' : spare < 0 ? '+ SPARE' : '+ ' + circuits[spare].alert
      const action = swap ? 'SWAP HERE' : 'PATCH HERE'
      upper.paint(patch ? mint : color, unplug ? 'UNPLUG' : patch ? action : status, unplug || patch)
      lower.paint(color, failed ? carrying ? 'IN HAND' : 'TAKE CABLE' :
        circuits[i].owner + (backup ? ' + ' + backup.owner : ''), pickup)
      for (const [j, wire] of wires[i].entries()) wire.set(i === j || backups[i] === j, failed && !carrying)
    }
  }
  function animate(time: number) {
    for (const { upper, lower } of terminals) {
      upper.point(time)
      lower.point(time)
    }
    for (const row of wires) for (const wire of row) wire.animate(time % 1)
  }
  return { root, refresh, animate, hold: lead.hold }
}
