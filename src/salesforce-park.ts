import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { distance, mix, offset, randomSource } from './math'
import { label, Scenery, type XYZ } from './scenery'

export const salesforcePark: Site = { name: 'Salesforce Park', x: 4690, z: -3246, range: 310, models: [] }
const yaw = Math.PI / 4
const pitch = 'Our 5.4-acre sky garden boosted cross-functional alignment by 400% while cutting the free snacks'
const entranceSite = { x: 4734.7, z: -3324.5 }
const entranceSides = [-2.18, 2.18]
const entranceFixtures: [z: number, y: number, size: XYZ, color: number][] = [
  [.9, 1.6, [.19, 3.2, .21], 0xe2e7de],
  [-.8, .25, [1.05, .46, .71], 0x9eaaa1],
]

export function salesforceParkObstacles(collision: Collision) {
  for (const x of entranceSides) for (const [z, y, [width, height, depth]] of entranceFixtures) {
    collision.objects.add({
      ...offset(entranceSite, -yaw, -z, x), yaw: -yaw, radius: width / 2, halfLength: depth / 2, height: y + height / 2,
    })
  }
}

export function rooftopFounder() {
  return new LandmarkFounder({ x: 4736.4, z: -3325.6 }, { x: 4737.4, z: -3327.65 }, {
    id: 'salesforce-park', name: salesforcePark.name, area: 'SoMa · Financial District',
    keywords: 'Salesforce Tower transit center sky garden rooftop terrace gondola Chief Rooftop Synergy Officer',
    pitch: -.03,
  }, 'Chief Rooftop Synergy Officer', pitch, [
    `${pitch}.`,
    'Every leaf has a dotted line to two different VPs. The ferns are still working out reporting ownership.',
    'The gondola is our only upward mobility program. It’s fully automated, so nobody gets promoted for running it.',
  ])
}

const groundDock: XYZ = [76, 8, -48]
const roofDock: XYZ = [76, 24, -15.5]

function skyGarden() {
  const frame = new Scenery()
  const planting = new Scenery()
  const white = 0xe8e8dc
  const steel = 0xb2c2bc
  frame.box([-9, 16.8, 1.5], [185, 2.4, 42], steel)
  frame.box([-9, 18.05, 1.5], [185, .38, 40], 0xc6ba99)
  for (const z of [-20, 23]) {
    frame.box([-9, 17.26, z], [184, .66, .65], white)
    frame.box([-9, 19.16, z], [184, .12, .15], white)
    frame.box([-9, 18.61, z], [184, .85, .14], 0x65867d)
    for (let x = -100; x <= 83; x += 4.7) frame.box([x, 18.62, z], [.11, 1.2, .22], white)
  }
  for (const x of [-95, -73, -47, -22, 5, 29, 53, 77]) {
    for (const z of [-13, 15]) {
      frame.cylinder([x, 7.9, z], .85, 16.5, 0xc6ccc3)
      frame.beam([x, 12.4, z], [x + 3.8, 16, z], .58, white)
      frame.beam([x, 12.4, z], [x - 3.8, 16, z], .58, white)
    }
  }
  const glazing = new Scenery()
  for (const z of [-18.8, 21.8]) {
    for (let x = -100; x < 84; x += 3) {
      glazing.box([x, 10.1, z], [2.84, 9.9, .13], 0x536f71)
      frame.box([x + 1.45, 10.1, z], [.15, 10.4, .23], steel)
    }
    frame.box([-9, 6.5, z], [185, .3, .26], white)
    frame.box([-9, 12.7, z], [185, .26, .26], white)
    frame.box([-9, 15.2, z], [185, .26, .26], white)
  }
  const rng = randomSource(2018)
  const greens = [0x3c602f, 0x51833c, 0x78964c, 0x38663e, 0x426450, 0x668349]
  for (const z of [-12, 13]) {
    for (let x = -93; x <= 72; x += 15) {
      planting.box([x, 18.36, z], [11.8, .42, 9.8], 0x9a9b78)
      planting.box([x, 18.61, z], [11.5, .21, 9.5], 0x506b37)
      for (let i = 0; i < 6; i++) {
        const tx = x + (rng() - .5) * 10, tz = z + (rng() - .5) * 7
        const scale = .45 + rng() * .6
        const size = i % 3 === 0 ? 2.55 * scale : scale
        const color = greens[Math.floor(rng() * greens.length)]
        if (i % 3 === 0) planting.cylinder([tx, 19.1 + size * .47, tz], .18, size * 1.72, 0x614c37)
        planting.sphere([tx, 18.76 + size * 1.32, tz], [size * 1.11, size, size], color)
      }
      const edge = z + (z < 0 ? 5.5 : -5.5)
      frame.box([x, 18.68, edge], [3, .18, .65], 0x9a673c)
    }
  }
  planting.sphere([54, 18.18, 0], [17, .68, 5.8], 0x699749)
  planting.sphere([-52, 18.18, 0], [19, .68, 5.8], 0x719746)
  const archPoint = (x: number, segment: number, inset: number): XYZ => {
    const a = Math.PI * segment / 12
    return [x, 19.2 + (8.8 - inset) * Math.sin(a), 1.5 + (20 - inset) * Math.cos(a)]
  }
  for (const x of [-91, -64, -37, -10, 17, 44, 61, 80]) {
    for (let i = 1; i <= 12; i++) {
      const outer = archPoint(x, i, 0)
      const inner = archPoint(x, i - 1, .84)
      frame.beam(archPoint(x, i - 1, 0), outer, .56, white, .24)
      frame.beam(inner, archPoint(x, i, .84), .34, white, .18)
      frame.beam(inner, outer, .16, white)
    }
  }
  for (const z of [-18.2, 20.8]) frame.beam([-91, 22, z], [80, 22, z], .27, white)
  frame.beam(groundDock, roofDock, .105, 0x555f60)
  for (const [x, y, z] of [groundDock, roofDock]) {
    frame.box([x - 2, y - 3.2, z], [.44, 6.6, .55], steel)
    frame.box([x - 1, y, z], [2.5, .35, .8], white)
  }
  const deck = frame.build(undefined, false)
  deck.add(planting.build(undefined, false))
  deck.add(glazing.build(new T.MeshStandardMaterial({ color: 0xb6dde3, roughness: .28, metalness: .28 }), false))
  return deck
}

