import { Scenery } from './scenery'
import type { XYZ } from './scenery'

const vermilion = 0xb93f2b
const white = 0xe2ded1
const cable = 0x6e6860
const third = 2 * Math.PI / 3

// The three legs are 150 ft apart at their footings, 60 ft at the waist
// and 100 ft under the antenna stacks. Coordinates are relative to the pad.
function leg(index: number, height: number, extension = 0): XYZ {
  const waist = 166
  const radius = height < waist ? 26.4 - 15.84 * height / waist : 10.56 + 7.04 * (height - waist) / 65
  const angle = Math.PI + index * third
  return [Math.cos(angle) * (radius + extension), height, Math.sin(angle) * (radius + extension)]
}

function mast(frame: Scenery, index: number, start: number, end: number, width: number, color: number) {
  const chord = (corner: number, h: number): XYZ => {
    const [x, , z] = leg(index, Math.min(h, 231))
    const angle = (index + corner) * third
    return [x + Math.cos(angle) * width, h, z + Math.sin(angle) * width]
  }
  const divisions = Math.ceil((end - start) / (width * 1.96))
  for (let side = 0; side < 3; side++) {
    frame.beam(chord(side, start), chord(side, end), width * .37, color)
    for (let k = 0; k < divisions; k++) {
      const h = start + (end - start) * k / divisions
      const top = start + (end - start) * (k + 1) / divisions
      const a = side + k % 2
      const b = side + 1 - k % 2
      frame.beam(chord(a, h), chord(b, top), width * .115, color)
      frame.beam(chord(a, h), chord(b, h), width * .078, color)
    }
  }
}

export function sutroTower() {
  const frame = new Scenery()
  const heights = [2, 54, 115, 166, 198, 231]
  for (let i = 0; i < 3; i++) {
    const [footX, , footZ] = leg(i, 0)
    frame.cylinder([footX, -1.1, footZ], 4.0, 7.4, 0x9d9991)
    frame.cylinder([footX, 2.9, footZ], 2.8, .62, 0x514a44)
    for (let j = 1; j < heights.length; j++) {
      const h = heights[j], prev = heights[j - 1]
      const color = j % 2 === 1 ? vermilion : white
      const width = j < 3 ? 1.83 : 1.55
      mast(frame, i, prev, h, width, color)
      frame.beam(leg(i, prev), leg(i + 1, h), .12, cable)
      frame.beam(leg(i, h), leg(i + 1, prev), .12, cable)
      // Horizontal cladding and maintenance decks between the legs.
      const a = leg(i, h), b = leg(i + 1, h)
      frame.beam(a, b, 3.2, color, j === 5 ? 1.9 : 2.68)
      frame.beam([a[0], h + 1.55, a[2]], [b[0], h + 1.55, b[2]], 3.75, cable, .23)
      for (const side of [-1, 1]) {
        const angle = third * i + side * .76
        const [x, , z] = leg(i, h - 2)
        for (let n = 0; n < 4; n++) {
          const p = 2.25 + n * .58
          frame.box([x + p * Math.cos(angle), h + 2.1, z + p * Math.sin(angle)], [.57, 3.8, .43], white, -angle)
        }
      }
    }
    const [x, , z] = leg(i, 231)
    const outreach = leg(i, 231, 14.7)
    frame.beam([x, 231, z], outreach, 3.9, vermilion, 1.3)
    frame.beam(leg(i, 225), outreach, .62, vermilion)
    mast(frame, i, 231, 255, 1.42, white)
    mast(frame, i, 255, 281, 1.04, vermilion)
    const tip = [298, 295.4, 296.7][i]
    frame.cylinder([x, (tip + 281) / 2, z], .68, tip - 281, white)
    frame.cylinder([x, tip - 2.75, z], .71, 5.5, vermilion)
    for (const h of [251, 278, tip - 2]) {
      frame.beam(outreach, [x, h, z], .095, cable)
      frame.beam(leg(i + 1, 231), [x, h, z], .086, cable)
    }
  }
  const tower = frame.build()
  tower.position.set(-250.75, 254.2, 528.5)
  return tower
}
