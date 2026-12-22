import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, distance, offset, type Point } from './math'
import { label, Scenery } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

const title = 'Exited Founder Yacht & Brass IPO Bell'
const founderSpeaker = 'Exited Founder'
const bellSpeaker = 'Brass IPO Bell'

export const yachtDock = { x: 3255, z: -5463 }
export const ipoBellSpot = { x: 3257.2, z: -5465.4 }
export const founderSpot = { x: 3253.8, z: -5463.8 }
export const yachtWaterSpot = { x: 3272, z: -5476 }
const approach = { x: 3253.4, z: -5461.5 }
const dockYaw = bearing(approach, yachtWaterSpot)

const founderExchanges = [
  [
    'Welcome aboard S/V Lockup Expired. I sold my shares, so now I own a captain’s hat and have opinions about wind.',
    'Most founders wait for an IPO to buy a boat. I sold twelve percent in a tender offer and bought a brass bell instead.',
  ],
  [
    'Ring that brass IPO bell whenever you feel pre-revenue. The acoustics carry all the way to Sand Hill Road.',
    'My deckhand is an ex-growth PM. He A/B tests which side of the jib gets better engagement.',
  ],
  [
    'People ask what I’m building next. Mostly a teak deck and an angel syndicate for people who own boat shoes.',
    'If the bell rings three times, a clean term sheet washes up at Pier 39.',
  ],
  [
    'Guy at a party walks up. “What’d they buy you for? Cash or stock? What price per share?”',
    'I said, “Sorry, I didn’t catch your name.” He said, “I didn’t give it.”',
  ],
] as const

const bellAnnouncements = [
  'CLANG! S/V Lockup Expired just announced Secondary Liquidity Event #1 to the entire Bay.',
  'CLANG! Two sea lions at Pier 39 updated their LinkedIn to "Open to LP Inquiries."',
  'CLANG! Congratulations—your imaginary lockup period just expired four months early.',
] as const

export const founderYachtSite: Site = {
  name: title,
  ...yachtDock,
  range: 120,
  models: [],
}

export type YachtPrompt = {
  kind: 'bell' | 'founder'
  title: string
  goal: string
  prompt: string
}

export class FounderYacht {
  readonly place: Place = {
    id: 'founder-yacht',
    name: title,
    type: 'place',
    area: "Fisherman's Wharf",
    keywords: 'Fishermans Wharf marina sailboat yacht brass IPO bell secondary liquidity exited founder',
    ...approach,
    yaw: dockYaw,
    pitch: -0.05,
  }
  private order = Shuffle.pitch(founderExchanges.length)
  private bellOrder = Shuffle.pitch(bellAnnouncements.length)
  rings = 0
  ringAge = Infinity
  speaking = false

  near(point: Point): YachtPrompt | undefined {
    const bellDist = distance(point, ipoBellSpot)
    const founderDist = distance(point, founderSpot)
    if (bellDist < 2.8 && bellDist <= founderDist) {
      return {
        kind: 'bell',
        title: 'Brass IPO Bell',
        goal: "Fisherman's Wharf  ·  S/V Lockup Expired" + (this.rings ? '  ·  Rung ' + this.rings + '×' : ''),
        prompt: 'Ring the brass IPO bell',
      }
    }
    if (founderDist < 3.1) {
      return {
        kind: 'founder',
        title,
        goal: "Fisherman's Wharf  ·  Secondary Liquidity as a Lifestyle",
        prompt: 'Hear the liquidity pitch',
      }
    }
  }

  interact(point: Point): { kind: 'bell' | 'founder', lines: Line[] } | undefined {
    const prompt = this.near(point)
    if (!prompt) return
    if (prompt.kind === 'bell') {
      const text = bellAnnouncements[this.bellOrder.next()]
      this.rings++
      this.ringAge = 0
      return {
        kind: 'bell',
        lines: [spoken(bellSpeaker, text)],
      }
    }
    const lines = founderExchanges[this.order.next()]
    return {
      kind: 'founder',
      lines: lines.map(text => spoken(founderSpeaker, text)),
    }
  }

