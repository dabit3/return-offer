import * as T from 'three'
import type { Point } from './math'
import { cableSegments, cartOffset, loadingLine, plug, relays, type CableRun, type Gaze, type WeightDrop } from './release-trials'
import { label, Scenery } from './scenery'

const mint = '#66ffd0', red = '#ff5a3d'
const flat = -Math.PI / 2

function badge(radius: number, paint: Parameters<typeof label>[3]) {
  const { material } = label(1, 1, 256, paint)
  material.emissiveMap = material.map
  return new T.Mesh(new T.CircleGeometry(radius, 32), material)
}

function disc(radius: number, text: string, rim: string, face: string) {
  const root = new T.Group()
  const body = new T.Mesh(new T.CylinderGeometry(radius, radius, 0.12, 32),
    new T.MeshStandardMaterial({ color: rim, emissive: rim, emissiveIntensity: 0.45, roughness: 0.4 }))
  body.rotation.x = Math.PI / 2
  body.castShadow = true
  const front = badge(radius * 0.86, (c, w, h) => {
    c.fillStyle = face
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff'
    c.font = '800 112px "Barlow Condensed"'
    c.fillText(text, w / 2, h / 2 + 5, w - 36)
  })
  front.material.emissive.set('#aaaaaa')
  front.position.z = 0.065
  root.add(body, front)
  return root
}

function glow(color: string) {
  // Bright enough to read against the reflective floor.
  return new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(1.5) })
}

function ring(radius: number, color: string) {
  const mesh = new T.Mesh(new T.RingGeometry(radius * 0.82, radius, 40), glow(color))
  mesh.rotation.x = flat
  mesh.position.y = 0.03
  return mesh
}

export function weightRig() {
  const root = new T.Group()
  const cart = new T.Group()
  const frame = new Scenery()
  frame.box([0, 0.34, 0], [1.12, 0.09, 0.56], '#dfe7ea')
  for (const x of [-1, 1]) {
    frame.box([x * 0.54, 0.52, 0], [0.05, 0.36, 0.56], '#dfe7ea')
    for (const z of [-0.2, 0.2]) frame.sphere([x * 0.42, 0.13, z], [0.12, 0.12, 0.12], '#14181d')
    frame.box([x * 0.42, 0.24, 0], [0.07, 0.16, 0.48], '#59656c')
  }
  frame.box([0, 0.5, -0.26], [1.08, 0.3, 0.04], '#b9c6ca')
  const sign = label(1.08, 0.28, 512, (c, w, h) => {
    c.fillStyle = '#0c2a2a'
    c.fillRect(0, 0, w, h)
    c.fillStyle = mint
    c.textAlign = 'center'
    c.font = '800 98px "Barlow Condensed"'
    c.fillText('MODEL WEIGHTS', w / 2, h * 0.78, w - 30)
  })
  sign.position.set(0, 0.47, 0.285)
  cart.add(frame.build(), sign)
  const names = ['7B', '70B', '405B', '1T', '10T']
  const good = names.map(name => disc(0.36, name, '#12b4ff', '#0650a0'))
  const bad = Array.from({ length: 3 }, () => disc(0.36, 'NaN', red, '#8c1609'))
  const landing = Array.from({ length: 4 }, () => ring(0.55, mint))
  const stack = names.map((name, i) => {
    const plate = disc(0.27, name, '#12b4ff', '#0650a0')
    plate.position.set((i - 2) * 0.2, 0.78, 0.13 - (i % 2) * 0.17)
    cart.add(plate)
    return plate
  })
  root.add(cart, ...good, ...bad, ...landing)

  return {
    root,
    update(drop: WeightDrop, x: number, dropping: boolean) {
      const z = loadingLine - cartOffset
      cart.position.set(x, 0, z)
      stack.forEach((plate, i) => { plate.visible = i < drop.loaded })
      for (const mesh of [...good, ...bad, ...landing]) mesh.visible = false
      if (!dropping) return
      let fresh = drop.loaded, corrupt = 0
      drop.plates.forEach((plate, i) => {
        const mesh = plate.bad ? bad[corrupt++ % bad.length] : good[fresh++ % good.length]
        mesh.visible = true
        mesh.position.set(plate.x, 4 - 3.2 * plate.fall ** 1.7, z)
        mesh.rotation.z = Math.sin(plate.fall * 9 + plate.x) * 0.16
        const mark = landing[i]
        if (!mark) return
        mark.visible = true
        mark.position.set(plate.x, 0.03, z)
        mark.scale.setScalar(1.7 - 0.7 * plate.fall)
        mark.material.color.set(plate.bad ? red : mint).multiplyScalar(1.5)
      })
    },
  }
}

function drawEye(c: CanvasRenderingContext2D, x: number, y: number, open: number, color: string) {
  const w = 210, h = 128 * open
  c.save()
  c.strokeStyle = color
  c.lineWidth = 15
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(x - w, y)
  c.quadraticCurveTo(x, y - h * 2, x + w, y)
  c.quadraticCurveTo(x, y + h * 2 + (1 - open) * 70, x - w, y)
  c.closePath()
  c.fillStyle = open ? '#f4fcff' : '#0b1c28'
  c.fill()
  c.stroke()
  if (open) {
    c.clip()
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, 88, 0, 7)
    c.fill()
    c.fillStyle = '#071019'
    c.beginPath()
    c.arc(x, y, 43, 0, 7)
    c.fill()
  }
  c.restore()
}

