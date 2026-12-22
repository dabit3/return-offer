import type { Matrix4, WebGLProgramParametersWithUniforms } from 'three'

// Metres in front of the follow camera where trees and people are cut away,
// so nothing between the lens and Miles can fill the screen.
export const nearFade = { value: 0 }
const solid = { value: 0 }

// A trunk or a person goes as one piece, by where it stands, and branches by
// their own distance. Both are measured level with the ground. The dissolve is
// brief because a long one leaves torn dots over anything close. Instanced
// roots are trees, whose bark reaches the lens before their centre does.
// Hands and phones hang off a joint, so they pass in the person's own root.
export function fadeNear(shader: WebGLProgramParametersWithUniforms, player = false, root?: Matrix4) {
  shader.uniforms.nearFade = player ? solid : nearFade
  if (root) shader.uniforms.standingRoot = { value: root }
  shader.vertexShader = (root ? 'uniform mat4 standingRoot;\n' : '') + 'varying vec3 fadeRoot; varying float fadeGirth;\n' + shader.vertexShader.replace('#include <project_vertex>', `
    #include <project_vertex>
    vec4 standing = vec4(0., 0., 0., 1.);
    fadeGirth = 0.;
    #ifdef USE_INSTANCING
      fadeGirth = .4;
      standing = instanceMatrix * standing;
    #endif
    fadeRoot = (${root ? 'viewMatrix * standingRoot' : 'modelViewMatrix'} * standing).xyz;
  `)
  shader.fragmentShader = 'uniform float nearFade; varying vec3 fadeRoot; varying float fadeGirth;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
    #include <clipping_planes_fragment>
    if (nearFade > 0.) {
      vec3 up = viewMatrix[1].xyz, point = -vViewPosition, limb = point - fadeRoot;
      float rise = dot(limb, up), girth = 0.;
      if (rise < 2.2 && length(limb - rise * up) < 1.3) {
        point = fadeRoot;
        girth = fadeGirth;
      }
      float ahead = dot(point, normalize(vec3(0., 0., -1.) + up.z * up)) - girth;
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      if (smoothstep(.96, 1., ahead / nearFade) <= grain) discard;
    }
  `)
}
