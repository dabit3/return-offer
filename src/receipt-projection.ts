import type { PerspectiveCamera } from 'three'
import type { Objective } from './assignment'
import type { Controls } from './controls'
import { fields, type ReceiptReview } from './receipt-review'

const width = 552, height = 584
const grid = { x: 24, y: 143, width: 504, height: 270 }
const ink = '#132833', paper = '#fff9e6', red = '#b43725', green = '#006953', gold = '#ffbd37'
const mono = '"IBM Plex Mono", monospace', headline = '"Barlow Condensed", sans-serif'

export function receiptLayout(w: number, h: number, touch: boolean) {
  const portrait = h >= w
  const margin = Math.max(w * 0.08, touch ? 116 : 66)
  const space = portrait ? Math.max(h * 0.5, h - (touch ? 228 : 122)) : h * 0.9
  const zoom = Math.min((w - (portrait ? 20 : margin + 12)) / width, space / height)
  const x = portrait ? (w - width * zoom) / 2 : w - margin - width * zoom
  const y = (h - height * zoom) / 2
  return { x, y, zoom, showMission: x >= 430 * Math.max(0.58, w / 1290) || y >= 124 }
}

function text(c: CanvasRenderingContext2D, label: string, x: number, y: number, size: number,
  color = ink, align: CanvasTextAlign = 'left', font = 'Inter, sans-serif') {
  c.fillStyle = color
  c.textAlign = align
  c.font = (font === mono ? '500 ' : font === headline ? 'italic 800 ' : '700 ') + size + 'px ' + font
  c.fillText(label, x, y)
}

function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

function slip(c: CanvasRenderingContext2D) {
  c.shadowColor = '#09232780'
  c.shadowBlur = 24
  c.beginPath()
  c.moveTo(0, 0)
  for (let x = 0; x < width; x += 12) {
    c.lineTo(x + 6, 6)
    c.lineTo(x + 12, 0)
  }
  c.lineTo(width, height)
  for (let x = width; x > 0; x -= 12) {
    c.lineTo(x - 6, height - 6)
    c.lineTo(x - 12, height)
  }
  c.fillStyle = paper
  c.fill()
  c.shadowBlur = 0
  text(c, '01 / 02   PRIVATE PREVIEW', 26, 31, 17, green, 'left', mono)
  text(c, 'HANDOFF RECEIPT', 24, 68, 45, ink, 'left', headline)
  for (let x = 402; x < 526; x += 5) box(c, x, 24, (x * 7) % 4 + 1, 30, ink)
  text(c, 'H-204', 465, 75, 24, ink, 'center', mono)
  for (let x = 24; x < 528; x += 13) box(c, x, 98, 8, 2, '#abaf9e')
}

function lock(c: CanvasRenderingContext2D, x: number, y: number, color: string) {
  c.strokeStyle = color
  c.lineWidth = 3
  c.beginPath()
  c.arc(x, y - 2, 5, Math.PI, 0)
  c.stroke()
  box(c, x - 8, y - 2, 16, 12, color, 2)
}

function masks(c: CanvasRenderingContext2D, review: ReceiptReview) {
  const w = grid.width / 3, h = grid.height / 3
  text(c, 'Cover all five locks. Leave the proof visible.', 24, 122, 21)
  fields.forEach((field, i) => {
    const x = grid.x + (i % 3) * w, y = grid.y + Math.floor(i / 3) * h
    box(c, x + 3, y + 3, w - 6, h - 6, field.private ? '#f9d9c6' : '#ceead9', 5)
    if (field.private) lock(c, x + 24, y + 26, red)
    else text(c, '✓', x + 24, y + 27, 21, green, 'center')
    text(c, field.label, x + 43, y + 27, 17, field.private ? red : green, 'left', mono)
    text(c, field.value, x + 15, y + 58, 23)
  })
  review.masks.forEach((m, i) => {
    const active = review.selected === i
    const x = grid.x + m.left * w, y = grid.y + m.top * h
    const cx = x + m.w * w / 2, cy = y + m.h * h / 2
    box(c, x + 2, y + 2, m.w * w - 4, m.h * h - 4, active ? gold : '#61717a', 7)
    box(c, x + 6, y + 6, m.w * w - 12, m.h * h - 12, ink, 4)
    for (let j = 0; j < m.w * m.h; j++) {
      const dx = j % m.w, dy = Math.floor(j / m.w)
      const field = fields[(m.y + dy) * 3 + m.x + dx]
      const left = x + dx * w + 23, top = y + dy * h + 22
      if (field.private) lock(c, left, top, '#7be9bf')
      else text(c, '×', left, top, 26, '#ff9377', 'center')
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) box(c, cx + side * (32 + k * 5) - 1, cy - 10, 2, 20, '#97a6aa')
    }
    text(c, '0' + (i + 1), cx, cy, 26, active ? gold : paper, 'center', mono)
  })
}

export function drawReceipt(c: CanvasRenderingContext2D, controls: Controls, camera: PerspectiveCamera,
  scale: number, task: Objective) {
  const { review, lens } = task.receipt!
  const { x, y, zoom } = receiptLayout(innerWidth, innerHeight, controls.touch)
  c.save()
  c.scale(1 / scale, 1 / scale)
  const source = lens.clone().project(camera)
  const sx = (source.x + 1) * innerWidth / 2, sy = (1 - source.y) * innerHeight / 2
  if (sx < x) {
    const beam = c.createLinearGradient(sx, sy, x, sy)
    beam.addColorStop(0, '#bdfcffb0')
    beam.addColorStop(1, '#97edff22')
    c.fillStyle = beam
    c.beginPath()
    c.moveTo(sx, sy)
    c.lineTo(x, y)
    c.lineTo(x, y + height * zoom)
    c.fill()
    c.shadowColor = '#8eefff'
    c.shadowBlur = 20
    box(c, sx - 7, sy - 7, 14, 14, '#e6ffff', 7)
  }
  c.translate(x, y)
  c.scale(zoom, zoom)
  slip(c)
  masks(c, review)
  const summary = (5 - review.exposed.length) + '/5 MASKED   ·   ' + (4 - review.hiddenProof.length) + '/4 PROOF VISIBLE'
  text(c, task.feedback || summary, width / 2, 439, 19, task.feedback ? red : green, 'center', mono)
  box(c, 24, 461, 504, 2, '#abaf9e')
  const guide = controls.touch ? 'Drag the black masks to slide them' : 'WASD / Stick   Move  ·  Space / X   Switch'
  text(c, guide, width / 2, 486, 18, ink, 'center', mono)
  box(c, 24, 508, 504, 54, review.exposed.length ? ink : green, 6)
  if (task.prompt) {
    if (!controls.touch) {
      box(c, 39, 517, 36, 36, paper, 5)
      text(c, 'E', 57, 535, 21, ink, 'center')
      text(c, 'Pad', 467, 535, 17, paper, 'right', mono)
      box(c, 477, 517, 36, 36, paper, 18)
      text(c, 'A', 495, 535, 21, ink, 'center')
    }
    controls.panel = { x: x + 24 * zoom, y: y + 504 * zoom, width: 504 * zoom, step: 62 * zoom, count: 0 }
  }
  text(c, task.prompt ?? '', width / 2, 535, 23, paper, 'center')
  controls.dragArea = { x: x + grid.x * zoom, y: y + grid.y * zoom, width: grid.width * zoom, height: grid.height * zoom }
  c.restore()
}
