import * as T from 'three'
import type { Actor } from './actors'
import type { City } from './city'
import { approach, offset } from './math'
import { gripBar } from './reach'
import { label, Scenery } from './scenery'

export const tableX = 2.35
const front = 4.1
const gold = 0xffce66
const mint = 0x61ffbe
const navy = 0x142338

const coral = 0xff5b46

export interface Bid {
  x: number
  interest: number
  raised: boolean
  wants?: number
}

const questions = [['GROWTH?', 0xffce66], ['MOAT?', 0x6fc3ff], ['TEAM?', 0xff9ed8]] as const

function projector(station: T.Group) {
  const parts = new Scenery()
  parts.cylinder([0, 0.99, 0], 0.29, 0.08, navy)
  parts.cylinder([0, 1.05, 0], 0.18, 0.06, gold)
  station.add(parts.build())
  parts.box([0, 0, 0], [0.65, 0.23, 0.49], 0xe3dfd2)
  parts.box([0, -0.04, 0], [0.66, 0.1, 0.5], navy)
  parts.tube([0, 0, -0.22], [0, 0, -0.37], 0.109, navy)
  parts.tube([0, 0, -0.37], [0, 0, -0.39], 0.091, gold)
  for (let i = 0; i < 7; i++) parts.box([-0.21 + 0.035 * i, 0.117, 0], [0.016, 0.01, 0.29], navy)
  parts.cylinder([0.21, 0.12, 0.1], 0.032, 0.018, mint)
  const head = parts.build()
  head.position.y = 1.2
  station.add(head)

  const cone = new T.CylinderGeometry(0.075, 0.5, 1, 32, 1, true)
  cone.translate(0, -0.5, 0).rotateX(Math.PI / 2)
  const beam = new T.Mesh(cone, new T.MeshBasicMaterial({
    color: gold, transparent: true, opacity: 0.24, depthWrite: false, side: T.DoubleSide, toneMapped: false,
  }))
  beam.position.z = -0.39
  head.add(beam)
  const spot = new T.Mesh(new T.RingGeometry(0.41, 0.45, 48), new T.MeshBasicMaterial({ toneMapped: false }))
  spot.position.set(0, 0.58, -front + 0.06)
  station.add(spot)
  return (x: number, on: boolean, color: string) => {
    head.rotation.y = -Math.atan2(x, front)
    const length = Math.hypot(x, front) - 0.39
    beam.rotation.x = -Math.atan2(0.62, length)
    beam.scale.z = Math.hypot(length, 0.62)
    spot.position.x = x
    beam.visible = spot.visible = on
    beam.material.color.set(color)
    spot.material.color.copy(beam.material.color)
  }
}

function bidPaddle(actor: Actor, side: number) {
  const parts = new Scenery()
  parts.cylinder([0, 0.11, 0], 0.024, 0.48, navy)
  parts.tube([0, 0.4, 0.03], [0, 0.4, -0.03], 0.31, navy)
  const paddle = parts.build()
  const disc = new T.Mesh(new T.CircleGeometry(0.276, 48), new T.MeshBasicMaterial({ toneMapped: false }))
  disc.position.set(0, 0.4, 0.032)
  const amounts = ['$2M', '$3M', '$4M'].map(text => {
    const amount = label(0.43, 0.2, 256, (ctx, w, h) => {
      ctx.fillStyle = '#101e30'
      ctx.font = '900 100px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h / 2, w)
    })
    amount.position.z = 0.004
    disc.add(amount)
    return { text, amount }
  })
  paddle.add(disc)
  paddle.position.set(-side * 0.37, 1, -0.22)
  paddle.rotation.y = Math.PI
  actor.root.add(paddle)
  const grip = gripBar(actor.model, side < 0 ? 'Right' : 'Left', new T.Vector3(), true)
  if (side < 0) actor.rightGrip = () => grip(paddle)
  else actor.leftGrip = () => grip(paddle)
  return (dt: number, raised: boolean, bid: number, asking?: number) => {
    paddle.position.y = dt ? approach(paddle.position.y, raised ? 1.6 : 1, dt * 2.1) : 1
    disc.material.color.set(asking ?? (raised ? mint : 0x8897a8))
    for (const entry of amounts) entry.amount.visible = raised && entry.text === '$' + bid + 'M'
  }
}

function frame(reach: number) {
  const parts = new Scenery()
  for (const side of [-1, 1]) {
    parts.box([side * reach, 0, 0], [0.05, 0.98, 0.02], 0xffffff)
    for (const end of [-1, 1]) parts.box([side * (reach - 0.1), end * 0.465, 0], [0.2, 0.05, 0.02], 0xffffff)
  }
  const group = parts.build()
  const material = new T.MeshBasicMaterial({ toneMapped: false })
  group.traverse(node => { if (node instanceof T.Mesh) node.material = material })
  return { group, material, reach }
}

const colors = [gold, mint, 0xffffff]
const pieces = 90

