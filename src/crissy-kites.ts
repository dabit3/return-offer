import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { LandmarkFounder } from './landmark-founder'
import type { Site } from './landmarks'
import type { Point } from './math'

const launch = { x: -1800.8, z: -5371.5 }
export const crissyKites: Site = { ...launch, name: 'Crissy Field Kiteboarders', range: 480, models: [] }

export function hydrofoilFounder() {
  return new LandmarkFounder(launch, { x: -1799.4, z: -5369.1 }, {
    id: 'crissy-field-hydrofoil', name: 'Hydrofoil Edge-Compute Founder', area: 'Marina · Crissy Field',
    keywords: 'Crissy Field beach Bay Golden Gate Bridge animated kites kiteboarding hydrofoil edge compute founder',
    pitch: .035,
  }, 'Hydrofoil Edge-Compute Founder', 'Crissy Field · Wind-Powered Inference', [
    'We bolted a rack of H100s to a kiteboard. The Bay cools them for free, and nobody can evict you from the ocean.',
    'Our uptime guarantee is 99.9%, excluding slack tide, wind shadows, and anything Karl does after four.',
    'We lost a rack on the first jibe. Finance booked it as an off-site backup.',
  ])
}

const riders = [
  { x: -1895, z: -5504, turn: .30, phase: .9, color: 0xff4525, scale: 1 },
  { x: -1944, z: -5590, turn: .26, phase: 3.2, color: 0x16d9f0, scale: 1.17 },
  { x: -2008, z: -5640, turn: .23, phase: 5.5, color: 0xffd74a, scale: 1.25 },
] as const
const wakeSteps = 12

