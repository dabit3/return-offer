import * as T from 'three'
import { Actor } from './actors'
import type { Assets, Character } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import { bridgeCenter } from './golden-gate'
import type { Site } from './landmarks'
import type { Place } from './locations'
import { bearing, clamp, distance, offset, randomSource, type Point } from './math'
import { label, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'
import { Shuffle } from './shuffle'

export const alamoSquare: Site = { name: 'Alamo Square Park', x: 1480, z: -1809, range: 110, models: [] }
export const tunnelTops: Site = { name: 'Presidio Tunnel Tops', x: -613, z: -5008, range: 115, models: [] }

const alamoYaw = bearing(alamoSquare, { x: 1519, z: -1807 })
const tunnelYaw = bearing(tunnelTops, bridgeCenter)
const barkPitch = 'BarkLLM — $49/mo Sub-Second Dog Sentiment'
const hardwarePitch = 'Air-Gapped Wooden Headphones ($1,800)'

interface Pitch {
  place: Place
  founder: Point
  speaker: string
  goal: string
  lines: [string, string, string]
  actor: Character
  color: number
  sign: [string, string, string]
  ink: string
}

const bark: Pitch = {
  place: {
    id: 'barkllm', name: alamoSquare.name, area: 'Alamo Square · Painted Ladies overlook', type: 'place',
    keywords: 'Steiner Street Painted Ladies picnic golden retriever BarkLLM pet AI founder',
    ...offset(alamoSquare, alamoYaw, -2.8), yaw: alamoYaw, pitch: -0.04,
  },
  founder: alamoSquare, speaker: 'AI Pet-Tech Founder', goal: barkPitch, actor: 'juno', color: 0x9b4640,
  sign: ['ALAMO SQUARE  /  PET AI', 'BarkLLM', '$49/mo Sub-Second Dog Sentiment'], ink: '#9e3f39',
  lines: [
    `Meet ${barkPitch}. That tail wag used to be free. Now it comes with a confidence score.`,
    'He looked at the sandwich for four seconds. Our model calls that founder-market fit.',
    'We had to sunset the free tier. It turns out “good boy” was doing ninety percent of inference.',
  ],
}

const hardware: Pitch = {
  place: {
    id: 'tunnel-tops-overlook', name: tunnelTops.name, area: 'Presidio · Golden Gate overlook', type: 'place',
    keywords: 'Tunnel Tops Crissy Field Golden Gate Bridge coastal terrace air-gapped headphones founder',
    ...offset(tunnelTops, tunnelYaw, -2.25), yaw: tunnelYaw, pitch: 0.015,
  },
  founder: offset(tunnelTops, tunnelYaw, 0.85, 1.85),
  speaker: 'Stealth Hardware Founder', goal: hardwarePitch, actor: 'isaac', color: 0x496759,
  sign: ['TUNNEL TOPS  /  STEALTH HARDWARE', 'AIR-GAPPED WOODEN', 'HEADPHONES ($1,800)'], ink: '#37584e',
  lines: [
    `Introducing ${hardwarePitch}. They don’t have a speaker. That’s how you know nobody’s listening.`,
    'Each pair is milled from one board. If you hear the ocean, that’s an acoustic side channel.',
    'The Pro version is exactly the same, but we ship it in a second, smaller piece of wood.',
  ],
}

class OverlookFounder {
  readonly place: Place
  private order: Shuffle
  speaking = false

  constructor(private pitch: Pitch) {
    this.place = pitch.place
    this.order = Shuffle.pitch(this.pitch.lines.length)
  }

  near(p: Point) {
    if (distance(p, this.pitch.founder) >= 4) return
    return { title: this.pitch.speaker, goal: this.pitch.goal, prompt: 'Hear the pitch' }
  }

  interact(p: Point): Line[] {
    if (!this.near(p)) return []
    const text = this.pitch.lines[this.order.next()]
    return [spoken(this.pitch.speaker, text)]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === this.pitch.speaker
  }
}

export const barkFounder = () => new OverlookFounder(bark)
export const hardwareFounder = () => new OverlookFounder(hardware)

const canopyPanel = (() => {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    0, 0.34, 0, 0, 0, 1, Math.sin(Math.PI / 4), 0, Math.cos(Math.PI / 4),
  ], 3))
  geometry.computeVertexNormals()
  return geometry
})()
const blanketMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })

