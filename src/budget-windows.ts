import * as T from 'three'
import type { Actor } from './actors'
import { clamp, damp, turn } from './math'
import { gripBar } from './reach'
import { label, Scenery } from './scenery'

const ink = '#142732', cream = '#fff0d2', mint = '#65f3bb', gold = '#ffcf58', coral = '#ff815e'

function board(width: number, height: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number, text: string) => void) {
  let shown = ''
  const face = label(width, height, 768, () => {})
  const canvas = face.material.map!.image as HTMLCanvasElement
  face.material.emissiveMap = face.material.map
  face.material.emissive.setScalar(.65)
  return {
    face,
    show(text: string) {
      if (text === shown) return
      shown = text
      paint(canvas.getContext('2d')!, canvas.width, canvas.height, text)
      face.material.map!.needsUpdate = true
    },
  }
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, span: number, color: string) {
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold ' + Math.floor(size) + 'px sans-serif'
  ctx.fillText(text, x, y, span)
}

export function reportBanner() {
  return board(5.4, .62, (ctx, w, h, text) => {
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, w, h)
    write(ctx, text, w / 2, h * .53, h * .64, w * .93, mint)
  })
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
  readonly tokens = [token(), token(), token()]
}

export type WindowState = 'closed' | 'staffed' | 'swamped'

const stand = 1.12, spacing = 1.02, stride = 2.9

interface Customer {
  actor: Actor
  mood: 'away' | 'waiting' | 'served' | 'fed up'
  place: number
  // The rest of the walk, in the booth's own coordinates.
  path: T.Vector2[]
}

