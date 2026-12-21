import { airTarget, cropHalf, previewHeight, robotHalf, routeWidth, shotLimit, shots, type KeynoteShot } from './keynote-shot'
import { smoothstep } from './math'

const ink = '#101828'
const white = '#fffdf4'
const mint = '#79f7c4'
const gold = '#ffca54'
const coral = '#ff7559'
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

function broadcast(ctx: Screen, live: boolean) {
  rect(ctx, ink, 0, 0, routeWidth, 384)
  rect(ctx, live ? '#e32c46' : '#3e5062', 0, 0, 106, 42)
  label(ctx, live ? 'LIVE' : 'CUE', 20, 31, 27)
  label(ctx, '40K WATCHING', 124, 30, 24)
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

function courier(ctx: Screen, center: number, assigned: boolean, time: number) {
  const x = center - robotHalf
  const lift = Math.round(Math.sin(time * 12))
  rect(ctx, ink, x + 18, 18 + lift, 52, 32)
  rect(ctx, assigned ? gold : '#c8b5ff', x + 21, 21 + lift, 46, 27)
  rect(ctx, assigned ? '#bd7025' : '#7853ac', x + 39, 21 + lift, 10, 13)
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

export function liveFeed(ctx: Screen, shot: KeynoteShot, info: {
  misses: number, tape: boolean, retry: boolean, control: string
}) {
  const { misses, tape } = info
  broadcast(ctx, shot.live)
  const left = shot.pan - cropHalf
  const color = !shot.live ? gold : shot.issue ? coral : mint
  const previewY = 384 - previewHeight
  ctx.save()
  ctx.translate(0, previewY)
  street(ctx)
  courier(ctx, shot.gold, true, shot.seconds)
  courier(ctx, shot.copy, false, shot.seconds)
  ctx.restore()

  // Copy the clean preview before drawing the operator's matte and brackets.
  ctx.drawImage(ctx.canvas, left, previewY, cropHalf * 2, previewHeight, 0, 44, cropHalf * 4, 208)
  if (shot.live) {
    rect(ctx, '#08183085', 0, previewY, left, previewHeight)
    rect(ctx, '#08183085', left + 2 * cropHalf, previewY, routeWidth - left - 2 * cropHalf, previewHeight)
  } else {
    rect(ctx, '#081830cf', shot.pan - 40, previewY + 22, 80, 60)
    label(ctx, shot.direction === 'LEFT' ? '←' : '→', shot.pan - 21, previewY + 72, 68, gold)
  }
  for (const x of [left, left + 2 * cropHalf - 4]) rect(ctx, color, x, previewY, 4, previewHeight)
  for (const y of [previewY, 380]) rect(ctx, color, left, y, cropHalf * 2, 4)
  rect(ctx, gold, shot.gold - 11, previewY + 7, 22, 4)
  rect(ctx, gold, shot.gold - 6, previewY + 11, 12, 4)

  label(ctx, 'CAM 0' + (shot.index + 1) + '  /  ' + shots[shot.index].name, 481, 30, 22, sky)
  rect(ctx, '#1b2d41', 469, 44, 299, 208)
  if (shot.live) {
    label(ctx, shot.issue.toUpperCase() || 'CLEAN AIR', 490, 79, 26, color)
    label(ctx, shot.air.toFixed(1) + ' / ' + airTarget + 's', 487, 126, 43)
    label(ctx, 'CUT IN ' + (shotLimit - shot.seconds).toFixed(1) + 's', 490, 162, 26, sky)
  } else {
    label(ctx, info.retry ? 'TO RETRY' : 'TO START', 490, 79, 26, gold)
    label(ctx, shot.guide, 487, 126, 43)
    label(ctx, info.control.toUpperCase(), 490, 162, 24, sky)
  }
  label(ctx, 'MISSES ' + misses + '/3', 490, 209, 25, misses ? coral : white)
  label(ctx, tape ? 'TAPE 1/1' : 'TAPE 0/1', 490, 238, 23, tape ? gold : sky)
  label(ctx, shot.live ? 'WIDE  /  KEEP ONLY GOLD IN THE BOX' : 'WIDE  /  MOVE THE BOX ONTO GOLD', 12, 274, 19)
  if (!shot.live) label(ctx, 'GOLD ONLY · ' + airTarget + 's', 543, 274, 21, gold)
  else if (shot.travel) label(ctx, shot.travel < 0 ? 'GOLD MOVES LEFT' : 'GOLD MOVES RIGHT', 543, 274, 21, gold)
}

export function tapedDemo(ctx: Screen, date: string, progress: number) {
  broadcast(ctx, true)
  label(ctx, 'ONE ORDER. ONE ROBOT.', 359, 31, 30, white)
  ctx.save()
  ctx.translate(0, 44)
  ctx.scale(2.6, 2.6)
  const center = routeWidth / 5.2
  ctx.translate(center - routeWidth / 2, 0)
  street(ctx)
  const gap = 98 - 47 * smoothstep(0, .65, progress)
  for (const side of [-1, 1]) courier(ctx, routeWidth / 2 + side * gap, true, progress * 3)
  ctx.restore()
  label(ctx, 'YESTERDAY · ' + date, 16, 359, 33, gold)
  label(ctx, '09:41:0' + (3 + Math.floor(progress * 3)), 564, 359, 34)
  rect(ctx, gold, 0, 376, routeWidth * progress, 8)
}
