import { smoothstep } from './math'

const routeWidth = 768
const robotHalf = 44

const ink = '#101828'
const white = '#fffdf4'
const mint = '#79f7c4'
const gold = '#ffca54'
const sky = '#94b5d1'

type Screen = CanvasRenderingContext2D

function rect(ctx: Screen, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

function label(ctx: Screen, text: string, x: number, y: number, size: number, color = white) {
  ctx.fillStyle = color
  ctx.font = 'bold ' + size + 'px monospace'
  ctx.fillText(text, x, y)
}


function street(ctx: Screen) {
  rect(ctx, '#9de3f7', 0, 0, routeWidth, 104)
  rect(ctx, '#ffe0a8', 0, 41, routeWidth, 35)
  for (const [x, y] of [[62, 17], [295, 27], [474, 12], [661, 18]]) {
    rect(ctx, white, x, y, 52, 4)
    rect(ctx, white, x + 8, y - 4, 29, 4)
  }
  const skyline = [27, 41, 55, 36, 24, 16, 19, 12, 13, 21, 18, 28, 39, 32, 48, 41]
  for (const [i, h] of skyline.entries()) {
    rect(ctx, '#5796b2', i * 48, 75 - h, 45, h)
    rect(ctx, '#427492', i * 48 + 31, 75 - h, 14, h)
    for (let dy = 6; dy < h; dy += 9) rect(ctx, '#9fd6de', i * 48 + 5, 75 - h + dy, 18, 3)
  }
  for (const x of [240, 528]) {
    for (const dx of [-12, 6]) rect(ctx, '#c34a38', x + dx, 6, 6, 69)
    for (const y of [12, 27, 42]) rect(ctx, '#c34a38', x - 12, y, 24, 4)
    for (let dx = -144; dx < 144; dx += 8) {
      const y = 51 - 42 * (1 - Math.abs(dx) / 144) ** 2
      rect(ctx, '#c34a38', x + dx, y, 8, 3)
      if (dx % 24 === 0) rect(ctx, '#c34a38', x + dx, y, 2, 55 - y)
    }
  }
  rect(ctx, '#9d4238', 96, 54, 576, 5)
  rect(ctx, '#316a81', 0, 70, routeWidth, 6)
  rect(ctx, '#445364', 0, 76, routeWidth, 28)
  for (let x = 0; x < routeWidth; x += 62) rect(ctx, white, x, 96, 31, 3)
}

function courier(ctx: Screen, center: number, time: number) {
  const x = center - robotHalf
  const lift = Math.round(Math.sin(time * 12))
  rect(ctx, ink, x + 18, 18 + lift, 52, 32)
  rect(ctx, gold, x + 21, 21 + lift, 46, 27)
  rect(ctx, '#bd7025', x + 39, 21 + lift, 10, 13)
  rect(ctx, white, x + 25, 36 + lift, 10, 7)
  rect(ctx, ink, x, 46, robotHalf * 2, 34)
  rect(ctx, white, x + 2, 49, robotHalf * 2 - 4, 27)
  label(ctx, 'H-204', x + 4, 68, 16, ink)
  rect(ctx, ink, x + 54, 52, 29, 21)
  for (const dx of [60, 72]) rect(ctx, mint, x + dx, 58, 5, time % 2 > 1.87 ? 2 : 10)
  for (const dx of [9, 62]) {
    rect(ctx, ink, x + dx, 78, 17, 12)
    rect(ctx, sky, x + dx + 4, 81, 9, 5)
  }
}

export function tapedDemo(ctx: Screen, date: string, progress: number) {
  rect(ctx, ink, 0, 0, routeWidth, 384)
  rect(ctx, '#e32c46', 0, 0, 106, 42)
  label(ctx, 'LIVE', 20, 31, 27)
  label(ctx, '40K WATCHING', 124, 30, 24)
  label(ctx, 'ONE ORDER. ONE ROBOT.', 359, 31, 30, white)
  ctx.save()
  ctx.translate(0, 44)
  ctx.scale(2.6, 2.6)
  const center = routeWidth / 5.2
  ctx.translate(center - routeWidth / 2, 0)
  street(ctx)
  const gap = 98 - 47 * smoothstep(0, .65, progress)
  for (const side of [-1, 1]) courier(ctx, routeWidth / 2 + side * gap, progress * 3)
  ctx.restore()
  label(ctx, 'YESTERDAY · ' + date, 16, 359, 33, gold)
  label(ctx, '09:41:0' + (3 + Math.floor(progress * 3)), 564, 359, 34)
  rect(ctx, gold, 0, 376, routeWidth * progress, 8)
}
