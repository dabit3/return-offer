import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { offset, type Point } from './math'
import { MeetingAgent } from './meeting-agent'
import { label, Scenery } from './scenery'

// The strip of paving between the market stalls and the Embarcadero.
export const plazaYaw = -0.635
export const doorway = 8
export const plaza = (forward: number, side = 0) =>
  offset({ x: 4937.6, z: -3951.2 }, plazaYaw, forward, side)

export interface Spot { forward: number, side: number }

// Stand this close to the door, and this near its middle, to draw the last bot in.
export const decoy = { forward: 5.6, side: 2.6 }

const mint = '#70ffd0'
const amber = '#ffb541'
const red = '#ff4a3d'
const navy = '#10202e'

function sign(width: number, height: number, title: string, subtitle: string, color: string, pixels = 512) {
  const panel = label(width, height, pixels, (c, w, h) => {
    c.fillStyle = navy
    c.fillRect(0, 0, w, h)
    c.fillStyle = color
    c.fillRect(0, 0, 14, h)
    c.textAlign = 'center'
    c.font = '800 ' + h * (subtitle ? 0.39 : 0.82) + 'px "Barlow Condensed"'
    c.fillText(title, w / 2, h * (subtitle ? 0.47 : 0.79), w * 0.91)
    c.fillStyle = '#ffffff'
    c.font = '600 ' + h * 0.18 + 'px "IBM Plex Mono"'
    c.fillText(subtitle, w / 2, h * 0.79, w * 0.94)
  })
  panel.material.emissiveMap = panel.material.map
  panel.material.emissive.setScalar(0.7)
  return panel
}

