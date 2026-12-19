export interface Point {
  x: number
  z: number
}

export function clamp(x: number, min: number, max: number) {
  return Math.max(min, Math.min(max, x))
}

export function approach(value: number, target: number, amount: number) {
  return value + clamp(target - value, -amount, amount)
}

export function mix(a: number, b: number, t: number) {
  return a + (b - a) * t
}

export function smoothstep(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function damp(a: number, b: number, speed: number, dt: number) {
  return mix(a, b, 1 - Math.exp(-speed * dt))
}

export function angleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function turn(from: number, to: number, rate: number, dt: number) {
  return from + damp(0, angleDelta(from, to), rate, dt)
}

// Yaw zero points north. Positive yaw turns east, in the same direction as a compass.
export function bearing(from: Point, to: Point) {
  return Math.atan2(to.x - from.x, from.z - to.z)
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

export function offset(origin: Point, yaw: number, forward: number, right = 0): Point {
  const x = Math.sin(yaw)
  const z = -Math.cos(yaw)
  return { x: origin.x + x * forward - z * right, z: origin.z + z * forward + x * right }
}

export function segmentT(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  return clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
}

export function randomSource(seed: number) {
  let state = seed | 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0
    return (state >>> 0) / 0x100000000
  }
}
