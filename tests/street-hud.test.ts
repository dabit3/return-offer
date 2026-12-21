import { PerspectiveCamera, Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { Hud } from '../src/hud'
import { overheard } from '../src/street-banter'

afterEach(() => vi.unstubAllGlobals())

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
