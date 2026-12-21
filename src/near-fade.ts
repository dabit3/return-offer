import type { WebGLProgramParametersWithUniforms } from 'three'

// Metres in front of the follow camera where trees and people thin out,
// so nothing between the lens and Miles can fill the screen.
export const nearFade = { value: 0 }
const solid = { value: 0 }

export function fadeNear(shader: WebGLProgramParametersWithUniforms, player = false) {
  shader.uniforms.nearFade = player ? solid : nearFade
  shader.fragmentShader = 'uniform float nearFade;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
    #include <clipping_planes_fragment>
    if (vViewPosition.z < nearFade) {
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      if (smoothstep(.55, 1., vViewPosition.z / nearFade) <= grain) discard;
    }
  `)
}
