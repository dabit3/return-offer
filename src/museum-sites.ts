import type { Site } from './landmarks'
import { offset, type Point } from './math'

export const sfmoma: Site = { name: 'SFMOMA Oculus & Yerba Buena Gardens Terrace', x: 4275, z: -2920, range: 390, models: [] }
export const deYoung: Site = { name: 'de Young Museum Copper Tower & Music Concourse', x: -1594, z: -1270, range: 420, models: [] }
export const sfmomaYaw = -Math.PI / 4
export const deYoungYaw = .735
export const museumPoint = (site: Point, yaw: number, x: number, z: number) => offset(site, -yaw, -z, x)

export function museumFootprint(code: number, x: number, z: number) {
  return code === 0 && (
    (x === 4350.875 && z === -2878.25) ||
    (x === -1649.375 && z === -1276.75) ||
    (x === -1417.5 && z === -1091.125)
  )
}
