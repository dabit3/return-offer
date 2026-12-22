import { PerspectiveCamera, Vector3 } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { Hud, type Display } from '../src/hud'
import { MeetingDemo } from '../src/meeting-demo'
import { receiptBounds } from '../src/receipt-projection'
import { ReceiptReview } from '../src/receipt-review'
import { ReconnectNotice, reconnectMessage } from '../src/reconnect-notice'
import { unsavedFinish } from '../src/update-notice'

type Box = { x: number, y: number, w: number, h: number }

const drawn: (Box & { text?: string })[] = []

class Canvas2D {
  font = '16px Inter'
  textAlign = 'left'
  m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
  stack: [Canvas2D['m'], string, string][] = []
  getTransform() { return { ...this.m } }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { this.m = { a, b, c, d, e, f } }
  save() { this.stack.push([{ ...this.m }, this.font, this.textAlign]) }
  restore() { [this.m, this.font, this.textAlign] = this.stack.pop()! }
  scale(x: number, y: number) { this.m.a *= x; this.m.d *= y }
  translate(x: number, y: number) { this.m.e += this.m.a * x; this.m.f += this.m.d * y }
  measureText(text: string) { return { width: text.length * parseFloat(this.font.match(/([\d.]+)px/)![1]) * .49 } }
  add(x: number, y: number, w: number, h: number, text?: string) {
    drawn.push({ x: this.m.a * x + this.m.e, y: this.m.d * y + this.m.f, w: w * this.m.a, h: h * this.m.d, text })
  }
  roundRect(x: number, y: number, w: number, h: number) { this.add(x, y, w, h) }
  fillText(text: string, x: number, y: number) {
    const w = this.measureText(text).width, h = parseFloat(this.font.match(/([\d.]+)px/)![1])
    this.add(x - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0), y - h / 2, w, h, text)
  }
  arc() {}
  rotate() {}
  clearRect() {}
  fillRect() {}
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  rect() {}
  clip() {}
  fill() {}
  stroke() {}
  drawImage() {}
  setLineDash() {}
  ellipse() {}
  quadraticCurveTo() {}
  createLinearGradient() { return { addColorStop() {} } }
}

let sound: Box

beforeEach(() => {
  vi.stubGlobal('CanvasRenderingContext2D', Canvas2D)
  vi.stubGlobal('devicePixelRatio', 1)
  vi.stubGlobal('document', { querySelectorAll: () => [{
    getBoundingClientRect: () => ({ ...sound, width: sound.w, height: sound.h }),
  }] })
})
afterEach(() => vi.unstubAllGlobals())

function setup(width: number, height: number, touch: boolean) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  sound = width <= 492 && height > 320 ? { x: width - 54, y: 60, w: 44, h: 44 } : { x: width - 104, y: 10, w: 44, h: 44 }
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch, onFootMission: true })
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    c: new Canvas2D(), controls, radar: vi.fn(), marker: vi.fn(), reconnectNotice: new ReconnectNotice(),
    soundButton: {
      dataset: { state: 'on' }, offsetLeft: sound.x,
      getBoundingClientRect: () => ({ left: sound.x, bottom: sound.y + sound.h }),
    },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
  })
  hud['resize']()
  return (display: Partial<Display>) => {
    drawn.length = 0
    hud.draw({
      title: '', missionLabel: 'Act I · 1/25', sound: 'on', route: [], person: { x: 0, z: 0 }, yaw: 0, time: 0,
      camera: new PerspectiveCamera(), ...display,
    } as unknown as Display)
    return drawn.map(rect => ({ ...rect }))
  }
}

const task = { title: 'Localhost', goal: 'Catch the robotaxi.' }
const line = { speaker: 'Miles', text: 'Wait. Can we just pull it from Git? You’re chasing it. That’s in the trunk too.' }
const scorecard = { heading: '+38,412 pts', detail: '48.10s active · 0 errors', better: [] }
const scenes: Record<string, Partial<Display>> = {
  running: { objective: task },
  speech: { objective: task, line },
  prompt: { objective: { ...task, prompt: 'Flag down robotaxi' } },
  'speech and prompt': { objective: { ...task, prompt: 'Flag down robotaxi' }, line },
  result: { objective: task, completion: 'You got the job.', scorecard },
  failure: { objective: task, failure: 'The robotaxi got away.' },
}
const boom = {
  target: 'Miles', direction: -1, caption: 'Our first customer is Parallax Research.', next: 'Toni', hint: '',
  live: true, progress: .4, number: 2, total: 4,
}
const waveform = { peaks: new Float32Array(111).fill(.5), start: .3, end: .6 }
const special = {
  meeting: { objective: { title: 'The Lead Investor', goal: 'Seat both bots', seconds: 60, meeting: new MeetingDemo() } },
  'meeting speech': { objective: { title: 'The Lead Investor', goal: 'Seat both bots', meeting: new MeetingDemo() }, line },
  receipt: { objective: { ...task, prompt: 'Project proof', receipt: { review: new ReceiptReview(), lens: new Vector3() } } },
  'receipt speech': { objective: { ...task, receipt: { review: Object.assign(new ReceiptReview(), { stage: 'rewind' }), lens: new Vector3() } }, line },
  podcast: { objective: { ...task, dialogue: true, boom } },
  'podcast waveform': { objective: { ...task, dialogue: true, boom: { ...boom, waveform } }, line },
  runway: { objective: { title: 'Runway Weather', goal: 'Month 1 · 0/3 walkouts', detail: 'A burst serves every counter at once.', progress: .4,
    actionOnly: true, prompt: 'Cloud burst · 2 left', cue: { text: 'RIGHT TO REFUNDS · 4S', warning: true } } },
  'runway plan': { objective: { title: 'Runway Weather', goal: 'Pick how to cover the quarter.', prompt: 'Open the counters',
    choices: { items: ['Quarter hire', 'Flex cloud'], selected: 0 } } },
} as unknown as Record<string, Partial<Display>>
const screens: [number, number, boolean][] = [
  [390, 844, true], [390, 844, false], [320, 568, true], [640, 360, true], [667, 300, true], [844, 390, true], [530, 360, false],
]
const keyboards: [number, number, boolean][] = [[640, 360, false], [844, 390, false], [1290, 800, false]]

