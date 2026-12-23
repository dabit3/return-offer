import * as T from 'three'
import { Actor, contact } from './actors'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Obstacle } from './collision'
import type { Site } from './landmarks'
import { bearing, distance, mix, offset, randomSource, smoothstep, type Point } from './math'
import { label, ModelBatch, paintedSurface, Scenery, type XYZ } from './scenery'
import type { Line } from './sound'
import { spoken } from './voice'

// Origin midway between the two Jack London Alley crossings. The long axis
// runs uphill from Third to Second, at 45 degrees to the city grid.
export const southPark: Site = { name: 'South Park', x: 4937.875, z: -2396.375, range: 225, models: [] }
export const parkYaw = Math.PI / 4
export const parkModels = ['olivetree', 'bikecommute', 'paperbacks', 'booktote', 'coldbrew', 'lavenders'] as const
export const parkPoint = (along: number, across: number) => offset(southPark, parkYaw, along, across)
export const bookStand = { x: 6.9, z: 3.73, height: 0.87 }
export const bookOffsets = [-0.5, 0, 0.5]

const coffeeCart = { x: 18.66, z: 1.45, width: 0.79, length: 1.71, height: 1 }
export const coffeeCartObstacle: Obstacle = {
  ...parkPoint(coffeeCart.x, coffeeCart.z), yaw: parkYaw + Math.PI / 2,
  radius: coffeeCart.width / 2, halfLength: coffeeCart.length / 2, height: coffeeCart.height,
}

const popups = [
  {
    x: 2.4, z: -2.9, character: 'mei', pose: 'talk',
    title: 'Waitlist Labs', goal: 'South Park · Open-air demo', prompt: 'Hear the pitch',
    speaker: 'Founder',
    dialogue: ['We automate joining waitlists.', "Our own waitlist is closed. It’s the only way we can keep up."],
  },
  {
    x: 17.8, z: 2.25, character: 'joy', pose: 'idle',
    title: 'Runway Coffee', goal: 'South Park · Coffee cart', prompt: 'Ask about the cold brew',
    speaker: 'Barista',
    dialogue: ['Cold brew is nine dollars. The ice is an add-on.', 'Oh, you want it cold? That’s the cooling tier.'],
  },
] as const

export function parkEncounter(point: Point) {
  let closest: typeof popups[number] | undefined
  let range = 4
  for (const popup of popups) {
    const d = distance(point, parkPoint(popup.x, popup.z))
    if (d >= range) continue
    range = d
    closest = popup
  }
  return closest
}

export function parkDialogue(encounter: NonNullable<ReturnType<typeof parkEncounter>>): Line[] {
  return encounter.dialogue.map(text => spoken(encounter.speaker, text))
}

export function plantPark(city: City) {
  const rng = randomSource(412)
  for (const side of [-1, 1]) {
    for (let x = -69; x < 71; x += 6.8 + rng() * 2.4) {
      if (Math.abs(x) < 4.8) continue
      const at = parkPoint(x, side * (9.37 + rng() * 0.63))
      city.plant({ ...at, kind: rng() > 0.28 ? 4 : 5, height: 7.25 + rng() * 7.6 })
    }
  }
  for (const [x, z, height] of [[-58, 4.2, 14], [-45, 7, 12], [12, -2.9, 13], [16, 2.4, 11.5], [65, 4.4, 15]]) {
    city.plant({ ...parkPoint(x, z), kind: 4, height })
  }
}