  update(dt: number, line?: Line) {
    this.ringAge = Math.min(10, this.ringAge + dt)
    this.speaking = line?.speaker === founderSpeaker
  }
}

function buildSailboat() {
  const boat = new T.Group()
  const hull = new Scenery()
  const brass = new Scenery()

  const white = '#f3f1ea', navy = '#1c334a', teak = '#b98553', mastGrey = '#cfd6dc', gold = '#e5b84b'
  // Sleek hull & waterline stripe
  hull.box([0, 0.36, 0], [3.5, 0.92, 11.4], white)
  hull.box([0, 0.05, 0], [3.58, 0.24, 11.55], navy)
  // Tapered bow & stern
  hull.box([0, 0.42, -6.5], [2.25, 0.84, 2.3], white)
  hull.box([0, 0.48, -7.8], [1.1, 0.72, 1.4], white)
  hull.box([0, 0.36, 6.2], [2.8, 0.82, 1.6], white)
  // Teak deck & sleek coachroof cabin
  hull.box([0, 0.86, 0.2], [3.22, 0.11, 10.6], teak)
  hull.box([0, 1.38, 0.9], [2.35, 0.96, 5.2], white)
  hull.box([0, 1.56, 0.9], [2.42, 0.36, 4.4], '#1a2735')
  // Cockpit seating & helm pedestal
  hull.box([0, 1.05, 4.6], [2.5, 0.42, 2.1], '#e6e1d5')
  hull.cylinder([0, 1.32, 4.8], 0.11, 0.72, mastGrey)
  brass.sphere([0, 1.68, 4.8], [0.34, 0.34, 0.07], gold)

  // Tall mast, boom, spreaders & stays
  hull.cylinder([0, 7.6, -1.1], 0.11, 13.6, mastGrey)
  hull.beam([0, 2.55, -1.1], [0, 2.65, 4.7], 0.08, mastGrey)
  hull.beam([-1.45, 8.2, -1.1], [1.45, 8.2, -1.1], 0.045, mastGrey)
  hull.beam([0, 14.1, -1.1], [0, 0.95, -8.3], 0.025, '#8c96a0')
  hull.beam([0, 14.1, -1.1], [0, 0.95, 6.7], 0.025, '#8c96a0')
  for (const side of [-1, 1]) {
    hull.beam([0, 14.1, -1.1], [side * 1.55, 0.95, -1.1], 0.025, '#8c96a0')
    brass.beam([side * 1.55, 1.35, -5.8], [side * 1.55, 1.35, 5.6], 0.032, gold)
    for (const z of [-5.2, -2.5, 0.4, 3.2, 5.4]) {
      brass.cylinder([side * 1.55, 1.12, z], 0.025, 0.48, gold)
    }
  }

  // Triangular Bermudan sloop mainsail & jib + golden burgee flag at masthead
  const sailGeo = new T.BufferGeometry()
  sailGeo.setAttribute('position', new T.Float32BufferAttribute([
    // Mainsail (mast head -> tack -> clew at boom end)
    0.06, 13.7, -1.0,
    0.06, 2.75, -1.0,
    0.45, 2.8, 4.5,
    // Jib (forestay top -> bow tack -> mast clew)
    -0.06, 13.4, -1.25,
    -0.06, 1.3, -8.0,
    -0.38, 2.9, -1.5,
  ], 3))
  sailGeo.computeVertexNormals()
  const sailMesh = new T.Mesh(
    sailGeo,
    new T.MeshStandardMaterial({ color: 0xfaf5e8, roughness: 0.78, side: T.DoubleSide }),
  )
  brass.box([0.52, 14.2, -1.1], [1.05, 0.34, 0.04], '#f0b844')

  // Transom nameplate
  const nameplate = label(2.4, 0.48, 512, (ctx, w, h) => {
    ctx.fillStyle = '#16293d'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e5b84b'
    ctx.lineWidth = 6
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f8e5b0'
    ctx.font = '800 40px Georgia, serif'
    ctx.fillText('S/V LOCKUP EXPIRED', w / 2, 66)
    ctx.fillStyle = '#9fd3e8'
    ctx.font = '600 18px "IBM Plex Mono", monospace'
    ctx.fillText('SAN FRANCISCO  ·  SECONDARY LIQUIDITY', w / 2, 92)
  })
  nameplate.position.set(0, 0.56, 7.03)
  boat.add(hull.build(), brass.build(), sailMesh, nameplate)
  return boat
}