function check(width: number, height: number, touch: boolean, scene: Partial<Display>, tip = reconnectMessage) {
  const draw = setup(width, height, touch)
  const plain = draw(scene)
  const all = draw({ ...scene, tip, reconnecting: tip === reconnectMessage })
  // Nothing else moves, and the message is drawn last on its own panel.
  expect(all.slice(0, plain.length)).toEqual(plain)
  const [panel, ...lines] = all.slice(plain.length)
  expect(panel).toBeDefined()
  for (const { x, y, w, h } of lines) {
    expect(x).toBeGreaterThan(panel.x)
    expect(x + w).toBeLessThan(panel.x + panel.w)
    expect(y).toBeGreaterThan(panel.y)
    expect(y + h).toBeLessThan(panel.y + panel.h)
  }
  expect(Math.min(panel.x, panel.y)).toBeGreaterThanOrEqual(4)
  expect(panel.x + panel.w).toBeLessThanOrEqual(width - 4)
  expect(panel.y + panel.h).toBeLessThanOrEqual(height - 4)
  const paper = scene.objective?.receipt ? [receiptBounds(width, height, touch)] : []
  for (const rect of [...plain, ...paper, sound]) {
    if (rect.w * rect.h > .8 * width * height) continue
    expect(rect.x + rect.w <= panel.x || panel.x + panel.w <= rect.x ||
      rect.y + rect.h <= panel.y || panel.y + panel.h <= rect.y, JSON.stringify([rect, panel])).toBe(true)
  }
  return lines.map(({ text }) => text).join(' ')
}

it.each(screens)('shows the unsaved warning instead of a saved claim at %i×%i (touch: %s)', (width, height, touch) => {
  expect(check(width, height, touch, scenes.running, unsavedFinish)).toBe(unsavedFinish)
  expect(check(width, height, touch, scenes.result, unsavedFinish)).toBe(unsavedFinish)
})

for (const [width, height, touch] of screens) {
  it.each(Object.keys(scenes))(`shows the reconnect message clear of the %s HUD at ${width}×${height} ${touch ? 'touch' : 'keyboard'}`, scene => {
    expect(check(width, height, touch, scenes[scene])).toBe(reconnectMessage)
  })
}

for (const [width, height, touch] of [...screens, ...keyboards]) {
  it.each(Object.keys(special))(`shows it clear of the %s screen at ${width}×${height} ${touch ? 'touch' : 'keyboard'}`, scene => {
    expect(check(width, height, touch, special[scene])).toBe(reconnectMessage)
  })
}

it.each(screens.filter(([width,, touch]) => touch || width < 500))('still hides other tips at %i×%i', (width, height, touch) => {
  const draw = setup(width, height, touch)
  const tip = 'Hold Shift to sprint'
  expect(draw({ objective: task, tip, reconnecting: false })).toEqual(draw({ objective: task }))
})

it('keeps the usual tip on a roomy keyboard layout, clear of the sound button', () => {
  const draw = setup(1290, 800, false)
  const tip = draw({ objective: task, tip: reconnectMessage })
  expect(draw({ objective: task, tip: reconnectMessage, reconnecting: true })).toEqual(tip)
  const text = tip.find(({ text }) => text === reconnectMessage)!
  expect(text.x + text.w).toBeLessThan(sound.x)
})

it('stays put until something needs its place, then moves', () => {
  const draw = setup(390, 844, true)
  const place = (display: Partial<Display>) => draw({ objective: task, tip: reconnectMessage, reconnecting: true, ...display }).at(-1)!
  const first = place({})
  expect(place({ line })).toEqual(first)
  sound = { x: first.x, y: first.y, w: 44, h: 44 }
  expect(place({})).not.toEqual(first)
})
