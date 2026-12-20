import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { offset, randomSource } from './math'
import { label, Scenery } from './scenery'

export const ghirardelliSquare: Site = { name: 'Ghirardelli Square', x: 2342, z: -5110, range: 460, models: [] }
const yaw = .157
const cart = { x: 2372.4, z: -5134.8 }
const pitch = '$19 Vertically Integrated Hot Fudge — Series A at $120M Post'

export function dessertFounder() {
  return new LandmarkFounder({ x: 2374.5, z: -5135.2 }, { x: 2375.0, z: -5137.5 }, {
    id: 'ghirardelli-square', name: ghirardelliSquare.name, area: 'Fisherman’s Wharf · Aquatic Park',
    keywords: 'rooftop neon marquee chocolate sundae hot fudge Artisanal Burn-Rate Dessert-Tech Founder',
    pitch: -.02,
  }, 'Artisanal Burn-Rate Dessert-Tech Founder', pitch, [
    `${pitch}. We own the entire stack, right down to the spoon.`,
    'The fudge is artisanal. The burn rate is industrial. That’s how we keep the margins warm.',
    'We tried a free tier, but everyone churned after the sample. Now the napkin is a subscription.',
  ])
}

export function ghirardelliObstacles(collision: Collision) {
  const facade = offset(ghirardelliSquare, -yaw, 18.4)
  collision.objects.add({ ...facade, yaw: -yaw, radius: 27.5, halfLength: .6, height: 12 })
  collision.objects.add({ ...cart, yaw, radius: 1.02, halfLength: .47, height: 2.5 })
}