export function conferenceRoom(city: City) {
  const root = new T.Group()
  const origin = plaza(0)
  root.position.set(origin.x, city.ground(origin), origin.z)
  root.rotation.y = -plazaYaw
  const trim = new Scenery()
  const back = -doorway - 2.8
  trim.box([0, 1.65, back], [6.8, 3.3, 0.14], navy)
  trim.box([0, 0.012, -doorway - 1.4], [6.8, 0.024, 2.8], '#2b4353')
  trim.box([0, 0.03, -doorway], [6.8, 0.015, 0.14], mint)
  trim.box([0, 0.84, back + 0.53], [5.7, 0.09, 0.74], '#c28c5d')
  for (let x = -3; x <= 3; x += 0.5) trim.box([x, 1.06, back + 0.08], [0.44, 1.58, 0.04], '#213c52')
  for (const side of [-1, 1]) {
    trim.box([side * 2.4, 0.42, back + 0.53], [0.14, 0.84, 0.55], navy)
    trim.box([side * 3.34, 1.55, back + 1.4], [0.12, 3.1, 2.8], '#254761')
    trim.box([side * 3.34, 1.55, -doorway], [0.13, 3.1, 0.11], mint)
    trim.box([side * 4, 0.34, -1.7], [0.055, 0.1, 12.6], '#277577')
    for (let z = -8; z <= 4.6; z += 3.15) {
      trim.cylinder([side * 4, 0.225, z], 0.065, 0.45, navy)
      trim.cylinder([side * 4, 0.47, z], 0.068, 0.06, mint)
    }
  }
  trim.box([0, 0.07, 4.6], [8, 0.14, 0.09], '#277577')
  const header = sign(5.9, 0.94, 'CONFERENCE ROOM', '', mint, 1024)
  header.position.set(0, 2.75, back + 0.08)
  root.add(header)
  const seats = [-1, 0, 1].map(lane => {
    trim.cylinder([lane * 1.92 + 0.53, 0.97, back + 0.55], 0.07, 0.17, '#f6f4ec')
    const strip = new T.Mesh(new T.BoxGeometry(1.78, 0.13, 0.04), new T.MeshBasicMaterial())
    strip.position.set(lane * 1.92, 1.98, back + 0.08)
    root.add(strip)
    return strip
  })

  const board = new T.Mesh(new T.BoxGeometry(1.24, 0.78, 0.09), new T.MeshStandardMaterial({ color: navy }))
  const intro = sign(1.2, 0.74, 'SITE DOWN', '3 MICS LIVE', amber)
  const screens = ['3 LIVE', '2 LIVE', '1 LIVE', 'MUTED'].map((status, i) =>
    sign(1.2, 0.74, status, '', i === 3 ? mint : amber))
  const complete = sign(1.2, 0.74, 'SITE’S BACK', 'JUNE SIGNED', mint)
  for (const panel of [intro, ...screens, complete]) panel.position.z = 0.05
  const post = new T.Mesh(new T.BoxGeometry(0.16, 1.18, 0.14), new T.MeshStandardMaterial({ color: navy }))
  board.add(intro, ...screens, complete)
  root.add(trim.build(), board, post)

  const glow = (width: number, length: number, color: string, opacity: number) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(width, length),
      new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
    mesh.rotation.order = 'YXZ'
    mesh.rotation.x = -Math.PI / 2
    mesh.visible = false
    root.add(mesh)
    return mesh
  }
  const pad = glow(2 * decoy.side, doorway - decoy.forward, mint, 0.45)
  pad.position.set(0, 0.04, -(doorway + decoy.forward) / 2)
  const mark = glow(1.7, 1.1, mint, 0.6)
  const lane = glow(1.5, 1, amber, 0.6)
  const invite = sign(1.5, 0.5, 'GOT A MINUTE?', '', red)
  invite.visible = false
  root.add(invite)
  // Points out Miles, who is tiny on a phone. Drawn over everything so nothing can hide him.
  const pointer = new T.Group()
  for (const [i, color] of [navy, '#ffffff'].entries()) {
    const cone = new T.Mesh(new T.ConeGeometry(0.4 - 0.13 * i, 0.68 - 0.22 * i, 24),
      new T.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false }))
    cone.rotation.x = Math.PI
    cone.renderOrder = 10 + i
    pointer.add(cone)
  }
  pointer.visible = false
  root.add(pointer)
  return {
    root,
    // Where to stand to push the next bot in.
    guide(spot?: Spot) {
      mark.visible = !!spot
      if (spot) mark.position.set(spot.side, 0.04, -spot.forward)
    },
    point(spot?: Spot) {
      pointer.visible = !!spot
      if (spot) pointer.position.set(spot.side, 2.4, -spot.forward)
    },
    // The last bot's sign, where to stand, and the path it's about to take.
    lure(bot?: Spot, standing = false, target?: Spot, locked = false, pulse = 1) {
      invite.visible = !!bot
      pad.visible = !!bot && !target
      lane.visible = !!bot && !!target
      if (!bot) return
      invite.position.set(bot.side, 2.12, -bot.forward)
      pad.material.opacity = standing ? 0.75 : 0.3 + 0.35 * pulse
      if (!target) return
      const forward = target.forward - bot.forward
      const side = target.side - bot.side
      lane.position.set((bot.side + target.side) / 2, 0.05, -(bot.forward + target.forward) / 2)
      lane.scale.y = Math.hypot(forward, side)
      lane.rotation.y = -Math.atan2(side, forward)
      lane.material.color.set(locked ? red : amber)
      lane.material.opacity = 0.3 + 0.45 * pulse
    },
    update(muted: number | 'intro' | 'restored', seat?: number) {
      const overhead = typeof muted === 'number'
      // During play it stands outside the fence, clear of Miles.
      board.position.set(overhead ? 5 : 3.56, 1.45, 2.6)
      post.position.set(board.position.x, 0.59, 2.6)
      board.rotation.x = overhead ? -0.6 : 0
      board.scale.x = overhead ? 1.45 : 1
      intro.visible = muted === 'intro'
      screens.forEach((screen, i) => { screen.visible = muted === i })
      complete.visible = muted === 'restored'
      if (muted === 'intro') seats.forEach(strip => strip.material.color.set('#536877'))
      if (seat !== undefined) seats[seat].material.color.set(mint)
    },
  }
}

export function meetingBot(assets: Assets) {
  const bot = new MeetingAgent(assets)
  const light = new T.MeshBasicMaterial()
  const ring = new T.Mesh(new T.RingGeometry(0.61, 0.67, 48), light)
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.033
  const arrows = new T.Group()
  for (const side of [-1, 1]) {
    const stripe = new T.Mesh(new T.BoxGeometry(0.53, 0.025, 0.14), light)
    stripe.position.set(side * 0.21, 0.032, -1.03)
    stripe.rotation.y = side * 0.54
    arrows.add(stripe)
  }
  bot.root.add(ring, arrows)
  return {
    root: bot.root,
    update(city: City, position: Point, time: number, pushed: boolean, muted: boolean, hunting?: number) {
      // Most bots face Kim. The last one turns on Miles.
      bot.place(city, position, plazaYaw + (hunting ?? Math.PI))
      bot.update(time, !muted, muted)
      arrows.visible = !muted && hunting === undefined
      arrows.position.z = 0.13 * Math.sin(time * 6)
      light.color.set(muted ? mint : hunting !== undefined ? red : pushed ? '#68ddff' : amber)
    },
  }
}