export function serviceWindow(team: string, awning: string, cast: Actor[]) {
  const root = new T.Group()
  const counter = new Scenery()
  counter.box([0, .44, 0], [3.4, .98, 1], ink)
  counter.box([0, .95, 0], [3.53, .1, 1.16], '#eed6ae')
  counter.box([0, .5, .51], [3.1, .5, .04], awning)
  counter.box([0, 1.82, -.5], [3.4, 1.88, .1], '#9b6a3f')
  for (const y of [1.35, 1.8]) counter.box([0, y, -.42], [3, .05, .16], cream)
  for (const x of [-1.64, 1.64]) counter.box([x, 1.83, .3], [.12, 1.92, .13], cream)
  counter.box([0, 2.7, 0], [3.64, .2, 1.24], ink)
  for (let i = 0; i < 9; i++) {
    counter.box([-1.62 + i * .405, 2.57, .74], [.405, .05, .4], i % 2 ? cream : awning, 0, .5)
    counter.box([-1.62 + i * .405, 2.45, .92], [.405, .17, .035], i % 2 ? cream : awning)
  }
  const shutter = new Scenery()
  for (let i = 0; i < 12; i++) shutter.box([0, -.065 - i * .13, 0], [3.14, .12, .065], '#55737b')
  const blind = shutter.buildMerged()
  blind.position.set(0, 2.58, .32)

  const heading = board(3.64, .96, (ctx, w, h, text) => {
    const [count, state] = text.split(' ')
    const staffed = state === 'staffed', swamped = state === 'swamped'
    ctx.fillStyle = staffed ? mint : swamped ? coral : ink
    ctx.fillRect(0, 0, w, h)
    write(ctx, team, w * .37, h * .35, h * .5, w * .66, staffed || swamped ? ink : '#ffffff')
    write(ctx, staffed ? 'STAFFED' : swamped ? 'SWAMPED' : 'NO STAFF', w * .37, h * .77, h * .27, w * .66,
      staffed || swamped ? ink : gold)
    ctx.fillStyle = staffed || swamped ? ink : gold
    ctx.fillRect(w * .75, h * .1, w * .22, h * .8)
    const line = Number(count), color = staffed || swamped ? cream : ink
    write(ctx, String(line), w * .86, h * .42, h * .58, w * .2, color)
    write(ctx, 'IN LINE', w * .86, h * .79, h * .18, w * .2, color)
  })
  heading.face.position.set(0, 3.26, .3)
  heading.face.rotation.x = -.16

  const halo = new T.Mesh(new T.RingGeometry(.8, 1, 64), new T.MeshBasicMaterial({ color: gold, transparent: true, opacity: .25 }))
  const light = new T.MeshBasicMaterial({ color: gold })
  const clock = new T.Mesh(new T.RingGeometry(.8, 1, 64), light)
  const target = new T.Group()
  target.add(halo, clock)
  target.rotation.set(-Math.PI / 2, 0, 0)
  clock.position.z = .01
  clock.rotation.z = Math.PI / 2
  root.add(counter.buildMerged(), blind, heading.face, target)

  const customers: Customer[] = cast.map(actor => ({ actor, mood: 'away', place: 0, path: [] }))
  const spot = new T.Vector3()
  let open = false, line = 0

  function put({ actor }: Customer, at: T.Vector2) {
    spot.set(at.x, 0, at.y).applyAxisAngle(T.Object3D.DEFAULT_UP, root.rotation.y).add(root.position)
    actor.position.x = spot.x
    actor.position.z = spot.z
  }

  function away(customer: Customer) {
    customer.mood = 'away'
    customer.actor.root.visible = false
  }

  // The first person in line stands on the right, nearest the way out.
  function shuffle() {
    let place = 0
    for (const customer of customers) {
      if (customer.mood === 'waiting') {
        customer.place = place++
        customer.path = [new T.Vector2(spacing * (1 - customer.place), stand)]
      }
    }
    for (const customer of customers) {
      if (customer.mood !== 'away' || place >= Math.min(line, cast.length)) continue
      customer.mood = 'waiting'
      customer.place = place++
      customer.actor.root.visible = true
      put(customer, new T.Vector2(-2.2, -1.4))
      customer.path = [new T.Vector2(-2.2, stand), new T.Vector2(spacing * (1 - customer.place), stand)]
    }
  }

  function exit(customer: Customer, mood: 'served' | 'fed up') {
    customer.mood = mood
    customer.path = [new T.Vector2(2.2, stand + .25), new T.Vector2(2.2, -1.4)]
  }

  return {
    root, target,
    clear: () => customers.forEach(away),
    // Fill the line at once, before the camera sees it.
    reset(count: number) {
      line = count
      customers.forEach(away)
      shuffle()
      for (const customer of customers) {
        if (customer.mood !== 'waiting') continue
        put(customer, customer.path.at(-1)!)
        customer.path = []
      }
    },
    join(count: number) {
      line += count
      shuffle()
    },
    serve() {
      line--
      const first = customers.filter(({ mood }) => mood === 'waiting').sort((a, b) => a.place - b.place)[0]
      if (first) exit(first, 'served')
      shuffle()
    },
    walkOut() {
      line = 0
      for (const customer of customers) if (customer.mood === 'waiting') exit(customer, 'fed up')
    },
    display(state: WindowState, available: boolean) {
      open = state !== 'closed'
      heading.show(line + ' ' + state)
      target.visible = available
    },
    animate(dt: number, remaining: number) {
      blind.scale.y = damp(blind.scale.y, open ? .04 : 1, 9, dt)
      const fraction = clamp(remaining, 0, 1)
      clock.geometry.setDrawRange(0, Math.ceil(fraction * 64) * 6)
      light.color.set(fraction < .35 ? coral : gold)
      for (const customer of customers) {
        const { actor, path, mood } = customer
        if (mood === 'away') continue
        const from = spot.copy(actor.position).sub(root.position).applyAxisAngle(T.Object3D.DEFAULT_UP, -root.rotation.y)
        const at = new T.Vector2(from.x, from.z)
        if (path.length) {
          const next = path[0], distance = at.distanceTo(next), step = stride * dt
          if (distance > .01) actor.yaw = turn(actor.yaw, Math.atan2(next.x - at.x, at.y - next.y) - root.rotation.y, 14, dt)
          if (distance <= step) {
            at.copy(next)
            path.shift()
          } else at.lerp(next, step / distance)
          put(customer, at)
          actor.locomotion(stride)
          if (!path.length && mood !== 'waiting') away(customer)
        } else {
          actor.yaw = turn(actor.yaw, Math.PI - root.rotation.y, 9, dt)
          actor.pose(fraction < .35 ? 'scratch' : 'idle')
        }
      }
    },
  }
}
