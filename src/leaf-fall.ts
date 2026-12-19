import * as T from 'three'
import type { City, Tree } from './city'
import { clamp, distance, offset, randomSource, smoothstep } from './math'
import type { Point } from './math'

interface Leaf extends Point {
  angle: number
  size: number
  tint: T.Color
  height: number
  velocity: T.Vector3
}

// Only the nearest plane trees need individual leaves on the ground. Retain
// their positions across frames so a kick actually clears a path through them.
function scatter(tree: Tree) {
  const random = randomSource(Math.round(tree.x * 3571 + tree.z * 1733))
  const leaves: Leaf[] = []
  for (let i = 0; i < 23; i++) {
    const angle = random() * Math.PI * 2
    const reach = 0.46 + random() ** 1.4 * Math.min(tree.height * 0.46, 4.7)
    const tint = new T.Color().setRGB(0.54 + random() * 0.53, 0.21 + random() * 0.61, 0.32 + random() * 0.53)
    leaves.push({
      ...offset(tree, angle, reach), tint, size: 0.096 + random() * 0.126,
      angle: random() * Math.PI * 2, height: 0, velocity: new T.Vector3(),
    })
  }
  return { leaves, next: random() * 12, interval: 10 + random() * 11, index: 0 }
}

export class LeafFall {
  readonly mesh: T.InstancedMesh
  private node = new T.Object3D()
  private groups = new Map<Tree, ReturnType<typeof scatter>>()
  private last = { x: Infinity, z: Infinity }
  private time = 0

  constructor(texture: T.Texture) {
    const plane = new T.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2)
    const vertices = plane.getAttribute('position')
    for (const i of [0, 2, 6, 8]) vertices.setY(i, 0.083)
    plane.computeVertexNormals()
    const material = new T.MeshLambertMaterial({ map: texture, side: T.DoubleSide, alphaTest: 0.44 })
    this.mesh = new T.InstancedMesh(plane, material, 512)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }

  update(city: City, player: Point, time: number) {
    const dt = clamp(time - this.time, 0, 0.08)
    const step = distance(this.last, player)
    const speed = dt > 0 && step < 2 ? Math.min(10, step / dt) : 0
    this.time = time
    this.last.x = player.x
    this.last.z = player.z
    for (const tree of this.groups.keys()) if (distance(tree, player) > 32) this.groups.delete(tree)
    for (const block of city.nearby(player, 28)) {
      for (const tree of block.trees) {
        if (tree.kind !== 4 || this.groups.has(tree) || distance(tree, player) > 28) continue
        this.groups.set(tree, scatter(tree))
      }
    }

    const { mesh, node } = this
    mesh.count = 0
    for (const [tree, group] of this.groups) {
      const scale = 1 - smoothstep(21, 28, distance(tree, player))
      if (!scale) continue
      group.next -= dt
      if (group.next < 0) {
        const leaf = group.leaves[group.index]
        group.index = (group.index + 1) % group.leaves.length
        group.next = group.interval
        leaf.height = tree.height * 0.69
        leaf.x = tree.x + Math.cos(leaf.angle) * tree.height * 0.17
        leaf.z = tree.z + Math.sin(leaf.angle) * tree.height * 0.17
        leaf.velocity.set(0.33, -0.6, -0.22)
      }
      for (const leaf of group.leaves) {
        if (mesh.count === mesh.instanceMatrix.count) break
        const v = leaf.velocity
        if (!leaf.height && speed > 0.6 && distance(leaf, player) < 0.45) {
          const kick = Math.min(1.55, speed * 0.28)
          v.set(leaf.x - player.x, 0, leaf.z - player.z).setLength(1.05 + kick)
          v.y = 0.87 + kick
        }
        if (leaf.height || v.y > 0) {
          v.y = Math.max(-1.13 - leaf.size, v.y - dt * 6.1)
          leaf.height = Math.max(0, leaf.height + dt * v.y)
          leaf.x += dt * (v.x + Math.sin(time * 4.3 + leaf.angle) * 0.61)
          leaf.z += dt * (v.z + Math.cos(time * 2.7 + leaf.angle) * 0.75)
          leaf.angle += dt * 2.41
        }
        const ground = city.ground(leaf)
        const dx = city.height(leaf.x + 0.1, leaf.z) - ground
        const dz = city.height(leaf.x, leaf.z + 0.1) - ground
        const flutter = Math.min(1, leaf.height * 11) * Math.cos(leaf.angle * 2.2)
        node.position.set(leaf.x, ground + 0.012 + leaf.height, leaf.z)
        node.rotation.set(-Math.atan(dz * 10) + flutter, leaf.angle, Math.atan(dx * 10) + flutter * 0.7, 'XZY')
        node.scale.setScalar(leaf.size * scale)
        node.updateMatrix()
        mesh.setColorAt(mesh.count, leaf.tint)
        mesh.setMatrixAt(mesh.count++, node.matrix)
      }
    }
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}
