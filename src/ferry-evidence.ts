import * as T from 'three'
import type { Assets } from './assets'
import { Courier } from './courier'
import { offset } from './math'
import { label, Scenery } from './scenery'

export const plaza = { x: 4960.25, z: -3921.75, yaw: Math.PI / 4 }
export const atPlaza = (x: number, z: number) => offset(plaza, plaza.yaw, -z, x)

// Local +z points out toward the curb. The pickup kiosk hides the left courier.
export const pickup = new T.Box3(new T.Vector3(.44, 0, -.42), new T.Vector3(2.14, 2.22, .52))
export const carts = [1.72, 3.55].map(x => ({ x, z: -1.85, yaw: .24 }))
export const deliveredCart = { x: -5.2, z: -.75, yaw: .12 }
const dispatch = { x: 7.1, z: -2.4 }, delivered = { x: -8.1, z: 0 }, owners = { x: -2.15, z: 0 }
export const entrance = { ...atPlaza(owners.x, 5.75), yaw: plaza.yaw }
export const boards = [dispatch, delivered, owners]
const boardCorners = ({ x, z }: typeof owners) => [-1.32, 1.32].flatMap(dx =>
  [.76, 2.17].map(y => new T.Vector3(x + dx, y, z)))
const plates = (robots: typeof carts) => robots.flatMap(cart => [-.17, .17].flatMap(dx => [.47, .67].map(y =>
  new T.Vector3(dx, y, .545).applyAxisAngle(new T.Vector3(0, 1, 0), cart.yaw).add(new T.Vector3(cart.x, 0, cart.z)))))

const dates = {
  complaint: 'Yesterday’s lunch', time: '08:12', finding: 'Stale dispatch',
  center: new T.Vector3(dispatch.x, 1.44, dispatch.z), corners: boardCorners(dispatch), approach: atPlaza(dispatch.x, dispatch.z + 3.7),
}
export const couriers = {
  complaint: 'Sent twice', time: '08:35', finding: 'Same parcel',
  center: new T.Vector3(2.77, .78, -1.32), corners: plates(carts), approach: atPlaza(4.6, 1.8),
}
export const ownerBoard = {
  complaint: 'No reply', time: '09:04', finding: 'No owner',
  center: new T.Vector3(owners.x, 1.44, owners.z), corners: boardCorners(owners), approach: atPlaza(owners.x, owners.z + 3.7),
}
export const evidence = [dates, couriers, ownerBoard]
export type Evidence = typeof evidence[number]

// Job #481 went out properly. It looks like evidence until the player reads it.
export const decoys = [
  {
    finding: 'Checks out: right day', center: new T.Vector3(delivered.x, 1.44, delivered.z),
    corners: boardCorners(delivered), approach: atPlaza(delivered.x, delivered.z + 3.7),
  },
  {
    finding: 'Checks out: one robot', center: new T.Vector3(deliveredCart.x, .78, deliveredCart.z),
    corners: plates([deliveredCart]), approach: atPlaza(deliveredCart.x, 2.6),
  },
]
export type Subject = Evidence | typeof decoys[number]

const ink = '#102329', paper = '#fff6e2', mint = '#87f4bf', amber = '#ffca57'
type Context = CanvasRenderingContext2D

function type(c: Context, text: string, x: number, y: number, size: number, color: string, width: number) {
  c.fillStyle = color
  c.font = '800 ' + size + 'px Inter, sans-serif'
  c.textAlign = 'center'
  c.fillText(text, x, y, width)
}

function paperwork(c: Context, date: string, job: string) {
  c.fillStyle = '#173c41'
  c.fillRect(0, 0, 1200, 675)
  type(c, 'FERRY PLAZA    /    MORNING RUN', 600, 93, 52, paper, 1100)
  for (const [i, x] of [310, 890].entries()) {
    c.fillStyle = paper
    c.fillRect(x - 260, 143, 520, 478)
    c.fillStyle = '#087354'
    c.fillRect(x - 260, 143, 520, 107)
    type(c, i ? 'TODAY' : 'DISPATCH', x, 216, 54, paper, 460)
    type(c, i ? 'JUN 15' : date, x, 425, 126, ink, 464)
    type(c, i ? 'AM SHIFT' : 'JOB ' + job, x, 545, 49, ink, 460)
  }
}

