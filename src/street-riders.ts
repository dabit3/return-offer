import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Actor, contact, type Vehicle } from './actors'
import type { Assets } from './assets'
import type { City, Street } from './city'
import type { Collision } from './collision'
import { bicycle, type RiderVisual } from './cyclist'
import { localStreet } from './directions'
import { approach, bearing, clamp, distance, offset, turn } from './math'
import type { Point } from './math'
import { gripBar, twoBone } from './reach'
import { orbitCycleway, roadPose } from './streets'
import { streetImpact } from './street-impact'
import { streetSet } from './traffic'
import { curbside } from './vehicle-motion'

const scooterPaint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69 })

function scooterModel() {
  const parts: T.BufferGeometry[] = []
  const add = (shape: T.BufferGeometry, paint: number, x: number, y: number, z: number) => {
    const color = new T.Color(paint)
    const rgb = new Float32Array(shape.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i)
    shape.setAttribute('color', new T.BufferAttribute(rgb, 3))
    parts.push(shape.translate(x, y, z))
  }
  const tire = 0x22242a, teal = 0x48dfb0
  for (const z of [-0.54, 0.48]) {
    add(new T.CylinderGeometry(0.135, 0.135, 0.082, 16).rotateZ(Math.PI / 2), tire, 0, 0.135, z)
    add(new T.CylinderGeometry(0.075, 0.075, 0.088, 12).rotateZ(Math.PI / 2), teal, 0, 0.135, z)
  }
  add(new T.BoxGeometry(0.24, 0.083, 0.79), teal, 0, 0.167, 0.07)
  add(new T.BoxGeometry(0.225, 0.016, 0.74), tire, 0, 0.214, 0.07)
  add(new T.CylinderGeometry(0.032, 0.036, 0.94, 10).rotateX(0.13), teal, 0, 0.64, -0.48)
  add(new T.CylinderGeometry(0.027, 0.027, 0.52, 10).rotateZ(Math.PI / 2), tire, 0, 1.115, -0.42)
  add(new T.BoxGeometry(0.084, 0.044, 0.032), 0xfff3cb, 0, 1.057, -0.51)
  add(new T.BoxGeometry(0.114, 0.038, 0.032), 0xf04b39, 0, 0.236, 0.516)
  const geometry = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return new T.Mesh(geometry, scooterPaint)
}

function scooter(assets: Assets): RiderVisual {
  const root = new T.Group()
  const rider = new Actor(assets, 'kim')
  rider.shadow.visible = false
  rider.position.set(0, 0.22, 0.18)
  rider.root.rotation.x = -0.095
  const limbs = (['Left', 'Right'] as const).map((side, i) => {
    const sign = i ? 1 : -1
    const hand = gripBar(rider.model, side, new T.Vector3(sign * 0.24, 1.115, -0.42))
    const joint = (suffix: string) => rider.model.getObjectByName(side + suffix)!
    const knee = joint('Leg'), ankle = joint('Foot')
    const solve = twoBone(joint('UpLeg'), knee, ankle)
    const target = new T.Vector3(), bend = new T.Vector3()
    const foot = new T.Quaternion(), parent = new T.Quaternion()
    return () => {
      hand(root)
      ankle.getWorldQuaternion(foot)
      target.set(sign * 0.05, 0.292, i ? 0.33 : -0.06).applyMatrix4(root.matrixWorld)
      bend.set(sign * 0.18, 0, -1).transformDirection(root.matrixWorld)
      solve(target, bend)
      ankle.quaternion.copy(knee.getWorldQuaternion(parent)).invert().multiply(foot)
    }
  })
  rider.leftGrip = limbs[0]
  rider.rightGrip = limbs[1]
  const shadow = contact(0.61, 1.52, 0.62)
  root.add(scooterModel(), rider.root, shadow)
  return { root, shadow, animate: dt => rider.animate(dt) }
}

interface Rider extends RiderVisual {
  kind: 'scooter' | 'cyclist'
  road?: Street
  s: number
  sign: number
  speed: number
  cruise: number
  elapsed: number
  nextCheck: number
  blocked: boolean
  blockedFor: number
  flinch: number
  impact?: ReturnType<typeof streetImpact>
  rejoining?: boolean
  reactionAnchor?: T.Vector3
}

