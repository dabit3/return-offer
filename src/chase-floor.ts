import * as T from 'three'
import { halfDepth, halfWidth, killTime, limit, type CopyChase } from './copy-chase'
import { clamp, damp, mix, smoothstep } from './math'
import { Scenery } from './scenery'

const ink = '#0f222d', paper = '#fff6dc', red = '#ff5a3d', gold = '#ffc83f', blue = '#6fb7ff'
const headline = 'italic 800 ', face = 'px "Barlow Condensed", sans-serif'
const lean = -0.5

const paint = (color: string, opacity = 1) =>
  new T.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity === 1 })

function sheet(w: number, h: number, scale: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const c = canvas.getContext('2d')!
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const redraw = () => { draw(c, canvas.width, canvas.height); map.needsUpdate = true }
  redraw()
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false, alphaTest: 0.05 }))
  return { mesh, redraw }
}

function lay(mesh: T.Mesh, y: number) {
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  return mesh
}

function page(fill: string, title: string, note: string) {
  return sheet(0.95, 1.2, 150, (c, w, h) => {
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    c.fillStyle = fill
    c.fillRect(6, 6, w - 12, h - 12)
    c.fillStyle = ink
    c.font = headline + 50 + face
    c.fillText(title, w / 2, 44)
    for (let i = 0; i < 3; i++) c.fillRect(20, 76 + i * 17, w - 40 - i * 16, 7)
    c.font = headline + 38 + face
    c.fillText(note, w / 2, h - 28)
  }).mesh.material
}

interface CopyModel { root: T.Group, card: T.Group, ring: T.Mesh, id: number }

export class ChaseFloor {
  readonly root = new T.Group()
  private stray = page('#ff8a6b', 'COPY', 'H-204')
  private hot = page('#ffffff', 'COPY', 'H-204')
  private plane = new T.PlaneGeometry(0.95, 1.2)
  private ringShape = new T.RingGeometry(0.5, 0.62, 32)
  private ringPaint = paint(red, 0.9)
  private copies: CopyModel[] = []
  private carts: T.Group[]
  private backups: { root: T.Group, box: T.Group, fill: T.Mesh, pad: T.Group, dead: T.Mesh, power: number }[]
  private bits: { mesh: T.Mesh, vx: number, vy: number, vz: number, life: number }[]
  private bit = 0
  private board: ReturnType<typeof sheet>
  private state = ''
  private chase?: CopyChase
  private seen: { id: number, x: number, y: number }[] = []

  constructor() {
    const w = 2 * halfWidth, d = 2 * halfDepth
    const floor = sheet(w, d, 64, (c, w, h) => {
      c.fillStyle = ink
      c.fillRect(0, 0, w, h)
      c.strokeStyle = '#2b4d5d'
      c.lineWidth = 3
      for (let x = 0; x <= w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke() }
      for (let y = 0; y <= h; y += 64) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
      c.strokeStyle = gold
      c.lineWidth = 12
      c.strokeRect(6, 6, w - 12, h - 12)
    }).mesh
    this.root.add(lay(floor, 0.025))

    this.board = sheet(8.4, 1.5, 90, (c, w, h) => this.drawBoard(c, w, h))
    this.board.mesh.position.set(0, 1.35, -halfDepth - 1.7)
    this.root.add(this.board.mesh)

    this.carts = [0, 1].map(() => this.cart())
    this.backups = [0, 1, 2].map(() => this.backup())
    this.bits = Array.from({ length: 48 }, (_, i) => {
      const mesh = new T.Mesh(new T.PlaneGeometry(0.09, 0.34), paint(i % 3 ? paper : red))
      mesh.material.side = T.DoubleSide
      mesh.visible = false
      this.root.add(mesh)
      return { mesh, vx: 0, vy: 0, vz: 0, life: 0 }
    })
  }

  private cart() {
    const root = new T.Group()
    const body = new Scenery()
    body.box([0, 0.42, 0], [0.95, 0.5, 0.7], '#2d62a3')
    for (const x of [-0.36, 0.36]) for (const z of [-0.26, 0.26]) body.box([x, 0.1, z], [0.14, 0.2, 0.14], '#11181d')
    const sign = sheet(1.5, 0.95, 120, (c, w, h) => {
      c.fillStyle = ink
      c.fillRect(0, 0, w, h)
      c.fillStyle = blue
      c.fillRect(6, 6, w - 12, h - 12)
      c.fillStyle = ink
      c.font = headline + 50 + face
      c.fillText('LEGAL HOLD', w / 2, h * 0.32, w - 24)
      c.fillText('DON’T TOUCH', w / 2, h * 0.7, w - 24)
    }).mesh
    sign.position.set(0, 1.25, 0)
    sign.rotation.x = lean
    root.add(body.buildMerged(), sign, lay(new T.Mesh(new T.RingGeometry(0.72, 0.84, 36), paint(blue, 0.8)), 0.05))
    this.root.add(root)
    return root
  }

