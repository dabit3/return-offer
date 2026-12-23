import * as T from 'three'
import { fringeName, playerModels, type Assets, type Character } from './assets'
import { mendJacket, pressCoat } from './coat'

// Where each repair goes in the cloth shader that assets.ts writes.
export const seams = {
  creases: 'float sleeve = smoothstep(.22,.32,abs(cloth.x));',
  dye: 'if (vViewPosition.z < 6.5) {',
  sheen: 'vec3 nap = 0.12 + 0.42*sqrt(diffuseColor.rgb);',
}

const creases: Partial<Record<Character, string>> = {
  kim: `float pressed = smoothstep(.02,.08,-cloth.z) * (1.-smoothstep(.2,.27,abs(cloth.x))) *
        smoothstep(.02,.1,cloth.y) * (1.-smoothstep(.62,.7,cloth.y));
      normal = normalize(mix(normal,nonPerturbedNormal*faceDirection,pressed));`,
  max: `float mended = (1.-smoothstep(.8,1.,length((cloth.xy-vec2(0.,.59))/vec2(.17,.15)))) * smoothstep(.02,.05,-cloth.z);
      if (mended > 0.) normal = mended < 1. ? normalize(mix(normal,nonPerturbedNormal,mended)) : nonPerturbedNormal;`,
}

// Max's scan bled flecks of the white jacket into the leggings, tinted
// the yoke, and left a scrap of blue on a sleeve.
const leggings = `
      float leggings = (1.-smoothstep(.058,.066,cloth.y)) * smoothstep(-.74,-.7,cloth.y) * step(abs(cloth.x),.3);
      float yoke = smoothstep(.46,.52,cloth.y) * (1.-smoothstep(-.04,0.,cloth.z)) * (1.-smoothstep(.69,.7,cloth.y));
      yoke = max(yoke, fabricMask * smoothstep(1.3,1.7,diffuseColor.b/max(diffuseColor.r,.01)) * step(.05,cloth.y));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.58,.67,.65),yoke);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.018,.018,.021),leggings * smoothstep(.024,.04,diffuseColor.g));`

function repair(material: T.MeshStandardMaterial, name: Character) {
  const weave = material.onBeforeCompile
  // The shader's text differs for scans that need repairs.
  material.customProgramCacheKey = () => 'fabric' + (['kim', 'max'].includes(name) ? name : '')
  material.onBeforeCompile = function (shader, renderer) {
    weave.call(this, shader, renderer)
    if (name === 'lou') shader.uniforms.cut.value.z = -.44
    shader.fragmentShader = shader.fragmentShader
      .replace(seams.creases, `${creases[name] ?? ''}
      // Creased cloth can wind backwards while its normal still faces out.
      if (!gl_FrontFacing && dot(vNormal,vViewPosition) > 0.) normal = -normal;
      ${seams.creases}`)
      .replace(seams.dye, `${name === 'max' ? leggings : ''}
      // Dark trousers were scanned as smooth as leather.
      float dull = fabricMask * (1.-smoothstep(${name === 'max' ? '.055' : '-.01'},.07,cloth.y)) * (1.-smoothstep(.02,.12,diffuseColor.g));
      roughnessFactor = mix(roughnessFactor,max(roughnessFactor,.84),dull);
      ${seams.dye}`)
      .replace(seams.sheen, `reflectedLight.directSpecular *= 1.-.45*dull;
      reflectedLight.indirectSpecular *= 1.-.35*dull;
      ${seams.sheen}`)
  }
}

// Visual only. The replay worker bundles assets.ts, so repairs there would
// change the build that verified scores are tied to.
export function tailor(models: Assets['models']) {
  for (const name of playerModels) {
    const repaired = new Set<T.Material>()
    models[name].scene.traverse(node => {
      if (!(node instanceof T.SkinnedMesh)) return
      const { material, geometry } = node
      if (['Strands', fringeName, 'Face'].includes(material.name)) return
      if (!repaired.has(material)) {
        repaired.add(material)
        repair(material, name)
      }
      if (material.name !== 'Material_0') return
      if (name === 'kim') {
        // Inside faces of the crossed back panels show through as flakes.
        material.side = T.FrontSide
        material.shadowSide = T.DoubleSide
      }
      // The crowd version shares these vertices.
      if (node.name === 'crowd') return
      if (name === 'kim') pressCoat(geometry)
      if (name === 'max') mendJacket(geometry)
    })
  }
}
