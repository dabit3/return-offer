import { expect, it } from 'vitest'
import { gradePhotoPixels } from '../src/photo-grade'
import { photoPresets } from '../src/photo-mode'

it('applies every photo filter to RGB without changing alpha', () => {
  const sample = [60, 113, 200, 211]
  const outputs = photoPresets.map(([, filter]) => {
    const pixel = new Uint8ClampedArray(sample)
    gradePhotoPixels(pixel, filter)
    const result = [...pixel]
    expect(result.slice(0, 3)).not.toEqual(sample.slice(0, 3))
    expect(result[3]).toBe(211)
    return result.join(',')
  })
  expect(new Set(outputs).size).toBe(4)
})

it('uses the CSS filter matrices in order and clamps channel values', () => {
  const pixel = new Uint8ClampedArray([240, 80, 20, 255])
  gradePhotoPixels(pixel, 'hue-rotate(90deg)')
  expect([...pixel]).toEqual([20, 150, 240, 255])
  gradePhotoPixels(pixel, 'grayscale(1) contrast(2) brightness(2)')
  expect([...pixel]).toEqual([255, 255, 255, 255])
})
