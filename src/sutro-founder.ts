import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'EMF-Shielded Bio-Sovereign Founder'
export const sutroFounderSite: Site = { name: 'Sutro Overlook', x: -247, z: 523, range: 95, models: [] }
const approach = { x: -245, z: 519 }
const facing = bearing(sutroFounderSite, approach)
const dialogue = [
  'This is the $12,000 Faraday Pod for Deep Work. It blocks Wi-Fi, phone calls, and feedback.',
  'Why pitch under Sutro Tower? If my hoodie works here, imagine what it can do in a WeWork.',
  'The pod has no signal, no door handle, and a six-month waitlist. We call that founder mode.',
]

export class SutroFounder {
  readonly place: Place = {
    id: 'sutro-overlook', name: sutroFounderSite.name, area: 'Mount Sutro · Broadcast ridge', type: 'place',
    keywords: 'Sutro Tower Twin Peaks Faraday Pod', ...approach, yaw: bearing(approach, sutroFounderSite),
  }
  private elevation?: number
  private order = Shuffle.pitch(dialogue.length)
  speaking = false

  open(city: Pick<City, 'ground'>) {
    this.elevation = city.ground(approach)
  }

  near(point: Point & { y: number }) {
    if (this.elevation !== undefined && Math.abs(point.y - this.elevation) < 1.2 && distance(point, approach) < 3.25) {
      return { title, goal: 'Sutro Overlook · $12,000 Faraday Pod for Deep Work', prompt: 'Hear the Faraday Pod pitch' }
    }
  }

  interact(point: Point & { y: number }): Line[] {
    if (!this.near(point)) return []
    const text = dialogue[this.order.next()]
    return [spoken(title, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === title
  }
}

function foilHood(actor: Actor) {
  const hood = new T.Group()
  hood.position.set(0, 13, .5)
  const shell = new T.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 1.03, Math.PI - 1.03)
  shell.rotateX(Math.PI / 2)
  const cloth = new T.Mesh(shell, new T.MeshStandardMaterial({ color: 0x23283b, roughness: .86 }))
  cloth.scale.set(12.7, 15.7, 15.1)
  cloth.castShadow = true
  const lining = new T.Mesh(shell, new T.MeshStandardMaterial({
    color: 0xb9cbd9, metalness: .69, roughness: .37, side: T.BackSide,
  }))
  lining.scale.set(12.2, 15.1, 14.8)
  const binding = new T.Mesh(new T.TorusGeometry(1, .075, 6, 30),
    new T.MeshStandardMaterial({ color: 0xc4ced4, metalness: .63, roughness: .38 }))
  binding.position.z = 7.7
  binding.scale.set(10.7, 13.3, 12)
  hood.add(cloth, lining, binding)
  actor.model.getObjectByName('Head')!.add(hood)
}

function pitchSign() {
  const frame = new Scenery()
  for (const side of [-1, 1]) {
    frame.beam([side * .69, .01, .38], [side * .65, 1.42, .02], .069, 0x303b45)
    frame.beam([side * .69, .01, -.36], [side * .65, 1.42, .02], .069, 0x303b45)
  }
  frame.box([0, .94, .07], [1.46, .96, .06], 0x313c48)
  const face = label(1.44, .94, 640, (c, w, h) => {
    c.fillStyle = '#111e2c'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#ffcf65'
    c.lineWidth = 5
    c.strokeRect(17, 17, w - 34, h - 34)
    c.fillStyle = '#ffcf65'
    c.fillRect(30, 30, w - 60, 61)
    c.textAlign = 'center'
    c.font = 'bold 36px sans-serif'
    c.fillStyle = '#17202a'
    c.fillText('SUTRO OVERLOOK · FIELD TEST', w / 2, 73)
    c.fillStyle = '#f4f2e8'
    c.font = 'bold 69px sans-serif'
    c.fillText('FARADAY POD', w / 2, 177)
    c.font = 'bold 38px sans-serif'
    c.fillText('DEEP WORK  /  $12,000', w / 2, 243)
    c.fillStyle = '#ffcf65'
    c.font = 'bold 29px sans-serif'
    c.fillText('NO SIGNAL. FULL SUBSCRIPTION.', w / 2, 339)
  })
  face.position.set(0, .94, .103)
  const sign = frame.build()
  sign.add(face)
  return sign
}

export function buildSutroFounder(root: T.Group, assets: Assets, city: City, encounter: SutroFounder) {
  const founder = new Actor(assets, 'toni', 0x30364d, title)
  founder.place(city, sutroFounderSite, facing)
  foilHood(founder)
  founder.animate(.03)
  const sign = pitchSign()
  const spot = offset(sutroFounderSite, facing, .2, 1.52)
  sign.position.set(spot.x, city.ground(spot), spot.z)
  sign.rotation.y = Math.PI - facing
  root.add(founder.root, sign)
  encounter.open(city)
  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(.08, Math.max(0, time - last))
    last = time
    if (distance(point, sutroFounderSite) > 30) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}