function picnicLawn(root: T.Group, props: Scenery, city: City) {
  const placements = [
    [-2.6, -5.3, 0xbc5943, 0xec9c4a],
    [3.3, 4.15, 0x547b83, 0xf0c77e],
    [4, -5.2, 0x805675, 0xf3d8ae],
    [-5.8, 5.6, 0xb08334, 0xe38461],
  ]
  const positions: number[] = [], colors: number[] = []
  const tint = new T.Color()
  for (const [forward, side, cloth, canopy] of placements) {
    const p = offset(alamoSquare, alamoYaw, forward, side)
    const yaw = alamoYaw + side * .085
    const mat = (right: number, ahead: number) => {
      const q = offset(p, yaw, ahead, right)
      positions.push(q.x, city.ground(q) + .035, q.z)
    }
    for (let i = 0; i < 12; i++) for (let j = 0; j < 9; j++) {
      const x = (i - 6) * .18, z = (j - 4.5) * .19
      mat(x, z); mat(x + .18, z); mat(x, z + .19)
      mat(x + .18, z); mat(x + .18, z + .19); mat(x, z + .19)
      tint.setHex(cloth).multiplyScalar(i % 4 === 1 ? 1.58 : j % 3 === 0 ? .75 : 1)
      for (let k = 0; k < 6; k++) colors.push(tint.r, tint.g, tint.b)
    }
    const post = offset(p, yaw, -1.04, -.63)
    const y = city.ground(post)
    props.cylinder([post.x, y + 1.07, post.z], .026, 2.14, '#986047')
    props.cylinder([post.x, y + .045, post.z], .19, .09, '#473e38')
    props.sphere([post.x, y + 2.46, post.z], [.045, .045, .045], '#986047')
    for (let i = 0; i < 8; i++) {
      props.solid(canopyPanel, [post.x, y + 2.10, post.z], [1.21, 1, 1.21], i % 2 ? 0xffebc9 : canopy, yaw + i * Math.PI / 4)
    }
    const basket = offset(p, yaw, .25, -.37)
    const ground = city.ground(basket)
    props.box([basket.x, ground + .14, basket.z], [.34, .24, .28], '#a26739', -yaw)
    props.box([basket.x, ground + .265, basket.z], [.36, .055, .30], '#ca9355', -yaw)
    props.box([basket.x, ground + .33, basket.z], [.15, .08, .035], '#75452a', -yaw)
  }
  const cloth = new T.BufferGeometry()
  cloth.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  cloth.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  cloth.computeVertexNormals()
  const blankets = new T.Mesh(cloth, blanketMaterial)
  blankets.receiveShadow = true
  root.add(blankets)
}

function retriever(props: Scenery, city: City) {
  const p = offset(bark.founder, alamoYaw, -.19, .86)
  const yaw = alamoYaw + 2.04
  const y = city.ground(p) - .025
  const fur = 0xd49a53, chest = 0xf1bf7b, ear = 0xa96330, nose = 0x30201a
  const at = (forward: number, right: number, height: number): XYZ => {
    const q = offset(p, yaw, forward, right)
    return [q.x, y + height, q.z]
  }
  const oval = (forward: number, right: number, height: number, size: XYZ, color: number) =>
    props.solid(dogSphere, at(forward, right, height), size, color, -yaw)
  oval(0, 0, .43, [.175, .165, .39], fur)
  oval(.25, 0, .465, [.16, .212, .20], chest)
  oval(.28, 0, .61, [.112, .17, .123], fur)
  oval(.35, 0, .72, [.122, .12, .14], fur)
  oval(.46, 0, .676, [.088, .066, .117], chest)
  oval(.55, 0, .693, [.06, .042, .043], nose)
  for (const side of [-1, 1]) {
    oval(.30, side * .11, .665, [.053, .11, .082], ear)
    oval(.421, side * .087, .744, [.022, .018, .023], nose)
    for (const f of [-.24, .25]) {
      props.tube(at(f, side * .104, .43), at(f - .028, side * .115, .081), .053, fur)
      oval(f + .002, side * .115, .046, [.061, .044, .096], chest)
    }
  }
  props.tube(at(-.28, 0, .49), at(-.48, .063, .6), .056, fur)
  props.tube(at(-.48, .063, .6), at(-.68, .14, .66), .037, chest)
  props.tube(at(.24, 0, .53), at(.26, 0, .577), .119, '#2b665d')
  const tag = at(.279, -.103, .52)
  props.sphere(tag, [.026, .026, .015], '#f6d371')
}

