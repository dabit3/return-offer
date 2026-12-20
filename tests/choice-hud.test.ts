import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'

afterEach(() => vi.unstubAllGlobals())

it.each([
  [1280, 720, 'keyboard'],
  [960, 540, 'gamepad'],
  [768, 432, 'gamepad'],
  [960, 540, 'touch'],
  [768, 432, 'touch'],
  [560, 380, 'keyboard'],
  [560, 380, 'touch'],
  [390, 844, 'touch'],
] as const)('wraps full choices without shifting the row at %i×%i (%s)', (width, height, device) => {
  const touch = device === 'touch'
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch, choosing: true, gamepad: device === 'gamepad' })
  const box = vi.fn<Hud['box']>()
  const fillText = vi.fn<CanvasRenderingContext2D['fillText']>()
  const measureText = (text: string) => ({ width: text.length * 10 })
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box, c: { setTransform: vi.fn(), measureText, fillText },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  hud['resize']()
  const items = ['Full-time with “flexibility”', 'Trial week, unpaid', 'Four days, paid']
  const bottom = hud['height'] - (touch && width <= 550 ? 136 / hud['scale'] : 94)
  const draw = (selected: number) => {
    box.mockClear()
    fillText.mockClear()
    hud['challenge']({ title: '', goal: '', choices: { items, selected } }, bottom)
    const [panel, highlight] = box.mock.calls
    const [hint, ...labels] = fillText.mock.calls
    return { panel, highlight, hint, labels }
  }

  const { panel, highlight: [left, top, cell, h], hint: [hintText, hintX, hintY], labels } = draw(0)
  expect(hintText).toBe(({ keyboard: 'A / D', gamepad: 'X', touch: 'NEXT' })[device] + '    Switch choice')
  const halfHint = measureText(hintText).width / 2
  expect(hintX - halfHint).toBeGreaterThan(panel[0])
  expect(hintX + halfHint).toBeLessThan(panel[0] + panel[2])
  expect(hintY).toBeLessThan(top)
  expect(labels.length).toBeGreaterThan(items.length)
  for (const [i, item] of items.entries()) {
    const lines = labels.filter(([, x]) => Math.abs(x - (left + (i + 0.5) * cell)) < 0.01)
    expect(lines.map(([line]) => line).join(' ')).toBe(item)
  }
  for (const [line, , y, max] of labels) {
    expect(measureText(line).width).toBeLessThanOrEqual(Math.min(cell - 16, max ?? Infinity))
    expect(y).toBeGreaterThan(top + 9)
    expect(y).toBeLessThan(top + h - 9)
  }
  const switched = draw(2)
  expect(switched.labels).toEqual(labels)
  expect(switched.panel).toEqual(panel)
  expect(switched.highlight.slice(0, 4)).toEqual([left + 2 * cell, top, cell, h])
  if (!touch) expect(panel[0]).toBeGreaterThan(220)
  if (touch && width > 550) {
    const next = controls.touchLayout().get('Space')!
    expect((panel[0] + panel[2]) * hud['scale']).toBeLessThan(next.x - next.radius)
  }
})
