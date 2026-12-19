import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'

const title = 'AI Indie Film Premiere'
const speaker = 'Prompt Auteur'
const center = { x: 1318.42, z: -225.2 }
const yaw = -1.48
const at = (x: number, z: number) => offset(center, yaw, z, -x)
const director = at(-3.25, 1.45)
const audience = at(-5.25, 2.35)
export const castroTheatre: Site = { name: 'Castro Theatre', ...center, range: 155, models: [] }

export class CastroPremiere {
  readonly place: Place = {
    ...audience, yaw: bearing(audience, at(-0.9, 0)), pitch: 0.18,
    id: 'castro-premiere', name: title, area: 'Castro Theatre', type: 'place',
    keywords: 'Castro Theatre neon marquee red carpet Prompt Auteur cinema',
  }
  speaking = false

  near(point: Point) {
    if (distance(point, director) < 3.5) return {
      title, goal: 'Castro Theatre · Red carpet', prompt: 'Ask about the film',
    }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    return [
      { speaker, text: 'Four hours. Fully generative. It’s about an intern waiting for their stock options to vest.', duration: 5.3, audio: '' },
      { speaker, text: 'The first three hours are just a loading bar. We call it slow cinema.', duration: 4.4, audio: '' },
      { speaker, text: 'There’s no post-credits scene. The options expire when you leave.', duration: 4.4, audio: '' },
    ]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

export function buildCastroTheatre(root: T.Group, assets: Assets, city: City, collision: Collision, premiere: CastroPremiere) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = Math.PI - yaw
  const stone = new Scenery(), glow = new Scenery()
  const plaster = '#e1bb94', trim = '#efd4a4', jade = '#255656', brass = '#b38747', dark = '#273037'
  const box = (p: XYZ, size: XYZ, color: string) => stone.box(p, size, color)
  const facadeWidth = 13.1
  box([0, 4.8, -0.34], [facadeWidth, 9.6, 0.95], plaster)
  box([0, 9.9, -0.29], [9.2, 0.65, 0.97], trim)
  box([0, 10.39, -0.3], [6.8, 0.42, 0.9], plaster)
  box([0, 10.73, -0.29], [4.6, 0.31, 0.84], trim)
  for (const side of [-1, 1]) {
    box([side * 5.56, 4.8, 0.2], [1.5, 9.6, 0.32], trim)
    for (const x of [5.18, 5.56, 5.94]) box([side * x, 5.75, 0.41], [0.14, 7.15, 0.16], brass)
    box([side * 3.35, 6.65, 0.19], [2.75, 2.65, 0.3], jade)
    for (let i = -2; i <= 2; i++) box([side * 3.35 + i * 0.46, 6.65, 0.38], [0.07, 2.42, 0.1], brass)
    box([side * 4.65, 1.14, 0.24], [0.82, 1.42, 0.19], dark)
  }
  box([0, 1.38, 0.18], [6.6, 2.8, 0.26], dark)
  for (let i = -2; i <= 2; i++) {
    box([i * 1.23, 1.29, 0.34], [1.11, 2.54, 0.2], jade)
    box([i * 1.23, 1.64, 0.46], [0.85, 1.48, 0.08], '#111c26')
    box([i * 1.23 + 0.27, 0.97, 0.53], [0.12, 0.035, 0.06], brass)
  }
  box([0, 3.18, 1.32], [10.5, 1.12, 2.6], jade)
  for (const y of [2.67, 3.71]) {
    glow.box([0, y, 2.64], [10.7, 0.08, 0.06], '#ff7358')
    for (const side of [-1, 1]) glow.box([side * 5.32, y, 1.35], [0.06, 0.08, 2.64], '#ff7358')
  }
  for (let i = -20; i <= 20; i++) glow.sphere([i * 0.252, 2.77, 2.66], [0.065, 0.065, 0.065], '#ffe3b0')
  const sign = label(9.95, 0.78, 1024, (c, w, h) => {
    c.fillStyle = '#ffdfa8'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#551e2e'
    c.font = 'bold 47px sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('AI INDIE FILM PREMIERE', w / 2, h * 0.45)
    c.font = 'bold 14px monospace'
    c.fillText('ONE NIGHT ONLY   /   THE OPTIONS VEST AT MIDNIGHT', w / 2, h * 0.84)
  })
  sign.position.set(0, 3.23, 2.634)
  stage.add(sign)
  box([0, 8, 0.68], [1.65, 8.1, 1.08], '#4b2534')
  const letters = label(1.57, 7.9, 192, (c, w, h) => {
    c.fillStyle = '#411a30'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#fd706e'
    c.lineWidth = 4
    c.shadowColor = '#ff3568'
    c.shadowBlur = 15
    c.strokeRect(10, 10, w - 20, h - 20)
    c.font = 'bold 136px sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff1d5'
    for (const [i, char] of [...'CASTRO'].entries()) {
      c.strokeText(char, w / 2, h * (i + 0.53) / 6)
      c.fillText(char, w / 2, h * (i + 0.53) / 6)
    }
  })
  letters.material.emissive.set(0xffffff)
  letters.material.emissiveMap = letters.material.map
  letters.material.emissiveIntensity = 1.35
  letters.position.set(0, 8, 1.225)
  stage.add(letters)
  for (const x of [-0.82, 0.82]) glow.box([x, 8, 1.25], [0.036, 7.92, 0.035], '#ff4c65')

  const carpet = new T.PlaneGeometry(4.7, 2.75, 8, 8)
  carpet.rotateX(-Math.PI / 2)
  carpet.translate(-2.2, 0, 1.67)
  const vertices = carpet.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, city.ground(at(vertices.getX(i), vertices.getZ(i))) - ground + 0.019)
  }
  carpet.computeVertexNormals()
  const rug = new T.Mesh(carpet, new T.MeshStandardMaterial({ color: '#a81537', roughness: 1 }))
  rug.receiveShadow = true
  stage.add(rug)
  for (const z of [0.55, 2.9]) {
    const posts: XYZ[] = []
    for (const x of [-4.5, -2.45, -0.4]) {
      const base = city.ground(at(x, z)) - ground
      stone.cylinder([x, base + 0.04, z], 0.15, 0.08, brass)
      stone.cylinder([x, base + 0.43, z], 0.036, 0.81, brass)
      stone.sphere([x, base + 0.86, z], [0.063, 0.063, 0.063], brass)
      posts.push([x, base + 0.75, z])
    }
    for (let i = 1; i < posts.length; i++) {
      const a = posts[i - 1], b = posts[i]
      let previous = a
      for (let n = 1; n <= 8; n++) {
        const t = n / 8
        const next: XYZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.24 * Math.sin(t * Math.PI), z]
        stone.tube(previous, next, 0.032, '#8d1434')
        previous = next
      }
    }
  }
  stage.add(stone.build(), glow.build(new T.MeshBasicMaterial({ toneMapped: false }), false))
  const host = new Actor(assets, 'isaac', 0x202127)
  host.place(city, director, bearing(director, audience))
  const neck = host.model.getObjectByName('neck')!
  const collar = new Scenery()
  collar.cylinder([0, 0.038, 0.008], 0.089, 0.092, '#14151b')
  for (let i = 0; i < 5; i++) collar.cylinder([0, 0.003 + i * 0.018, 0.008], 0.091, 0.006, '#303039')
  const knit = collar.build(undefined, false)
  knit.scale.setScalar(1 / neck.getWorldScale(new T.Vector3()).y)
  neck.add(knit)
  collision.objects.add({ ...at(0, 0.2), yaw: yaw + Math.PI / 2, radius: 0.24, halfLength: facadeWidth / 2, height: 2.8 })
  root.add(stage, host.root)
  let last = 0
  return (time: number, point: Point) => {
    host.pose(premiere.speaking ? 'talk' : 'idle')
    host.animate(Math.min(0.08, time - last), undefined, premiere.speaking ? point : audience)
    last = time
  }
}