const dogSphere = new T.SphereGeometry(1, 12, 8)
const deckHalfWidth = 10.2, deckHalfDepth = 5.5, entryLength = 2

function terraceHeight(city: City) {
  return Math.max(...[-deckHalfWidth, 0, deckHalfWidth].flatMap(side =>
    [-deckHalfDepth, 0, deckHalfDepth].map(forward => city.ground(offset(tunnelTops, tunnelYaw, forward, side))))) + .18
}

export function overlookWalk(city: City, collision: Collision) {
  const top = terraceHeight(city)
  const x = Math.sin(tunnelYaw), z = Math.cos(tunnelYaw)
  const { x: cx, z: cz } = tunnelTops
  const bounds = deckHalfWidth + deckHalfDepth + entryLength
  city.addSurface(cx - bounds, cz - bounds, cx + bounds, cz + bounds, {
    height(px, pz, ground) {
      const right = (px - cx) * z + (pz - cz) * x
      const forward = (px - cx) * x - (pz - cz) * z
      if (Math.abs(right) > deckHalfWidth || forward > deckHalfDepth || forward < -deckHalfDepth - entryLength) return 0
      if (forward >= -deckHalfDepth) return Math.max(0, top - ground)
      if (Math.abs(right) > 2.25) return 0
      return Math.max(0, top - ground) * clamp((forward + deckHalfDepth + entryLength) / entryLength, 0, 1)
    },
  })
  for (const side of [-1, 1]) {
    for (const forward of [-.6, 2.5]) {
      collision.objects.add({
        ...offset(tunnelTops, tunnelYaw, forward, side * 6.35), yaw: tunnelYaw, radius: 1.3, halfLength: .29, height: .85,
      })
    }
  }
}

function terrace(props: Scenery, city: City) {
  const top = city.ground(tunnelTops)
  const at = (forward: number, side: number, height: number): XYZ => {
    const point = offset(tunnelTops, tunnelYaw, forward, side)
    return [point.x, top + height, point.z]
  }
  const box = (forward: number, side: number, y: number, size: XYZ, color: string) =>
    props.box(at(forward, side, y), size, color, -tunnelYaw)
  box(0, 0, -.47, [deckHalfWidth * 2, .80, deckHalfDepth * 2], '#b1a697')
  const grain = ['#a66e4f', '#996447', '#a87554', '#b47e59', '#9f6e55', '#b78260']
  for (let i = 0; i < 43; i++) {
    const step = deckHalfWidth * 2 / 43
    box(0, -deckHalfWidth + (i + .5) * step, -.045, [step - .006, .09, deckHalfDepth * 2 - .09], grain[i % grain.length])
  }
  const rampEnd = offset(tunnelTops, tunnelYaw, -deckHalfDepth - entryLength)
  const rampY = city.ground(rampEnd)
  const start = at(-deckHalfDepth, 0, -.055)
  const end: XYZ = [rampEnd.x, rampY - .055, rampEnd.z]
  props.beam(start, end, 4.5, '#bbb0a0', .11)
  box(deckHalfDepth - .13, 0, .125, [deckHalfWidth * 2, .25, .24], '#d3c7b3')
  for (const sign of [-1, 1]) {
    box(0, sign * (deckHalfWidth - .32), .17, [.64, .34, deckHalfDepth * 2], '#b6aa96')
    const side = sign * 6.35
    for (const forward of [-.6, 2.5]) {
      for (const foot of [-.91, .91]) {
        box(forward, side + foot, .21, [.14, .42, .48], '#6d6960')
        box(forward - .21, side + foot, .59, [.07, .50, .09], '#544944')
      }
      for (const delta of [-.18, -.06, .06, .18]) box(forward + delta, side, .44, [2.6, .075, .11], '#b67f56')
      for (const y of [.64, .775]) box(forward - .21, side, y, [2.6, .115, .075], '#ba8057')
    }
  }
  const rng = randomSource(918)
  for (const side of [-1, 1]) for (let i = 0; i < 46; i++) {
    const forward = -4.7 + rng() * 9.6
    const p = offset(tunnelTops, tunnelYaw, forward, side * (9.96 + rng() * .28))
    const y = top + .335
    for (let blade = 0; blade < 6; blade++) {
      const angle = rng() * Math.PI * 2, bend = .12 + rng() * .34
      props.beam([p.x, y, p.z], [p.x + Math.sin(angle) * bend, y + .23 + rng() * .45, p.z + Math.cos(angle) * bend],
        .025, blade % 3 === 0 ? '#c6b280' : blade % 2 ? '#758054' : '#929160', .015)
    }
  }
}