function recovered(c: Context) {
  c.fillStyle = ink
  c.fillRect(0, 0, 1200, 675)
  c.fillStyle = '#007654'
  c.fillRect(0, 0, 1200, 214)
  type(c, '✓  Recovered', 600, 153, 125, paper, 1050)
  type(c, 'SHIFT', 267, 319, 56, mint, 450)
  type(c, 'OWNER', 846, 319, 56, mint, 500)
  for (const [i, shift] of ['Dispatch', 'Returns'].entries()) {
    const y = 450 + i * 130
    type(c, shift, 267, y, 72, paper, 442)
    c.fillStyle = '#97aeb0'
    c.fillRect(610, y, 466, 5)
  }
}

function timeline(c: Context, shots: Map<Evidence, HTMLCanvasElement>) {
  c.fillStyle = ink
  c.fillRect(0, 0, 1200, 675)
  type(c, 'FERRY PLAZA   /   INCIDENT REVIEW', 600, 78, 44, mint, 1100)
  evidence.forEach((item, i) => {
    const x = 220 + i * 380
    const photo = shots.get(item)
    c.fillStyle = paper
    c.fillRect(x - 176, 119, 352, 324)
    if (photo) c.drawImage(photo, x - 165, 130, 330, 200)
    type(c, item.time, x, 373, 32, '#a3371f', 310)
    type(c, item.finding, x, 419, 39, ink, 314)
  })
  type(c, 'Productivity: 200%. Owners: 0.', 600, 590, 77, amber, 1116)
}

export function buildEvidence(assets: Assets, ground: number) {
  const root = new T.Group()
  root.position.set(plaza.x, ground, plaza.z)
  root.rotation.y = -plaza.yaw
  const props = new Scenery()
  for (const { x, z } of boards) {
    props.box([x, 1.44, z - .075], [3, 1.72, .13], ink)
    for (const side of [-1, 1]) {
      props.box([x + side * 1.2, .32, z - .08], [.085, .66, .1], ink)
      props.box([x + side * 1.2, .04, z - .08], [.24, .08, .83], ink)
    }
  }
  const stale = label(2.88, 1.62, 1200, c => paperwork(c, 'JUN 14', '#482'))
  const current = label(2.88, 1.62, 1200, c => paperwork(c, 'JUN 15', '#481'))
  const dashboard = label(2.88, 1.62, 1200, recovered)
  stale.position.set(dispatch.x, 1.44, dispatch.z)
  current.position.set(delivered.x, 1.44, delivered.z)
  dashboard.position.set(owners.x, 1.44, owners.z)
  for (const sign of [stale, current, dashboard]) {
    sign.material.emissiveMap = sign.material.map
    sign.material.emissive.setScalar(.85)
    sign.material.color.setScalar(.15)
  }
  const kiosk = pickup.getCenter(new T.Vector3())
  const size = pickup.getSize(new T.Vector3())
  props.box(kiosk.toArray(), size.toArray(), '#2d5349')
  for (let i = -4; i <= 4; i++) {
    const x = kiosk.x + i * .226, stripe = i % 2 ? '#d45738' : '#fbddac'
    props.box([x, 2.32, 0], [.227, .1, 1.65], stripe, 0, .15)
    props.box([x, 2.1, .81], [.227, .22, .06], stripe)
  }
  const pickupSign = label(1.58, 1.25, 512, (c, w, h) => {
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    type(c, 'burrito.it', w / 2, 107, 88, '#e4fc50', 460)
    type(c, 'PICKUP', w / 2, 225, 100, paper, 460)
    type(c, '→', w / 2, 361, 175, amber, 430)
  })
  pickupSign.position.set(kiosk.x, 1.24, pickup.max.z + .01)
  props.box([kiosk.x, .57, .59], [1.84, .08, .32], '#c88450')
  root.add(props.buildMerged(), pickupSign, stale, current, dashboard)
  const robots = [...carts, deliveredCart].map(cart => {
    const { x, z, yaw } = cart
    const robot = new Courier(assets)
    robot.root.position.set(x, 0, z)
    robot.root.rotation.y = yaw
    robot.signal(cart === deliveredCart ? 'ferryDelivered' : 'ferryDispatch')
    root.add(robot.root)
    return robot
  })
  return {
    root, robots,
    update(shots?: Map<Evidence, HTMLCanvasElement>) {
      const texture = dashboard.material.map!
      const c = (texture.image as HTMLCanvasElement).getContext('2d')!
      if (shots) timeline(c, shots)
      else recovered(c)
      texture.needsUpdate = true
    },
  }
}
