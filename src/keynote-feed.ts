import type { Objective } from './assignment'
import {
  airTarget, cropHalf, previewHeight, robotHalf, routeWidth, shotLimit, shots, type KeynoteShot, type keynoteStrip,
} from './keynote-shot'
import { smoothstep } from './math'

const ink = '#101828'
const white = '#fffdf4'
const mint = '#79f7c4'
const gold = '#ffca54'
const lavender = '#c8b5ff'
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
  rect(ctx, assigned ? gold : lavender, x + 21, 21 + lift, 46, 27)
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

function scene(ctx: Screen, shot: KeynoteShot) {
  street(ctx)
  courier(ctx, shot.gold, true, shot.seconds)
  courier(ctx, shot.copy, false, shot.seconds)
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
  scene(ctx, shot)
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

export function compactFeed(ctx: Screen, scale: number, strip: ReturnType<typeof keynoteStrip>,
  { shot, misses, retry }: NonNullable<Objective['keynote']>) {
  const { x, y, width: w, height: h, top } = strip
  if (top === undefined) return
  const unit = w / routeWidth
  const left = (shot.pan - cropHalf) * unit
  const width = 2 * cropHalf * unit
  const color = !shot.live ? white : shot.issue ? coral : mint
  const head = y - top
  const zoom = Math.max(0, Math.min((head - 6) / previewHeight, w * .42 / (2 * cropHalf)))
  const text = (value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') => {
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.font = '700 ' + size + 'px "Barlow Condensed", sans-serif'
    ctx.fillText(value, x, y)
  }
  ctx.save()
  ctx.scale(1 / scale, 1 / scale)
  ctx.translate(x, y)
  rect(ctx, ink, -3, -head - 1, w + 6, head + h + 4)

  // The clean feed uses the scored crop, never the operator's tags or grips.
  ctx.save()
  ctx.translate(2, -(head + previewHeight * zoom) / 2)
  ctx.scale(zoom, zoom)
  ctx.beginPath()
  ctx.rect(0, 0, 2 * cropHalf, previewHeight)
  ctx.clip()
  ctx.translate(cropHalf - shot.pan, 0)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  scene(ctx, shot)
  ctx.restore()

  const start = Math.round(2 * cropHalf * zoom) + 8
  const size = Math.min(18, Math.max(11, Math.floor((w - start) / 12)))
  const status = shot.live ? 'LIVE  ' + shot.air.toFixed(1) + ' / ' + airTarget + 's' : retry ? 'TO RETRY' : 'TO START'
  const time = shot.live ? (shotLimit - shot.seconds).toFixed(1) + 's LEFT' : airTarget + 's CLEAN'
  text(status, start, -head + size * .65, size, color, 'left')
  text(time, w - 4, -head + size * .65, size, white, 'right')
  if (head >= 3 * size) {
    const bar = w - start - 5 * size
    rect(ctx, '#465573', start, -head / 2 - 2, bar, 4)
    rect(ctx, mint, start, -head / 2 - 2, bar * shot.air / airTarget, 4)
    text(misses + '/3 MISSES', w - 4, -head / 2, size - 1, misses ? coral : sky, 'right')
  }
  if (head >= size * 2) {
    text('WIDE ↓', start, -size * .7, size, white, 'left')
    const travel = shot.live && shot.travel
    text(travel ? travel < 0 ? '← GOLD' : 'GOLD →' : 'GOLD IN', start + (w - start) * .45, -size * .7, size, gold)
    text('COPY OUT', w - 4, -size * .7, size, lavender, 'right')
  }

  ctx.save()
  ctx.scale(unit, h / previewHeight)
  street(ctx)
  ctx.restore()
  rect(ctx, '#081830a8', 0, 0, w, h)
  rect(ctx, '#c8edff44', left, 0, width, h)
  for (const [thickness, tint] of [[5, ink], [3, color]] as const) {
    ctx.lineWidth = thickness
    ctx.strokeStyle = tint
    ctx.strokeRect(left, 1, width, h - 2)
  }
  for (const edge of [left, left + width]) {
    rect(ctx, ink, edge - 4, h / 2 - 10, 8, 20)
    rect(ctx, color, edge - 3, h / 2 - 9, 6, 18)
    rect(ctx, ink, edge - 1, h / 2 - 5, 2, 10)
  }
  if (!shot.live) {
    rect(ctx, ink, left + 6, h / 2 - 10, width - 12, 20)
    text(shot.direction === 'LEFT' ? '← DRAG' : 'DRAG →', shot.pan * unit, h / 2, size, gold)
  }

  // Keep the same footprint as the scored robot. The copy starts offscreen.
  const half = robotHalf * unit
  const tag = Math.min(18, Math.floor((h - 12) / 2), Math.round(half * .86))
  for (const [center, name, tint] of [[shot.gold, 'GOLD', gold], [shot.copy, 'COPY', lavender]] as const) {
    const cx = center * unit
    if (cx < half || cx > w - half) {
      const side = cx < half ? 0 : w - 3 * size
      rect(ctx, lavender, side, (h - size) / 2 - 2, 3 * size, size + 4)
      text(cx < half ? '← COPY' : 'COPY →', side + 1.5 * size, h / 2, size, ink)
      continue
    }
    const cy = Math.round(h * .52)
    rect(ctx, ink, cx - half, cy - tag - 5, half * 2, tag * 2 + 5)
    rect(ctx, tint, cx - half + 1, cy - tag - 4, half * 2 - 2, tag + 3)
    text(name, cx, cy - tag / 2 - 2, tag, ink)
    rect(ctx, white, cx - half + 1, cy, half * 2 - 2, tag - 1)
    text('H-204', cx, cy + tag / 2, tag - 2, ink)
    for (const dx of [-.6, .6]) rect(ctx, ink, cx + dx * half - 3, cy + tag, 6, 4)
  }
  ctx.restore()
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