function headphones(props: Scenery, city: City, p: Point) {
  const y = city.ground(p)
  props.box([p.x, y + .43, p.z], [.46, .86, .36], '#a39786', -tunnelYaw)
  props.box([p.x, y + .875, p.z], [.55, .06, .42], '#a56d45', -tunnelYaw)
  const arc = (a: number): XYZ => {
    const point = offset(p, tunnelYaw, 0, Math.cos(a) * .172)
    return [point.x, y + 1.06 + Math.sin(a) * .193, point.z]
  }
  for (let i = 0; i < 10; i++) props.beam(arc(i * Math.PI / 10), arc((i + 1) * Math.PI / 10), .064, '#954f29', .039)
  for (const side of [-1, 1]) {
    const cup = offset(p, tunnelYaw, 0, side * .162)
    props.box([cup.x, y + 1.015, cup.z], [.075, .185, .13], '#b77444', -tunnelYaw)
    const pad = offset(p, tunnelYaw, 0, side * .118)
    props.box([pad.x, y + 1.015, pad.z], [.032, .145, .108], '#352e28', -tunnelYaw)
  }
}

function buildPitch(root: T.Group, props: Scenery, assets: Assets, city: City, pitch: Pitch, encounter: OverlookFounder, signSpot: Point) {
  const founder = new Actor(assets, pitch.actor, pitch.color, pitch.speaker)
  founder.place(city, pitch.founder, bearing(pitch.founder, pitch.place))
  founder.model.traverse(mesh => { mesh.castShadow = false })
  founder.animate(.01)
  root.add(founder.root)

  const { x, z } = signSpot
  const y = city.ground(signSpot)
  const yaw = bearing(signSpot, pitch.place)
  const rotation = Math.PI - yaw
  const width = 1.65, height = .89
  for (const side of [-.71, .71]) {
    const p = offset(signSpot, yaw, 0, side)
    props.box([p.x, y + .77, p.z], [.065, 1.54, .08], '#554235', rotation)
  }
  props.box([x, y + 1.13, z], [width + .05, height + .05, .08], '#554235', rotation)
  const board = label(width, height, 768, (c, w, h) => {
    c.fillStyle = '#fff0da'
    c.fillRect(0, 0, w, h)
    c.fillStyle = pitch.ink
    c.fillRect(0, 0, w, h * .27)
    c.textAlign = 'center'
    c.fillStyle = '#fff5e5'
    c.font = 'bold 34px monospace'
    c.fillText(pitch.sign[0], w / 2, h * .175, w - 48)
    c.fillStyle = pitch.ink
    c.font = 'bold 104px "Barlow Condensed", sans-serif'
    c.fillText(pitch.sign[1], w / 2, h * .62, w - 64)
    c.font = 'bold 48px "Barlow Condensed", sans-serif'
    c.fillText(pitch.sign[2], w / 2, h * .85, w - 58)
  })
  const face = offset(signSpot, yaw, .044)
  board.position.set(face.x, y + 1.13, face.z)
  board.rotation.y = rotation
  root.add(board, props.build(undefined, false))
  let last = 0
  return (time: number, point: Point) => {
    const dt = Math.min(.08, Math.max(0, time - last))
    last = time
    if (distance(point, pitch.founder) > 20) return
    founder.pose(encounter.speaking ? 'talk' : 'idle')
    founder.animate(dt, undefined, point)
  }
}

export function buildAlamoSquare(root: T.Group, assets: Assets, city: City, encounter: OverlookFounder) {
  const props = new Scenery()
  picnicLawn(root, props, city)
  retriever(props, city)
  return buildPitch(root, props, assets, city, bark, encounter, offset(alamoSquare, alamoYaw, -.05, -1.42))
}

export function buildTunnelTops(root: T.Group, assets: Assets, city: City, encounter: OverlookFounder) {
  const props = new Scenery()
  terrace(props, city)
  headphones(props, city, offset(tunnelTops, tunnelYaw, .45, .98))
  return buildPitch(root, props, assets, city, hardware, encounter, offset(tunnelTops, tunnelYaw, 1.37, 3.28))
}