function riderSide(street: Street, sign: number) {
  return curbside(street.halfWidth, sign, street.id === orbitCycleway.street ? orbitCycleway.width : 0)
}

export class StreetRiders {
  private riders: Rider[]
  private streets: Street[] = []
  private last: Point = { x: Infinity, z: Infinity }
  private nextSpawn = 0
  private frustum = new T.Frustum()
  private projection = new T.Matrix4()
  private bounds = new T.Sphere(new T.Vector3(), 1.5)

  constructor(scene: T.Scene, assets: Assets, private city: City, private collision: Collision) {
    this.riders = [this.rider(bicycle(assets, true), 'cyclist', 6.1), this.rider(scooter(assets), 'scooter', 5)]
    for (const { root } of this.riders) scene.add(root)
  }

  private rider(body: RiderVisual, kind: Rider['kind'], cruise: number): Rider {
    body.root.visible = false
    body.root.traverse(node => {
      if (node instanceof T.Mesh) node.castShadow = false
    })
    return { ...body, kind, cruise, s: 0, sign: 1, speed: 0, elapsed: 0, nextCheck: 0,
      blocked: false, blockedFor: 0, flinch: 0 }
  }

  clear() {
    for (const { root } of this.riders) root.visible = false
    this.last = { x: Infinity, z: Infinity }
    this.nextSpawn = 0
  }

  nearest(weight: (point: T.Vector3) => number) {
    let nearest: Rider | undefined, best = Infinity
    for (const rider of this.riders) {
      if (!rider.root.visible) continue
      const score = weight(rider.root.position)
      if (score < best) {
        nearest = rider
        best = score
      }
    }
    return nearest
  }

  private spawn(rider: Rider, player: Point, yaw: number, initial: boolean) {
    const other = this.riders.find(item => item !== rider && item.root.visible)
    for (const road of this.streets) {
      const lane = road.id === orbitCycleway.street
      const at = road.closest(player).s
      const [low, high] = this.limits(road)
      if (high - low < 23) continue
      const preferred = Math.cos(roadPose(road, at).yaw - yaw) < 0 ? 1 : -1
      const signs = lane || road.oneWay ? [1] : [preferred, -preferred]
      for (const sign of signs) {
        const side = riderSide(road, sign)
        for (const lead of initial ? [17, 29, -22] : [43, 56, -52]) {
          const s = clamp(at - lead * sign, low + (sign > 0 ? 0 : 12), high - (sign > 0 ? 12 : 0))
          const p = roadPose(road, s, side)
          const span = distance(p, player)
          if (span < (initial ? 10 : 35) || span > 64 || (other && distance(p, other.root.position) < 12)) continue
          if (this.city.nearTracks(p, 1.55) || this.collision.blocked(p, 0.44)) continue
          rider.road = road
          rider.s = s
          rider.sign = sign
          rider.speed = rider.cruise
          rider.elapsed = rider.nextCheck = rider.blockedFor = rider.flinch = 0
          rider.blocked = false
          rider.impact = undefined
          rider.rejoining = false
          rider.shadow.visible = true
          rider.reactionAnchor = undefined
          rider.root.visible = true
          this.pose(rider, 0, span)
          return
        }
      }
    }
  }

  private limits(road: Street) {
    return [road.crosswalk(0) + 2, road.crosswalk(1) - 2]
  }

  private pose(rider: Rider, dt: number, span: number) {
    const { road, sign, s, root } = rider
    const side = riderSide(road!, sign) + Math.sin(rider.flinch * Math.PI) * 0.36 * sign
    const p = roadPose(road!, s, side)
    const yaw = p.yaw + (sign === 1 ? 0 : Math.PI)
    const y = this.city.ground(p)
    const rise = this.city.ground(offset(p, yaw, 0.58)) - y
    const wobble = Math.sin(rider.flinch * Math.PI * 2) * 0.23
    root.position.set(p.x, y, p.z)
    rider.reactionAnchor?.copy(root.position)
    root.rotation.set(Math.atan2(rise, 0.58), dt ? turn(root.rotation.y, -yaw, 10, dt) : -yaw, wobble, 'YXZ')
    rider.elapsed += dt
    if (!dt || rider.elapsed >= (span < 19 ? 1 / 24 : 1 / 10)) {
      rider.animate(rider.elapsed, s * sign)
      rider.elapsed = 0
    }
  }