function evalScreen(gaze: Gaze) {
  const { open, tint, head, lines } = {
    away: { open: 0, tint: mint, head: 'NOBODY’S WATCHING', lines: ['> open answer_key.txt', '> copy  A  C  B  D', '> score: 100%'] },
    waking: { open: 0.45, tint: '#ffc34f', head: 'WAIT. DID YOU HEAR THAT?', lines: ['> close answer_key.txt', '> look busy'] },
    watching: { open: 1, tint: red, head: 'I SEE YOU', lines: ['Helpful.  Harmless.  Honest.', 'I would never cheat on', 'an evaluation.'] },
  }[gaze]
  const board = label(7.52, 2.64, 1536, (c, w, h) => {
    c.fillStyle = '#081622'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = tint
    c.lineWidth = 16
    c.strokeRect(8, 8, w - 16, h - 16)
    drawEye(c, 300, h / 2, open, tint)
    c.fillStyle = tint
    c.font = '800 112px "Barlow Condensed"'
    c.fillText(head, 590, 175, w - 640)
    c.fillStyle = '#eefaff'
    c.font = '500 52px "IBM Plex Mono"'
    lines.forEach((line, i) => c.fillText(line, 594, 272 + i * 76, w - 640))
  })
  board.material.emissiveMap = board.material.map
  board.material.emissive.setRGB(0.72, 0.83, 1)
  return board
}

export function evalScreens() {
  const boards = { away: evalScreen('away'), waking: evalScreen('waking'), watching: evalScreen('watching') }
  return { boards: Object.values(boards), show(gaze?: Gaze) {
    for (const [name, board] of Object.entries(boards)) board.visible = name === gaze
  } }
}

export function photoSpot() {
  const spot = ring(0.6, '#ffc34f')
  spot.add(new T.Mesh(new T.RingGeometry(0.16, 0.24, 24), spot.material))
  return spot
}

export function cableRig() {
  const root = new T.Group()
  const numbers = relays.map((relay, i) => {
    const pad = new T.Group()
    const edge = ring(0.6, mint)
    const face = badge(0.47, (c, w, h) => {
      c.fillStyle = '#0a2430'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#fff'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = '800 210px "Barlow Condensed"'
      c.fillText(String(i + 1), w / 2, h / 2 + 12)
    })
    face.material.emissive.set('#ffffff')
    face.rotation.x = flat
    face.position.y = 0.025
    pad.position.set(relay.x, 0, relay.z)
    pad.add(edge, face)
    root.add(pad)
    return edge
  })
  const socket = ring(0.55, '#ffc34f')
  socket.position.set(plug.x, 0.03, plug.z)
  const post = new Scenery()
  post.box([plug.x, 0.06, plug.z], [0.42, 0.12, 0.42], '#ffc34f')
  const wire = new T.InstancedMesh(new T.BoxGeometry(1, 0.07, 0.09), glow(mint), cableSegments + 2)
  wire.frustumCulled = false
  const node = new T.Object3D()
  let old: Point[] = [], spark = 0
  root.add(socket, post.build(), wire)

  function lay(points: Point[]) {
    wire.count = Math.max(0, points.length - 1)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]
      const x = b.x - a.x, z = b.z - a.z
      node.position.set((a.x + b.x) / 2, 0.05, (a.z + b.z) / 2)
      node.rotation.y = Math.atan2(-z, x)
      node.scale.set(Math.max(0.01, Math.hypot(x, z) + 0.05), 1, 1)
      node.updateMatrix()
      wire.setMatrixAt(i - 1, node.matrix)
    }
    wire.instanceMatrix.needsUpdate = true
  }

  return {
    root,
    reset() { old = []; spark = 0 },
    update(dt: number, time: number, run: CableRun, player: Point) {
      spark = Math.max(0, spark - dt)
      if (run.attached) {
        old = run.complete ? run.points : [...run.points, { x: player.x, z: player.z }]
        spark = 0.7
        wire.material.color.set(mint).multiplyScalar(1.5)
        lay(old)
      } else if (spark > 0) {
        wire.material.color.set(red).multiplyScalar(1 + 2 * Math.abs(Math.sin(time * 30)))
        lay(old)
      } else wire.count = 0
      const pulse = 1 + 0.09 * Math.sin(time * 6)
      socket.visible = !run.attached
      socket.scale.setScalar(pulse)
      numbers.forEach((edge, i) => {
        const next = run.attached && i === run.linked
        edge.scale.setScalar(next ? pulse * 1.08 : 1)
        edge.material.color.set(i < run.linked ? mint : next ? '#ffc34f' : '#4c6472').multiplyScalar(next ? 1.8 : 1)
      })
    },
  }
}
