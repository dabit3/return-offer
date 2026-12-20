import * as T from 'three'
import { Actor } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { reachArm } from './reach'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Ferry Plaza · Transit-Oriented Founder'
const speaker = 'Transit-Oriented Urbanist Founder'
const pitch = "Uber for Trains (It's Just a Train)"
export const transitFounderSite: Site = { name: title, x: 4982, z: -3885, range: 75, models: [] }
const approach = { x: 4984, z: -3882 }
const facing = bearing(transitFounderSite, approach)
const signSpot = offset(transitFounderSite, facing, 0.17, -1.6)
const dialogue = [
  `It's ${pitch}. You tap your Clipper card and the train arrives at a predetermined location. We call it matching.`,
  'Surge pricing? No, but when demand peaks we couple on another car. The engineers call it a train; I call it horizontal scaling.',
  'Our moat is two parallel steel rails. Investors asked how we prevent competitors from copying us. I said the track gauge is public.',
]

export class TransitFounder {
  readonly place: Place = {
    id: 'transit-founder', name: title, area: 'Ferry Plaza · Embarcadero', type: 'place',
    keywords: 'F-Market streetcar ferry building clipper transit urbanist founder Uber for Trains', ...approach,
    yaw: bearing(approach, transitFounderSite), pitch: -0.035,
  }
  private order = Shuffle.pitch(dialogue.length)
  speaking = false

  near(point: Point) {
    if (distance(point, approach) < 2.35) {
      return { title: speaker, goal: pitch, prompt: 'Hear the transit pitch' }
    }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    const text = dialogue[this.order.next()]
    return [spoken(speaker, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === speaker
  }
}

export function transitFounderObstacles(collision: Collision) {
  collision.objects.add({ ...transitFounderSite, yaw: facing, radius: 0.28, halfLength: 0.23, height: 1.7 })
  collision.objects.add({ ...signSpot, yaw: bearing(signSpot, approach), radius: 0.65, halfLength: 0.25, height: 1.96 })
}

function transitSign() {
  const frame = new Scenery()
  for (const side of [-1, 1]) {
    frame.box([side * 0.54, 0.975, 0], [0.065, 1.95, 0.085], '#44372b')
    frame.box([side * 0.54, 0.065, 0], [0.19, 0.13, 0.46], '#44372b')
  }
  frame.box([0, 1.45, 0.02], [1.3, 0.91, 0.072], '#44372b')
  const face = label(1.28, 0.89, 640, (c, w, h) => {
    c.fillStyle = '#f7ebd2'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#a43920'
    c.fillRect(0, 0, w, h * 0.31)
    c.strokeStyle = '#e05a2b'
    c.lineWidth = 6
    c.strokeRect(14, 14, w - 28, h - 28)
    c.textAlign = 'center'
    c.fillStyle = '#fff3dc'
    c.font = 'bold 45px "Barlow Condensed", sans-serif'
    c.fillText('F-MARKET  ·  FERRY PLAZA', w / 2, h * 0.21, w - 64)
    c.fillStyle = '#472e27'
    c.font = 'bold 78px "Barlow Condensed", sans-serif'
    c.fillText('UBER FOR TRAINS', w / 2, h * 0.56, w - 58)
    c.font = 'bold 38px "Barlow Condensed", sans-serif'
    c.fillText("(IT'S JUST A TRAIN)", w / 2, h * 0.72)
    c.font = 'bold 27px monospace'
    c.fillText('SEED ROUND   /   TAP TO PITCH', w / 2, h * 0.88)
  })
  face.position.set(0, 1.45, 0.058)
  const sign = frame.build()
  sign.add(face)
  return sign
}

function holdClipper(founder: Actor) {
  const hand = founder.model.getObjectByName('RightHand')!
  const { origin, size } = hand.userData.palm
  const card = new Scenery()
  card.box([0, 0, 0], [5.4, 8.56, 0.16], '#0d65a9')
  card.box([0, 2.9, 0], [5.2, 2.35, 0.2], '#f1f7f6')
  card.box([0, -0.45, 0], [2.65, 0.44, 0.2], '#a7e1ed')
  const prop = card.build(undefined, false)
  prop.position.set(origin[0] - 2.7 * size, 10.8 * size, origin[2] + 1.15 * size)
  prop.rotation.y = -0.16
  hand.add(prop)

  const reach = reachArm(founder.model, 'Right')
  const wrist = new T.Vector3(), elbow = new T.Vector3()
  const orientation = new T.Quaternion(), turn = new T.Quaternion()
  const display = new T.Quaternion().setFromEuler(new T.Euler(0.14, 0, -1.12))
  founder.rightGrip = () => {
    const root = founder.root
    root.getWorldQuaternion(turn)
    wrist.set(0.22, 1.23, -0.32).applyMatrix4(root.matrixWorld)
    elbow.set(0.62, -1, 0.15).applyQuaternion(turn)
    reach(wrist, elbow, orientation.copy(turn).multiply(display))
  }
}

export function buildTransitFounder(root: T.Group, assets: Assets, city: City, encounter: TransitFounder) {
  const founder = new Actor(assets, 'mei', 0x476876, speaker)
  founder.place(city, transitFounderSite, facing)
  holdClipper(founder)
  founder.model.traverse(mesh => { mesh.castShadow = false })
  founder.animate(0.01)

  const sign = transitSign()
  sign.position.set(signSpot.x, city.ground(signSpot), signSpot.z)
  sign.rotation.y = Math.PI - bearing(signSpot, approach)
  root.add(founder.root, sign)
  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, Math.max(0, time - last))
    last = time
    if (distance(point, transitFounderSite) > 22) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}
