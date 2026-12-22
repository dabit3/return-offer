import type { Controls } from './controls'
import type { MeetingDemo } from './meeting-demo'
import { columns, directions, type Direction } from './meeting-seats'
import type { Line } from './sound'
import { wrap } from './hud-layout'
import { mix, smoothstep } from './math'

const navy = '#0d1726', light = '#fffdf3', mint = '#7ef3c1', gold = '#ffc34f', red = '#ff927d'
const ink = '#162738', muted = '#aec2d3', botColors = ['#76d6ff', gold]
const cell = 96, boardX = 22, boardY = 94, boardWidth = columns * cell
const x = (i: number) => boardX + (i % columns + .5) * cell
const y = (i: number) => boardY + (Math.floor(i / columns) + .5) * cell
const mono = '"IBM Plex Mono", monospace', title = '"Barlow Condensed", sans-serif'

const cues: Record<Direction, [string, string]> = {
  U: ['up', 'W or ↑'], D: ['down', 'S or ↓'], L: ['left', 'A or ←'], R: ['right', 'D or →'],
}

// Returns whether the spoken line fit beside the board.
export function drawMeeting(c: CanvasRenderingContext2D, controls: Controls, scale: number,
  demo: MeetingDemo, goal: string, seconds?: number, line?: Pick<Line, 'speaker' | 'text'>) {
  const { game, motion, previous, aiming, parked, nudge, warmup } = demo
  const { plan } = game
  const seated = parked.filter(Boolean).length, solved = seated === 2
  const hint = motion === 1 ? demo.hint : ''
  const stacked = innerWidth < innerHeight * 1.16
  const w = stacked ? 716 : 1100, h = stacked ? 930 : 644
  const padding = Math.min(80, innerHeight * .1)
  const toolbar = controls.touch ? 66 : 44
  const zoom = Math.min((innerWidth - 20) / w, (innerHeight - Math.max(2 * padding, toolbar + 8)) / h)
  const left = (innerWidth - w * zoom) / 2, top = Math.max(toolbar, (innerHeight - h * zoom) / 2)
  const box = (x: number, y: number, w: number, h: number, fill: string, r = 8) => {
    c.fillStyle = fill
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  const text = (s: string, x: number, y: number, size: number, color = light,
    align: CanvasTextAlign = 'left', font = 'Inter, sans-serif') => {
    c.fillStyle = color
    c.font = (font === title ? 'italic 800 ' : font === mono ? '500 ' : '700 ') + size + 'px ' + font
    c.textAlign = align
    c.fillText(s, x, y)
  }
  let captioned = false
  c.save()
  c.translate(left / scale, top / scale)
  c.scale(zoom / scale, zoom / scale)
  box(-9, -9, w + 18, h + 18, '#11161e', 22)
  box(0, 0, w, h, navy, 15)
  box(24, 24, 96, 48, solved ? mint : warmup ? muted : gold, 9)
  text(warmup ? 'TEST' : solved ? 'SOLD' : 'LIVE', 72, 48, 26, navy, 'center', mono)
  text(goal, 143, 46, solved && stacked ? 39 : 52, light, 'left', title)
  if (seconds !== undefined) {
    const t = Math.ceil(seconds)
    text(Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), w - 28, 48, 37,
      t <= 10 ? red : gold, 'right', mono)
  }
  for (let i = 0; i < plan.length; i++) {
    const cx = x(i), cy = y(i)
    const wall = plan[i] === '#', seat = plan[i] === 'S'
    box(cx - 45, cy - 45, 90, 90, wall ? '#48576a' : seat ? mint : '#1d3044', 10)
    if (wall) {
      box(cx - 45, cy - 45, 90, 78, '#6f8195', 10)
      for (let j = -1; j <= 1; j++) box(cx - 24, cy - 10 + j * 13, 48, 5, '#465d73', 3)
    } else if (seat) {
      box(cx - 40, cy - 40, 80, 80, '#15403d', 7)
      box(cx - 16, cy - 30, 32, 21, mint, 5)
      box(cx - 23, cy - 14, 46, 14, mint, 5)
      for (const leg of [-16, 12]) box(cx + leg, cy, 5, 8, mint)
      text('SEAT', cx, cy + 25, 19, mint, 'center', mono)
    } else box(cx - 3, cy - 3, 6, 6, '#3b536b', 3)
  }
  if (!solved && motion === 1) {
    for (const dir of Object.keys(directions) as Direction[]) {
      if (aiming && dir !== aiming) continue
      const next = game.preview(dir)
      game.bots.forEach((from, i) => {
        const to = next[i]
        if (from === to) return
        const dx = x(to) - x(from), dy = y(to) - y(from)
        const length = Math.hypot(dx, dy) - (plan[to] === 'S' ? 50 : 4)
        c.save()
        if (nudge && !aiming && dir !== nudge) c.globalAlpha = .22
        c.translate(x(from), y(from))
        c.rotate(Math.atan2(dy, dx))
        for (let d = 47; d < length - 18; d += 17) box(d, -3, 7, 7, botColors[i], 4)
        c.fillStyle = botColors[i]
        c.beginPath()
        c.moveTo(length, 0)
        c.lineTo(length - 17, -11)
        c.lineTo(length - 17, 11)
        c.fill()
        c.restore()
      })
    }
  }
  const t = smoothstep(0, 1, motion)
  game.bots.forEach((to, i) => {
    const cx = mix(x(previous[i]), x(to), t), cy = mix(y(previous[i]), y(to), t)
    const color = botColors[i]
    box(cx - 37, cy - 27, 74, 61, navy, 19)
    box(cx - 34, cy - 28, 68, 54, color, 16)
    box(cx - 27, cy - 20, 54, 36, navy, 11)
    for (const offset of [-14, 8]) box(cx + offset, cy - 10, 7, 16, color)
    box(cx - 4, cy - 36, 8, 10, color)
    box(cx - 8, cy - 40, 16, 9, color)
    if (parked[i]) {
      box(cx - 31, cy + 14, 62, 24, mint)
      text(warmup ? 'OK' : '$30', cx, cy + 26, 20, ink, 'center', mono)
    }
  })
  const guide = controls.touch ? 'Swipe to slide both bots'
    : (controls.gamepad ? 'Left stick' : 'WASD / Arrows') + '   ·   Slide both bots'
  let advice = hint
  if (nudge) {
    const [way, keys] = cues[nudge]
    const act = controls.touch ? 'swipe ' + way : controls.gamepad ? 'push the left stick ' + way : 'press ' + keys
    advice = warmup ? act[0].toUpperCase() + act.slice(1) : 'Stuck? Next, ' + act
  }
  const done = warmup ? 'Both seated. Now for the actual meeting.' : 'Meeting in progress'
  text(solved ? done : advice || guide, boardX + boardWidth / 2, 606, 24, advice || warmup ? gold : muted, 'center')

  const rx = stacked ? 24 : 722, ry = stacked ? 638 : 96, rw = w - rx - 24
  const profit = seated * 30 - 40
  box(rx, ry, rw, stacked ? 148 : 300, light, 13)
  if (warmup) {
    text('PRACTICE', rx + 20, ry + 36, 27, ink, 'left', mono)
    const lessons = ['Both bots slide together.', 'A wall stops a bot.', 'So park one at a wall.']
    lessons.forEach((lesson, i) => text(lesson, rx + 20, ry + (stacked ? 68 + i * 28 : 101 + i * 69), stacked ? 22 : 26, ink))
  } else {
    text('INVOICE', rx + 20, ry + 36, 27, ink, 'left', mono)
    text(seated + ' / 2 seats', rx + rw - 20, ry + 36, 26, ink, 'right')
    const rows = [['Revenue', '$' + seated * 30], ['Cost', '$40'], [profit > 0 ? 'Profit' : 'Loss',
      (profit > 0 ? '+' : '−') + '$' + Math.abs(profit)]]
    rows.forEach(([label, value], i) => {
      const col = rx + 20 + (stacked ? i * 216 : 0), row = ry + (stacked ? 82 : 101 + i * 69)
      const color = i !== 2 ? ink : profit > 0 ? '#086147' : '#b7392e'
      text(label, col, row, stacked ? 22 : 26, color)
      text(value, stacked ? col : rx + rw - 20, stacked ? row + 38 : row, 39, color, stacked ? 'left' : 'right', title)
    })
    if (!stacked) for (let i = 0; i < 3; i++) box(rx + 20, ry + 65 + i * 69, rw - 40, 2, '#d1d6d3')
  }
  const clock = !warmup && !game.moves && 'Clock starts when you move.'
  const tip = warmup ? 'This part isn’t scored.' : stacked && clock || (seated ? 'Keep one bot parked.' : 'Walls & bots stop slides.')
  const buttonY = h - 96
  if (!solved) {
    text(tip, rx + rw / 2, stacked ? 816 : 452, 26, mint, 'center')
    if (!stacked) text(warmup ? 'Take your time.' : clock || 'Both seats must be full.', rx + rw / 2, 492, 24, light, 'center')
    const canUndo = game.canUndo && game.seated < 2
    box(rx, buttonY, rw, 74, canUndo ? gold : '#2d435a', 12)
    text(controls.touch ? 'Undo' : controls.actionLabel + '   Undo', rx + rw / 2, buttonY + 37, 26,
      canUndo ? navy : muted, 'center')
    controls.dragArea = { x: left + boardX * zoom, y: top + boardY * zoom, width: boardWidth * zoom, height: cell * 5 * zoom }
  } else if (line && 24 * zoom >= 10) {
    const y = ry + (stacked ? 170 : 336)
    text(line.speaker.toUpperCase(), rx, y, 22, mint, 'left', mono)
    c.font = '700 24px Inter, sans-serif'
    wrap(line.text, rw, value => c.measureText(value).width)
      .forEach((value, i) => text(value, rx, y + 37 + i * 33, 24))
    captioned = true
  } else if (!stacked && !warmup) {
    text('0 humans invited', rx + rw / 2, 459, 27, mint, 'center', mono)
  }
  controls.panel = {
    x: left + rx * zoom, y: top + buttonY * zoom, width: rw * zoom,
    step: 74 * zoom, count: 0, embeddedActions: true,
  }
  c.restore()
  return captioned
}
