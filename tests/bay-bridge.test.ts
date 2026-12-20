import { InstancedMesh, ShaderMaterial } from 'three'
import { expect, it } from 'vitest'
import { bayBridge } from '../src/bay-bridge'

it('batches the western span and the Bay Lights without shadow draws or per-frame instance uploads', () => {
  const time = { value: 0 }, dusk = { value: 0 }
  const bridge = bayBridge(time, dusk)
  const batches: InstancedMesh[] = []
  bridge.traverse(node => { if (node instanceof InstancedMesh) batches.push(node) })
  expect(batches).toHaveLength(2)
  expect(batches.every(mesh => !mesh.castShadow && !mesh.receiveShadow)).toBe(true)
  const leds = batches.find(mesh => mesh.material instanceof ShaderMaterial)!
  expect(leds.count).toBeGreaterThan(1000)
  const material = leds.material as ShaderMaterial
  expect(material.uniforms.time).toBe(time)
  expect(material.uniforms.dusk).toBe(dusk)
  const version = leds.instanceMatrix.version
  time.value = 5
  dusk.value = 1
  expect(leds.instanceMatrix.version).toBe(version)
})
