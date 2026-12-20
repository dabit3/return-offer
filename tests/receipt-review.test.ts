import { afterEach, expect, it, vi } from 'vitest'
import { Controls } from '../src/controls'
import { ReceiptReview } from '../src/receipt-review'

afterEach(() => vi.unstubAllGlobals())

function setup() {
  const canvas = Object.assign(new EventTarget(), { setPointerCapture: vi.fn() })
  vi.stubGlobal('window', canvas)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const controls = new Controls(canvas as unknown as HTMLCanvasElement)
  const review = new ReceiptReview()
  return { canvas, controls, review }
}

it.each(['touch', 'mouse'])('slides masks and scrubs directly with %s, without turning the camera', pointerType => {
  const { canvas, controls, review } = setup()
  controls.dragArea = { x: 50, y: 80, width: 300, height: 300 }
  const pointer = (type: string, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), {
    pointerId: 1, pointerType, clientX: 50 + x, clientY: 80 + y,
  }))
  const drag = (x: number, y: number, toX: number, toY: number) => {
    pointer('pointerdown', x, y)
    pointer('pointermove', toX, toY)
    pointer('pointerup', toX, toY)
    const result = review.slide(0.1, controls)
    controls.endFrame()
    return result
  }
  expect(drag(250, 50, 250, 250)).toBe('Blocked by mask 02')
  expect(drag(50, 50, 150, 50)).toBe('Drag a black mask')
  expect(drag(150, 250, 150, 50)).toBe('')
  expect(drag(250, 150, 150, 150)).toBe('')
  expect(drag(250, 50, 250, 250)).toBe('')
  expect(drag(150, 150, 50, 150)).toBe('')
  expect(review.exposed).toEqual([])
  expect(review.hiddenProof).toEqual([])
  expect(controls.stick).toBeUndefined()
  expect(controls.swipe).toBeUndefined()

  review.stage = 'trace'
  pointer('pointerdown', 50, 150)
  pointer('pointermove', 320, 150)
  review.scrub(0.1, controls)
  expect(review).toMatchObject({ stage: 'rewind', day: 30 })
  pointer('pointerup', 185, 150)
  review.scrub(0.1, controls)
  expect(review.day).toBe(18)
  expect(controls.lookX).toBe(0)
  controls.endFrame()
  expect(controls.swipe).toBeUndefined()
})

it('moves once on a stick flick, repeats on hold, and switches with gamepad X', () => {
  const { controls, review } = setup()
  const pad = { connected: true, mapping: 'standard', axes: [0, -1], buttons: [{ pressed: false }, {}, { pressed: false }] }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const step = () => {
    controls.pollGamepad(0.1)
    review.slide(0.1, controls)
    controls.endFrame()
  }
  step()
  step()
  expect(review.masks[0].y).toBe(1)
  step()
  step()
  expect(review.masks[0].y).toBe(0)
  pad.axes[1] = 0
  pad.buttons[2].pressed = true
  step()
  step()
  expect(review.selected).toBe(1)
  pad.axes[0] = -1
  step()
  expect(review.masks[1].x).toBe(1)
})
