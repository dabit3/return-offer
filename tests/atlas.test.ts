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

it('dispatches the lighting action once per L press in Controls', () => {
  const listeners = new EventTarget()
  const menu = { hidden: false, addEventListener: vi.fn() }
  const canvas = { getContext: vi.fn(), addEventListener: vi.fn() }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '#menu' ? menu : canvas,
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