// Stations along the path, with the north and south edges in metres.
// Each transverse slab has a rounded end where it meets the lawn.
const stations = [
  [-77, -2.5, 2.6], [-72, -5.7, 5], [-67, -7.6, -3.6], [-56, -8.1, -4.75], [-52, -8.5, -4.6],
  [-48, -8.5, -1.9], [-45, -7.1, 5.8], [-40, 3.4, 8.75], [-36, 5.89, 8.73], [-30, 6.14, 9],
  [-26, 5.58, 8.97], [-21, 0.2, 8.9], [-16, -6.1, 3.1], [-12, -7.6, -3.75],
  [-7, -7.89, -5.1], [-5, -8.55, -4.4], [-2, -9.6, 2.4], [1, -8.5, 5.4],
  [4, -3.1, 7.2], [8, 2.4, 8.29], [12, 4.99, 8.9], [17, 5.95, 9], [24, 5.12, 8.73],
  [30, 3.5, 7.8], [36, -0.17, 4.2], [45, -6.7, -2.1], [52, -8.4, -5.55],
  [58, -8.76, -5.86], [64, -7.97, -4.15], [69, -7, 0.16], [73, -4.65, 5.06], [77, -2.5, 2.5],
]

type Ground = (x: number, z: number) => number

function walkway(assets: Assets, height: Ground) {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  const random = randomSource(147)
  let station = 1
  for (let i = -88; i <= 88; i++) {
    const center = i * 0.87
    while (stations[station][0] < center) station++
    const [x0, a0, b0] = stations[station - 1]
    const [x1, a1, b1] = stations[station]
    const t = (center - x0) / (x1 - x0)
    const ratio = mix(t, smoothstep(0, 1, t), 0.48)
    const north = mix(a0, a1, ratio), south = mix(b0, b1, ratio)
    const tone = 1.42 + random() * 0.15
    const steps = Math.ceil((south - north) * 3.8)
    const start = positions.length / 3
    for (let row = 0; row <= steps; row++) {
      for (let col = 0; col <= 6; col++) {
        const cross = (col - 3) / 3
        const x = center + cross * 0.435
        const cap = 0.435 * Math.sqrt(1 - cross * cross)
        const z = mix(north - cap, south + cap, row / steps)
        positions.push(x, height(x, z) + 0.018, z)
        uvs.push(x / 4.14, z / 4.14)
        const c = tone * (Math.abs(cross) === 1 ? 0.68 : 1)
        colors.push(c, c * 0.99, c * 0.93)
        if (!row || !col) continue
        const k = start + row * 7 + col
        indices.push(k - 8, k - 1, k, k - 8, k, k - 7)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const path = new T.Mesh(geometry, new T.MeshStandardMaterial({
    map: assets.textures.walk, roughness: 0.83, vertexColors: true,
  }))
  path.receiveShadow = true
  return path
}

function climbingFrame(height: Ground, steel: Scenery) {
  const loops = new T.Group()
  const tube = new T.MeshStandardMaterial({ color: 0xd2d7d9, roughness: 0.31, metalness: 0.48 })
  const frame = (angle: number, lane: number): XYZ => {
    const r = 5.31 + lane * 0.96
    const x = -34.2 + r * Math.cos(angle)
    const z = -1.53 + r * 0.81 * Math.sin(angle)
    const rise = Math.cos(angle * 3 + lane * 0.83)
    return [x, height(x, z) + 1.72 + 1.76 * rise, z]
  }
  for (const lane of [-1, 1]) {
    const pts = Array.from({ length: 90 }, (_, i) => new T.Vector3(...frame(i * Math.PI / 45, lane)))
    const line = new T.CatmullRomCurve3(pts, true)
    const arch = new T.Mesh(new T.TubeGeometry(line, 156, 0.099, 10, true), tube)
    arch.castShadow = arch.receiveShadow = true
    loops.add(arch)
  }
  for (let i = 0; i < 108; i++) {
    const angle = i * Math.PI / 54
    const left = frame(angle, -1), right = frame(angle, 1)
    steel.tube(left, right, i % 6 ? 0.012 : 0.029, 0x546267)
    for (const f of [0.2, 0.4, 0.6, 0.8]) {
      const nextLeft = frame(angle + Math.PI / 54, -1), nextRight = frame(angle + Math.PI / 54, 1)
      const a: XYZ = [mix(left[0], right[0], f), mix(left[1], right[1], f), mix(left[2], right[2], f)]
      const b: XYZ = [mix(nextLeft[0], nextRight[0], f), mix(nextLeft[1], nextRight[1], f), mix(nextLeft[2], nextRight[2], f)]
      steel.tube(a, b, 0.012, 0x536466)
    }
  }
  return loops
}

function bookSwap(props: ModelBatch, wood: Scenery, y: number) {
  const { x, z } = bookStand
  const books = new T.Group()
  books.position.set(x, y, z)
  for (const side of [-1, 1]) {
    wood.beam([x + side * 0.8, y - 0.89, z - 0.245], [x - side * 1.08, y - 0.056, z - 0.245], 0.036, 0x414443)
    wood.beam([x + side * 0.8, y - 0.89, z + 0.245], [x - side * 1.08, y - 0.056, z + 0.245], 0.036, 0x414443)
    wood.beam([x + side * 0.8, y - 0.88, z - 0.276], [x + side * 0.8, y - 0.88, z + 0.276], 0.038, 0x414443)
  }
  const rng = randomSource(409)
  const laminate = paintedSurface(2048, 608, (ctx, w, h) => {
    ctx.fillStyle = '#dfcfb5'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 6200; i++) {
      ctx.fillStyle = rng() < 0.58 ? '#70562f16' : '#fffdec30'
      ctx.fillRect(rng() * w, rng() * h, rng() ** 3 * 268, rng() + 0.5)
    }
    for (const [u, v] of [[1617, 355], [1555, 470]]) {
      ctx.strokeStyle = '#8c56333d'
      ctx.lineWidth = 3.5
      ctx.beginPath()
      ctx.arc(u, v, 38, 0.25, 5.67)
      ctx.stroke()
    }
  })
  const top = new T.Mesh(new T.BoxGeometry(2.4, 0.05, 0.72), laminate)
  top.position.y = -0.025
  top.receiveShadow = top.castShadow = true
  books.add(top)
  wood.box([x, y - 0.065, z], [2.34, 0.044, 0.687], 0x58554f)
  props.add('paperbacks', [x - 0.95, y, z], 0.214, 0.17)
  props.add('booktote', [x + 0.94, y, z], 0.355, -0.41)
  props.add('coldbrew', [x + 0.68, y, z + 0.207], 0.204, 1.24)
  const volumes: [string, string, string, string, number, number][] = [
    ['THE LEAN STARTUP', 'RIES', '#294654', '#f8faff', 0.24, 0.032],
    ['HIGH OUTPUT MANAGEMENT', 'GROVE', '#f5eece', '#304587', 0.229, 0.029],
    ['THE HARD THING ABOUT HARD THINGS', 'HOROWITZ', '#19222e', '#ff6262', 0.243, 0.034],
    ['ATOMIC HABITS', 'CLEAR', '#ece7dd', '#915523', 0.235, 0.04],
    ['ZERO TO ONE', 'THIEL', '#458dc9', '#ffffff', 0.214, 0.026],
  ]
  for (const [dx, dz, width, length] of [
    ...bookOffsets.map(dx => [dx, 0, 0.454, 0.28]),
    [-0.95, 0, 0.54, 0.48], [0.94, 0, 0.63, 0.41], [0.68, 0.207, 0.141, 0.141],
  ]) {
    const shadow = contact(width, length, 0.86)
    shadow.position.set(dx, 0.001, dz)
    books.add(shadow)
  }
  const paper = paintedSurface(512, 128, (ctx, w, h) => {
    for (let i = 0; i < h; i++) {
      ctx.fillStyle = 'hsl(41, 34%, ' + (68 + rng() * 26) + '%)'
      ctx.fillRect(0, i, w, 1)
    }
  })
  let base = 0
  for (const [index, [title, author, color, ink, length, thickness]] of volumes.entries()) {
    const spine = paintedSurface(1024, 136, (ctx, w, h) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.font = index % 2 ? 'bold 59px Georgia' : 'bold 61px Arial'
      ctx.fillStyle = ink
      ctx.fillText(title, 479, 90, 735)
      ctx.font = 'bold 26px Arial'
      ctx.fillText(author, 929, 81, 108)
      ctx.fillRect(868, 41, 3, 57)
      ctx.fillRect(32, 38, 36, 56)
      ctx.fillStyle = color
      ctx.fillRect(43, 42, 5, 46)
      const roll = ctx.createLinearGradient(0, 0, 0, h)
      roll.addColorStop(0, '#27262180')
      roll.addColorStop(0.19, '#ffffe836')
      roll.addColorStop(0.45, '#ffffff00')
      roll.addColorStop(0.86, '#18120430')
      roll.addColorStop(1, '#14100ac9')
      ctx.fillStyle = roll
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1350; i++) {
        ctx.fillStyle = rng() < 0.6 ? '#f2ebcd6a' : '#53422c3f'
        ctx.fillRect(rng() * w, rng() < 0.5 ? rng() ** 3 * h : h - rng() ** 3 * h, rng() * 7, 2)
      }
    })
    const cover = paintedSurface(512, 768, (ctx, w, h) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = ink
      ctx.font = 'bold 59px Georgia'
      ctx.fillText(title, 33, 300, 445)
      ctx.fillRect(34, 332, 112, 5)
      ctx.font = 'bold 38px Arial'
      ctx.fillText(author, 34, 620)
      ctx.fillStyle = '#00000033'
      ctx.fillRect(18, 0, 7, h)
    })
    const board = new T.BoxGeometry(length, 0.0025, length * 0.66)
    const binding = new T.BoxGeometry(length, thickness, 0.002)
    cover.map!.rotation = Math.PI / 2
    cover.map!.center.set(0.5, 0.5)
    const pages = new T.BoxGeometry(length - 0.005, thickness - 0.005, length * 0.66 - 0.006)
    const outline = new T.MeshStandardMaterial({ color, roughness: 0.63 })
    for (const [pile, shift] of bookOffsets.entries()) {
      const volume = new T.Group()
      const leaves = new T.Mesh(pages, paper)
      const edge = new T.Mesh(binding, spine)
      edge.position.z = length * 0.33
      const front = new T.Mesh(board, cover)
      const back = new T.Mesh(board, outline)
      front.position.y = 0.5 * (thickness - 0.0025)
      back.position.y = -front.position.y
      for (const part of [edge, front, back, leaves]) {
        part.castShadow = part.receiveShadow = true
        volume.add(part)
      }
      volume.rotation.y = Math.sin(pile * 7 + index * 3) * 0.095
      volume.position.set(shift + rng() * 0.013 - 0.005, base + thickness / 2, Math.cos(pile * 5 + index) * 0.014)
      books.add(volume)
    }
    base += thickness
  }
  return books
}

