import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/atlas'

afterEach(() => vi.unstubAllGlobals())

it.each([
  { layout: 'beside', width: 154, height: 129, cardLeft: 154 },
  { layout: 'over', width: 308, height: 278, cardLeft: 9 },
])('frames the transit line and stop label with the boarding card $layout the map', ({ width, height, cardLeft }) => {
  const card = { offsetHeight: 105, getBoundingClientRect: () => ({ left: cardLeft }) }
  vi.stubGlobal('document', { querySelector: () => card })
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    canvas: { clientWidth: width, clientHeight: height, getBoundingClientRect: () => ({ right: width }) },
    paint: vi.fn(),
  })
  const points = [{ x: 0, z: 0 }, { x: 2000, z: 300 }]
  atlas.frameService({ track: { points } })
  const start = atlas.project(points[0]), end = atlas.project(points[1])
  expect(start.x).toBeGreaterThanOrEqual(20)
  expect(start.y).toBeGreaterThanOrEqual(46)
  expect(end.x).toBeLessThanOrEqual(width - 20)
  expect(end.y + 20).toBeLessThanOrEqual(cardLeft >= width ? height : height - card.offsetHeight)
  expect(end.x - start.x).toBeGreaterThan(width / 2)
})

it.each([
  { x: 55, y: 61, showScale: false },
  { x: 155, y: 61, showScale: true },
  { x: 55, y: 116, showScale: true },
])('keeps the scale clear of the selected stop at ($x, $y)', ({ x, y, showScale }) => {
  const ctx = {
    fillRect: vi.fn(), drawImage: vi.fn(), strokeText: vi.fn(), fillText: vi.fn(),
    measureText: () => ({ width: 52 }), save: vi.fn(), restore: vi.fn(), translate: vi.fn(),
    rotate: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn(), fill: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
  }
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    ctx, canvas: { clientWidth: 204, clientHeight: 203 }, menu: { hidden: false }, page: 'map',
    scale: 0.07, center: { x: 0, z: 0 }, options: { player: { x: 0, z: 0 }, yaw: 0 },
    list: [], transitLine: vi.fn(),
  })
  atlas.selected = { ...atlas.unproject(x, y), type: 'place', platform: { s: 0, line: { stops: [[0, 'Pier 39']] } } }
  atlas.paint()
  expect(ctx.fillText).toHaveBeenCalledWith('Pier 39', x, y - 34)
  expect(ctx.fillText.mock.calls.some(([text]) => text === '1.0 km')).toBe(showScale)
})

it('dispatches the lighting action once per L press in Controls', () => {
  const listeners = new EventTarget()
  const menu = { hidden: false, addEventListener: vi.fn(), querySelectorAll: () => [] }
  const canvas = { getContext: vi.fn(), addEventListener: vi.fn() }
  const hint = { classList: { toggle: vi.fn() } }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '#menu' ? menu : selector.endsWith('kbd') ? hint : canvas,
  })
  const action = vi.fn()
  const atlas = new Atlas({} as ConstructorParameters<typeof Atlas>[0], {} as HTMLImageElement,
    {} as ConstructorParameters<typeof Atlas>[2], [], action)
  Object.assign(atlas, { page: 'help', options: { locked: false } })
  const press = (repeat: boolean) => listeners.dispatchEvent(Object.assign(
    new Event('keydown', { cancelable: true }), { key: 'l', code: 'KeyL', repeat },
  ))

  press(false)
  press(true)

  expect(action).toHaveBeenCalledExactlyOnceWith('lighting', undefined)
})

it('cycles tabs in atlas order and does not confirm travel outside Map', () => {
  const scrollBy = vi.fn()
  const show = vi.fn()
  const selectAction = vi.fn()
  const atlas = Object.assign(Object.create(Atlas.prototype), {
    page: 'map', show, selectAction, setGamepadHint: vi.fn(),
    menu: { querySelectorAll: () => ['map', 'tracker', 'career', 'help'].map(page => ({ dataset: { page } })) },
  })
  show.mockImplementation(page => { atlas.page = page })
  vi.stubGlobal('document', { querySelector: () => ({ scrollBy }) })
  atlas.gamepadInput('nextTab')
  atlas.gamepadInput('nextTab')
  expect(show.mock.calls).toEqual([['tracker'], ['career']])
  atlas.gamepadInput('travel')
  expect(selectAction).not.toHaveBeenCalled()
  atlas.gamepadInput('next')
  expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 140)
  atlas.gamepadInput('previousTab')
  atlas.gamepadInput('previousTab')
  expect(atlas.page).toBe('map')
  atlas.gamepadInput('travel')
  expect(selectAction).toHaveBeenCalledExactlyOnceWith('travel')
})
