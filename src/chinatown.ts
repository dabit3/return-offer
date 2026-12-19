import * as T from 'three'
import { roadPose, type City } from './city'
import type { Site } from './landmarks'
import { mix } from './math'
import { Scenery, label, type XYZ } from './scenery'

const silk = '#d0181c'
const brass = '#eaaa56'
const blackenedSteel = '#383536'

function paperLanterns() {
  const profile = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    return new T.Vector2(0.33 * (0.48 + 0.52 * Math.sin(t * Math.PI)), (t - 0.5) * 0.63)
  })
  const paper = new T.LatheGeometry(profile, 24)
  const position = paper.getAttribute('position')
  const colors = []
  const red = new T.Color('#ad0c18'), orange = new T.Color('#ff6b32'), color = new T.Color()
  for (let i = 0; i < position.count; i++) {
    const angle = Math.atan2(position.getX(i), position.getZ(i))
    const ribs = (1 - Math.cos(angle * 12)) * 0.5
    const height = 1 - Math.abs(position.getY(i)) / 0.315
    color.copy(red).lerp(orange, (0.13 + 0.7 * height ** 0.65) * (0.42 + 0.58 * ribs))
    colors.push(color.r, color.g, color.b)
  }
  paper.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return paper
}

export function chinatown(site: Site, city: City) {
  const root = new T.Group()
  const fixtures = new Scenery()
  const lanterns = new Scenery()
  const paper = paperLanterns()
  const metal = new T.MeshStandardMaterial({ roughness: 0.82 })
  const addLantern = (at: XYZ, size: number, drop: number) => {
    const [x, y, z] = at
    const center = y - drop - 0.315 * size
    fixtures.tube(at, [x, center, z], 0.009, blackenedSteel)
    lanterns.solid(paper, [x, center, z], [size, size, size], '#ffffff')
    for (const side of [-1, 1])
      fixtures.cylinder([x, center + side * 0.322 * size, z], 0.162 * size, 0.042 * size, brass)
    fixtures.cylinder([x, center - 0.453 * size, z], 0.027 * size, 0.24 * size, silk)
    fixtures.cylinder([x, center - 0.553 * size, z], 0.05 * size, 0.085 * size, '#f59e2b')
  }

  for (const [road, stations] of [
    [city.streets.get('6390000'), [21, 15.5, 10]],
    [city.streets.get('6391000'), [11, 19, 30, 42, 55]],
  ] as const) {
    if (!road) continue
    for (const [row, along] of stations.entries()) {
      const span = road.halfWidth + 1.55
      const a = roadPose(road, along, -span), b = roadPose(road, along, span)
      const leftY = city.ground(a), rightY = city.ground(b)
      const cable = (t: number): XYZ => [mix(a.x, b.x, t), mix(leftY, rightY, t) + 8.25 - 1.05 * 4 * t * (1 - t), mix(a.z, b.z, t)]
      for (const [p, y] of [[a, leftY], [b, rightY]] as const) {
        city.addPole(p)
        fixtures.cylinder([p.x, y + 4.1, p.z], 0.073, 8.2, blackenedSteel)
        fixtures.cylinder([p.x, y + 0.49, p.z], 0.112, 0.98, '#444142')
        fixtures.cylinder([p.x, y + 0.07, p.z], 0.184, 0.14, '#514b47')
        fixtures.cylinder([p.x, y + 8.25, p.z], 0.105, 0.1, brass)
      }
      for (let i = 0; i < 12; i++) fixtures.tube(cable(i / 12), cable((i + 1) / 12), 0.014, blackenedSteel)
      for (let i = 1; i < 8; i++) addLantern(cable(i / 8), i === 4 ? 1.22 : 1, 0.12 + ((i + row) % 3) * 0.09)
    }
  }

  const [gate] = site.models
  if (gate) {
    const [, x, y, z, , , , angle] = gate
    const trim = new T.Group()
    trim.position.set(x, y, z)
    trim.rotation.y = angle + Math.PI / 2
    const streetSign = label(1.46, 0.43, 384, (ctx, w, h) => {
      ctx.fillStyle = '#1b4c3b'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#dce5ce'
      ctx.lineWidth = 4
      ctx.strokeRect(7, 7, w - 14, h - 14)
      ctx.fillStyle = '#f1f0d7'
      ctx.textAlign = 'center'
      ctx.font = '700 48px sans-serif'
      ctx.fillText('GRANT AVE', w / 2, h * 0.49)
      ctx.font = '28px sans-serif'
      ctx.fillText('都板街', w / 2, h * 0.81)
    })
    streetSign.position.set(7.6, 3.75, 2.55)
    const post = new Scenery()
    post.cylinder([7.6, 1.88, 2.57], 0.049, 3.76, blackenedSteel)
    trim.add(streetSign, post.build(metal))
    root.add(trim)
  }

  root.add(fixtures.build(metal), lanterns.build(new T.MeshBasicMaterial({ vertexColors: true }), false))
  return root
}