function parkPopups(garden: T.Group, props: ModelBatch, wood: Scenery, steel: Scenery, height: Ground) {
  const x = 3.7, z = -4.5, y = height(x, z)
  const panel = label(3.3, 1.64, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#202839'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c8ef8a'
    ctx.fillRect(0, 0, w, 88)
    ctx.fillStyle = '#222c2b'
    ctx.font = 'bold 39px monospace'
    ctx.fillText('WAITLIST LABS  /  AGENTIC AI', 48, 58)
    ctx.fillStyle = '#faf7e8'
    ctx.font = 'bold 102px sans-serif'
    ctx.fillText('Get in line.', 48, 219)
    ctx.fillText('At scale.', 48, 329)
    ctx.strokeStyle = '#c8ef8a'
    ctx.lineWidth = 9
    for (let i = 0; i < 5; i++) ctx.strokeRect(746 + i * 35, 316 - i * 37, 65, 65)
    ctx.fillStyle = '#c8ef8a'
    ctx.font = 'bold 32px monospace'
    ctx.fillText('WE’RE HIRING  /  JOIN THE WAITLIST', 48, 449)
  })
  panel.position.set(x - 0.064, y + 1.45, z)
  panel.rotation.y = -Math.PI / 2
  const reverse = panel.clone()
  reverse.position.x = x + 0.064
  reverse.rotation.y = Math.PI / 2
  garden.add(panel, reverse)
  wood.box([x, y + 1.45, z], [0.123, 1.7, 3.36], 0x353a40)
  for (const edge of [-1.4, 1.4]) {
    const foot = height(x, z + edge)
    steel.box([x, (y + 1.55 + foot) / 2, z + edge], [0.075, y + 1.55 - foot, 0.068], 0x4a5358)
    steel.box([x, foot + 0.03, z + edge], [0.64, 0.05, 0.18], 0x4a5358)
  }

  const { x: cx, z: cz, width, length } = coffeeCart
  const cy = height(cx, cz)
  wood.box([cx, cy + 0.53, cz], [0.64, 0.81, 1.55], 0x537470)
  wood.box([cx, cy + 0.96, cz], [width, 0.08, length], 0xc59860)
  const cart = label(1.48, 0.67, 512, (ctx, w, h) => {
    ctx.fillStyle = '#ece0c7'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#415955'
    ctx.lineWidth = 3
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.fillStyle = '#283f3b'
    ctx.textAlign = 'center'
    ctx.font = 'bold 53px Georgia'
    ctx.fillText('Runway Coffee', w / 2, 88)
    ctx.font = 'bold 27px monospace'
    ctx.fillText('COLD BREW $9', w / 2, 142)
    ctx.font = '22px monospace'
    ctx.fillText('ICE SOLD SEPARATELY', w / 2, 183)
  })
  cart.position.set(cx - 0.323, cy + 0.54, cz)
  cart.rotation.y = -Math.PI / 2
  garden.add(cart)
  const wheel = new T.CylinderGeometry(1, 1, 1, 18)
  for (const dx of [-0.237, 0.237]) {
    for (const dz of [-0.59, 0.59]) {
      steel.solid(wheel, [cx + dx, cy + 0.11, cz + dz], [0.11, 0.054, 0.11], 0, Math.PI / 2)
    }
  }
  for (const [dz, scale] of [[0.26, 0.22], [0.49, 0.17], [0.62, 0.17]]) {
    props.add('coldbrew', [cx - 0.055, cy + 1, cz + dz], scale, dz * 4)
  }
  wood.box([cx, cy + 1.018, cz - 0.44], [0.32, 0.036, 0.42], 0x36413f)
}

