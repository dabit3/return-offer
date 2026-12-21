import { touches, type Obstacle } from './collision'
import { approach, clamp, offset, type Point } from './math'

export function curbside(halfWidth: number, sign: number, bikeLaneWidth = 0) {
  if (bikeLaneWidth) return sign * (halfWidth - bikeLaneWidth / 2)
  const curb = halfWidth - 0.95
  const pastTraffic = lane(halfWidth) + 1.75
  return sign * Math.min(curb, Math.max(halfWidth - 2.65, pastTraffic))
}

export interface Handling {
  acceleration: number
  limit: number
  steering: number
}

export function throttle(speed: number, input: number, emergency: boolean, road: boolean, grade: number, stats: Handling, dt: number, slide = 0) {
  if (emergency) return approach(speed, 0, (road ? 18 : 11) * (1 - 0.5 * slide) * dt)
  if (input * speed < -0.01) return approach(speed, 0, (road ? 14.7 : 9.2) * dt)
  const limit = input < 0 ? 9.3 : road ? stats.limit : 13
  const force = input * stats.acceleration * (road ? 1 : 0.6)
  const drag = 0.013 * speed + Math.sign(speed) * (road ? 0.36 : 1.5)
  const slope = clamp(grade, -0.48, 0.48) * 6.1
  if (Math.abs(input) < 0.04) return approach(speed, 0, dt * Math.max(0.35, 1.55 + (slope + drag) * Math.sign(speed)))
  const target = limit * input
  if (Math.abs(speed) > Math.abs(target)) return approach(speed, target, dt * (road ? 1.8 : 5))
  const falloff = 1 - 0.84 * (speed / limit) ** 2
  const change = Math.max(0.35, Math.sign(input) * (force * falloff - drag - slope)) * dt
  return approach(speed, target, change)
}

const dryGrip = 13.8

// Full lock asks for a little more than the tires can hold at any speed, so
// the whole stick travel steers and the car leans into a turn progressively.
export function steeringLock(speed: number, wheelbase: number, limit: number) {
  const v = Math.abs(speed)
  return Math.min(limit / (1 + v ** 1.45 * 0.036), Math.atan(1.1 * wheelbase * dryGrip / Math.max(1, v * v)))
}

// Slide is 0 with all four tires gripping and 1 with the rear axle locked.
export function cornering(speed: number, wheelbase: number, steer: number, acceleration: number, paved: boolean, slide = 0) {
  const requested = speed / wheelbase * Math.tan(steer) * (1 + 1.1 * slide)
  const lateralGrip = (paved ? dryGrip : 7.5) * (1 + 0.95 * slide)
  const load = clamp(-acceleration / 38, -0.22, 0.23)
  const combined = 1 - 0.35 * clamp(Math.abs(acceleration) / (paved ? 18 : 11), 0, 1) ** 2
  const limit = lateralGrip * (1 + load) * combined / Math.max(1, Math.abs(speed))
  const yawRate = clamp(requested, -Math.min(limit, 1.96), Math.min(limit, 1.96))
  const excess = clamp(2.2 * (Math.abs(requested) / limit - 1), 0, 1)
  return { yawRate, grip: (paved ? 12 : 7) * (1 - 0.55 * excess) * (1 - 0.7 * slide) }
}

export function lane(width: number) {
  return clamp(width * 0.46, 1.35, 2.23)
}

export function lidarDistance(car: Point & { yaw: number }, target: Point, width: number) {
  const dx = target.x - car.x
  const dz = target.z - car.z
  const ahead = dx * Math.sin(car.yaw) - dz * Math.cos(car.yaw)
  const side = Math.abs(dx * Math.cos(car.yaw) + dz * Math.sin(car.yaw))
  return ahead > 0 && ahead < 24 && side < width ? ahead : Infinity
}

export function robotaxiYieldSpeed(ahead: number, clearance: number, target: number) {
  return Math.min(target, Math.max(0, ahead - clearance - 8) * 0.84)
}

export interface LidarYield {
  hold: number
  seen: boolean
  yielding: boolean
}

export function updateLidarYield(scan: LidarYield, early: number, speed: number, actualSpeed: number, dt: number) {
  if (!scan.seen && early < speed - 1.5) {
    scan.seen = true
    scan.hold = 2.15
  } else if (early >= speed && scan.hold <= 0) {
    scan.seen = false
  }
  scan.yielding = early < speed && (scan.hold > 0 || (scan.yielding && actualSpeed > 0.05))
  scan.hold = Math.max(0, scan.hold - dt)
  return scan.yielding ? early < 1 ? 0 : early : speed
}

export function pathGap(path: readonly (Point & { yaw: number, ahead: number })[], car: Pick<Obstacle, 'radius' | 'halfLength'>, obstacle: Obstacle) {
  const axle = car.halfLength - car.radius
  for (const pose of path) {
    if (touches(offset(pose, pose.yaw, axle), obstacle, car.radius + 0.12) ||
      touches(pose, obstacle, car.radius + 0.12)) return pose.ahead
  }
  return Infinity
}
