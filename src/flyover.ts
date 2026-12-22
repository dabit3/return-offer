import * as T from 'three'
import type { City } from './city'
import { clamp, smoothstep } from './math'

export const flyoverSeen = 'return-offer.flyover.v1'

// A first-launch shot from above the whole city down to Miles's follow camera.
export class Flyover {
  active = false
  clock = 0
  readonly duration = 10
  private center = new T.Vector3()
  private size = 0
  private start = new T.Vector3()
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
    this.size = Math.max(maxX - minX, maxZ - minZ)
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

  // `cam` arrives holding the follow camera's pose, which the shot lands on.
  camera(cam: T.PerspectiveCamera, player: { x: number, y: number, z: number }) {
    if (!this.active) return false
    const subject = this.subject.set(player.x, player.y + 1.3, player.z)
    this.landing.copy(cam.position)
    this.endTurn.copy(cam.quaternion)
    const endFov = cam.fov
    const u = clamp(this.clock / this.duration, 0, 1)
    const hold = .14
    const q = smoothstep(hold, 1, u)
    const ease = q * q * q * (q * (q * 6 - 15) + 10)
    const height = this.size * .95
    // Start slightly south of the center so the city reads as a map, not a plan.
    this.start.set(this.center.x, height, this.center.z + this.size * .22)
    const altitude = Math.exp(T.MathUtils.lerp(Math.log(height), Math.log(Math.max(1, this.landing.y - subject.y + 1)), ease))
    // Arrive over Miles before dropping to street level, so the descent clears the bay and bridges.
    const across = 1 - (1 - ease) ** 3
    cam.position.set(
      T.MathUtils.lerp(this.start.x, this.landing.x, across),
      subject.y - 1 + altitude,
      T.MathUtils.lerp(this.start.z, this.landing.z, across))
    // Stay above the Presidio hills under and just ahead of the camera on the way down.
    const midX = (cam.position.x + subject.x) / 2, midZ = (cam.position.z + subject.z) / 2
    const terrain = Math.max(this.city.height(cam.position.x, cam.position.z), this.city.height(midX, midZ))
    cam.position.y = Math.max(cam.position.y, terrain + 14)
    this.aim.set(this.center.x, 0, this.center.z).lerp(subject, smoothstep(hold, .62, u))
    cam.up.set(0, 1, 0)
    cam.lookAt(this.aim)
    this.turn.copy(cam.quaternion)
    cam.quaternion.copy(this.turn).slerp(this.endTurn, smoothstep(.82, 1, u))
    cam.position.lerp(this.landing, smoothstep(.9, 1, u))
    cam.fov = T.MathUtils.lerp(42, endFov, smoothstep(.7, 1, u))
    cam.focus = cam.position.distanceTo(subject)
    cam.updateProjectionMatrix()
    return true
  }
}
