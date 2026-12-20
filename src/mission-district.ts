import * as T from 'three'
import { Actor } from './actors'
import type { Assets, Character } from './assets'
import { roadPose, type City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, ModelBatch, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

export const doloresPark: Site = { name: 'Dolores Park', x: 1988, z: 122, range: 106, models: [] }
export const valenciaStreet: Site = { name: 'Valencia Street', x: 2530, z: 35, range: 85, models: [] }
export const missionModels = ['booktote', 'coldbrew', 'paperbacks', 'bikecommute'] as const

interface Encounter {
  site: Site
  id: string
  title: string
  goal: string
  prompt: string
  actor: Character
  dialogue: readonly [speaker: string, text: string][]
  color: string
  ink: string
  ad: readonly [strap: string, headline: string, kicker: string]
  reveal: readonly [strap: string, headline: string, kicker: string]
  position: Point
  sign: Point
  yaw: number
}

function encounters(city: City): Encounter[] {
  const street = city.streets.get('13065000')!
  const curb = roadPose(street, 45, -street.halfWidth - street.sidewalk + 0.3)
  const picnic = { x: 1982.3, z: 128 }
  const yoga = { x: 1992.7, z: 122.2 }
  return [{
    site: doloresPark, id: 'series-picnic', title: 'Series A Picnic', goal: 'Dolores Park · Seed blanket',
    prompt: 'Ask for a grape', actor: 'asha',
    dialogue: [
      ['Picnic Founder', 'Of course you can have a grape. Regular or preferred?'],
      ['Picnic Founder', 'Preferred gets eaten first when the cops make us fold the blanket.'],
    ],
    color: '#511b37', ink: '#ffd2a5',
    ad: ['DOLORES PARK CAPITAL', 'SERIES A PICNIC', 'PRE-SEED. LITERALLY.'],
    reveal: ['YOUR GRAPE HAS VESTED', 'PREFERRED GRAPE', '1 OF 12,000 FULLY DILUTED'],
    position: picnic, sign: { x: 1983.55, z: 126.15 }, yaw: 2.1,
  }, {
    site: doloresPark, id: 'human-yoga', title: 'Human-in-the-Loop Yoga', goal: 'Dolores Park · Mindful automation',
    prompt: 'Try a free breath', actor: 'kim',
    dialogue: [
      ['Breath Coach', 'Breathe in for four. Breathe out for seven.'],
      ['Breath Coach', 'After the trial, you can still breathe in.'],
    ],
    color: '#20403c', ink: '#faf2be',
    ad: ['HUMAN-IN-THE-LOOP YOGA', 'INHALE FREE', 'EXHALE WITH PLUS'],
    reveal: ['FREE TRIAL COMPLETE', 'EXHALE LOCKED', 'RESTORE BREATHING  ›'],
    position: yoga, sign: { x: 1993.5, z: 120.4 }, yaw: 2.1,
  }, {
    site: valenciaStreet, id: 'rent-service', title: 'Rent as a Service', goal: 'Valencia St · Leasing kiosk',
    prompt: 'Tour the studio', actor: 'joy',
    dialogue: [
      ['Leasing Agent', 'It’s a true studio. You can fit a mattress or open the front door.'],
      ['Leasing Agent', 'Opening the door is free. Closing it counts as a second bedroom.'],
    ],
    color: '#17336d', ink: '#fefa68',
    ad: ['VALENCIA LEASING LAB', 'RENT AS A SERVICE', 'STUDIO · 1 DOOR · $3,900/MO'],
    reveal: ['FLOOR PLAN UPDATED', 'YOU ARE THE WALL', 'ADD A ROOMMATE TO FINISH THE ROOM'],
    position: curb, sign: offset(curb, curb.yaw, 1.8, -0.29), yaw: curb.yaw,
  }]
}

export class MissionDistrict {
  private encounters: Encounter[]
  private revealed = new Set<string>()

  constructor(city: City) {
    this.encounters = encounters(city)
  }

  get places(): Place[] {
    return this.encounters.map(stop => ({
      id: stop.id, name: stop.title, area: stop.goal, type: 'place',
      keywords: 'Mission District ' + (stop.site === doloresPark ? 'Dolores Park picnic' : 'Valencia Street'),
      ...offset(stop.position, stop.yaw, -3.15), yaw: bearing(offset(stop.position, stop.yaw, -3.15), stop.sign),
      pitch: -0.04,
    }))
  }

  near(point: Point) {
    let closest: Encounter | undefined
    let range = 4
    for (const stop of this.encounters) {
      const d = distance(point, stop.position)
      if (d >= range) continue
      range = d
      closest = stop
    }
    return closest
  }

  interact(stop: Encounter): Line[] {
    this.revealed.add(stop.id)
    return stop.dialogue.map(([speaker, text]) => spoken(speaker, text))
  }

  hasRevealed(id: string) {
    return this.revealed.has(id)
  }

  build(site: Site, root: T.Group, assets: Assets, city: City, collision: Collision) {
    const props = new ModelBatch(), fixtures = new Scenery()
    const cast: Actor[] = []
    const boards = this.encounters.filter(stop => stop.site === site).map(stop => {
      const host = new Actor(assets, stop.actor, undefined, stop.dialogue[0][0])
      host.place(city, stop.position, stop.yaw + Math.PI)
      host.pose('talk', 0)
      root.add(host.root)
      cast.push(host)
      collision.objects.add({ ...stop.position, yaw: stop.yaw, radius: 0.26, halfLength: 0.23, height: 1.75 })
      return { stop, ...billboard(root, fixtures, city, collision, stop) }
    })
    if (site === doloresPark) {
      picnic(root, props, city, { x: 1984.1, z: 129.8 }, 1.76, 1.62, 0x94364c)
      picnic(root, props, city, { x: 1987.4, z: 134.5 }, 2.35, 1.85, 0xd2a554)
      mat(root, city, { x: 1994.2, z: 123.8 }, 0.72, 2.12, 0x416b66)
      mat(root, city, { x: 1992.4, z: 125.2 }, 0.72, 2.12, 0xa95f4b)
      mat(root, city, { x: 1995.5, z: 126.7 }, 0.72, 2.12, 0x5b6787)
      for (const [name, x, z, yaw, phone] of [
        ['lou', 1986.1, 133.6, 2, true],
        ['carmen', 1988.9, 134.1, -1.65, false],
        ['nik', 1995.5, 126.7, -0.6, false],
      ] as const) {
        const guest = new Actor(assets, name)
        guest.place(city, { x, z }, yaw)
        if (phone) guest.text(assets)
        else guest.pose('idle', 0, 0.92, x % 1)
        cast.push(guest)
        root.add(guest.root)
      }
    } else {
      const { stop } = boards[0]
      const bike = offset(stop.position, stop.yaw, 4.75, -0.2)
      fixtures.cylinder([bike.x, city.ground(bike) + 0.43, bike.z], 0.04, 0.86, 0x536371)
      props.add('bikecommute', [bike.x, city.ground(bike), bike.z], 1.04, -stop.yaw + Math.PI / 2)
    }
    root.add(props.build(assets), fixtures.build())
    let last = 0
    return (time: number) => {
      const dt = Math.min(0.08, time - last)
      last = time
      for (const actor of cast) actor.animate(dt)
      for (const { stop, ad, reveal } of boards) {
        reveal.visible = this.hasRevealed(stop.id)
        ad.visible = !reveal.visible
      }
    }
  }
}

function billboard(root: T.Group, fixtures: Scenery, city: City, collision: Collision, stop: Encounter) {
  const { sign, yaw } = stop
  const { x, z } = sign
  const front = offset(sign, yaw, -0.057)
  const y = city.ground(sign)
  const narrow = stop.site === valenciaStreet
  const width = narrow ? 1.06 : 1.82
  const height = narrow ? 1.56 : 1.02
  const center = narrow ? 1.20 : 1.57
  const angle = -yaw
  fixtures.box([x, y + center, z], [width + 0.074, height + 0.074, 0.1], 0x292c31, angle)
  for (const side of [-1, 1]) {
    const leg = offset(sign, yaw, 0, side * width * 0.39)
    fixtures.box([leg.x, y + center / 2, leg.z], [0.046, center, 0.069], 0x353f42, angle)
  }
  const faces = [stop.ad, stop.reveal].map(([strap, headline, kicker], index) => {
    const face = label(width, height, 768, (ctx, w, h) => {
      const dark = index ? stop.ink : stop.color
      const light = index ? stop.color : stop.ink
      ctx.fillStyle = dark
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = light
      ctx.fillRect(33, h * 0.22, w - 66, 4)
      const type = (s: string, size: number, at: number, font: string) => {
        ctx.font = 'bold ' + size + 'px ' + font
        ctx.textAlign = 'center'
        ctx.fillText(s, w / 2, h * at, w - 96)
      }
      type(strap, 29, 0.15, 'monospace')
      const words = headline.split(' ')
      const split = Math.ceil(words.length / 2)
      type(words.slice(0, split).join(' '), 110, 0.48, 'Arial')
      type(words.slice(split).join(' '), 110, 0.69, 'Arial')
      ctx.fillRect(33, h * 0.76, w - 66, h * 0.16)
      ctx.fillStyle = dark
      type(kicker, 28, 0.87, 'monospace')
    })
    face.position.set(front.x, y + center, front.z)
    face.rotation.y = angle
    face.visible = index === 0
    root.add(face)
    return face
  })
  collision.objects.add({ ...sign, yaw, halfLength: 0.09, radius: width / 2, height: center + height / 2 })
  return { ad: faces[0], reveal: faces[1] }
}

function picnic(root: T.Group, props: ModelBatch, city: City, point: Point, w: number, h: number, color: number) {
  mat(root, city, point, w, h, color)
  for (const [name, dx, dz, height] of [
    ['booktote', -0.43, -0.26, 0.31], ['coldbrew', 0.43, 0.32, 0.20], ['paperbacks', 0.24, -0.49, 0.14],
  ] as const) {
    const x = point.x + dx, z = point.z + dz
    props.add(name, [x, city.height(x, z) + 0.025, z], height, dx * 4)
  }
}

function mat(root: T.Group, city: City, point: Point, width: number, length: number, hue: number) {
  const geometry = new T.PlaneGeometry(width, length, 8, 8)
  geometry.rotateX(-Math.PI / 2)
  const positions = geometry.getAttribute('position')
  const colors = []
  const color = new T.Color(hue)
  const y = city.ground(point)
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i)
    positions.setY(i, city.height(point.x + x, point.z + z) - y + 0.028)
    const edge = Math.abs(x) > width * 0.47 || Math.abs(z) > length * 0.47
    const tone = edge ? 0.57 : i % 4 === 0 ? 1.36 : 1
    colors.push(color.r * tone, color.g * tone, color.b * tone)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 }))
  mesh.position.set(point.x, y, point.z)
  mesh.receiveShadow = true
  root.add(mesh)
}
