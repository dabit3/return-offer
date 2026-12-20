import type { Site } from './landmarks'
import { offset } from './math'

export const graceCathedral: Site = {
  name: 'Grace Cathedral & Huntington Park Fountain', x: 3225, z: -3542, range: 650, models: [],
}
export const cathedralYaw = 1.731
export const cathedralPoint = (x: number, z: number) => offset(graceCathedral, -cathedralYaw, -z, x)
export const huntingtonFountain = cathedralPoint(3.5, 99.4)

export function cathedralFootprint(code: number, x: number, z: number) {
  return code === 0 && ((x === 3214.125 && z === -3543.625) || (x === 3322.5 && z === -3561.25))
}
