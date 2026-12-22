import * as T from 'three'
import type { City } from './city'
import { clamp, smoothstep } from './math'

export const flyoverSeen = 'return-offer.flyover.v1'

// Without storage the shot plays once per page load, like any other first start.
export function flyoverWatched() {
  try { return !!localStorage.getItem(flyoverSeen) } catch { return false }
}

// A first-launch shot from above the whole city down to Miles's follow camera.
export class Flyover {
  active = false
  clock = 0
  readonly duration = 10
  private center = new T.Vector3()
  private width = 0
  private depth = 0
  private canopy?: { x: number, z: number, r: number, top: number }[]
  private landing = new T.Vector3()
  private endTurn = new T.Quaternion()
  private aim = new T.Vector3()
  private turn = new T.Quaternion()
  private subject = new T.Vector3()

  constructor(private city: City) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const street of city.streets.values()) {
      for (const p of street.points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
      }
    }
    this.center.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
    this.width = maxX - minX
    this.depth = maxZ - minZ
  }

  begin() {
    this.active = true
    this.clock = 0
  }

  end() {
    if (!this.active) return
    this.active = false
    try { localStorage.setItem(flyoverSeen, '1') } catch { /* storage may be unavailable */ }
  }

  update(dt: number) {
    if (!this.active) return
    this.clock += dt
    if (this.clock >= this.duration) this.end()
  }

  // `cam` arrives holding the follow camera's pose, which the shot lands on. The shot
  // orbits a point that slides from the city center to Miles, so it never stops overhead.
  camera(cam: T.PerspectiveCamera, player: { x: number, y: number, z: number }) {
    if (!this.active) return false
    const subject = this.subject.set(player.x, player.y + 1.3, player.z)
    if (!this.canopy) this.canopy = canopyNear(this.city, subject, 420)
    this.landing.copy(cam.position)
    this.endTurn.copy(cam.quaternion)
    const endFov = cam.fov
    const u = clamp(this.clock / this.duration, 0, 1)
    // Distance shrinks evenly on a log scale, so each second of the shot covers a similar zoom.
    const ease = smoothstep(.05, .95, u)
    // Fit the whole street grid in either orientation, with room for the tilt. A phone held
    // upright widens the lens rather than climbing past the far plane.
    const span = Math.max(this.depth, this.width / cam.aspect) * .65
    const tan = Math.max(Math.tan(T.MathUtils.degToRad(startFov / 2)), span / farthest)
    const far = span / tan
    const wide = T.MathUtils.radToDeg(Math.atan(tan) * 2)
    const offset = this.aim.subVectors(this.landing, subject)
    const near = Math.max(1, offset.length())
    const endPitch = Math.asin(clamp(offset.y / near, -1, 1))
    const endYaw = Math.atan2(offset.x, offset.z)
    const range = Math.exp(T.MathUtils.lerp(Math.log(far), Math.log(near), ease))
    const k = 1 - Math.log(range / near) / Math.log(far / near)
    const pitch = T.MathUtils.lerp(T.MathUtils.degToRad(78), endPitch, smoothstep(.25, 1, k))
    const turn = Math.atan2(Math.sin(endYaw), Math.cos(endYaw))
    const yaw = turn * smoothstep(.1, .62, k)
    this.aim.copy(this.center).lerp(subject, smoothstep(0, .6, k))
    cam.position.set(
      this.aim.x + range * Math.cos(pitch) * Math.sin(yaw),
      this.aim.y + range * Math.sin(pitch),
      this.aim.z + range * Math.cos(pitch) * Math.cos(yaw))
    // Clear the hills and tree crowns under the camera and halfway to Miles.
    const clearance = clamp((range - near) * .5, 0, 30)
    const midX = (cam.position.x + subject.x) / 2, midZ = (cam.position.z + subject.z) / 2
    let floor = Math.max(this.city.height(cam.position.x, cam.position.z), this.city.height(midX, midZ)) + clearance
    for (const tree of this.canopy) {
      const dx = tree.x - cam.position.x, dz = tree.z - cam.position.z
      if (dx * dx + dz * dz < tree.r * tree.r) floor = Math.max(floor, tree.top + 2 + clearance * .3)
    }
    cam.position.y = Math.max(cam.position.y, floor)
    cam.up.set(0, 1, 0)
    cam.lookAt(this.aim)
    this.turn.copy(cam.quaternion)
    const settle = smoothstep(.9, 1, u)
    cam.quaternion.copy(this.turn).slerp(this.endTurn, settle)
    cam.position.lerp(this.landing, settle)
    cam.fov = T.MathUtils.lerp(wide, endFov, smoothstep(.6, 1, k))
    cam.focus = cam.position.distanceTo(subject)
    cam.updateProjectionMatrix()
    return true
  }
}

const startFov = 42
const farthest = 18000

// Tree crowns around Miles, so the last part of the shot can pass over them.
function canopyNear(city: City, p: T.Vector3, radius: number) {
  const crowns: { x: number, z: number, r: number, top: number }[] = []
  for (const block of city.blocks.values()) {
    if (Math.hypot(block.x - p.x, block.z - p.z) > radius + 300) continue
    for (const tree of block.trees) {
      if (Math.hypot(tree.x - p.x, tree.z - p.z) > radius) continue
      crowns.push({ x: tree.x, z: tree.z, r: 3 + tree.height * .4, top: city.ground(tree) + tree.height })
    }
  }
  return crowns
}
