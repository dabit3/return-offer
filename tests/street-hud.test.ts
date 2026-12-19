import { PerspectiveCamera, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { Hud } from '../src/hud'

it('uses the offscreen reaction layout for a speaker behind a reversed-depth camera', () => {
  const camera = Object.assign(new PerspectiveCamera(60, 1, 0.1, 100), { _reversedDepth: true })
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  const beginPath = vi.fn()
  const hud: Hud = Object.assign(Object.create(Hud.prototype), {
    width: 800, height: 600, streetAnchor: new Vector3(),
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
