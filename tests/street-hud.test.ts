import { PerspectiveCamera, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { type Display, Hud } from '../src/hud'
import { overheard } from '../src/street-banter'

afterEach(() => vi.unstubAllGlobals())

it.each([
  { width: 1600, height: 900, scale: 900 / 865, card: 153, right: 256, bottom: 208, head: 303, cue: 386 },
  { width: 390, height: 844, scale: .58, card: 102, right: 125, bottom: 154, head: 201, cue: 155 },
])('keeps street dialogue clear of Fast travel, the route and controls at $width×$height', ({
  width, height, scale, card, right, bottom, head, cue,
}) => {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch: width < 400 })
  const camera = new PerspectiveCamera(60, width / height, .1, 100)
  const travelButton = { hidden: false, getBoundingClientRect: () => ({ left: 12, right, bottom }) }
  const text = vi.fn<Hud['text']>()
  const c = { measureText: (s: string) => ({ width: s.length * 12 }) }
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    width: width / scale, height: height / scale, scale, streetAnchor: new Vector3(), controls, layout: {},
    missionBounds: { x: 0, y: 0, w: Math.min(424, width - 66) / scale, h: card / scale },
    travelButton, box: vi.fn(), text, city: { ground: () => 0 },
    c: new Proxy(c, { get: (o, key) => Reflect.get(o, key) ?? vi.fn() }),
  })
  const message = overheard.find(s => s.startsWith('Meat proxy'))!
  const streetLine = { at: new Vector3(), text: message, kind: 'pedestrian' as const, reaction: false, until: 2 }
  const display: Display = {
    camera, streetLine, person: { x: 0, z: 0 }, yaw: 0, time: 0, remaining: 8, route: [],
    obscura: false, ready: true, title: 'Not a Feature', street: 'Marine Dr', district: 'Presidio',
    mood: 'golden-hour', sound: 'muted',
  }
  const point = (x: number, y: number) => new Vector3(2 * x / width - 1, 1 - 2 * y / height, .5).unproject(camera)
  const draw = (x: number, y: number) => {
    streetLine.at.copy(point(x, y))
    streetLine.at.y -= 1.97
    text.mockClear()
    const bubble = hud['streetBubble'](camera, streetLine)!
    expect(text.mock.calls.map(([s]) => s).join(' ')).toBe('OVERHEARD ' + message)
    return bubble
  }
  const mark = (x: number, y: number) => {
    const target = point(x, y)
    hud['marker'](display, target, target.y)
    expect(text.mock.calls.at(-1)?.[0]).toBe('8 m')
  }
  for (const route of [false, true]) {
    if (route) mark(cue, 316)
    let last = draw(width * .13, head).y * scale
    expect(last).toBeGreaterThan(bottom)
    for (let x = width * .13; x < width * .96; x += 10) {
      const bubble = draw(x, head)
      const left = bubble.x * scale, top = bubble.y * scale
      const end = left + bubble.w * scale, foot = top + bubble.h * scale
      if (left < right) expect(top).toBeGreaterThan(bottom)
      expect(Math.abs(top - last)).toBeLessThanOrEqual(10.01)
      if (controls.touch) expect(end).toBeLessThan(width - 54) // VIEW and the phone
      if (route) {
        expect(end < cue - 24 * scale || left > cue + 24 * scale || foot < 316 - 52 * scale || top > 316).toBe(true)
      }
      last = top
    }
  }
  if (!controls.touch) {
    // As the camera pans, the marker switches to a sideways chevron at .92 NDC.
    mark(width * .96 - 1, 306)
    const before = draw(1336, 305)
    mark(width * .96 + 1, 306)
    const after = draw(1337, 305)
    expect(Math.hypot(before.x - after.x, before.y - after.y) * scale).toBeLessThan(5)
  }
  hud['markerBounds'] = undefined
  const low = draw(width * .13, height * .7)
  travelButton.hidden = true
  expect(draw(width * .13, height * .7)).toEqual(low)
  expect(draw(width * .13, head).y * scale).toBeLessThan(bottom)
  expect(draw(width * .13, height * .1).y * scale).toBeGreaterThan(card)
})