export function buildFounderYacht(
  root: T.Group,
  assets: Assets,
  city: City,
  collision: Collision,
  encounter: FounderYacht,
) {
  const dockGroup = new T.Group()
  root.add(dockGroup)

  const dockY = city.ground(ipoBellSpot)
  const founderY = city.ground(founderSpot)

  // Brass IPO Bell A-frame stand right by the pier edge
  const stand = new Scenery()
  const standYaw = bearing(ipoBellSpot, yachtWaterSpot)
  const leftPost = offset(ipoBellSpot, standYaw, 0, -0.58)
  const rightPost = offset(ipoBellSpot, standYaw, 0, 0.58)
  stand.cylinder([leftPost.x, dockY + 1.08, leftPost.z], 0.068, 2.16, '#4c2f21')
  stand.cylinder([rightPost.x, dockY + 1.08, rightPost.z], 0.068, 2.16, '#4c2f21')
  stand.beam([leftPost.x, dockY + 2.1, leftPost.z], [rightPost.x, dockY + 2.1, rightPost.z], 0.09, '#4c2f21')
  stand.box([ipoBellSpot.x, dockY + 0.14, ipoBellSpot.z], [1.46, 0.28, 0.62], '#3c251a', -standYaw)
  // Dockside bollards & mooring lines toward the moored yacht
  for (const shift of [-2.4, 2.4]) {
    const bollard = offset(ipoBellSpot, standYaw, 0.8, shift)
    const by = city.ground(bollard)
    stand.cylinder([bollard.x, by + 0.34, bollard.z], 0.16, 0.68, '#2b3036')
    stand.cylinder([bollard.x, by + 0.68, bollard.z], 0.22, 0.09, '#2b3036')
    const tie = offset(yachtWaterSpot, standYaw + Math.PI / 2, shift * 1.4, -1.6)
    stand.tube([bollard.x, by + 0.52, bollard.z], [tie.x, 0.95, tie.z], 0.035, '#d9cdb8')
  }
  dockGroup.add(stand.build())

  // Animated swinging Brass IPO Bell
  const bellPivot = new T.Group()
  bellPivot.position.set(ipoBellSpot.x, dockY + 2.02, ipoBellSpot.z)
  bellPivot.rotation.y = -standYaw
  const bellMat = new T.MeshStandardMaterial({ color: 0xefc04a, metalness: 0.85, roughness: 0.22 })
  const bellCrown = new T.Mesh(new T.CylinderGeometry(0.08, 0.18, 0.26, 18), bellMat)
  bellCrown.position.y = -0.18
  const bellLip = new T.Mesh(new T.CylinderGeometry(0.18, 0.31, 0.26, 20), bellMat)
  bellLip.position.y = -0.42
  const clapper = new T.Mesh(new T.SphereGeometry(0.065, 12, 10), bellMat)
  clapper.position.y = -0.56
  const rope = new T.Mesh(
    new T.CylinderGeometry(0.018, 0.024, 0.56, 8),
    new T.MeshStandardMaterial({ color: 0xe9dec6, roughness: 0.9 }),
  )
  rope.position.y = -0.84
  bellPivot.add(bellCrown, bellLip, clapper, rope)
  dockGroup.add(bellPivot)

  // Golden visual shockwave ring when the bell is rung
  const pulseMat = new T.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0, toneMapped: false })
  const pulseRing = new T.Mesh(new T.TorusGeometry(0.65, 0.035, 8, 28), pulseMat)
  pulseRing.position.set(ipoBellSpot.x, dockY + 1.55, ipoBellSpot.z)
  pulseRing.rotation.x = Math.PI / 2
  dockGroup.add(pulseRing)

  // Pier plaque next to the Exited Founder
  const signPos = offset(founderSpot, dockYaw, 0.65, -1.65)
  const signY = city.ground(signPos)
  const signFrame = new Scenery()
  signFrame.cylinder([signPos.x, signY + 0.72, signPos.z], 0.045, 1.44, '#363b42')
  dockGroup.add(signFrame.build())
  const plaque = label(1.65, 0.88, 512, (ctx, w, h) => {
    ctx.fillStyle = '#122436'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e5b84b'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffe28f'
    ctx.font = '800 44px "Barlow Condensed", sans-serif'
    ctx.fillText('S/V LOCKUP EXPIRED', w / 2, 78)
    ctx.fillStyle = '#f2f5f7'
    ctx.font = '600 26px Inter, sans-serif'
    ctx.fillText('Secondary Liquidity as a Lifestyle', w / 2, 134)
    ctx.fillStyle = '#8ce6dc'
    ctx.font = '600 22px "IBM Plex Mono", monospace'
    ctx.fillText('PRESS E TO RING BRASS IPO BELL', w / 2, 206)
  })
  plaque.position.set(signPos.x, signY + 1.46, signPos.z)
  plaque.rotation.y = -dockYaw + Math.PI
  dockGroup.add(plaque)

  // Collision for bell stand & plaque only (keeps approach & pier deck clear)
  collision.objects.add({ ...ipoBellSpot, yaw: standYaw, radius: 0.42, halfLength: 0.78, height: 2.2 })
  collision.objects.add({ ...signPos, yaw: dockYaw, radius: 0.25, halfLength: 0.85, height: 1.9 })

  // Moored sailboat bobbing on the Bay
  const yacht = buildSailboat()
  yacht.position.set(yachtWaterSpot.x, -0.35, yachtWaterSpot.z)
  yacht.rotation.y = -standYaw + Math.PI / 2 - 0.14
  dockGroup.add(yacht)

  // Exited Founder standing on the pier facing approaching players
  const founder = new Actor(assets, 'kyle', 0x243447, founderSpeaker)
  founder.place(city, founderSpot, bearing(founderSpot, approach))
  founder.animate(0.18)
  const shade = contact(1.1, 1.1, 0.45)
  shade.position.set(founderSpot.x, founderY + 0.02, founderSpot.z)
  dockGroup.add(shade, founder.root)

  let previous = 0
  return (time: number, point: Point) => {
    const dt = Math.min(0.08, Math.max(0, time - previous))
    previous = time
    yacht.position.y = -0.35 + Math.sin(time * 1.25) * 0.14
    yacht.rotation.z = Math.sin(time * 1.05 + 0.7) * 0.042
    yacht.rotation.x = Math.cos(time * 0.85) * 0.022

    const age = encounter.ringAge
    if (age < 3.2) {
      bellPivot.rotation.x = Math.sin(age * 14.5) * Math.exp(-age * 2.1) * 0.56
      const expand = Math.min(1, age / 1.1)
      pulseRing.scale.setScalar(1 + expand * 3.2)
      pulseMat.opacity = Math.max(0, (1 - expand) * 0.85)
    } else {
      bellPivot.rotation.x = Math.sin(time * 1.4) * 0.02
      pulseMat.opacity = 0
    }

    if (distance(point, yachtDock) > 28) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}
