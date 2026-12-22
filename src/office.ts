import * as T from 'three'
import { contact, laptop, Vehicle } from './actors'
import type { Assets, Prop } from './assets'
import { companies } from './career'
import type { City, Street } from './city'
import type { Obstacle } from './collision'
import { label, Scenery } from './scenery'
import { missionParking, roadPose } from './streets'

export const hurdles = [
  { at: 84, side: 4.9 },
  { at: 103, side: 1.5 },
  { at: 122, side: 4.1 },
]

function sign(name: string) {
  return label(3.24, 1.13, 1024, (c, w, h) => {
    c.fillStyle = '#142633'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#f8b431'
    c.fillRect(0, 0, 15, h)
    c.font = '500 45px "IBM Plex Mono"'
    c.fillText('MISSION ST   /   SAN FRANCISCO', 55, 68)
    c.fillStyle = '#fcf9ed'
    c.font = 'italic 800 163px "Barlow Condensed"'
    c.fillText(name, 48, 223, w - 80)
    c.fillStyle = '#78ffdd'
    c.font = '500 44px "IBM Plex Mono"'
    c.fillText('HQ    •    TWO HOUR PARKING', 54, 310)
  })
}

function parkingSign() {
  return label(0.49, 0.71, 384, (c, w, h) => {
    c.fillStyle = '#f8f9ec'
    c.fillRect(0, 0, w, h)
    c.fillStyle = c.strokeStyle = '#075332'
    c.lineWidth = 10
    c.strokeRect(16, 16, w - 32, h - 32)
    c.textAlign = 'center'
    c.font = '800 180px "Barlow Condensed"'
    c.fillText('2', w * 0.23, 188)
    c.font = '700 95px "Barlow Condensed"'
    c.fillText('HOUR', w * 0.64, 165)
    c.font = '700 99px "Barlow Condensed"'
    c.fillText('PARKING', w / 2, 285)
    c.font = '700 60px "Barlow Condensed"'
    c.fillText('9 AM – 6 PM', w / 2, 371)
    c.fillText('MON – SAT', w / 2, 434)
    c.fillRect(16, 464, w - 32, 80)
    c.fillStyle = '#fff'
    c.font = '700 48px "Barlow Condensed"'
    c.fillText('PAY AT METER', w / 2, 520)
  })
}

export function office(assets: Assets, city: City, street: Street) {
  const root = new T.Group()
  const trim = new Scenery()
  const obstacles: Obstacle[] = []
  const curb = street.halfWidth
  const edge = curb - missionParking.width
  const deskAt = missionParking.start + 1.5 * missionParking.length
  const place = (object: T.Object3D, at: number, side: number, rotation = 0, lift = 0) => {
    const p = roadPose(street, at, side)
    object.position.set(p.x, city.ground(p) + lift, p.z)
    object.rotation.y = rotation - p.yaw
    root.add(object)
    return p
  }
  const prop = (name: Prop, height: number, at: number, side: number, rotation = 0) =>
    place(assets.object(name, height, true), at, side, rotation)
  const furniture = (name: Prop, height: number, at: number, side: number, radius: number, halfLength: number, rotation = 0) => {
    const p = prop(name, height, at, side, rotation)
    obstacles.push({ ...p, radius, halfLength })
    const shadow = contact(radius * 3.8, halfLength * 3.6, 0.67)
    place(shadow, at, side, 0, 0.024)
    const rise = city.ground(roadPose(street, at + 0.5, side)) - city.ground(roadPose(street, at - 0.5, side))
    shadow.rotation.set(Math.atan(rise) - Math.PI / 2, -p.yaw, 0, 'YXZ')
  }
  for (const side of [-1, 1]) {
    const car = new Vehicle(assets, side < 0 ? 'hatch' : 'wagon', true)
    const adjacent = roadPose(street, deskAt + side * missionParking.length, curb - 1.19)
    car.place(city, adjacent, adjacent.yaw)
    root.add(car.root)
    obstacles.push(car)
  }

  furniture('desk', 1.48, deskAt, edge + 0.9, 0.56, 0.87)
  furniture('chair', 1.05, deskAt + 0.13, curb - 0.52, 0.36, 0.38, Math.PI + 0.12)
  furniture('meter', 1.42, 52.27, curb + 0.32, 0.15, 0.15, 0.27)
  furniture('packing', 0.58, 53.49, curb - 0.83, 0.38, 0.38)
  furniture('dispenser', 1.18, 57.68, edge + 0.78, 0.31, 0.31)
  furniture('cone', 0.66, 52.64, edge + 0.31, 0.24, 0.24)
  furniture('cone', 0.66, 58.34, edge + 0.31, 0.24, 0.24)
  // Past the robot and against the buildings, so the walk back to the robot
  // leads away from the crate rather than through it.
  const delivery = 71.6
  furniture('crate', 0.69, delivery, curb + 2.9, 0.32, 0.33)
  const unit = laptop()
  place(unit, delivery, curb + 2.9, -0.17, 0.708)
  const signs = [...companies, 'Stealth Startup'].map(name => {
    const panel = sign(name)
    place(panel, deskAt, edge + 0.2, Math.PI / 2, 2.28)
    return panel
  })
  const post = (at: number, side: number, height: number) => {
    const p = roadPose(street, at, side)
    trim.cylinder([p.x, city.ground(p) + height / 2, p.z], 0.04, height, '#676968')
    obstacles.push({ ...p, radius: 0.06, halfLength: 0.06 })
  }
  for (const sign of [-1, 1]) post(deskAt + sign * 1.51, edge + 0.14, 2.73)
  post(58.64, curb + 0.26, 2.74)
  place(parkingSign(), 58.61, curb + 0.31, Math.PI / 2 - 0.42, 2.49)
  for (let i = 0; i < 11; i++) {
    prop('cone', 0.65, 71.5 + i * 7.4, -0.36)
  }
  for (const { at, side } of hurdles) {
    prop('scooter', 1.12, at, side, -Math.PI / 2)
    for (const d of [-1, 1]) prop('cone', 0.68, at + 0.36, side + d * 1.02)
  }
  const landing = label(5.81, 3.79, 768, (c, w, h) => {
    c.fillStyle = '#167e65'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#fff9dd'
    c.strokeStyle = c.fillStyle
    c.lineWidth = 10
    c.strokeRect(18, 18, w - 36, h - 36)
    c.font = 'italic 800 142px "Barlow Condensed"'
    c.textAlign = 'center'
    c.fillText('STANDUP', w / 2, h * 0.56)
    c.font = '500 45px "IBM Plex Mono"'
    c.fillText('DAILY   /   09:00 AM', w / 2, h * 0.79)
  })
  place(landing, 139, 3.81, 0, 0.092)
  landing.rotation.order = 'YXZ'
  landing.rotation.x = -Math.PI / 2 + 0.033
  root.add(trim.build())
  return { root, unit, signs, obstacles }
}
