import { wrap } from './hud-layout'
import { unsavedFinish } from './update-notice'

export const reconnectMessage = 'Reconnecting to the score server. Your progress is saved here.'

interface Rect { x: number, y: number, w: number, h: number }

const gap = 6
const roomy = { size: 13, row: 17, edge: 8, padX: 11, padY: 7, widths: [440, 250, 170] }
// On short keyboard screens the meeting board leaves only a thin strip above it, and the receipt a narrow one beside it.
const tight = { size: 12, row: 15, edge: 4, padX: 10, padY: 5, widths: [440, 250, 170, 126] }
const controls = 'main > button, .mission-actions > button, #tech-radio > *'

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

/** The highest spot, nearest the center, that clears everything else on the HUD. */
function freeSpot(width: number, height: number, taken: Rect[], sizes: { w: number, h: number }[], edge: number) {
  for (let y = edge; y < height - edge; y += 4) {
    for (const [size, { w, h }] of sizes.entries()) {
      if (y + h > height - edge || w > width - 2 * edge) continue
      const middle = (width - w) / 2
      const starts = [middle, edge, width - edge - w, ...taken.flatMap(r => [r.x + r.w + gap, r.x - gap - w])]
        .filter(x => x >= edge && x + w <= width - edge)
        .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
      for (const x of starts) if (!taken.some(r => overlaps({ x, y, w, h }, r))) return { x, y, w, h, size }
    }
  }
}

const styles = (copy: string, brief: string) => [
  { copy, ...roomy }, { copy, ...tight }, { copy: brief, ...tight },
]
const reconnect = styles(reconnectMessage, 'Reconnecting…')
const unsaved = styles(unsavedFinish, 'Keep this tab open.')

/** Shows score and save warnings on layouts too small for the usual tips. */
export class ReconnectNotice {
  private taken: Rect[] = []
  private last?: Rect & { style: object, size: number }

  /** Record what the HUD draws this frame, in CSS pixels. */
  watch(c: CanvasRenderingContext2D, dpi: number) {
    this.taken = []
    const { roundRect, arc, fillText } = CanvasRenderingContext2D.prototype
    const add = (x: number, y: number, w: number, h: number) => {
      const m = c.getTransform()
      const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]
      const xs = corners.map(([x, y]) => (m.a * x + m.c * y + m.e) / dpi)
      const ys = corners.map(([x, y]) => (m.b * x + m.d * y + m.f) / dpi)
      const left = Math.min(...xs), top = Math.min(...ys)
      const rect = { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top }
      // A dimmed backdrop isn't an obstacle.
      if (rect.w * rect.h < .8 * innerWidth * innerHeight) this.taken.push(rect)
    }
    c.roundRect = (x: number, y: number, w: number, h: number, r?: number | DOMPointInit | (number | DOMPointInit)[]) => {
      add(x, y, w, h)
      roundRect.call(c, x, y, w, h, r)
    }
    c.arc = (x, y, r, from, to, back) => {
      add(x - r, y - r, 2 * r, 2 * r)
      arc.call(c, x, y, r, from, to, back)
    }
    c.fillText = (text, x, y, max) => {
      const w = c.measureText(text).width, h = parseFloat(c.font.match(/([\d.]+)px/)?.[1] ?? '16')
      add(x - (c.textAlign === 'center' ? w / 2 : c.textAlign === 'right' ? w : 0), y - h / 2, w, h)
      if (max === undefined) fillText.call(c, text, x, y)
      else fillText.call(c, text, x, y, max)
    }
  }

  stop(c: CanvasRenderingContext2D) {
    for (const name of ['roundRect', 'arc', 'fillText'] as const) Reflect.deleteProperty(c, name)
  }

  /** Keep clear of something `watch` can't see, such as a shape drawn from lines. */
  avoid(rect: Rect) { this.taken.push(rect) }

  clears(rect: Rect) {
    this.addControls()
    return !this.taken.some(other => overlaps(rect, other))
  }

  private addControls() {
    for (const control of document.querySelectorAll(controls)) {
      const { x, y, width: w, height: h } = control.getBoundingClientRect()
      if (w && h) this.taken.push({ x, y, w, h })
    }
  }

  draw(c: CanvasRenderingContext2D, scale: number, message = reconnectMessage) {
    this.addControls()
    c.save()
    c.scale(1 / scale, 1 / scale)
    const measure = (line: string) => c.measureText(line).width
    for (const style of message === unsavedFinish ? unsaved : reconnect) {
      const { copy, row, edge, padX, padY, widths } = style
      c.font = '600 ' + style.size + 'px Inter, sans-serif'
      const layouts = widths.map(width => wrap(copy, width, measure))
      const sizes = layouts.map(lines => ({
        w: Math.ceil(Math.max(...lines.map(measure))) + 2 * padX, h: lines.length * row + 2 * padY,
      }))
      // Stay put while the last spot is clear, so a passing marker can't make it jump about.
      const { last } = this
      const clear = last?.style === style && last.w === sizes[last.size].w && last.x + last.w <= innerWidth - edge &&
        last.y + last.h <= innerHeight - edge && !this.taken.some(rect => overlaps(last, rect))
      const spot = clear ? last : freeSpot(innerWidth, innerHeight, this.taken, sizes, edge)
      if (!spot) continue
      this.last = { ...spot, style }
      c.fillStyle = 'rgba(10,21,29,0.92)'
      c.beginPath()
      c.roundRect(spot.x, spot.y, spot.w, spot.h, 6)
      c.fill()
      c.fillStyle = '#fffdf3'
      c.textAlign = 'center'
      for (const [i, line] of layouts[spot.size].entries()) {
        c.fillText(line, spot.x + spot.w / 2, spot.y + padY + row * (i + .5))
      }
      break
    }
    c.restore()
  }
}
