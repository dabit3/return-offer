import { roadPose, type City, type Street } from './city'
import { localStreet } from './directions'
import { clamp, distance, offset, type Point } from './math'
import { lane } from './vehicle-motion'

export function canSummonValet({ onFoot, busy }: { onFoot: boolean, busy: boolean }) {
  return onFoot && !busy
}

const reach = 38
type LanePose = Point & { yaw: number, street: Street }

export function valetSpot(city: Pick<City, 'nearby' | 'ground' | 'waterLevel'>, player: Point,
  car: { halfLength: number, radius: number }, fits: (pose: LanePose) => boolean, closedStreet?: string) {
  const roads = new Set(city.nearby(player, reach).flatMap(block => block.streets))
  const candidates: { pose: LanePose, gap: number }[] = []
  for (const street of roads) {
    if (!localStreet(street) || street.reserved || street.id === closedStreet) continue
    const near = street.closest(player)
    if (near.distance > reach + street.halfWidth) continue
    const first = street.crosswalk(0) + car.halfLength + 1
    const last = street.crosswalk(1) - car.halfLength - 1
    if (last < first) continue
    const start = clamp(near.s, first, last)
    for (let shift = 0; shift <= reach; shift += 2) {
      for (const s of shift ? [start - shift, start + shift] : [start]) {
        if (s < first || s > last) continue
        for (const side of street.oneWay ? [0] : [lane(street.halfWidth), -lane(street.halfWidth)]) {
          const p = roadPose(street, s, side)
          const gap = distance(p, player)
          if (gap <= car.halfLength + 0.7 || gap > reach) continue
          candidates.push({ pose: { ...p, street, yaw: p.yaw + (side < 0 ? Math.PI : 0) }, gap })
        }
      }
    }
  }
  candidates.sort((a, b) => a.gap - b.gap)
  for (const { pose } of candidates) {
    const dry = [-car.halfLength, 0, car.halfLength].every(ahead =>
      [-car.radius, 0, car.radius].every(side => {
        const corner = offset(pose, pose.yaw, ahead, side)
        return pose.street.closest(corner).distance <= pose.street.halfWidth &&
          city.ground(corner) >= Math.max(0.24, city.waterLevel(corner) + 0.055)
      }),
    )
    if (dry && fits(pose)) return pose
  }
}