function plaza() {
  const entrance = new Scenery()
  entrance.box([0, .05, 0], [7.5, .1, 4.7], 0xbdb5a5)
  for (const x of entranceSides) {
    for (const [z, y, size, color] of entranceFixtures) entrance.box([x, y, z], size, color)
    entrance.sphere([x, .64, -.8], [.48, .47, .37], 0x416d46)
  }
  entrance.box([0, 3.13, .65], [4.8, .35, 2.15], 0xd7e1d5)
  entrance.box([0, 2.94, -.466], [4.62, .49, .14], 0x204b46)
  const banner = label(4.6, .48, 768, (ctx, w, h) => {
    ctx.fillStyle = '#204b46'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#eef4df'
    ctx.font = 'bold 45px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('↑  SALESFORCE PARK  ·  SKY GARDEN', w / 2, h * .7, w - 40)
  })
  banner.position.set(0, 2.94, -.542)
  banner.rotation.y = Math.PI
  const result = entrance.build()
  result.add(banner)
  return result
}

function cabin() {
  const shell = new Scenery()
  shell.box([0, -1.75, 0], [2.72, 2.14, 2.19], 0x243a3d)
  shell.box([0, -.61, 0], [2.78, .24, 2.25], 0xc8e4d4)
  shell.box([0, -2.8, 0], [2.61, .25, 2.09], 0x546d67)
  for (const z of [-1.105, 1.105]) {
    for (const x of [-.65, .65]) shell.box([x, -1.52, z], [1.17, 1.22, .045], 0x637f83)
    shell.box([0, -2.23, z], [2.56, .14, .08], 0x9acfc0)
  }
  for (const x of [-1.37, 1.37]) shell.box([x, -1.52, 0], [.049, 1.22, 1.73], 0x66858b)
  shell.beam([0, 0, 0], [0, -.59, 0], .19, 0x344f50)
  return shell.build(undefined, false)
}

export function buildSalesforcePark(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const deck = skyGarden()
  deck.position.set(salesforcePark.x, city.ground(salesforcePark), salesforcePark.z)
  deck.rotation.y = yaw
  const entrance = plaza()
  entrance.position.set(entranceSite.x, city.ground(entranceSite), entranceSite.z)
  entrance.rotation.y = yaw
  root.add(deck, entrance)
  const shuttle = new T.Group()
  shuttle.name = 'Sky gondola cabin'
  shuttle.position.copy(deck.position)
  shuttle.rotation.y = yaw
  const car = cabin()
  shuttle.add(car)
  root.add(shuttle)
  for (const group of [deck, entrance]) {
    group.updateMatrixWorld(true)
    group.traverse(node => { node.matrixWorldAutoUpdate = false })
  }
  const animateFounder = founder.build(root, assets, city, 'mei', 0x345a4b)
  return (time: number, point: { x: number; z: number }) => {
    const visible = distance(point, founder.spot) < 190
    shuttle.visible = visible
    shuttle.matrixWorldAutoUpdate = visible
    if (visible) {
      const t = .5 - .5 * Math.cos(time * .25)
      car.position.set(groundDock[0], mix(groundDock[1], roofDock[1], t), mix(groundDock[2], roofDock[2], t))
    }
    animateFounder(time, point)
  }
}
