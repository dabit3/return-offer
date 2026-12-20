import * as T from 'three'
import type { Objective } from './assignment'
import type { City } from './city'
import type { Collision, Obstacle } from './collision'
import type { Site } from './landmarks'
import { distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'

export const founderModeDuration = 20
export const founderModeToast = '$14 Ceremonial Matcha · +25% Pre-Revenue Velocity'
const serveRadius = 2.35
const cartWidth = 2.26
const cartDepth = 1.24
const cartHeight = 2.34

type MatchaCart = Site & { district: string, yaw: number }

export const matchaCarts: readonly MatchaCart[] = [
  { district: 'Hayes Valley', x: 2275.37, z: -1869.02, yaw: -.16 },
  { district: 'Mission / Valencia', x: 2513.03, z: 101.65, yaw: 1.49 },
  { district: 'South Park', x: 4917.78, z: -2363.69, yaw: -.78 },
  { district: 'Marina', x: 774.22, z: -5190.37, yaw: -.16 },
].map(cart => ({ ...cart, name: cart.district + ' Matcha Pop-Up Cart', range: 95, models: [] }))

export function matchaCartObstacle(cart: MatchaCart): Obstacle {
  return { x: cart.x, z: cart.z, yaw: cart.yaw, radius: cartWidth / 2, halfLength: cartDepth / 2, height: cartHeight }
}

export function registerMatchaCarts(collision: Collision) {
  for (const cart of matchaCarts) collision.objects.add(matchaCartObstacle(cart))
}

export class FounderMode {
  seconds = 0
  district?: string

  get sprintMultiplier() { return this.seconds > 0 ? 1.25 : 1 }
  get showToast() { return this.seconds > founderModeDuration - 3.6 }

  tick(dt: number) {
    this.seconds = Math.max(0, this.seconds - dt)
  }

  clear() {
    this.seconds = 0
  }

  private atCart(point: Point) {
    return matchaCarts.find(cart => distance(point, offset(cart, cart.yaw, 1.15)) < serveRadius && distance(point, cart) < 3)
  }

  order(point: Point) {
    const cart = this.atCart(point)
    if (!cart) return false
    this.district = cart.district
    this.seconds = founderModeDuration
    return true
  }

  objective(point: Point, destination?: Point): Objective | undefined {
    const cart = this.atCart(point)
    if (!cart) return
    return {
      title: 'Matcha Pop-Up Cart',
      goal: cart.district + ' · Ceremonial matcha / cold brew',
      prompt: 'Order $14 ceremonial matcha',
      destination,
    }
  }
}

export function buildMatchaCart(root: T.Group, city: City, cart: MatchaCart) {
  const counter = new T.Group()
  counter.position.set(cart.x, city.ground(cart), cart.z)
  counter.rotation.y = -cart.yaw
  const props = new Scenery()
  const shell = '#1e312d', brass = '#c5aa76', cream = '#dce7c5'
  props.box([0, .57, 0], [2.10, 1.02, 1.08], shell)
  props.box([0, 1.10, 0], [cartWidth, .10, cartDepth], cream)
  props.box([0, .77, -.548], [1.94, .025, .018], brass)
  props.box([0, .24, -.548], [1.94, .035, .018], brass)
  for (const x of [-.97, .97]) {
    for (const z of [-.48, .48]) {
      props.cylinder([x, 1.72, z], .032, 1.18, brass)
      props.box([x, .09, z], [.17, .16, .15], '#11221f')
    }
  }
  props.box([0, 2.25, 0], [cartWidth, .18, cartDepth], '#56743e')
  props.box([-.62, 1.31, .20], [.49, .32, .43], '#b2beb4')
  props.box([-.62, 1.24, -.025], [.43, .13, .02], '#2b3f3c')
  props.cylinder([.35, 1.25, .14], .10, .18, '#334b40')
  props.cylinder([.66, 1.24, .16], .10, .16, '#916643')
  props.cylinder([.70, 1.19, -.27], .055, .10, cream)
  props.cylinder([.53, 1.19, -.27], .055, .10, '#b3d77e')
  counter.add(props.build())

  const rim = new T.Mesh(new T.BoxGeometry(cartWidth - .03, .045, cartDepth - .02),
    new T.MeshBasicMaterial({ color: 0xb9f378, toneMapped: false }))
  rim.position.y = 2.17
  counter.add(rim)
  const sign = label(1.78, .52, 512, (ctx, w, h) => {
    ctx.fillStyle = '#17342b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#daef9f'
    ctx.textAlign = 'center'
    ctx.font = '800 55px "Barlow Condensed", sans-serif'
    ctx.fillText('MATCHA POP-UP', w / 2, 69)
    ctx.fillStyle = '#ebd2a4'
    ctx.font = '600 20px "IBM Plex Mono", monospace'
    ctx.fillText('CEREMONIAL  /  COLD BREW', w / 2, 111)
  })
  sign.position.set(0, 1.94, -cartDepth / 2)
  sign.rotation.y = Math.PI
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(.64)
  counter.add(sign)
  root.add(counter)
}
