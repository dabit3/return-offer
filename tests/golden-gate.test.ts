import { Group, Mesh, ShaderMaterial, TubeGeometry } from 'three'
import { expect, it } from 'vitest'
import { goldenGate } from '../src/golden-gate'

it('keeps the main cables continuous through both tower saddles', () => {
  const bridge = goldenGate()
  const cables = bridge.children.find((child): child is Group =>
    child instanceof Group && child.children.some(rope => rope instanceof Mesh && rope.geometry instanceof TubeGeometry))
  expect(cables?.children).toHaveLength(6)
  for (const side of [-1, 1]) {
    const spans = cables!.children.filter((rope): rope is Mesh<TubeGeometry> =>
      rope instanceof Mesh && rope.position.x === side * 13.9)
    expect(spans).toHaveLength(3)
    for (let i = 1; i < spans.length; i++) {
      const end = spans[i - 1].geometry.parameters.path.getPoint(1)
      const start = spans[i].geometry.parameters.path.getPoint(0)
      expect(end.equals(start)).toBe(true)
      expect(start.y).toBe(226)
    }
  }
})

it('attaches the suspenders to the main cables on both sides', () => {
  const bridge = goldenGate()
  const lines = bridge.children.find((child): child is Mesh =>
    child instanceof Mesh && child.material instanceof ShaderMaterial)!
  const cables: Mesh<TubeGeometry>[] = []
  bridge.traverse(child => {
    if (child instanceof Mesh && child.geometry instanceof TubeGeometry) cables.push(child)
  })
  const vertices = lines.geometry.attributes.position
  for (let i = 1; i < vertices.count; i += 4) {
    const [x, y, z] = [vertices.getX(i), vertices.getY(i), vertices.getZ(i)]
    const span = cables.find(({ position, geometry }) => {
      const path = geometry.parameters.path
      return Math.abs(position.x - x) < .001 && z >= path.getPoint(0).z && z <= path.getPoint(1).z
    })!
    const path = span.geometry.parameters.path
    const start = path.getPoint(0).z
    expect(path.getPoint((z - start) / (path.getPoint(1).z - start)).y).toBeCloseTo(y, 3)
  }
})
