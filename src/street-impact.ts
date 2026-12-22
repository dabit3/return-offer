import type { Group } from 'three'
import type { Vehicle } from './actors'
import type { City } from './city'
import { touches, type Collision } from './collision'
import { clamp, offset, smoothstep } from './math'

// The street crowd is visual, not a solid obstacle for cars or mission replays.
// Test the body and both wheels, independently of the horn/banter cooldown.
export function streetImpact(car: Vehicle, root: Group, wheelbase = 0, speed = 0) {
  const p = root.position
  if (Math.abs(car.speed) < 1.5 || Math.abs(car.root.position.y - p.y) > 1.6) return
  const yaw = -root.rotation.y
  if (!touches(p, car, 0.32) && (!wheelbase ||
    !touches(offset(p, yaw, wheelbase / 2), car, 0.22) &&
    !touches(offset(p, yaw, -wheelbase / 2), car, 0.22))) return
  const along = (p.x - car.x) * Math.sin(car.yaw) - (p.z - car.z) * Math.cos(car.yaw)
  if (along * Math.sign(car.speed) < -car.halfLength * 0.75) return
  const side = (p.x - car.x) * Math.cos(car.yaw) + (p.z - car.z) * Math.sin(car.yaw)
  const closing = Math.abs(car.speed) - speed * Math.cos(yaw - car.yaw) * Math.sign(car.speed)
  if (closing <= 0) return
  const force = clamp((closing - 2) / 17, 0, 1)
  const forward = Math.sign(car.speed) * (0.35 + 3.65 * force)
  const across = (side < 0 ? -1 : 1) * (Math.max(0, car.radius - Math.abs(side)) + 0.58 + force)
  const push = offset({ x: 0, z: 0 }, car.yaw, forward, across)
  const fallSide = push.x * Math.cos(yaw) + push.z * Math.sin(yaw) < 0 ? -1 : 1
  const tilt = 0.4 + 1.1 * smoothstep(0, 0.28, force)
  const flight = 0.16 + 0.55 * force
  const land = Math.max(0.34, flight)
  const rise = land + 0.16 + 0.55 * force
  const upright = rise + 0.62
  let age = 0, stopped = false

  return (dt: number, city: City, collision: Collision) => {
    // Exponential drag, with short substeps so a slow frame cannot skip a wall.
    const travel = Math.exp(-age * 5) - Math.exp(-(age + dt) * 5)
    age += dt
    const steps = Math.ceil(Math.hypot(push.x, push.z) * travel / 0.2)
    for (let i = 0; !stopped && i < steps; i++) {
      const next = { x: p.x + push.x * travel / steps, z: p.z + push.z * travel / steps }
      if (collision.blocked(next, 0.32, car) || Math.abs(city.ground(next) - city.ground(p)) > 0.32) {
        stopped = true
        break
      }
      p.x = next.x
      p.z = next.z
    }
    const lean = smoothstep(0, land, age) * (1 - smoothstep(rise, upright, age))
    const floor = city.ground(p)
    const slope = city.ground(offset(p, yaw, 0, fallSide)) - floor
    const roll = (tilt - clamp(Math.atan(slope), -0.35, 0.35)) * lean
    root.rotation.z = -fallSide * roll
    const lift = Math.max(0, 0.5 * 9.81 * age * (flight - age))
    p.y = floor + lift + (wheelbase ? 0.3 : 0.22) * Math.sin(tilt * lean)
    return age < upright
  }
}
