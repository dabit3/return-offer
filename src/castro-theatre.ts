import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import { theatreDoors as center, theatreYaw as yaw } from './castro-block'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { architecturalPaint } from './patina'
import { freezeScenery, label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

const title = 'AI Indie Film Premiere'
const speaker = 'Prompt Auteur'
const at = (x: number, z: number) => offset(center, yaw, z, -x)
const director = at(-3.25, 1.45)
const audience = at(-5.25, 2.35)
export const castroTheatre: Site = { name: 'Castro Theatre', ...center, range: 235, models: [] }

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
      spoken(speaker, 'The whole film is AI, and it runs four hours. It’s about an intern waiting for his stock options to vest.'),
      spoken(speaker, 'The first three hours are just a loading bar. We call it slow cinema.'),
      spoken(speaker, 'There’s no post-credits scene. The options expire when you leave.'),
    ]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

function lobbyPoster() {
  const poster = label(1.12, 1.77, 320, (c, w, h) => {
    c.fillStyle = '#172539'
    c.fillRect(0, 0, w, h)
    const gold = '#ffdc99'
    c.fillStyle = '#e76639'
    c.beginPath()
    c.arc(w / 2, 238, 128, 0, 2 * Math.PI)
    c.fill()
    c.fillStyle = '#712738'
    for (let i = 0; i < 12; i++) c.fillRect(26 + i * 23, 235 - 61 * Math.sin(i * 8.1), 23, 85)
    c.fillStyle = '#172539'
    c.fillRect(0, 309, w, h - 309)
    c.fillRect(138, 114, 44, 193)
    c.beginPath()
    c.moveTo(56, 314)
    c.lineTo(264, 314)
    c.lineTo(160, 204)
    c.fill()
    c.fillStyle = gold
    for (let i = 0; i < 4; i++) c.fillRect(148, 125 + i * 21, 24, 12)
    c.strokeStyle = gold
    c.lineWidth = 3
    c.strokeRect(12, 12, w - 24, h - 24)
    c.textAlign = 'center'
    c.font = 'bold 18px monospace'
    c.fillText('A PROMPT AUTEUR FILM', w / 2, 53)
    c.fillText('ONE NIGHT ONLY', w / 2, 467)
    c.font = 'bold 42px "Barlow Condensed", sans-serif'
    c.fillText('THE VESTING', w / 2, 345, w - 53)
    c.font = 'bold 100px "Barlow Condensed", sans-serif'
    c.fillText('CLIFF', w / 2, 429, w - 52)
  })
  poster.material.emissiveMap = poster.material.map
  poster.material.emissive.setScalar(.38)
  return poster
}

