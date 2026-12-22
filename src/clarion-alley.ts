import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import { randomSource } from './math'
import { freezeScenery, Scenery } from './scenery'

export const clarionAlley: Site = { name: 'Mission Dolores & Clarion Alley Murals', x: 2107, z: -484, range: 85, models: [] }
const wall = { x: clarionAlley.x, z: clarionAlley.z, yaw: .08, radius: 7.2, halfLength: .22, height: 3.65 }
const tripod = { x: 2107.85, z: -482.1, yaw: 0, radius: .38, halfLength: .33, height: 1.27 }

export function muralFounder() {
  return new LandmarkFounder({ x: 2105.8, z: -482.1 }, { x: 2105.8, z: -479.8 }, {
    id: 'clarion-alley', name: clarionAlley.name, area: 'Mission District',
    keywords: 'Mission Dolores chapel adobe Clarion Alley street art murals spray paint Generative Mural-Wrapper Founder',
  }, 'Generative Mural-Wrapper Founder', 'Mission District · Art as a subscription', [
    'We turned every mural in the Mission into a token. Then we pivoted to an AI paint roller. We’ve raised $18M, and nobody’s painted anything.',
    'The artists asked for a wall. We put them on a waitlist for Wall-as-a-Service.',
    'We call the paint community-owned. The cap table is not part of the mural.',
  ])
}

export function clarionObstacles(collision: Collision) {
  collision.objects.add({ ...wall, yaw: -wall.yaw })
  collision.objects.add(tripod)
}

function paintMural(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rng = randomSource(1659)
  ctx.scale(w / 1440, h / 320)
  ctx.fillStyle = '#23183e'
  ctx.fillRect(0, 0, 1440, 320)
  const ribbons = ['#e94849', '#ffa84e', '#ffdc72', '#45c9ba', '#2486a6', '#843e91']
  for (const [i, color] of ribbons.entries()) {
    const y = i * 39 + 50
    ctx.beginPath()
    ctx.moveTo(-15, y)
    ctx.bezierCurveTo(280, y - 198 + i * 12, 300, y + 169, 606, y + 34)
    ctx.bezierCurveTo(940, y - 152, 1130, y + 78, 1465, y - 73)
    ctx.lineWidth = 37
    ctx.strokeStyle = color
    ctx.stroke()
  }
  for (let i = 0; i < 135; i++) {
    const x = rng() * 1440, y = rng() * 320, r = 1 + rng() * 7
    ctx.fillStyle = i % 3 === 0 ? '#ffdb98' : '#34204e'
    ctx.globalAlpha = .22 + rng() * .54
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  for (const [index, x] of [145, 441, 1000, 1295].entries()) {
    ctx.save()
    ctx.translate(x, index % 2 === 0 ? 155 : 180)
    ctx.rotate(index % 2 === 0 ? -.14 : .22)
    for (let petal = 0; petal < 8; petal++) {
      ctx.rotate(Math.PI / 4)
      ctx.beginPath()
      ctx.ellipse(0, 53, 27, 47, 0, 0, 2 * Math.PI)
      ctx.fillStyle = petal % 2 === 0 ? '#f35778' : '#ff925b'
      ctx.fill()
      ctx.strokeStyle = '#392044'
      ctx.lineWidth = 5
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(0, 0, 32, 0, 2 * Math.PI)
    ctx.fillStyle = '#ffe168'
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  ctx.save()
  ctx.translate(722, 169)
  ctx.rotate(-.08)
  ctx.fillStyle = '#281b43'
  ctx.beginPath()
  ctx.moveTo(-231, -65)
  ctx.lineTo(221, -75)
  ctx.lineTo(242, 50)
  ctx.lineTo(-220, 67)
  ctx.closePath()
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.font = '900 68px "Barlow Condensed", sans-serif'
  ctx.fillStyle = '#fff0b2'
  ctx.fillText('CLARION ALLEY', 0, 3, 412)
  ctx.font = 'bold 21px monospace'
  ctx.fillStyle = '#6cf2d3'
  ctx.fillText('THE WALLS BELONG TO EVERYONE', 0, 41)
  ctx.restore()
  ctx.globalAlpha = .14
  ctx.fillStyle = '#251a36'
  for (let y = 8; y < 320; y += 32) {
    ctx.fillRect(0, y, 1440, 2)
    for (let x = y % 64; x < 1440; x += 64) ctx.fillRect(x, y, 2, 32)
  }
}

export function warmMissionFacade(model: T.Object3D) {
  const palette = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
  const warmed = (material: T.Material) => {
    if (!(material instanceof T.MeshStandardMaterial)) return material
    let surface = palette.get(material)
    if (!surface) {
      surface = material.clone()
      surface.emissive.set('#ffc085')
      surface.emissiveIntensity = .045
      palette.set(material, surface)
    }
    return surface
  }
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return
    part.material = Array.isArray(part.material) ? part.material.map(warmed) : warmed(part.material)
  })
}

export function buildClarionAlley(root: T.Group, assets: Assets, city: City, encounter: LandmarkFounder) {
  const solid = new T.Group()
  const stone = new Scenery()
  stone.box([0, 1.78, 0], [wall.radius * 2, 3.56, wall.halfLength * 2], '#c89172')
  stone.box([0, 3.59, 0], [wall.radius * 2, .12, .5], '#e2ba90')
  for (const x of [-5.5, 0, 5.5]) {
    stone.box([x, 3.43, .33], [.44, .16, .33], '#543649')
    stone.box([x, 3.343, .4], [.30, .02, .14], '#ffc997')
  }
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 341
  paintMural(canvas.getContext('2d')!, canvas.width, canvas.height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const art = new T.Mesh(new T.PlaneGeometry(14.1, 3.13), new T.MeshLambertMaterial({
    map, emissiveMap: map, emissive: '#ffc394', emissiveIntensity: .34,
  }))
  art.position.set(0, 1.74, .225)
  solid.add(stone.buildMerged(), art)
  solid.position.set(wall.x, city.ground(wall) - .09, wall.z)
  solid.rotation.y = wall.yaw
  root.add(solid)

  const kit = new Scenery()
  for (const [i, color] of ['#ff556c', '#37cfc6', '#efd24d', '#884fac', '#eae1cf'].entries()) {
    const x = -.65 - .14 * (i % 3), z = .08 + .15 * Math.floor(i / 3)
    kit.cylinder([x, .105, z], .042, .21, color)
    kit.cylinder([x, .041, z], .043, .017, '#dfd4bc')
    kit.cylinder([x, .222, z], .031, .027, '#33334c')
  }
  for (const [x, z] of [[-.34, -.2], [.32, -.2], [0, .32]]) {
    kit.tube([x, .015, z], [0, 1.13, 0], .021, '#383342')
  }
  kit.box([0, 1.19, 0], [.25, .15, .14], '#24242e')
  kit.box([0, 1.19, -.084], [.095, .09, .062], '#593845')
  const stand = kit.buildMerged()
  stand.position.set(tripod.x, city.ground(tripod), tripod.z)
  root.add(stand)
  freezeScenery(solid)
  freezeScenery(stand)
  return encounter.build(root, assets, city, 'juno', 0xd85671, { lightweight: true })
}
