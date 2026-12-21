import type { Controls } from './controls.ts'

// A frame is one simulation step. There is deliberately no duration, position,
// job ID, phase, result, or score on the wire.
export const tick = 1 / 60
export const batchSize = 180
const keys = ['KeyE', 'Enter', 'Space', 'KeyF', 'KeyC', 'KeyW', 'KeyS', 'KeyA', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyZ']
const holds = ['KeyE', 'Enter', 'Space', 'AltLeft', 'KeyX']

export function capture(c: Controls, cue: number, funding: boolean) {
  const pressed = keys.reduce((mask, key, i) => c.pressed(key) ? mask | (1 << i) : mask, 0)
  const held = holds.reduce((mask, key, i) => c.down(key) ? mask | (1 << i) : mask, 0)
  const frame = [c.forward, c.side, c.turn, c.lookX, c.lookY, pressed, held, c.choice ?? -1,
    Number(c.sprint), cue, Number(funding)]
  const s = c.swipe
  if (s && c.dragArea) frame.push(s.startX, s.startY, s.x, s.y, Number(!!s.ended), c.dragArea.width, c.dragArea.height)
  return frame
}

const integer = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max
export function validFrame(value: unknown): value is number[] {
  if (!Array.isArray(value) || (value.length !== 11 && value.length !== 18) || !value.every(Number.isFinite)) return false
  const [forward, side, turn, x, y, pressed, held, choice, sprint, cue, funding, sx, sy, dx, dy, end, width, height] = value
  return Math.abs(forward) <= 1 && Math.abs(side) <= 1 && integer(turn + 1, 2) &&
    Math.abs(x) <= 16 && Math.abs(y) <= 16 && integer(pressed, (1 << keys.length) - 1) &&
    integer(held, (1 << holds.length) - 1) && integer(choice + 1, 16) &&
    integer(sprint, 1) && integer(cue, 3) && integer(funding, 1) &&
    (value.length === 11 || (Math.abs(sx) <= 64 && sy >= 0 && sy <= 1 &&
      Math.abs(dx) <= 64 && Math.abs(dy) <= 64 && integer(end, 1) && width > 0 && width < 32768 && height > 0 && height < 32768))
}

function matches(codes: string[], names: string[], mask: number) {
  return codes.some(code => {
    const index = names.indexOf(code)
    return index >= 0 && !!(mask & (1 << index))
  })
}

export class Playback {
  forward = 0
  side = 0
  turn = 0
  lookX = 0
  lookY = 0
  zoom = 0
  sprint = false
  choice?: number
  swipe?: Controls['swipe']
  dragArea?: Controls['dragArea']
  private presses = 0
  private held = 0
  get steering() { return this.side }
  pressed(...codes: string[]) { return matches(codes, keys, this.presses) }
  down(...codes: string[]) { return matches(codes, holds, this.held) }

  read(frame: number[]) {
    const [forward, side, turn, lookX, lookY, presses, held, choice, sprint, cue, funding, startX, startY, x, y, ended, width, height] = frame
    Object.assign(this, { forward, side, turn, lookX, lookY, presses, held, choice: choice < 0 ? undefined : choice, sprint: !!sprint })
    if (width) {
      this.dragArea = { x: 0, y: 0, width, height }
      if (this.swipe?.ended || this.swipe?.startX !== startX || this.swipe.startY !== startY) {
        this.swipe = { id: 0, startX, startY, x, y }
      }
      Object.assign(this.swipe, { x, y, ended: !!ended })
    } else this.swipe = this.dragArea = undefined
    return { cue, funding }
  }
}
