import { BufferAttribute, PlaneGeometry } from 'three'
import { expect, test } from 'vitest'
import { mendJacket } from '../src/coat'

function jacket() {
  const sheet = new PlaneGeometry(.5, .5, 50, 50).rotateY(Math.PI).translate(0, .55, -.15)
  sheet.setAttribute('tangent', new BufferAttribute(new Float32Array(sheet.attributes.position.count * 4).fill(1), 4))
  return sheet
}

test('Splinters behind the shoulders are laid flat and face outwards', () => {
  const sheet = jacket(), { position, normal } = sheet.attributes
  const torn: number[] = []
  for (let i = 0; i < position.count; i++) {
    if (Math.hypot(position.getX(i), position.getY(i) - .59) > .08 || i % 2) continue
    torn.push(i)
    position.setZ(i, -.15 - .01 * (i % 3))
    normal.setXYZ(i, 0, 0, 1)
  }
  mendJacket(sheet)
  const depths = torn.map(i => position.getZ(i))
  expect(Math.max(...depths) - Math.min(...depths)).toBeLessThan(.005)
  for (const i of torn) expect(normal.getZ(i)).toBeLessThan(-.95)
})

test('Collar spikes are cut down and the rest of the jacket stays put', () => {
  const sheet = jacket(), { position } = sheet.attributes
  const before = Float32Array.from(position.array)
  mendJacket(sheet)
  for (let i = 0; i < position.count; i++) {
    expect(position.getY(i)).toBeLessThan(.705)
    if (before[i * 3 + 1] < .45) expect(position.getZ(i)).toBe(before[i * 3 + 2])
  }
})
