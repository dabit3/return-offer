import { smoothstep } from './math'

const ink = '#101828'
const white = '#fffdf4'
const mint = '#79f7c4'
const gold = '#ffca54'

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color = white) {
  ctx.fillStyle = color
  ctx.font = 'bold ' + size + 'px monospace'
  ctx.fillText(text, x, y)
}

function broadcast(ctx: CanvasRenderingContext2D) {
  rect(ctx, ink, 0, 0, 768, 384)
  rect(ctx, '#ec394b', 30, 25, 116, 50)
  label(ctx, 'LIVE', 47, 61, 34)
  label(ctx, '40K WATCHING', 166, 60, 29)
}

export function liveCue(ctx: CanvasRenderingContext2D, cue: string, title: string, misses: number, tape: boolean) {
  broadcast(ctx)
  label(ctx, cue, 539, 60, 31, mint)
  rect(ctx, '#1c3044', 0, 100, 768, 176)
  label(ctx, title, 108, 222, 96, title === 'BUFFERING' ? gold : white)
  label(ctx, tape ? 'TAPE 1/1' : 'TAPE 0/1', 186, 346, 40, tape ? gold : '#94a6b5')
  label(ctx, 'SIGNAL', 407, 344, 34)
  for (let i = 0; i < 3; i++) rect(ctx, i < 3 - misses ? mint : '#435162', 560 + i * 62, 317, 52, 28)
}

export function tapedDemo(ctx: CanvasRenderingContext2D, date: string, progress: number) {
  broadcast(ctx)
  label(ctx, 'AUTO DISPATCH', 482, 60, 31, mint)
  rect(ctx, '#8dd8ec', 0, 100, 768, 179)
  const skyline = [61, 89, 52, 111, 69, 42, 80, 124, 54, 65, 99, 46, 75, 90, 47, 111]
  for (const [i, h] of skyline.entries()) {
    rect(ctx, '#4f92b0', i * 48, 269 - h, 44, h)
    rect(ctx, '#386881', i * 48 + 29, 269 - h, 15, h)
  }
  rect(ctx, '#465363', 0, 270, 768, 34)
  for (let x = 0; x < 768; x += 85) rect(ctx, white, x, 285, 43, 4)

  // The demo claims a single dispatch, but both couriers have the same order.
  for (const delay of [0, 0.33]) {
    const t = progress - delay
    if (t < 0) continue
    const x = Math.round(-155 + 900 * smoothstep(0, 0.83, t))
    rect(ctx, gold, x + 27, 158, 95, 48)
    rect(ctx, '#ba7327', x + 65, 158, 18, 21)
    rect(ctx, white, x, 206, 157, 60)
    label(ctx, 'H-204', x + 9, 245, 28, ink)
    rect(ctx, ink, x + 102, 213, 55, 38)
    for (const dx of [114, 139]) rect(ctx, mint, x + dx, 223, 8, 16)
    for (const dx of [17, 109]) rect(ctx, ink, x + dx, 258, 31, 22)
  }

  label(ctx, date, 108, 358, 41, gold)
  label(ctx, '09:41:0' + (3 + Math.floor(progress * 3)), 536, 356, 39)
  rect(ctx, gold, 0, 376, 768 * progress, 8)
}
