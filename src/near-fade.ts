import { FramebufferTexture, InstancedMesh, NoBlending, UnsignedByteType, Vector2, Vector3, type Camera, type Texture, type WebGLRenderer, type Material, type Matrix4, type WebGLProgramParametersWithUniforms } from 'three'

// Metres in front of the follow camera where trees and people are cut away,
// so nothing between the lens and Miles can fill the screen.
export const nearFade = { value: 0 }
export const follow = { value: undefined as Camera | undefined }
const solid = { value: 0 }
const girth = .4, fadeLength = 1.8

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
  shader.uniforms.fadeBehind = behind
  if (root) shader.uniforms.standingRoot = { value: root }
  shader.vertexShader = (root ? 'uniform mat4 standingRoot;\n' : '') + 'varying vec3 fadeRoot; varying float fadeGirth;\n' + shader.vertexShader.replace('#include <project_vertex>', `
    #include <project_vertex>
    vec4 standing = vec4(0., 0., 0., 1.);
    fadeGirth = 0.;
    #ifdef USE_INSTANCING
      fadeGirth = ${girth.toFixed(1)};
      standing = instanceMatrix * standing;
    #endif
    fadeRoot = (${root ? 'viewMatrix * standingRoot' : 'modelViewMatrix'} * standing).xyz;
  `)
  shader.fragmentShader = '#ifdef FADING\nuniform sampler2D fadeBehind;\n#endif\nuniform float nearFade; varying vec3 fadeRoot; varying float fadeGirth; float fadeAlpha = 1.;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
    #include <clipping_planes_fragment>
    if (nearFade > 0.) {
      vec3 up = viewMatrix[1].xyz, point = -vViewPosition, limb = point - fadeRoot;
      vec3 level = normalize(vec3(0., 0., -1.) + up.z * up);
      float rise = dot(limb, up);
      bool body = rise < 2.2 && length(limb - rise * up) < 1.3;
      if (!body && dot(point, level) < nearFade) discard;
      float ahead = dot(body || fadeGirth > 0. ? fadeRoot : point, level) - fadeGirth;
      if (fadeGirth > 0.) {
        fadeAlpha = smoothstep(nearFade, nearFade + ${fadeLength.toFixed(1)}, ahead);
        #ifdef OPAQUE
          if (fadeAlpha < 1.) discard;
        #else
          if (fadeAlpha < .02) discard;
        #endif
      } else {
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (smoothstep(.96, 1., ahead / nearFade) <= grain) discard;
      }
    }
    #ifdef FADING
      if (fadeAlpha == 1.) discard;
    #endif
  `).replace('#include <opaque_fragment>', `
    #include <opaque_fragment>
    #if !defined(OPAQUE) && !defined(FADING)
      gl_FragColor.a *= fadeAlpha;
    #endif
  `).replace('#include <dithering_fragment>', `
    #include <dithering_fragment>
    #ifdef FADING
      // Mixed by ratio, as the eye sees it, not by sum: before exposure the
      // sky is ten times brighter than bark and would wash a blended trunk out.
      vec4 behind = texture2D(fadeBehind, gl_FragCoord.xy / vec2(textureSize(fadeBehind, 0)));
      vec3 lit = log(max(gl_FragColor.rgb, 0.) + .001), back = log(max(behind.rgb, 0.) + .001);
      gl_FragColor = vec4(exp(mix(back, lit, fadeAlpha)) - .001, fadeAlpha < .5 ? behind.a : gl_FragColor.a);
    #endif
  `)
}

// Give a tree's material a twin that draws the tree only while it fades, over
// a copy of the frame behind it. Solid trees stay opaque, so everything behind
// the fading one is already drawn.
export function fadeWhole(material: Material) {
  const { userData } = material
  if (userData.ghost) return
  material.userData = {}
  const ghost = material.clone()
  material.userData = userData
  ghost.transparent = true
  ghost.blending = NoBlending
  ghost.forceSinglePass = true
  ghost.defines = { ...ghost.defines, FADING: '' }
  ghost.onBeforeCompile = material.onBeforeCompile
  const mask = ghost.clone()
  mask.colorWrite = false
  mask.defines = ghost.defines
  mask.onBeforeCompile = material.onBeforeCompile
  ghost.userData.mask = mask
  userData.ghost = ghost
}

const behind = { value: null as Texture | null }
const copies = new WeakMap<object, { frame: number, texture: FramebufferTexture }>()
const size = new Vector2()

// Each pixel takes one ghost, the nearest, so one copy a frame serves them all.
function copyBehind(gl: WebGLRenderer) {
  const target = gl.getRenderTarget()
  if (target) size.set(target.width, target.height)
  else gl.getDrawingBufferSize(size)
  let copy = copies.get(target ?? gl)
  if (!copy || copy.texture.image.width !== size.x || copy.texture.image.height !== size.y) {
    copy?.texture.dispose()
    copy = { frame: -1, texture: new FramebufferTexture(size.x, size.y) }
    copy.texture.type = target?.texture.type ?? UnsignedByteType
    copies.set(target ?? gl, copy)
  }
  behind.value = copy.texture
  if (copy.frame === gl.info.render.frame) return
  copy.frame = gl.info.render.frame
  gl.copyFramebufferToTexture(copy.texture)
}

const root = new Vector3(), eye = new Vector3(), level = new Vector3()

// The solid mesh wakes its ghost for the next frame, a metre before it is needed.
export function ghostOf(mesh: InstancedMesh, material: Material) {
  const ghost = new InstancedMesh(mesh.geometry, material, mesh.count)
  ghost.instanceMatrix = mesh.instanceMatrix
  ghost.receiveShadow = true
  ghost.renderOrder = 3 // After glass and water, so they still show through the tree.
  ghost.visible = false
  // Depth first, so a limb's buried end doesn't show through the trunk.
  const mask = new InstancedMesh(mesh.geometry, material.userData.mask, mesh.count)
  mask.instanceMatrix = mesh.instanceMatrix
  mask.renderOrder = 2.5
  ghost.add(mask)
  ghost.onBeforeRender = copyBehind
  mesh.onBeforeRender = (_gl, _scene, camera) => {
    // Mirrors and other passes leave the ghost as the follow camera set it.
    if (camera !== follow.value) return
    ghost.visible = false
    if (!nearFade.value) return
    eye.setFromMatrixPosition(camera.matrixWorld)
    camera.getWorldDirection(level).setY(0).normalize()
    for (let i = 0; i < mesh.count && !ghost.visible; i++) {
      root.fromArray(mesh.instanceMatrix.array, i * 16 + 12).applyMatrix4(mesh.matrixWorld)
      const ahead = root.sub(eye).dot(level) - girth - nearFade.value
      ghost.visible = ahead > -1 && ahead < fadeLength + 1
    }
  }
  return ghost
}
