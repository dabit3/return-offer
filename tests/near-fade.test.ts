import * as T from 'three'
import { expect, it } from 'vitest'
import type { Assets } from '../src/assets'
import { Hand } from '../src/hands'
import { fadeNear, fadeWhole, ghostOf, nearFade } from '../src/near-fade'

function hand(player: boolean) {
  const model = new T.Group(), wrist = new T.Group(), palm = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial())
  wrist.name = 'LeftHand'
  wrist.userData.palm = { size: 1, origin: [0, 0, 0], tint: [1, 1, 1] }
  model.add(wrist)
  palm.name = 'Palm'
  const root = new T.Matrix4()
  new Hand({ models: { palm: { scene: new T.Group().add(palm) } } } as unknown as Assets, model, 'Left', root, player)
  const { vertexShader, fragmentShader } = T.ShaderLib.standard
  const shader = { uniforms: {} as Record<string, T.IUniform>, vertexShader, fragmentShader }
  const material = (wrist.children[0] as T.Mesh<T.BufferGeometry, T.Material>).material
  material.onBeforeCompile(shader as T.WebGLProgramParametersWithUniforms, null!)
  return { root, shader }
}

it('cuts a pedestrian\'s hands away with the rest of him', () => {
  const { root, shader } = hand(false)
  expect(shader.uniforms.nearFade).toBe(nearFade)
  expect(shader.uniforms.standingRoot.value).toBe(root)
  expect(shader.vertexShader).toContain('viewMatrix * standingRoot * standing')
  expect(shader.fragmentShader).toContain('discard')
})

it('never cuts the player\'s hands away', () => {
  expect(hand(true).shader.uniforms.nearFade).not.toBe(nearFade)
})

it('fades a passing tree with blending rather than dots', () => {
  const material = new T.MeshLambertMaterial({ alphaTest: .32 })
  fadeWhole(material)
  const ghost = material.userData.ghost as T.Material
  expect(material.transparent).toBe(false)
  expect(ghost.transparent).toBe(true)
  expect(ghost.defines).toHaveProperty('FADING')
  const mesh = new T.InstancedMesh(new T.BufferGeometry(), material, 1)
  const fading = ghostOf(mesh, ghost), [mask] = fading.children as T.InstancedMesh<T.BufferGeometry, T.Material>[]
  expect(mask.material.colorWrite).toBe(false)
  expect(mask.material.defines).toHaveProperty('FADING')
  expect(mask.renderOrder).toBeLessThan(fading.renderOrder)
  fadeWhole(material)
  expect(material.userData.ghost).toBe(ghost)
  const { vertexShader, fragmentShader } = T.ShaderLib.lambert
  const shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as T.WebGLProgramParametersWithUniforms
  fadeNear(shader)
  // Three.js defines USE_INSTANCING in vertex shaders only.
  expect(shader.fragmentShader).not.toContain('USE_INSTANCING')
  expect(shader.fragmentShader.indexOf('mix(back, lit, fadeAlpha)')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <dithering_fragment>'))
  expect(ghost.blending).toBe(T.NoBlending)
})
