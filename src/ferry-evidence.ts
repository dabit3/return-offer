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
const dispatch = -8.3, owners = -2.15
export const entrance = { ...atPlaza(owners, 5.75), yaw: plaza.yaw }
const boardCorners = (x: number) => [-1.32, 1.32].flatMap(dx =>
  [.76, 2.17].map(y => new T.Vector3(x + dx, y, 0)))
const plates = carts.flatMap(cart => [-.29, .29].flatMap(dx => [.47, .67].map(y =>
  new T.Vector3(dx, y, .545).applyAxisAngle(new T.Vector3(0, 1, 0), cart.yaw).add(new T.Vector3(cart.x, 0, cart.z)))))

const dates = {
  name: 'Dates', time: '08:12', finding: 'Stale dispatch', clue: 'Get both dates in frame.',
  center: new T.Vector3(dispatch, 1.44, 0), corners: boardCorners(dispatch), approach: atPlaza(dispatch, 3.7),
}
export const couriers = {
  name: 'Robots', time: '08:35', finding: 'Same parcel', clue: 'Get both job numbers in frame.',
  center: new T.Vector3(2.77, .78, -1.32), corners: plates, approach: atPlaza(4.6, 1.8),
}
export const ownerBoard = {
  name: 'Owner board', time: '09:04', finding: 'No owner', clue: 'Frame the status and shift list.',
  center: new T.Vector3(owners, 1.44, 0), corners: boardCorners(owners), approach: atPlaza(owners, 3.7),
}
export const evidence = [dates, couriers, ownerBoard]
export type Evidence = typeof evidence[number]

const ink = '#102329', paper = '#fff6e2', mint = '#87f4bf', amber = '#ffca57'
type Context = CanvasRenderingContext2D

function type(c: Context, text: string, x: number, y: number, size: number, color: string, width: number) {
  c.fillStyle = color
  c.font = '800 ' + size + 'px Inter, sans-serif'
  c.textAlign = 'center'
  c.fillText(text, x, y, width)
}

function paperwork(c: Context) {
  c.fillStyle = '#173c41'
  c.fillRect(0, 0, 1200, 675)
  type(c, 'FERRY PLAZA    /    MORNING RUN', 600, 93, 52, paper, 1100)
  for (const [i, x] of [310, 890].entries()) {
    c.fillStyle = paper
    c.fillRect(x - 260, 143, 520, 478)
    c.fillStyle = i ? '#087354' : '#b13d22'
    c.fillRect(x - 260, 143, 520, 107)
    type(c, i ? 'TODAY' : 'DISPATCH', x, 216, 54, paper, 460)
    type(c, i ? 'JUN 15' : 'JUN 14', x, 425, 126, ink, 464)
    type(c, i ? 'AM SHIFT' : 'JOB #482', x, 545, 49, ink, 460)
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
  for (const x of [dispatch, owners]) {
    props.box([x, 1.44, -.075], [3, 1.72, .13], ink)
    for (const side of [-1, 1]) {
      props.box([x + side * 1.2, .32, -.08], [.085, .66, .1], ink)
      props.box([x + side * 1.2, .04, -.08], [.24, .08, .83], ink)
    }
  }
  const sheet = label(2.88, 1.62, 1200, paperwork)
  const dashboard = label(2.88, 1.62, 1200, recovered)
  sheet.position.set(dispatch, 1.44, 0)
  dashboard.position.set(owners, 1.44, 0)
  for (const sign of [sheet, dashboard]) {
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
  root.add(props.buildMerged(), pickupSign, sheet, dashboard)
  const robots = carts.map(({ x, z, yaw }) => {
    const robot = new Courier(assets)
    robot.root.position.set(x, 0, z)
    robot.root.rotation.y = yaw
    robot.signal('ferryDispatch')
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