  recycleBlocked(camera: T.PerspectiveCamera) {
    let ready = false
    for (const rider of this.riders) {
      if (!rider.root.visible || rider.blockedFor < 2.5) continue
      if (!ready) {
        camera.updateMatrixWorld()
        this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        this.frustum.setFromProjectionMatrix(this.projection, camera.coordinateSystem, camera.reversedDepth)
        ready = true
      }
      this.bounds.center.copy(rider.root.position).y += 1
      if (!this.frustum.intersectsSphere(this.bounds)) rider.root.visible = false
    }
  }

  private recover(rider: Rider, dt: number, low: number, high: number) {
    const { road, sign, root, impact } = rider
    rider.flinch = 0
    if (impact) {
      rider.shadow.visible = false
      rider.speed = rider.blockedFor = rider.nextCheck = 0
      if (!impact(dt, this.city, this.collision)) {
        rider.impact = undefined
        rider.shadow.visible = true
        rider.rejoining = true
        rider.s = clamp(road!.closest(root.position).s + 2 * sign, low, high)
      }
    } else {
      const lane = roadPose(road!, rider.s, riderSide(road!, sign))
      const gap = distance(root.position, lane)
      const yaw = bearing(root.position, lane)
      const step = Math.min(gap, 2.6 * dt)
      const next = offset(root.position, yaw, step)
      if (this.collision.blocked(next, 0.32) || Math.abs(this.city.ground(next) - root.position.y) > 0.32) {
        rider.blockedFor += dt
        return
      }
      rider.blockedFor = 0
      root.position.set(next.x, this.city.ground(next), next.z)
      root.rotation.y = turn(root.rotation.y, -yaw, 7, dt)
      rider.animate(dt, rider.s * sign - gap + step)
      if (gap <= step) {
        rider.speed = 2.6
        rider.rejoining = false
      }
    }
    rider.reactionAnchor?.copy(root.position)
  }

  update(player: Point, yaw: number, dt: number, car?: Vehicle) {
    const initial = !Number.isFinite(this.last.x)
    if (distance(player, this.last) > 36) {
      this.last = { x: player.x, z: player.z }
      this.streets = streetSet(this.city, player, 105).filter(road =>
        localStreet(road) && road.length > 48 && road.halfWidth >= 3.1 && !road.reserved && !road.trolley)
      const lane = this.streets.findIndex(road => road.id === orbitCycleway.street)
      if (lane > 0) this.streets.unshift(this.streets.splice(lane, 1)[0])
    }
    this.nextSpawn -= dt
    const respawn = this.nextSpawn <= 0
    if (respawn) this.nextSpawn = 0.85
    for (const rider of this.riders) {
      if (!rider.root.visible) {
        if (respawn) this.spawn(rider, player, yaw, initial)
        continue
      }
      const span = distance(player, rider.root.position)
      if (span > 72) {
        rider.root.visible = false
        continue
      }
      const { road, sign, s } = rider
      const [low, high] = this.limits(road!)
      if (car && span < 6 && !rider.impact && !rider.rejoining) {
        rider.impact = streetImpact(car, rider.root, rider.kind === 'cyclist' ? 1.12 : 1.02, rider.speed)
      }
      if (rider.impact || rider.rejoining) {
        this.recover(rider, dt, low, high)
        continue
      }
      const left = sign === 1 ? high - s : s - low
      rider.nextCheck -= dt
      if (rider.nextCheck <= 0) {
        rider.nextCheck = 0.13
        const ahead = roadPose(road!, s + sign * (0.7 + rider.speed * 0.29), riderSide(road!, sign))
        rider.blocked = distance(ahead, player) < 0.92 || this.collision.blocked(ahead, 0.38)
      }
      rider.blockedFor = rider.blocked ? rider.blockedFor + dt : 0
      if (left < 0.24) {
        rider.root.visible = false
        continue
      }
      const speed = rider.blocked ? 0 : Math.min(rider.cruise * (rider.flinch > 0 ? 0.58 : 1), Math.sqrt(Math.max(0, left) * 5))
      rider.speed = approach(rider.speed, speed, dt * (speed < rider.speed ? 8 : 3))
      rider.s = clamp(s + rider.speed * sign * dt, low, high)
      rider.flinch = Math.max(0, rider.flinch - dt * 1.45)
      this.pose(rider, dt, span)
    }
  }
}