function rooftopSign() {
  const width = 42
  const height = 8.1
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 198
  const ctx = canvas.getContext('2d')!
  ctx.font = '900 139px "Arial Black", Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const word = 'GHIRARDELLI'
  for (const [i, letter] of Array.from(word).entries()) {
    const x = 58 + i * 90.8
    ctx.shadowColor = '#ff5b25'
    ctx.shadowBlur = 23
    ctx.strokeStyle = '#e14528'
    ctx.lineWidth = 11
    ctx.strokeText(letter, x, 107, 86)
    ctx.strokeText(letter, x, 107, 86)
    ctx.shadowBlur = 0
    ctx.fillStyle = '#f57b38'
    ctx.fillText(letter, x, 107, 86)
    ctx.strokeStyle = '#ffbd61'
    ctx.lineWidth = 5
    ctx.strokeText(letter, x, 107, 86)
    ctx.strokeStyle = '#fff3c1'
    ctx.lineWidth = 2
    ctx.strokeText(letter, x, 107, 86)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshBasicMaterial({ map, color: new T.Color(2.25, 1.65, 1.28), transparent: true, depthWrite: false })
  const face = new T.Mesh(new T.PlaneGeometry(width, height), material)
  face.rotation.y = Math.PI
  face.position.set(0, 16.55, -16.46)
  return face
}

function chocolateFacade() {
  const masonry = new Scenery()
  const rng = randomSource(1852)
  masonry.box([0, 2.42, .6], [55, 17.56, 38.8], 0x844b36)
  masonry.box([0, 11.19, .6], [53.8, .33, 38], 0x593e33)
  for (const [y, depth, height, color] of [
    [1.1, .25, 1.5, 0xa08771], [4.71, .2, .28, 0xb88b64], [8.02, .24, .24, 0xc29871],
    [11.27, .48, .36, 0xb38660], [11.76, .58, .23, 0x6f3c2e],
  ]) masonry.box([0, y, -18.84], [55.5, height, depth], color)
  for (const x of [-26.8, -18.3, -9.15, 0, 9.15, 18.3, 26.8]) {
    masonry.box([x, 6.15, -18.88], [.75, 10.25, .49], 0x9f5a40)
    masonry.box([x, 10.97, -19.1], [1.09, .3, .65], 0xb98861)
  }
  const glazing = new Scenery()
  for (let bay = -3; bay < 3; bay++) for (let col = 0; col < 3; col++) {
    const x = (bay + .5) * 9.15 + (col - 1) * 2.52
    for (const y of [3.18, 6.55, 9.68]) {
      const lit = rng() > .46
      masonry.box([x, y, -18.84], [1.78, 2.26, .23], 0x68372c)
      masonry.box([x, y + 1.06, -19.02], [1.91, .31, .28], 0xb07250)
      masonry.box([x, y - 1.02, -19.09], [1.98, .17, .43], 0xc2926e)
      glazing.box([x, y, -18.99], [1.48, 1.84, .09], lit ? 0x925733 : 0x24292a)
      for (const [w, h] of [[.07, 1.86], [1.52, .07]]) masonry.box([x, y, -19.08], [w, h, .1], 0x492f27)
    }
  }
  const signSteel = 0x704331
  for (const x of [-20, -12, -4, 4, 12, 20]) {
    masonry.beam([x, 11.25, -16.24], [x, 19.44, -16.24], .24, signSteel)
    masonry.beam([x, 11.25, -12.2], [x, 19.44, -16.24], .17, signSteel)
  }
  for (const y of [13.7, 16.05, 19.4]) masonry.beam([-20.7, y, -16.23], [20.7, y, -16.23], .17, signSteel)
  for (const x of [-24, 16.2]) {
    masonry.box([x, 13.12, 1.2], [2.5, 4.05, 3], 0x985444)
    masonry.box([x, 15.15, 1.2], [2.79, .32, 3.3], 0x734437)
  }
  const wall = masonry.build(undefined, false)
  const brick = label(55, 17.56, 1536, (ctx, w, h) => {
    ctx.fillStyle = '#8e6c57'
    ctx.fillRect(0, 0, w, h)
    for (let row = 0, y = 0; y < h; row++, y += 6) {
      for (let x = row % 2 ? -6 : 0; x < w; x += 13) {
        const variation = Math.round(rng() * 24)
        ctx.fillStyle = `rgb(${123 + variation},${60 + variation},${43 + variation})`
        ctx.fillRect(x, y, 12, 5)
      }
    }
  })
  brick.position.set(0, 2.42, -18.81)
  brick.rotation.y = Math.PI
  wall.add(brick)
  wall.add(glazing.build(new T.MeshStandardMaterial({ roughness: .35, emissive: 0x40200b, emissiveIntensity: .2 }), false))
  wall.add(rooftopSign())
  return wall
}

function sundaeCart() {
  const details = new Scenery()
  const lacquer = 0x642d25
  details.box([0, .57, 0], [1.96, .92, .79], lacquer)
  details.box([0, 1.03, 0], [2.08, .09, .91], 0xeac59b)
  details.box([0, .57, -.41], [1.56, .59, .06], 0xe8d3af)
  for (const x of [-.65, .65]) {
    details.tube([x - .03, .285, -.41], [x - .03, .285, -.56], .255, 0x282523)
    details.tube([x - .03, .285, -.57], [x - .03, .285, -.58], .15, 0xab845b)
  }
  for (const x of [-.91, .91]) for (const z of [-.34, .34]) details.box([x, 1.63, z], [.055, 1.22, .055], 0xb48c61)
  for (let i = 0; i < 10; i++) {
    details.box([(i - 4.5) * .205, 2.25, 0], [.205, .108, .94], i % 2 ? 0xf5dfbb : 0x9e4230)
    details.box([(i - 4.5) * .205, 2.18, -.48], [.205, .24, .055], i % 2 ? 0xf5dfbb : 0x9e4230)
  }
  for (const [x, color] of [[-.61, 0xf2c278], [-.27, 0xf6b4a5], [.07, 0xe0d3a2], [.64, 0x754630]]) {
    details.cylinder([x, 1.18, 0], .115, .23, 0xf6e0b5)
    details.sphere([x, 1.32, 0], [.118, .088, .118], color)
    details.sphere([x, 1.41, 0], [.034, .038, .034], 0x942925)
  }
  const menu = label(1.52, .54, 640, (ctx, w, h) => {
    ctx.fillStyle = '#f4dfbd'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#692d22'
    ctx.textAlign = 'center'
    ctx.font = 'bold 47px Georgia'
    ctx.fillText('$19 VERTICALLY INTEGRATED', w / 2, 65, w - 28)
    ctx.font = 'bold 68px Georgia'
    ctx.fillText('HOT FUDGE', w / 2, 137)
    ctx.font = 'bold 34px sans-serif'
    ctx.fillText('SERIES A AT $120M POST', w / 2, 191)
  })
  menu.rotation.y = Math.PI
  menu.position.set(0, .625, -.448)
  const stand = details.build()
  stand.add(menu)
  return stand
}

export function buildGhirardelliSquare(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const wall = chocolateFacade()
  wall.position.set(ghirardelliSquare.x, city.ground(ghirardelliSquare), ghirardelliSquare.z)
  wall.rotation.y = yaw
  const stand = sundaeCart()
  stand.position.set(cart.x, city.ground(cart), cart.z)
  stand.rotation.y = yaw
  root.add(wall, stand)
  for (const group of [wall, stand]) {
    group.updateMatrixWorld(true)
    group.traverse(node => { node.matrixWorldAutoUpdate = false })
  }
  return founder.build(root, assets, city, 'dev', 0x7d4330)
}