export function buildCastroTheatre(root: T.Group, assets: Assets, city: City, collision: Collision, premiere: CastroPremiere) {
  const stage = new T.Group()
  const ground = city.ground(center)
  stage.position.set(center.x, ground, center.z)
  stage.rotation.y = Math.PI - yaw
  const stone = new Scenery(), glow = new Scenery()
  const plaster = '#e1c8ae', trim = '#f4e6d1', jade = '#255656', brass = '#b38747', dark = '#273037'
  const box = (p: XYZ, size: XYZ, color: string) => stone.box(p, size, color)
  const facadeWidth = 13.58
  box([0, 2, -.67], [facadeWidth, 5.2, 1.62], plaster)
  box([0, 10.98, -.38], [30.35, 13.34, 1.68], plaster)
  for (const y of [4.43, 16.33, 17.68]) {
    box([0, y, .49], [30.52, .24, .61], trim)
    box([0, y + .17, .52], [30.58, .11, .73], '#8d8478')
  }
  // Central mullioned arch, shell and scrolled Spanish Baroque parapet.
  const arch = (x: number, y: number, r: number, rise: number, z: number, size: number, color: string) => {
    const point = (i: number): XYZ => [x + r * Math.cos(i * Math.PI / 20), y + rise * Math.sin(i * Math.PI / 20), z]
    for (let i = 0; i < 20; i++) stone.beam(point(i), point(i + 1), size, color)
  }
  for (let i = -6; i <= 6; i++) {
    const x = i * .32, h = 7.12 + Math.sqrt(2.12 ** 2 - x ** 2)
    box([x, 4.52 + h / 2, .5], [.324, h, .13], dark)
    box([x + .16, 4.52 + h / 2, .61], [.044, h, .12], trim)
  }
  for (let i = 0; i < 11; i++) box([0, 5.1 + i * .65, .62], [4.19, .049, .1], trim)
  arch(0, 11.62, 2.14, 2.18, .68, .27, trim)
  arch(0, 11.62, 2.46, 2.52, .62, .16, trim)
  for (const x of [-2.22, 2.22]) box([x, 8.08, .61], [.29, 7.23, .37], trim)
  for (let i = -7; i <= 7; i++) {
    const a = i * .158
    stone.beam([0, 14.86, .6], [1.33 * Math.sin(a), 14.86 + 1.27 * Math.cos(a), .88], .13, trim)
  }
  stone.sphere([0, 14.93, .76], [.49, .52, .29], trim)
  box([0, 18, -.32], [5.6, 2.86, 1.5], plaster)
  arch(0, 19.19, 2.82, 1.96, .49, .24, trim)
  for (let i = -9; i <= 9; i++) {
    const x = i * .29, h = 1.94 * Math.sqrt(1 - (x / 2.8) ** 2)
    box([x, 19.19 + h / 2, -.33], [.296, h, 1.49], plaster)
  }
  stone.sphere([0, 19.71, .52], [.84, 1.03, .34], trim)
  const poster = lobbyPoster()
  for (const side of [-1, 1]) {
    for (const x of [3.78, 6.05, 12.96]) {
      box([side * x, 11.1, .51], [1.46, 13.62, .26], trim)
      box([side * x, 11.1, .62], [.91, 11.4, .13], plaster)
      for (const y of [4.77, 16.55, 17.78]) box([side * x, y, .59], [1.73, .31, .7], trim)
    }
    const x = side * 9.46
    box([x, 5.95, .55], [1.68, 3.05, .21], dark)
    for (let i = -3; i <= 3; i++) box([x + i * .26, 5.95, .72], [.072, 3.12, .19], trim)
    for (const y of [5.66, 6.92, 7.51]) box([x, y, .7], [2.05, .14, .35], trim)
    arch(x, 7.48, .79, .74, .71, .15, trim)
    for (let i = 0; i < 7; i++) {
      const y = 6.24 + i * 1.44
      stone.box([side * 3.78, y, .73], [.8, .8, .17], trim, 0, 0, Math.PI / 4)
      stone.sphere([side * 3.78, y, .84], [.31, .31, .16], plaster)
    }
    const scroll = (j: number) => 2.29 * (1 - Math.cos(j / 11 * Math.PI / 2))
    for (let j = 0; j < 12; j++) {
      const h = scroll(j)
      box([side * (5.92 - .28 * j), 17.49 + h / 2, -.26], [.286, h + .35, 1.49], plaster)
      const ledge = (i: number): XYZ => [side * (5.92 - .28 * i), 17.71 + scroll(i), .51]
      if (j) stone.beam(ledge(j - 1), ledge(j), .39, trim)
    }
    for (const h of [17.9, 19.3]) stone.sphere([side * 3.4, h, .34], [.57, .52, .36], trim)
    box([side * 5.65, 1.72, .17], [2.1, 4.14, .5], trim)
    box([side * 5.65, 1.57, .44], [1.33, 1.99, .14], brass)
    box([side * 5.65, 1.57, .52], [1.18, 1.86, .045], dark)
    const frame = poster.clone()
    frame.position.set(side * 5.65, 1.57, .546)
    stage.add(frame)
  }
  box([0, 1.68, 0.18], [9.3, 3.86, 0.26], dark)
  for (let i = -3; i <= 3; i++) {
    arch(i * 1.23, 2.64, .57, .66, .44, .077, brass)
    box([i * 1.23, 1.29, 0.34], [1.11, 2.54, 0.2], jade)
    box([i * 1.23, 1.64, 0.46], [0.85, 1.48, 0.08], '#111c26')
    box([i * 1.23 + 0.27, 0.97, 0.53], [0.12, 0.035, 0.06], brass)
  }
  box([0, 4.22, 1.81], [12.48, 1.4, 3.64], jade)
  for (const y of [3.53, 4.82]) {
    glow.box([0, y, 3.65], [12.57, .054, .069], '#ff6442')
    for (const side of [-1, 1]) glow.box([side * 6.26, y, 1.84], [.06, .054, 3.65], '#ff6442')
  }
  for (let i = -10; i <= 10; i++) {
    stone.box([i * .58, 4.99, 3.57], [.416, .416, .13], brass, 0, 0, Math.PI / 4)
    glow.box([i * .58, 4.99, 3.65], [.26, .26, .05], '#ff6749', 0, 0, Math.PI / 4)
  }
  for (let i = -24; i <= 24; i++) {
    for (const z of [.86, 3.47]) glow.sphere([i * .25, 3.49, z], [.059, .056, .059], '#ffe3b0')
  }
  const sign = label(12.18, .97, 1024, (c, w, h) => {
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
  sign.position.set(0, 4.19, 3.64)
  sign.material.emissiveMap = sign.material.map
  sign.material.emissive.setScalar(.47)
  stage.add(sign)
  const blade = -6.46
  box([blade, 11.49, 1.96], [.49, 12.04, 2.65], '#20383a')
  const letters = label(2.52, 11.94, 256, (c, w, h) => {
    c.fillStyle = '#67232b'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#4eefe6'
    c.lineWidth = 4
    c.shadowColor = '#ff3568'
    c.shadowBlur = 15
    c.strokeRect(10, 10, w - 20, h - 20)
    c.strokeStyle = '#ff4d21'
    c.lineWidth = 12
    c.font = 'bold 194px "Barlow Condensed", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#ffdf90'
    for (const [i, char] of [...'CASTRO'].entries()) {
      c.strokeText(char, w / 2, h * (i + 0.53) / 6)
      c.fillText(char, w / 2, h * (i + 0.53) / 6)
    }
  })
  letters.material.emissive.set(0xffffff)
  letters.material.emissiveMap = letters.material.map
  letters.material.emissiveIntensity = 1.16
  const sidePanel = label(3.08, .96, 512, (c, w, h) => {
    c.fillStyle = '#ffdfa8'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#551e2e'
    c.font = 'bold 98px "Barlow Condensed", sans-serif'
    c.textAlign = 'center'
    c.fillText('CASTRO', w / 2, h * .72)
  })
  sidePanel.material.emissiveMap = sidePanel.material.map
  sidePanel.material.emissive.setScalar(.47)
  for (const side of [-1, 1]) {
    const neon = letters.clone(), panel = sidePanel.clone()
    neon.rotation.y = panel.rotation.y = side * Math.PI / 2
    neon.position.set(blade + side * .252, 11.49, 1.96)
    panel.position.set(side * 6.254, 4.19, 1.95)
    stage.add(neon, panel)
    glow.box([blade + side * .163, 11.49, 3.3], [.042, 11.94, .04], '#43e7de')
    stone.tube([blade, 16.1, 3.17], [blade + side * 4.1, 17.74, .55], .023, dark)
  }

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
  stage.add(stone.build(architecturalPaint(assets.textures.patina)), glow.build(new T.MeshBasicMaterial({ toneMapped: false }), false))
  const host = new Actor(assets, 'isaac', 0x202127, speaker)
  host.place(city, director, bearing(director, audience))
  const neck = host.model.getObjectByName('neck')!
  const collar = new Scenery()
  collar.cylinder([0, 0.038, 0.008], 0.089, 0.092, '#14151b')
  for (let i = 0; i < 5; i++) collar.cylinder([0, 0.003 + i * 0.018, 0.008], 0.091, 0.006, '#303039')
  const knit = collar.build(undefined, false)
  knit.scale.setScalar(1 / neck.getWorldScale(new T.Vector3()).y)
  neck.add(knit)
  collision.objects.add({ ...at(0, -.25), yaw, radius: facadeWidth / 2, halfLength: .69, height: 3.52 })
  collision.objects.add({ ...at(-2.45, 2.9), yaw, radius: 2.13, halfLength: .08, height: .87 })
  freezeScenery(stage)
  root.add(stage, host.root)
  let last = 0
  return (time: number, point: Point) => {
    host.pose(premiere.speaking ? 'talk' : 'idle')
    host.animate(Math.min(0.08, time - last), undefined, premiere.speaking ? point : audience)
    last = time
  }
}
