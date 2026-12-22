import * as T from 'three'
import { expect, it } from 'vitest'
import type { Assets } from '../src/assets'
import { Hand } from '../src/hands'
import { nearFade } from '../src/near-fade'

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
