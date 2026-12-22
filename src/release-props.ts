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
  cart.add(frame.build())
  // The model earns a grander name as it grows.
  const signs = ['NANO', 'MINI', 'PRO', 'ULTRA', 'ULTRA MAX'].map(name => {
    const sign = label(1.08, 0.28, 512, (c, w, h) => {
      c.fillStyle = '#0c2a2a'
      c.fillRect(0, 0, w, h)
      c.fillStyle = mint
      c.textAlign = 'center'
      c.font = '800 98px "Barlow Condensed"'
      c.fillText('MODEL ' + name, w / 2, h * 0.78, w - 30)
    })
    sign.position.set(0, 0.47, 0.285)
    cart.add(sign)
    return sign
  })
  const pool = (count: number, size: number) => Array.from({ length: count }, () => {
    const mesh = size ? disc(size > 1 ? 0.52 : 0.31, size + 'T', '#12b4ff', '#0650a0') : disc(0.36, 'NaN', red, '#8c1609')
    root.add(mesh)
    return mesh
  })
  const falling: Record<number, T.Group[]> = { 0: pool(4, 0), 1: pool(3, 1), 3: pool(3, 3) }
  const landing = Array.from({ length: 8 }, () => ring(0.55, mint))
  // Lifting plates lie flat in the cart, so the tower shows how much is at stake.
  const tower = new T.Group()
  tower.position.set(0, 0.62, 0)
  cart.add(tower)
  const blue = new T.MeshStandardMaterial({ color: '#0c6fc4', emissive: '#0c6fc4', emissiveIntensity: 0.35, roughness: 0.4 })
  const pale = new T.MeshStandardMaterial({ color: '#7fd6ff', emissive: '#12b4ff', emissiveIntensity: 0.4, roughness: 0.4 })
  const unit = new T.CylinderGeometry(1, 1, 1, 32)
  const thickness = (size: number) => size > 1 ? 0.17 : 0.08
  const shape = (mesh: T.Mesh, size: number) => {
    const radius = size > 1 ? 0.42 : 0.27
    mesh.scale.set(radius, thickness(size) - 0.012, radius)
    mesh.material = size > 1 ? blue : pale
  }
  const plates = Array.from({ length: 15 }, () => {
    const mesh = new T.Mesh(unit, blue)
    mesh.castShadow = true
    tower.add(mesh)
    return mesh
  })
  const lost = new T.Mesh(unit, blue)
  root.add(cart, lost, ...landing)
  let lean = 0

  return {
    root,
    update(dt: number, drop: WeightDrop, x: number, dropping: boolean) {
      const z = loadingLine - cartOffset
      const { last, stack } = drop
      const speed = dt ? T.MathUtils.clamp((x - cart.position.x) / dt, -4.5, 4.5) : 0
      lean = T.MathUtils.damp(lean, speed * 0.035, 9, dt)
      cart.position.set(x, 0, z)
      const jolt = Math.exp(-last.ago * 7) * Math.cos(last.ago * 24)
      tower.rotation.z = lean + (last.event === 'corrupt' ? jolt * 0.12 : 0)
      tower.scale.y = 1 - (last.event === 'caught' ? jolt * 0.16 : 0)
      const rank = Math.min(signs.length - 1, Math.floor(drop.loaded / drop.goal * signs.length))
      signs.forEach((sign, i) => { sign.visible = i === rank })
      let top = 0
      plates.forEach((plate, i) => {
        plate.visible = i < stack.length
        if (!plate.visible) return
        shape(plate, stack[i])
        // Slightly off centre, like a tower built in a hurry.
        plate.position.set(((i * 7) % 5 - 2) * 0.018, top + thickness(stack[i]) / 2, 0)
        top += thickness(stack[i])
      })
      lost.visible = !!last.lost && last.ago < 0.9
      if (last.lost && lost.visible) {
        const t = last.ago, away = x > 0 ? -1 : 1
        shape(lost, last.lost)
        lost.position.set(x + away * 2.6 * t, 0.7 + top + 3.4 * t - 6 * t * t, z + 0.3 * t)
        lost.rotation.z = -away * t * 9
      }
      for (const mesh of [...falling[0], ...falling[1], ...falling[3], ...landing]) mesh.visible = false
      if (!dropping) return
      const used: Record<number, number> = { 0: 0, 1: 0, 3: 0 }
      drop.plates.forEach((plate, i) => {
        const mesh = falling[plate.size][used[plate.size]++]
        const mark = landing[i]
        if (mesh) {
          mesh.visible = true
          // Start below the objective panel, which would hide anything higher on the left.
          mesh.position.set(plate.x, 2.45 - 1.55 * plate.fall ** 1.7, z)
          mesh.scale.setScalar(Math.min(1, 0.2 + plate.fall * 8))
          mesh.rotation.z = Math.sin(plate.fall * 9 + plate.x) * 0.16
        }
        if (!mark) return
        mark.visible = true
        mark.position.set(plate.x, 0.03, z)
        mark.scale.setScalar(1.7 - 0.7 * plate.fall)
        mark.material.color.set(plate.bad ? red : mint).multiplyScalar(0.5 + plate.fall)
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
