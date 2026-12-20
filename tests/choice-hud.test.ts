import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'

afterEach(() => vi.unstubAllGlobals())

function layout(width: number, height: number, touch: boolean) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch })
  const box = vi.fn<Hud['box']>()
  const fillText = vi.fn<CanvasRenderingContext2D['fillText']>()
  const measureText = (text: string) => ({ width: text.length * 10 })
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, box, c: { setTransform: vi.fn(), measureText, fillText },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  hud['resize']()
  return { hud, controls, box, fillText, measureText }
}

it.each([
  [240, 135], [320, 180], [320, 350], [384, 216], [480, 176], [480, 288], [667, 300],
])('keeps the live cue and meter clear of the tape instructions at %i×%i', (width, height) => {
  const { hud, controls, box, fillText } = layout(width, height, true)
  controls.actionOnly = true
  controls.secondary = 'TAPE'
  const scale = hud['scale']
  hud['challenge']({
    title: 'The Keynote', goal: 'Switch to cellular.', detail: 'TAPE · Erase miss & skip', monitor: true,
    feedback: 'Stutter · 2 misses left', cue: { text: 'HOLD STREAM' }, prompt: 'Tap in green',
    timing: { cursor: 0, center: 0.36, tolerance: 0.125, secondary: 'TAPE' },
  }, (height - (width <= 550 ? 136 : 106)) / scale)
  const tape = controls.touchLayout().get('Space')!
  const act = controls.touchLayout().get('KeyE')!
  const [badge, meter] = box.mock.calls
  const panelBottom = 189 * Math.min(scale, height / 320)
  expect(tape.y - tape.radius).toBeGreaterThan(panelBottom)
  expect(fillText.mock.calls[0][3]! * scale).toBeGreaterThan(50)
  expect(badge[1] + badge[3]).toBeLessThan(meter[1])
  for (const [x, y, w, h] of [badge, meter]) {
    expect(y * scale).toBeGreaterThan(panelBottom)
    expect((y + h) * scale).toBeLessThan(height)
    if (tape.x < width / 2) expect(x * scale).toBeGreaterThan(tape.x + tape.radius)
    else expect((x + w) * scale).toBeLessThan(tape.x - tape.radius)
    expect((x + w) * scale).toBeLessThan(act.x - act.radius)
  }
})

it.each([
  [1280, 720, false],
  [560, 380, false],
  [560, 380, true],
  [390, 844, true],
] as const)('wraps full choices without shifting the row at %i×%i (touch: %s)', (width, height, touch) => {
  const { hud, controls, box, fillText, measureText } = layout(width, height, touch)
  controls.choosing = true
  const items = ['Full-time with “flexibility”', 'Trial week, unpaid', 'Four days, paid']
  const bottom = hud['height'] - (touch && width <= 550 ? 136 / hud['scale'] : 94)
  const draw = (selected: number) => {
    box.mockClear()
    fillText.mockClear()
    hud['challenge']({ title: '', goal: '', choices: { items, selected } }, bottom)
    const [panel, highlight] = box.mock.calls
    return { panel, highlight, labels: fillText.mock.calls.slice(1) }
  }

  const { panel, highlight: [left, top, cell, h], labels } = draw(0)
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