function confetti(station: T.Group) {
  const paper = new T.InstancedMesh(new T.PlaneGeometry(0.075, 0.12),
    new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false }), pieces)
  paper.frustumCulled = false
  paper.visible = false
  for (let i = 0; i < pieces; i++) paper.setColorAt(i, new T.Color(colors[i % colors.length]))
  station.add(paper)
  const node = new T.Object3D()
  return (time?: number) => {
    paper.visible = time !== undefined && time < 5
    if (time === undefined || !paper.visible) return
    for (let i = 0; i < pieces; i++) {
      const side = i % 2 ? 1 : -1
      const a = i * 2.4, spread = 0.35 + (i * 0.618 % 1) * 1.25
      const rise = 3.3 + (i * 0.382 % 1) * 1.7
      const drag = 1 - Math.exp(-time * 1.4)
      node.position.set(side * tableX + Math.cos(a) * spread * drag,
        1.15 + rise * drag - time * 0.9, -front - 0.2 + Math.sin(a) * spread * drag)
      node.rotation.set(a + time * 5, a * 2, time * 3)
      node.scale.setScalar(node.position.y > -0.1 ? 1 : 0)
      node.updateMatrix()
      paper.setMatrixAt(i, node.matrix)
    }
    paper.instanceMatrix.needsUpdate = true
  }
}

function investor(station: T.Group, actor: Actor, side: number, floor: number) {
  const table = new T.Group()
  table.position.set(side * tableX, floor - station.position.y, -front)
  station.add(table)
  const desk = new Scenery()
  desk.box([0, 0.4, -0.36], [2.32, 1.04, 0.72], navy)
  desk.box([0, 0.94, -0.36], [2.4, 0.08, 0.77], 0xb77646)
  desk.box([0, 0.28, 0], [2.03, 0.16, 0.04], 0x415368)
  desk.box([-side * 0.37, 0.99, -0.39], [0.35, 0.02, 0.47], 0xf4eee2, -side * 0.19)
  desk.box([-side * 0.33, 1.01, -0.35], [0.035, 0.026, 0.24], navy, side * 0.6)
  desk.cylinder([-side * 0.81, 1.09, -0.32], 0.091, 0.22, 0xf4eee2)
  desk.cylinder([-side * 0.81, 1.2, -0.32], 0.097, 0.04, navy)
  table.add(desk.build())
  const name = label(1.94, 0.37, 512, (ctx, w, h) => {
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 70px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(side < 0 ? '60% MARGIN' : '80% RETENTION', w / 2, h / 2, w)
  })
  name.material.emissiveMap = name.material.map
  name.position.set(0, 0.63, 0.01)
  const bar = new T.Mesh(new T.BoxGeometry(1, 0.16, 0.025), new T.MeshBasicMaterial({ toneMapped: false }))
  bar.position.set(0, 0.28, 0.03)
  table.add(name, bar)
  const { group: brackets, material } = frame(0.8)
  brackets.position.set(0, 0.42, 0.045)
  table.add(brackets)
  // A question covers the desk sign.
  const signs = questions.map(([text, color]) => {
    const sign = new T.Group()
    const card = new T.Mesh(new T.PlaneGeometry(2.12, 0.44), new T.MeshBasicMaterial({ color, toneMapped: false }))
    const words = label(1.94, 0.4, 512, (ctx, w, h) => {
      ctx.fillStyle = '#101e30'
      ctx.font = '900 92px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w / 2, h / 2, w)
    })
    words.position.z = 0.01
    sign.add(card, words)
    sign.position.set(0, 0.64, 0.02)
    table.add(sign)
    return sign
  })
  const lift = bidPaddle(actor, side)
  return (dt: number, bid: Bid, amount: number, on: boolean, lit: boolean) => {
    const asking = on && bid.wants !== undefined
    const color = asking ? questions[bid.wants!][1] : undefined
    const urgent = asking && bid.interest < 0.45
    brackets.visible = on && !asking
    material.color.set(color ?? (lit ? mint : 0xffffff))
    name.visible = !asking
    signs.forEach((sign, i) => { sign.visible = asking && i === bid.wants })
    bar.visible = bid.interest > 0
    bar.scale.x = Math.max(0.001, 2.03 * bid.interest)
    bar.position.x = (bar.scale.x - 2.03) / 2
    bar.material.color.set(urgent ? coral : bid.raised ? mint : color ?? (lit ? gold : 0xff8359))
    name.material.emissive.set(lit ? mint : 0x788799)
    lift(dt, bid.raised, amount, color)
    actor.pose(bid.interest === 0 && on ? 'idle' : bid.raised || asking ? 'talk' : side < 0 ? 'listen' : 'idle')
    actor.animate(dt, undefined, station.position)
  }
}

export function seriesAStage(station: T.Group, panel: T.Mesh, set: T.Group, city: City, yaw: number, left: Actor, right: Actor) {
  panel.position.set(0, 1.46, -5.4)
  const stand = new Scenery()
  for (const side of [-1, 1]) stand.cylinder([side * 0.9, 0.5, -5.44], 0.04, 1.07, navy)
  station.add(stand.build())
  const project = projector(station)
  const celebrate = confetti(station)
  const tables = [left, right].map((actor, i) => {
    const side = i ? 1 : -1
    const position = offset(station.position, yaw, 5.1, side * tableX)
    actor.place(city, position, yaw + Math.PI + side * 0.25)
    set.add(actor.root)
    return investor(station, actor, side, city.ground(position))
  })
  return {
    update(dt: number, aim: number, bids: Bid[], amount: number, beam: string, on: boolean, lit?: Bid, celebration?: number) {
      tables.forEach((render, i) => render(dt, bids[i], amount, on, on && bids[i] === lit))
      project(aim, on, beam)
      celebrate(celebration)
    },
  }
}
