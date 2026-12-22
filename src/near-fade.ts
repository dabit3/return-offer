import type { Material, Matrix4, WebGLProgramParametersWithUniforms } from 'three'

// Metres in front of the follow camera where trees and people are cut away,
// so nothing between the lens and Miles can fill the screen.
export const nearFade = { value: 0 }
const solid = { value: 0 }

// A tree or a person goes as one piece, by where it stands, so no leaves are
// left hanging without their trunk. Branches reaching back from a tree further
// off are trimmed at a clean edge. Distances are level with the ground. The
// dissolve is brief because a long one leaves torn dots over anything close.
// Instanced roots are trees, whose bark reaches the lens before their centre.
// Hands and phones hang off a joint, so they pass in the person's own root.
// Trees marked by fadeWhole() turn see-through over 1.8 m instead of
// dissolving, so one passing the lens never pops out between two frames.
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
  shader.fragmentShader = 'uniform float nearFade; varying vec3 fadeRoot; varying float fadeGirth; float fadeAlpha = 1.;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
    #include <clipping_planes_fragment>
    if (nearFade > 0.) {
      vec3 up = viewMatrix[1].xyz, point = -vViewPosition, limb = point - fadeRoot;
      vec3 level = normalize(vec3(0., 0., -1.) + up.z * up);
      float rise = dot(limb, up);
      bool body = rise < 2.2 && length(limb - rise * up) < 1.3;
      if (!body && dot(point, level) < nearFade) discard;
      float ahead = dot(body || fadeGirth > 0. ? fadeRoot : point, level) - fadeGirth;
      bool blended = false;
      #ifndef OPAQUE
        blended = fadeGirth > 0.;
      #endif
      if (blended) {
        fadeAlpha = smoothstep(nearFade, nearFade + 1.8, ahead);
        if (fadeAlpha < .02) discard;
      } else {
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (smoothstep(.96, 1., ahead / nearFade) <= grain) discard;
      }
    }
  `).replace('#include <opaque_fragment>', `
    #include <opaque_fragment>
    #ifndef OPAQUE
      if (fadeGirth > 0.) {
        #ifdef USE_ALPHATEST
          gl_FragColor.a = 1.;
        #endif
        gl_FragColor.a *= fadeAlpha;
      }
    #endif
  `)
}

// Blend a tree's own materials so it can fade. Batches draw these first
// among blended surfaces, which keeps glass and water in front of them.
export function fadeWhole(material: Material) {
  material.transparent = true
  material.forceSinglePass = true
  material.userData.fadesWhole = true
}