export function buildPark(root: T.Group, assets: Assets, city: City, collision: Collision) {
  const garden = new T.Group()
  garden.rotation.y = parkYaw
  garden.position.set(southPark.x, 0, southPark.z)
  const height: Ground = (x, z) => city.ground(parkPoint(x, z))
  const models = new ModelBatch(), wood = new Scenery(), steel = new Scenery()
  const random = randomSource(7132)
  function block(x: number, z: number, length: number, width: number, top: number, yaw = parkYaw) {
    collision.objects.add({ ...parkPoint(x, z), yaw, radius: width / 2, halfLength: length / 2, height: top })
  }
  garden.add(walkway(assets, height), climbingFrame(height, steel))
  block(-34.2, -1.53, 12.09, 9.7, 3.1)
  const stands = bookSwap(models, wood, height(bookStand.x, bookStand.z) + bookStand.height)
  garden.add(stands)
  block(bookStand.x, bookStand.z, 2.4, 0.72, 1.12)
  parkPopups(garden, models, wood, steel, height)
  block(3.7, -4.5, 3.36, 0.64, 2.31, parkYaw + Math.PI / 2)
  collision.objects.add(coffeeCartObstacle)
  const visitors: Actor[] = []
  for (const [x, z, side] of [[-60, -7, 1], [-38, 8, -1], [-9, -7.73, 1], [18, 8.46, -1], [55.7, -7.99, 1], [71, 3.4, -1]]) {
    const y = height(x, z)
    for (let i = 0; i < 5; i++) {
      wood.box([x, y + 0.448, z + i * 0.098 * side], [2.84, 0.048, 0.09], i % 2 ? 0xc3ae91 : 0xdac6a9)
    }
    for (const a of [-1.09, 1.09]) {
      steel.box([x + a, y + 0.14, z + 0.2 * side], [0.047, 0.59, 0.31], 0xc6cccf)
      steel.box([x + a, y + 0.61, z - side * 0.087], [0.038, 0.54, 0.045], 0xb8c0c4, 0, -side * 0.16)
    }
    for (let i = 0; i < 2; i++) {
      wood.box([x, y + 0.72 + i * 0.102, z - side * (0.067 + i * 0.016)], [2.84, 0.094, 0.043], 0xd7c8ab, 0, -side * 0.16)
    }
    block(x, z + 0.2 * side, 2.84, 0.54, 0.88)
    if (x === -60 || x === 71) continue
    const actor = new Actor(assets, (['lou', 'carmen', 'nik', 'asha'] as const)[visitors.length])
    const seat = parkPoint(x - 0.44, z + side * 0.24)
    actor.place(city, seat, parkYaw + side * Math.PI / 2)
    actor.position.y = y
    actor.sit(assets, random() * 3)
    root.add(actor.root)
    visitors.push(actor)
    models.add('coldbrew', [x + 0.19, y + 0.472, z + side * 0.23], 0.179, 0.34)
    models.add('booktote', [x + 0.69, y + 0.472, z + side * 0.19], 0.38, -side * 1.29)
  }
  for (const [x, z, length] of [[-58, -3.16, 6.8], [-34, 5.11, 9], [-10.37, -3.8, 6.9], [21.43, 4.54, 10], [56.8, -2.31, 8.3]]) {
    const pieces = Math.ceil(length / 1.6)
    for (let i = 0; i < pieces; i++) {
      const at = x + ((i + 0.5) / pieces - 0.5) * length
      wood.box([at, height(at, z) + 0.164, z], [length / pieces - 0.006, 0.57, 0.63], 0xa39f94, 0, 0, 0.038)
    }
    block(x, z, length, 0.63, 0.46)
  }
  for (const [x, z] of [[-69, 1.4], [-51, 6], [-46, -8.37], [10, -5.7], [15, -1.5], [64.6, 7.63]]) {
    models.add('olivetree', [x, height(x, z) - 0.09, z], 4.16 + random() * 1.18, random() * 6)
    block(x, z, 0.46, 0.46, 4.6)
  }
  for (const side of [-1, 1]) {
    for (let x = -70; x < 71; x += 0.82 + random() * 0.42) {
      if (Math.abs(x) < 4) continue
      const z = side * (9.26 + random() * 0.67)
      models.add(random() < 0.72 ? 'sedge' : 'lavenders', [x, height(x, z) - 0.087, z], 0.44 + random() * 0.48, random() * 6, 1.35)
    }
  }
  for (const [x, z] of [[-46, 7], [4.4, 7.87], [13.19, -2.8], [66, 6]]) {
    const y = height(x, z)
    steel.cylinder([x, y + 0.45, z], 0.038, 1.08, 0x59646a)
    models.add('bikecommute', [x, y - 0.006, z + 0.129], 1.12, -0.19, 1, 0.097, 0.04)
    block(x, z, 1.77, 0.52, 1.16)
  }
  for (const { x, z, character, pose, speaker } of popups) {
    const actor = new Actor(assets, character, undefined, speaker)
    const spot = parkPoint(x, z)
    actor.place(city, spot, bearing(spot, parkPoint(x - 1, z)))
    actor.pose(pose, 0)
    root.add(actor.root)
    visitors.push(actor)
    block(x, z, 0.55, 0.55, 1.75)
  }
  garden.add(models.build(assets), wood.build(), steel.build(new T.MeshStandardMaterial({ metalness: 0.55, roughness: 0.41 })))
  root.add(garden)
  let last = 0
  return (time: number) => {
    const dt = Math.min(0.08, time - last)
    last = time
    for (const visitor of visitors) visitor.animate(dt)
  }
}