it.each([[480, 176], [320, 176], [240, 135], [667, 262]])(
  'keeps Overheard clear of the touch controls at %i×%i', (width, height) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    vi.stubGlobal('devicePixelRatio', 1)
    const controls: Controls = Object.assign(Object.create(Controls.prototype), { touch: true })
    const camera = new PerspectiveCamera(60, width / height, .1, 100)
    const c = {
      font: '', setTransform: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), fill: vi.fn(),
      measureText: (s: string) => ({ width: s.length * (c.font.includes('Barlow') ? 7.5 : c.font.includes('Mono') ? 9 : 12) }),
    }
    const text = vi.fn<Hud['text']>()
    const hud: Hud = Object.assign(Object.create(Hud.prototype), {
      controls, c, streetAnchor: new Vector3(), box: vi.fn(), text,
      canvas: { parentElement: { style: { setProperty: vi.fn() } } },
    })
    hud['resize']()
    const scale = hud['scale']
    hud['missionBounds'] = { x: 0, y: 0, w: width / 2 / scale, h: 49 / scale }
    const at = { x: -.72, y: -1.97, z: -5 }
    const line = { at, kind: 'pedestrian' as const, reaction: false, until: 2 }
    for (const message of overheard) {
      text.mockClear()
      const bounds = hud['streetBubble'](camera, { ...line, text: message })!
      expect(text.mock.calls.map(([s]) => s).join(' ')).toBe('OVERHEARD ' + message)
      expect(bounds.y * scale).toBeGreaterThan(49)
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect((bounds.x + bounds.w) * scale).toBeLessThanOrEqual(width)
      expect((bounds.y + bounds.h) * scale).toBeLessThanOrEqual(height)
      if (width === 480) expect(bounds.x * scale).toBeGreaterThan(105) // Fast travel
      for (const { x, y, radius, text } of controls.touchLayout().values()) {
        expect((bounds.x + bounds.w) * scale < x - radius || bounds.x * scale > x + radius ||
          (bounds.y + bounds.h) * scale < y - radius || bounds.y * scale > y + radius, text).toBe(true)
      }
    }
    if (width === 480) {
      controls.stick = { id: 1, x: 130, y: 120, dx: 0, dy: -1 }
      const message = 'My oat milk has a better cap table than I do.'
      text.mockClear()
      const bounds = hud['streetBubble'](camera, { ...line, text: message })!
      expect(text.mock.calls.map(([s]) => s).join(' ')).toBe('OVERHEARD ' + message)
      expect(bounds.x * scale).toBeGreaterThan(controls.stick.x + 48)
      const car = controls.touchLayout().get('KeyF')!
      expect((bounds.y + bounds.h) * scale).toBeLessThan(car.y - car.radius)
    }
  },
)

it('uses the offscreen reaction layout for a speaker behind a reversed-depth camera', () => {
  const camera = Object.assign(new PerspectiveCamera(60, 1, 0.1, 100), { _reversedDepth: true })
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const beginPath = vi.fn()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    width: 800, height: 600, streetAnchor: new Vector3(), controls: { touch: false },
    c: { beginPath, moveTo: vi.fn(), lineTo: vi.fn(), fill: vi.fn(), measureText: () => ({ width: 100 }) },
    box: vi.fn(), text: vi.fn(),
  })
  const line = { at: { x: 0, y: -1.62, z: 5 }, kind: 'driver' as const, reaction: true, text: 'Honk!', until: 2 }

  hud['streetBubble'](camera, line)
  expect(beginPath).not.toHaveBeenCalled()
  expect(hud['box']).toHaveBeenCalledWith(expect.any(Number), 114, 168, 61, expect.any(String), 7)

  line.at.z = -5
  hud['streetBubble'](camera, line)
  expect(beginPath).toHaveBeenCalledTimes(1)
})