  private backup() {
    const root = new T.Group(), box = new T.Group(), pad = new T.Group()
    const body = new Scenery()
    body.box([0, 0.55, 0], [1.25, 1.1, 0.9], '#d6d2c4')
    body.box([0, 1.16, 0], [1.3, 0.14, 0.95], '#39454c')
    body.box([0, 0.75, 0.46], [0.9, 0.1, 0.04], '#11181d')
    const sign = sheet(1.5, 0.5, 120, (c, w, h) => {
      c.fillStyle = red
      c.fillRect(0, 0, w, h)
      c.fillStyle = ink
      c.font = headline + 48 + face
      c.fillText('BACKUP', w / 2, h * 0.54)
    }).mesh
    sign.position.set(0, 1.6, 0)
    sign.rotation.x = lean
    const dead = new T.Mesh(new T.BoxGeometry(1.32, 1.14, 0.97), paint(ink, 0.72))
    dead.position.y = 0.58
    box.add(body.buildMerged(), sign, dead)
    const label = sheet(1.8, 0.6, 120, (c, w, h) => {
      c.fillStyle = gold
      c.font = headline + 58 + face
      c.fillText('UNPLUG', w / 2, h / 2)
    }).mesh
    const fill = lay(new T.Mesh(new T.CircleGeometry(0.95, 40), paint(gold, 0.75)), 0.045)
    pad.add(lay(new T.Mesh(new T.RingGeometry(0.88, 1, 44), paint(gold)), 0.05), lay(label, 0.06), fill)
    root.add(box, pad)
    this.root.add(root)
    return { root, box, fill, pad, dead, power: 1 }
  }

  private drawBoard(c: CanvasRenderingContext2D, w: number, h: number) {
    const loose = this.chase?.loose.length ?? 0
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    c.textAlign = 'left'
    c.fillStyle = gold
    c.font = headline + 62 + face
    c.fillText('DAY ' + (this.chase?.day ?? 0), 24, h / 2)
    c.fillStyle = paper
    c.font = headline + 34 + face
    c.fillText('LOOSE COPIES', 200, 34)
    c.textAlign = 'right'
    c.fillStyle = red
    c.fillText('LEAK', w - 20, 34)
    c.textAlign = 'center'
    const size = (w - 220) / limit
    for (let i = 0; i < limit; i++) {
      c.fillStyle = i < loose ? loose >= limit - 3 ? red : '#ff8a6b' : '#26404d'
      c.fillRect(200 + i * size, 60, size - 9, 58)
    }
  }

  private burst(x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      const bit = this.bits[this.bit++ % this.bits.length]
      const a = i / 12 * Math.PI * 2
      bit.mesh.position.set(x, 0.7, y)
      bit.mesh.visible = true
      bit.life = 0.7
      bit.vx = Math.cos(a) * 2.6
      bit.vz = Math.sin(a) * 2.6
      bit.vy = 2.6 + (i % 4) * 0.6
    }
  }

  private copy(id: number): CopyModel {
    const root = new T.Group(), card = new T.Group()
    const face = new T.Mesh(this.plane, this.stray)
    face.position.y = 0.62
    face.rotation.x = lean
    card.add(face)
    const ring = lay(new T.Mesh(this.ringShape, this.ringPaint), 0.05)
    root.add(card, ring)
    this.root.add(root)
    return { root, card, ring, id }
  }

  update(chase: CopyChase, dt: number, time: number) {
    this.chase = chase
    const state = chase.loose.length + ' ' + chase.day
    if (state !== this.state) {
      this.state = state
      this.board.redraw()
    }
    for (const old of this.seen) {
      if (!chase.loose.some(item => item.id === old.id)
        && Math.hypot(old.x - chase.position.x, old.y - chase.position.y) < 1.5) this.burst(old.x, old.y)
    }
    this.seen = chase.loose.map(({ id, x, y }) => ({ id, x, y }))
    this.copies = this.copies.filter(model => {
      if (chase.loose.some(item => item.id === model.id)) return true
      model.root.removeFromParent()
      return false
    })
    for (const item of chase.loose) {
      let model = this.copies.find(model => model.id === item.id)
      if (!model) this.copies.push(model = this.copy(item.id))
      model.root.position.set(item.x, 0, item.y)
      const hop = Math.abs(Math.sin(time * (item.spooked ? 13 : 6) + item.id))
      const soon = 1 - smoothstep(0, 2, item.left)
      model.card.position.y = hop * (item.spooked ? 0.28 : 0.14)
      model.card.rotation.z = Math.sin(time * 9 + item.id) * (item.spooked ? 0.16 : 0.06)
      model.card.scale.set(1 + soon * 0.35, 1, 1)
      const face = model.card.children[0] as T.Mesh
      face.material = soon > 0 && Math.sin(time * 22) > 0 ? this.hot : this.stray
    }
    this.carts.forEach((model, i) => {
      const item = chase.kept[i]
      model.visible = !!item
      if (!item) return
      model.position.set(item.x, 0, item.y)
      model.rotation.z = item.dodged > 1 ? Math.sin(time * 40) * 0.08 : 0
    })
    this.backups.forEach((model, i) => {
      const item = chase.machines[i]
      model.root.visible = !!item
      if (!item) return
      model.root.position.set(item.x, 0, item.y)
      const side = Math.abs(item.x) > 1
      model.box.position.set(side ? Math.sign(item.x) * 1.9 : 0, 0, side ? 0 : -1.6)
      model.power = damp(model.power, item.off ? 0 : 1, 9, dt)
      const soon = item.off ? 0 : 1 - smoothstep(0, 0.9, item.next)
      model.box.scale.set(1, mix(0.75, 1, model.power) + soon * 0.09 * Math.sin(time * 34), 1)
      model.dead.visible = item.off
      model.pad.visible = !item.off
      model.fill.scale.setScalar(Math.max(0.001, clamp(item.kill / killTime, 0, 1)))
    })
    for (const bit of this.bits) {
      if (bit.life <= 0) continue
      bit.life -= dt
      bit.vy -= 9 * dt
      const { mesh } = bit
      mesh.position.x += bit.vx * dt
      mesh.position.y = Math.max(0.06, mesh.position.y + bit.vy * dt)
      mesh.position.z += bit.vz * dt
      mesh.rotation.x += 9 * dt
      mesh.rotation.y += 7 * dt
      mesh.visible = bit.life > 0
    }
  }
}
