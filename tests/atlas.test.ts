import { afterEach, expect, it, vi } from 'vitest'
import { Atlas } from '../src/atlas'

afterEach(() => vi.unstubAllGlobals())

it('dispatches the lighting action once per L press in Controls', () => {
  const listeners = new EventTarget()
  const menu = { hidden: false, addEventListener: vi.fn() }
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
