import { PerspectiveCamera } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { Hud, type Display } from '../src/hud'

afterEach(() => vi.unstubAllGlobals())

function transitHud(width: number, height: number) {
  vi.stubGlobal('innerWidth', width)
  vi.stubGlobal('innerHeight', height)
  vi.stubGlobal('devicePixelRatio', 1)
  const controls: Controls = Object.assign(Object.create(Controls.prototype), {
    touch: true, riding: true, passenger: true,
  })
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    controls, soundButton: { dataset: { state: 'on' } },
    canvas: { parentElement: { style: { setProperty: vi.fn() } } },
    c: { setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), scale: vi.fn() },
    radar: vi.fn(), box: vi.fn(), text: vi.fn(),
  })
  hud['resize']()
  const data: Display = {
    obscura: false, camera: new PerspectiveCamera(), person: { x: 0, z: 0 }, yaw: 0,
    route: [], ready: false, remaining: 0, title: '', street: '', district: '', time: 0,
    mood: 'golden-hour', transit: 'On board', sound: 'on',
    neighborhoodBanner: { name: 'NORTH BEACH', tagline: 'Espresso is a food group', alpha: 0.5 },
  }
  return { controls, hud, data }
}

it('renders the transit banner left of the touch controls at 667×325', () => {
  const { controls, hud, data } = transitHud(667, 325)
  hud.draw(data)
  expect(hud['text']).toHaveBeenCalledWith('NORTH BEACH', expect.any(Number), expect.any(Number),
    expect.any(String), expect.any(String), 'right', expect.any(Number))
  const bounds = hud['bannerBounds']!
  for (const code of ['KeyM', 'KeyB', 'KeyH', 'KeyE']) {
    const button = controls.touchLayout().get(code)!
    expect((bounds.x + bounds.w) * hud['scale']).toBeLessThan(button.x - button.radius)
  }
})

it('does not reserve a banner area when there is no entry', () => {
  const { hud, data } = transitHud(667, 325)
  hud.draw({ ...data, neighborhoodBanner: undefined })
  expect(hud['bannerBounds']).toBeUndefined()
})

it('omits the banner if neither touch placement can fit', () => {
  const { hud, data } = transitHud(240, 135)
  hud.draw(data)
  expect(hud['bannerBounds']).toBeUndefined()
})

it.each([[844, 390], [667, 340], [667, 375], [740, 360]].flatMap(([w, h]) =>
  ['PUSH STICK FULLY TO SPRINT', 'CATCH KIM NEXT', 'TURN RIGHT TO KIM: USE RIGHT THUMB'].map(text => [w, h, text] as const)))(
  'keeps the banner clear of a touch cue at %i×%i: %s', (width, height, text) => {
  const { controls, hud, data } = transitHud(width, height)
  Object.assign(controls, { riding: false, passenger: false })
  Object.assign(hud, { mission: vi.fn() })
  Object.assign(hud['c'], { measureText: () => ({ width: text.length * 12 }) })
  const cue = { text }
  hud.draw({ ...data, transit: undefined, objective: { title: 'Acqui-Hire Rumor', goal: 'Run', cue } })
  const [x, y, w, h] = vi.mocked(hud['box']).mock.calls.find(([, , , , color]) => color === '#89f5c7')!
  const banner = hud['bannerBounds']
  expect(!banner || banner.x > x + w || banner.x + banner.w < x || banner.y + banner.h < y || banner.y > y + h).toBe(true)
},
)

it('moves the sound button with the active input even when playback has not changed', () => {
  const { controls, hud, data } = transitHud(1016, 645)
  controls.touch = false
  hud.draw(data)
  expect(hud.soundButton.dataset.layout).toBe('desktop')
  controls.touch = true
  hud.draw(data)
  expect(hud.soundButton.dataset.layout).toBe('touch')
  controls.touch = false
  hud.draw(data)
  expect(hud.soundButton.dataset.layout).toBe('desktop')
  expect(hud.soundButton.dataset.state).toBe('on')
})

it.each([
  ['keyboard', 'W', 'Run after the car. Hold I / O or drag mouse to turn'],
  ['gamepad', 'LS', 'Run after the car. Use right stick to turn'],
  ['touch', 'GO', 'Drag left to run and right to look'],
])('teaches turning in the start prompt on %s', (device, key, message) => {
  const { controls, hud, data } = transitHud(1016, 645)
  Object.assign(controls, { touch: device === 'touch', gamepad: device === 'gamepad' })
  const prompt = hud['prompt'] = vi.fn()
  hud.draw({ ...data, ready: true, neighborhoodBanner: undefined })
  expect(prompt).toHaveBeenCalledWith(key, message, expect.any(Number))
})
