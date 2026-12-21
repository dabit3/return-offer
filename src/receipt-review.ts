import type { Controls } from './controls'
import { approach, clamp } from './math'

export const fields = [
  { label: 'NAME', value: 'June Park', private: true },
  { label: 'PHONE', value: '555-0148', private: true },
  { label: 'SIGNED', value: '09:41', private: false },
  { label: 'STREET', value: '8 Bay St', private: true },
  { label: 'ROLE', value: 'Shift lead', private: false },
  { label: 'OPENED', value: '09:42', private: false },
  { label: 'UNIT', value: 'Apt 5B', private: true },
  { label: 'EXPIRES', value: 'Day 30', private: false },
  { label: 'NOTE', value: 'Gate 651', private: true },
]

export const deadline = 30
export const backup = { name: '“Temp” backup', start: 18, expires: Infinity }
export const copies = [
  { name: 'Original', start: 0, expires: deadline },
  { name: 'Search index', start: 6, expires: 21 },
  backup,
]

function mask(x: number, y: number, w: number, h: number) {
  return { x, y, w, h, left: x, top: y }
}

export class ReceiptReview {
  readonly masks = [mask(0, 2, 2, 1), mask(2, 1, 1, 2), mask(2, 0, 1, 1)]
  selected = 0
  stage: 'mask' | 'trace' | 'rewind' | 'verify' = 'mask'
  private cursor = 0
  private repeat = 0
  get repeating() { return this.repeat > 0 }
  private grab?: { swipe: NonNullable<Controls['swipe']>, x: number, y: number }

  private maskAt(x: number, y: number) {
    return this.masks.findIndex(m => x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h)
  }

  get exposed() {
    return fields.filter((field, i) => field.private && this.maskAt(i % 3, Math.floor(i / 3)) < 0)
  }

  get hiddenProof() {
    return fields.filter((field, i) => !field.private && this.maskAt(i % 3, Math.floor(i / 3)) >= 0)
  }

  private move(dx: number, dy: number) {
    const m = this.masks[this.selected]
    const x = m.x + dx, y = m.y + dy
    if (x < 0 || x + m.w > 3 || y < 0 || y + m.h > 3) return 'Edge of receipt'
    const blocked = this.masks.findIndex(b => b !== m && x < b.x + b.w && x + m.w > b.x && y < b.y + b.h && y + m.h > b.y)
    if (blocked >= 0) return 'Blocked by mask 0' + (blocked + 1)
    m.x = x
    m.y = y
    return ''
  }

  private drag(swipe: NonNullable<Controls['swipe']>) {
    const previous = this.selected
    if (this.grab?.swipe !== swipe) {
      const index = this.maskAt(swipe.startX * 3, swipe.startY * 3)
      if (index < 0) return 'Drag a black mask'
      this.selected = index
      const { x, y } = this.masks[index]
      this.grab = { swipe, x, y }
    }
    const m = this.masks[this.selected]
    const x = clamp(this.grab.x + Math.round((swipe.x - swipe.startX) * 3), 0, 3 - m.w)
    const y = clamp(this.grab.y + Math.round((swipe.y - swipe.startY) * 3), 0, 3 - m.h)
    if (x === m.x && y === m.y && previous === this.selected) return
    // A quick swipe can cross several squares between frames. Test each intervening edge.
    while (x !== m.x || y !== m.y) {
      const horizontal = Math.abs(x - m.x) > Math.abs(y - m.y)
      const blocked = this.move(horizontal ? Math.sign(x - m.x) : 0, horizontal ? 0 : Math.sign(y - m.y))
      if (blocked) return blocked
    }
    return ''
  }

  slide(dt: number, controls: Controls) {
    for (const m of this.masks) {
      m.left = approach(m.left, m.x, dt * 8)
      m.top = approach(m.top, m.y, dt * 8)
    }
    if (controls.swipe) return this.drag(controls.swipe)
    if (controls.pressed('Space')) {
      this.selected = (this.selected + 1) % this.masks.length
      return ''
    }
    const dx = this.horizontal(controls)
    const dy = -controls.forward || Number(controls.pressed('KeyS', 'ArrowDown')) - Number(controls.pressed('KeyW', 'ArrowUp'))
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.5) {
      this.repeat = 0
      return
    }
    this.repeat -= dt
    if (this.repeat > 0 && !controls.pressed('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight')) return
    this.repeat = 0.28
    return Math.abs(dx) > Math.abs(dy) ? this.move(Math.sign(dx), 0) : this.move(0, Math.sign(dy))
  }

  private horizontal(controls: Controls) {
    return controls.steering || Number(controls.pressed('KeyD', 'ArrowRight')) - Number(controls.pressed('KeyA', 'ArrowLeft'))
  }

  get day() {
    if (this.stage === 'rewind' && Math.abs(this.cursor - backup.start) <= 1.5) return backup.start
    return this.cursor
  }

  expiry(copy: typeof backup) {
    return copy === backup && this.stage === 'verify' ? deadline : copy.expires
  }

  scrub(dt: number, controls: Controls) {
    const delta = controls.steering ? controls.steering * dt * 14 : this.horizontal(controls)
    const next = controls.swipe ? Math.round(controls.swipe.x * deadline) : this.cursor + delta
    this.cursor = clamp(next, 0, deadline)
    if (this.cursor === deadline) this.stage = 'rewind'
  }

  verify(time: number) {
    this.stage = 'verify'
    this.cursor = Math.min(deadline, backup.start + time * 10)
  }
}