function canopy() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const panels = 14
  for (let i = 0; i <= panels; i++) {
    const u = i * 2 / panels - 1
    const edge = Math.abs(u)
    const chord = .35 + 1.85 * (1 - edge ** 1.7)
    const sweep = .8 - 2.32 * edge ** 1.8
    for (let j = 0; j < 4; j++) {
      const v = j / 3
      positions.push(u * 4.8, sweep - chord * v, .94 * (1 - u * u) + .46 * Math.sin(Math.PI * v))
      const shade = j === 0 ? .28 : j === 2 ? 1 : i % 3 === 0 ? .68 : .92
      colors.push(shade, shade, shade)
      if (i && j) {
        const a = i * 4 + j
        indices.push(a - 5, a - 1, a, a - 5, a, a - 4)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function wake() {
  const pointsPerRider = 4 * (wakeSteps + 1)
  const positions = new T.BufferAttribute(new Float32Array(riders.length * pointsPerRider * 3), 3)
    .setUsage(T.DynamicDrawUsage)
  const colors: number[] = [], indices: number[] = []
  for (let i = 0; i < riders.length; i++) for (let arm = 0; arm < 2; arm++) {
    for (let j = 0; j <= wakeSteps; j++) {
      const opacity = .85 * (1 - j / wakeSteps) ** 1.33
      colors.push(.76, .92, .94, opacity, .78, .92, .96, opacity * .14)
      const a = i * pointsPerRider + arm * (wakeSteps + 1) * 2 + j * 2
      if (j) indices.push(a - 2, a - 1, a, a - 1, a + 1, a)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  const foam = new T.Mesh(geometry, new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
  }))
  foam.name = 'Kiteboard wakes'
  return { foam, positions, pointsPerRider }
}

export function buildKiteboarders(root: T.Group, city: City) {
  const sails = new T.InstancedMesh(canopy(), new T.MeshBasicMaterial({
    vertexColors: true, side: T.DoubleSide,
  }), riders.length)
  sails.name = 'Kite sails'
  const boardShape = new T.SphereGeometry(1, 10, 5)
  const boards = new T.InstancedMesh(boardShape, new T.MeshStandardMaterial({ roughness: .42 }), riders.length)
  boards.name = 'Kiteboards'
  const people = new T.InstancedMesh(boardShape, new T.MeshStandardMaterial({ color: 0x382a2b }), riders.length)
  people.name = 'Kiteboard riders'
  const lines = new T.BufferAttribute(new Float32Array(riders.length * 12), 3).setUsage(T.DynamicDrawUsage)
  const lineGeometry = new T.BufferGeometry().setAttribute('position', lines)
  const rigging = new T.LineSegments(lineGeometry, new T.LineBasicMaterial({
    color: 0xe8e4cf, transparent: true, opacity: .46, depthWrite: false,
  }))
  rigging.name = 'Kite tow lines'
  const { foam, positions, pointsPerRider } = wake()
  const color = new T.Color(), pose = new T.Object3D(), tip = new T.Vector3(), water: Point = { x: 0, z: 0 }
  for (const [i, rider] of riders.entries()) {
    sails.setColorAt(i, color.setHex(rider.color))
    boards.setColorAt(i, color)
    people.setColorAt(i, color)
  }
  for (const mesh of [sails, boards, people]) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  for (const object of [sails, boards, people, rigging, foam]) object.frustumCulled = false
  root.add(sails, boards, people, rigging, foam)
  const update = (time: number) => {
    for (const [i, rider] of riders.entries()) {
      const a = time * rider.turn + rider.phase
      const x = rider.x + 29 * Math.sin(a), z = rider.z + 19 * Math.cos(a)
      const course = Math.atan2(29 * Math.cos(a), -19 * Math.sin(a))
      water.x = x
      water.z = z
      const y = city.waterLevel(water)
      pose.position.set(x, y + .22 + .09 * Math.sin(2 * a), z)
      pose.rotation.set(0, course, .16 * Math.sin(a))
      pose.scale.set(.46, .09, 1.46)
      pose.updateMatrix()
      boards.setMatrixAt(i, pose.matrix)
      pose.position.y += .84
      pose.scale.set(.26, .82, .31)
      pose.updateMatrix()
      people.setMatrixAt(i, pose.matrix)
      const hands = pose.position.y + .28
      const arc = 1.37 * Math.sin(a * 2.7 + i)
      pose.position.set(x + 17 * Math.sin(arc), y + 9 + 21 * Math.cos(arc), z - 17 + 3 * Math.sin(3 * a))
      pose.rotation.set(-.18 + .22 * Math.sin(2 * a), .14 * Math.sin(a), -arc * .82, 'YXZ')
      pose.scale.setScalar(rider.scale)
      pose.updateMatrix()
      sails.setMatrixAt(i, pose.matrix)
      for (let side = 0; side < 2; side++) {
        tip.set(side ? 4.35 : -4.35, -1.48, .17).applyMatrix4(pose.matrix)
        lines.setXYZ(4 * i + 2 * side, x + (side ? .22 : -.22), hands, z)
        lines.setXYZ(4 * i + 2 * side + 1, tip.x, tip.y, tip.z)
        for (let j = 0; j <= wakeSteps; j++) {
          const t = j / wakeSteps
          const past = a - .46 * t
          water.x = rider.x + 29 * Math.sin(past)
          water.z = rider.z + 19 * Math.cos(past)
          const heading = Math.atan2(29 * Math.cos(past), -19 * Math.sin(past))
          const crest = city.waterLevel(water) + .038
          const vx = (side ? 1 : -1) * Math.cos(heading), vz = (side ? -1 : 1) * Math.sin(heading)
          const spread = .17 + 1.65 * t
          const k = i * pointsPerRider + 2 * (side * (wakeSteps + 1) + j)
          positions.setXYZ(k, water.x + vx * spread, crest, water.z + vz * spread)
          positions.setXYZ(k + 1, water.x + vx * (spread + .18 + .65 * t), crest, water.z + vz * (spread + .18 + .65 * t))
        }
      }
    }
    for (const mesh of [sails, boards, people]) mesh.instanceMatrix.needsUpdate = true
    lines.needsUpdate = positions.needsUpdate = true
  }
  update(0)
  return update
}

export function buildCrissyKites(root: T.Group, assets: Assets, city: City, founder: LandmarkFounder) {
  const animate = buildKiteboarders(root, city)
  const talk = founder.build(root, assets, city, 'juno', 0x177f7a)
  return (time: number, point: Point) => {
    animate(time)
    talk(time, point)
  }
}
