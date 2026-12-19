import { expect, it } from 'vitest'
import { lidarDistance, pathGap, robotaxiYieldSpeed } from '../src/vehicle-motion'

const turning = [
  { x: 0, z: 0, yaw: 0, ahead: 0 },
  { x: 0, z: -3, yaw: 0.45, ahead: 3 },
  { x: 2, z: -5, yaw: 1.1, ahead: 6 },
  { x: 5, z: -5.5, yaw: Math.PI / 2, ahead: 9 },
]
const car = { radius: 0.9, halfLength: 2.2 }

it('sees a player car cutting into the turn rather than braking for an off-path vehicle', () => {
  const vehicle = { x: 5.5, z: -9, yaw: 0, ...car }
  expect(pathGap(turning, car, vehicle)).toBe(Infinity)
  expect(pathGap(turning, car, { ...vehicle, z: -6 })).toBe(9)
})

it('looks around the turn for a crosswalk user outside the initial heading', () => {
  expect(pathGap(turning, car, { x: 3.8, z: -5.6, yaw: 0, radius: 0.55, halfLength: 0.55 })).toBe(6)
})

it('gives pedestrians and lead cars an exaggerated cushion without braking for objects behind', () => {
  const taxi = { x: 0, z: 0, yaw: 0 }
  const pedestrian = lidarDistance(taxi, { x: 2.1, z: -9.8 }, 2.8)
  const lead = lidarDistance(taxi, { x: 0, z: -12 }, 2.3)
  expect(robotaxiYieldSpeed(pedestrian, 2.32, 12)).toBe(0)
  expect(robotaxiYieldSpeed(lead, 4.64, 12)).toBe(0)
  expect(robotaxiYieldSpeed(lidarDistance(taxi, { x: 0, z: 4 }, 2.8), 2.32, 12)).toBe(12)
  expect(robotaxiYieldSpeed(lidarDistance(taxi, { x: 3, z: -9 }, 2.8), 2.32, 12)).toBe(12)
})
