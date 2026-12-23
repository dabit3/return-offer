import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { fetchAsset } from './city'
import { mendJacket, pressCoat } from './coat'
import type { Sound } from './sound'
import { fadeNear, fadeWhole } from './near-fade'
import { materialScan, relief } from './patina'

const formats = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser => {
  // Keep browser-managed image sources so Three can lazily upload them again
  // after context restoration without pinning decoded ImageBitmaps in RAM.
  parser.textureLoader = new T.TextureLoader(parser.options.manager).setCrossOrigin(parser.options.crossOrigin)
  return { name: 'RestorableTextures' }
})

// The body scans share a normalised bind pose (-1 at the soles, 1 at
// the crown). Project the weave before skinning so folds carry the fibres
// along when a sleeve bends. Keep exposed forearms and legs clear.
function fabric(material: T.MeshStandardMaterial, name: Character, sheet: T.Texture) {
  const jersey = ['miles', 'gabe', 'dev', 'juno', 'max', 'joy', 'snatcher'].includes(name)
  const shorts = ['joy', 'kyle', 'otto'].includes(name)
  const cuff = name === 'otto' ? .38 : ['gabe', 'dev'].includes(name) ? .288 : .57
  const cut = new T.Vector4(jersey ? 1 : name === 'asha' ? 2 : 0,
    ['miles', 'priya', 'gabe', 'toni', 'isaac', 'carmen'].includes(name) ? 2 : 0,
    shorts ? -.313 : name === 'lou' ? -.44 : -.875, cuff)
  // The shader's text differs for scans that need repairs.
  material.customProgramCacheKey = () => 'fabric' + (['kim', 'max'].includes(name) ? name : '')
  material.onBeforeCompile = function (shader) {
    fadeNear(shader, name === 'miles')
    const tone = this.userData.clothingTone as T.Vector4 | undefined
    shader.uniforms.textiles = { value: sheet }
    shader.uniforms.cut = { value: cut }
    if (tone) shader.uniforms.clothingTone = { value: tone }
    const varyings = 'varying vec3 cloth; varying vec3 panels;\n'
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      cloth = position;
      vec3 alignment = normal * normal;
      alignment *= alignment;
      panels = alignment / max(.0001, dot(alignment, vec3(1.)));
    `)
    shader.fragmentShader = varyings + materialScan + relief + `
      uniform sampler2D textiles;
      uniform vec4 cut;
      ${tone ? 'uniform vec4 clothingTone;' : ''}
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      ${name === 'kim' ? `float pressed = smoothstep(.02,.08,-cloth.z) * (1.-smoothstep(.2,.27,abs(cloth.x))) *
        smoothstep(.02,.1,cloth.y) * (1.-smoothstep(.62,.7,cloth.y));
      normal = normalize(mix(normal,nonPerturbedNormal*faceDirection,pressed));` : ''}
      ${name === 'max' ? `float mended = (1.-smoothstep(.8,1.,length((cloth.xy-vec2(0.,.59))/vec2(.17,.15)))) * smoothstep(.02,.05,-cloth.z);
      if (mended > 0.) normal = mended < 1. ? normalize(mix(normal,nonPerturbedNormal,mended)) : nonPerturbedNormal;` : ''}
      // Creased cloth can wind backwards while its normal still faces out.
      if (!gl_FrontFacing && dot(vNormal,vViewPosition) > 0.) normal = -normal;
      float sleeve = smoothstep(.22,.32,abs(cloth.x));
      float fabricMask = (1.-smoothstep(cut.w-.035,cut.w,abs(cloth.x))) *
        smoothstep(cut.z,cut.z+.04,cloth.y) *
        (1.-smoothstep(.54,.68,cloth.y)*(1.-smoothstep(.09,.17,abs(cloth.x))));
      float visibleWeave = fabricMask * (1. - smoothstep(2.,6.,vViewPosition.z));
      ${tone ? `float torso = smoothstep(-.05,.05,cloth.y) * (1.-smoothstep(.32,.42,cloth.y)) *
        (1.-smoothstep(.17,.28,abs(cloth.x)));
      float clothShade = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
      diffuseColor.rgb = mix(diffuseColor.rgb,clothShade * clothingTone.rgb,torso * clothingTone.a);` : ''}
      ${name === 'max' ? `// Her scan bled flecks of the white jacket into the leggings, tinted
      // the yoke, and left a scrap of blue on a sleeve.
      float leggings = smoothstep(.066,.058,cloth.y) * smoothstep(-.74,-.7,cloth.y) * step(abs(cloth.x),.3);
      float yoke = smoothstep(.46,.52,cloth.y) * smoothstep(0.,-.04,cloth.z) * (1.-smoothstep(.69,.7,cloth.y));
      yoke = max(yoke, fabricMask * smoothstep(1.3,1.7,diffuseColor.b/max(diffuseColor.r,.01)) * step(.05,cloth.y));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.58,.67,.65),yoke);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.018,.018,.021),leggings * smoothstep(.024,.04,diffuseColor.g));` : ''}
      // Dark trousers were scanned as smooth as leather.
      float dull = fabricMask * smoothstep(.07,${name === 'max' ? '.055' : '-.01'},cloth.y) * (1.-smoothstep(.02,.12,diffuseColor.g));
      roughnessFactor = mix(roughnessFactor,max(roughnessFactor,.84),dull);
      if (vViewPosition.z < 6.5) {
        // Oxford, jersey and twill occupy the upper row of the sheet.
        float pants = step(cloth.y,-.017) * (1.-step(.5,sleeve));
        float weave = mix(cut.x,cut.y,pants);
        vec2 cell = vec2(weave,1.);
        vec3 st = cloth * 5.17;
        float fleck = dot(panels, vec3(scan(textiles,cell,st.zy).r,
          scan(textiles,cell,st.xz).r,scan(textiles,cell,st.xy).r)) - .5;
        float pile = smoothstep(.34,.72,roughnessFactor);
        float thread = fleck * visibleWeave * (.42+.58*pile);
        normal = grainNormal(-vViewPosition,normal,thread*.00086);
        roughnessFactor = clamp(roughnessFactor + thread*.39,.21,.98);
        diffuseColor.rgb *= 1. + thread*1.13;
      }
    `).replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      float edge = pow(1.-clamp(dot(geometryViewDir,normal),0.,1.),3.) * fabricMask;
      reflectedLight.directSpecular *= 1.-.45*dull;
      reflectedLight.indirectSpecular *= 1.-.35*dull;
      vec3 nap = 0.12 + 0.42*sqrt(diffuseColor.rgb);
      reflectedLight.indirectSpecular += edge*nap*vec3(0.067,0.083,0.11);
      #if NUM_SUN_LIGHTS == 1 && NUM_DIR_LIGHTS == 0
        float grazing = smoothstep(-0.24,0.38,dot(normal,directLight.direction));
        float backlit = smoothstep(0.12,0.94,-dot(geometryViewDir,directLight.direction));
        reflectedLight.directSpecular += nap * directLight.color * edge * grazing * (0.11+0.59*backlit);
      #endif
    `)
  }
}

export const fringeName = 'StrandFringe'
const strandCutoff = 0.53

// Each lock has a scalp normal and a pigment baked into its vertices. The
// front and back of a curl share the same light direction and soft rim.
function strands(material: T.MeshStandardMaterial, name: Character, atlas: T.Texture, fringe = false) {
  material.map = atlas
  material.alphaTest = fringe ? 0 : strandCutoff
  material.onBeforeCompile = shader => {
    fadeNear(shader, name === 'miles')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <alphamap_fragment>', fringe ? `
        #include <alphamap_fragment>
        if (diffuseColor.a >= ${strandCutoff} || diffuseColor.a < .06) discard;
        diffuseColor.a = smoothstep(.06, ${strandCutoff}, diffuseColor.a);
      ` : '#include <alphamap_fragment>')
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        #if NUM_SUN_LIGHTS == 1 && NUM_DIR_LIGHTS == 0
          float rim = 1.0 - abs(dot(normal, geometryViewDir));
          float transmission = smoothstep(-0.85, 0.0, dot(normal, directLight.direction));
          vec3 strand = sqrt(diffuseColor.rgb);
          reflectedLight.directSpecular *= 0.33;
          reflectedLight.directDiffuse += directLight.color * strand * transmission * (0.018 + rim*rim*0.12);
        #endif
      `)
  }
}

// Without multisampling the cutout leaves stair-stepped curls. Blend the
// thin tips that fall below the cutoff in a second pass on the same skin.
function strandFringe(hair: T.SkinnedMesh, name: Character, atlas: T.Texture) {
  const material = (hair.material as T.MeshStandardMaterial).clone()
  material.name = fringeName
  material.transparent = true
  material.depthWrite = false
  // Split passes flip back-face normals differently from the opaque locks.
  material.forceSinglePass = true
  strands(material, name, atlas, true)
  material.customProgramCacheKey = () => fringeName
  const fringe = new T.SkinnedMesh(hair.geometry, material)
  fringe.name = fringeName
  fringe.position.copy(hair.position)
  fringe.quaternion.copy(hair.quaternion)
  fringe.scale.copy(hair.scale)
  fringe.bind(hair.skeleton, hair.bindMatrix)
  fringe.boundingSphere = hair.boundingSphere
  fringe.renderOrder = 1
  fringe.receiveShadow = true
  hair.parent!.add(fringe)
}

export async function texture(path: string, repeat = false, srgb = false, anisotropy = 1) {
  // Decode the large atlases while the rest of the city downloads. WebGL ignores
  // flipY and premultiplyAlpha on ImageBitmap, so apply them during decode.
  const response = await fetchAsset(path)
  const image = await createImageBitmap(await response.blob(), {
    imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  })
  const tex = new T.Texture(image)
  tex.needsUpdate = true
  tex.addEventListener('dispose', () => releaseBitmap(tex))
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = anisotropy
  return tex
}

export const crowd = [
  'casey', 'dev', 'blake', 'juno', 'kyle', 'max', 'toni', 'mei',
  'lou', 'asha', 'carmen', 'otto', 'kim', 'isaac', 'joy', 'nik',
] as const
export const playerModels = ['miles', 'priya', 'gabe', 'earl', 'snatcher', ...crowd] as const
export type Character = typeof playerModels[number]
export const cars = ['car', 'sedan', 'van', 'coupe', 'wagon', 'hatch', 'pickup', 'bus'] as const
export type Car = typeof cars[number]
const props = [
  'lamp', 'rock', 'bench', 'bush', 'gpu', 'lion', 'vc', 'drone', 'chair', 'cart', 'desk',
  'yacht', 'trawler', 'gull', 'buoy', 'ferry', 'cone', 'speaker', 'meter', 'crate', 'server',
  'bike', 'bin', 'hydrant', 'scooter', 'railing', 'stand', 'tent',
  'cafe', 'canopy', 'parkbench', 'kiosk', 'foodtruck', 'parcel', 'paper',
  'box', 'mail', 'busstop', 'fruit', 'pallet', 'chalk', 'trash', 'signal',
  'eucalyptus', 'sycamore', 'cypress', 'palmtree', 'sedge', 'pcc', 'cable',
  'hillcedar', 'laurel', 'ficus', 'pccchair', 'farebox', 'gripbrake',
  'gripstand', 'canopystop', 'wharfspan', 'station',
  'hauler', 'packing', 'dispenser', 'copier', 'steering', 'driverduck',
  'studiochair', 'swag', 'monstera', 'recordcase', 'fieldrecorder', 'plunge', 'floorlamp', 'housebench',
  'shake', 'smoothie', 'vitamins', 'gymbag', 'gymfan', 'chalkbag', 'cubbies', 'daypack',
  'pomodoro', 'ravioli', 'marigolds', 'tablelinen', 'breadbasket', 'citron', 'osteriachair', 'rosemary',
] as const
export type Landmark = 'rotunda' | 'corinthian' | 'colonnade' | 'cityhall' | 'conservatory' | 'windmill'
  | 'coittower' | 'gate' | 'ferryclock' | 'postcard' | 'mission'
  | 'mute-swan' | 'mallard' | 'lagoonwillow' | 'azalea' | 'bulrush' | 'urn' | 'frieze' | 'stones'
  | 'pavilion' | 'marketstall' | 'sunshade' | 'basilica' | 'pigeon'
  | 'dewey' | 'blueflowers' | 'parterre' | 'benchiron' | 'fanpalm' | 'pavementlamp'
  | 'marketflowers' | 'potted'
  | 'olivetree' | 'bikecommute' | 'paperbacks' | 'booktote' | 'coldbrew' | 'lavenders'
  | 'headland' | 'outcrop' | 'stack' | 'riprap' | 'cliffhouse' | 'sealrocks'
  | 'warminghut'
  | 'fortpoint'
export type Prop = typeof props[number] | Landmark
const models = [...playerModels, ...cars, ...props, 'palm', 'handset'] as const
type Asset = typeof models[number] | Landmark
const art = [
  'street', 'walk', 'dune', 'turf', 'cliff', 'grit', 'noise', 'grove', 'blocks', 'foundations', 'pacific',
  'datafloor', 'portwall', 'piershed', 'arcade', 'boardwalk', 'swell', 'stonewall', 'vinyl', 'seatads', 'oak', 'strands',
  'loftbrick', 'flatweave', 'missionprint', 'wallply', 'gymprint', 'chicago', 'saltlake',
  'intonaco', 'linadining', 'tavernfloor', 'linalamp', 'branches', 'mulch', 'planeleaf', 'curbstone', 'interiors', 'concern',
  'chert', 'relief', 'offices', 'foyers', 'foam', 'brine', 'pits', 'reef',
  'shops', 'patina', 'apartments', 'groundgrain', 'utilities', 'textiles', 'tread',
] as const
type Art = typeof art[number]

export function releaseBitmap(tex: T.Texture) {
  const image = tex.image
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close()
}

export async function runPool<Item>(
  items: readonly Item[],
  concurrency: number,
  worker: (item: Item) => Promise<void>,
) {
  let cursor = 0
  const runners = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: runners }, async () => {
    while (cursor < items.length) {
      const next = items[cursor++]
      await worker(next)
    }
  }))
}

async function imageTexture(path: string, repeat = false, srgb = false, anisotropy = 1) {
  const image = new Image()
  image.src = import.meta.env.BASE_URL + path
  await image.decode()
  const tex = new T.Texture(image)
  tex.needsUpdate = true
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = anisotropy
  return tex
}

export class Assets {
  static readonly total = models.length + art.length
  textures = {} as Record<Art, T.Texture<HTMLImageElement>>
  models = {} as Record<Asset, Pick<GLTF, 'scene' | 'animations'>>
  private loading = new Map<Asset, Promise<void>>()
  region!: T.Texture
  peninsula!: T.Texture
  map = new Image()
  devinLogo = new Image()
  private readonly prefix: string

  constructor(compact = false, readonly speech?: Pick<Sound, 'line' | 'mouthShape' | 'remark'>) {
    this.prefix = compact ? 'mobile/' : ''
  }

  artTexture(name: Art | 'saltmarsh', repeat: boolean, srgb: boolean, anisotropy: number) {
    return imageTexture(this.prefix + 'art/' + name + '.webp', repeat, srgb, anisotropy)
  }

  loadModel(name: Asset) {
    if (this.models[name]) return Promise.resolve()
    const pending = this.loading.get(name)
    if (pending) return pending
    const request = formats.loadAsync(import.meta.env.BASE_URL + this.prefix + 'models/' + name + '.glb').then(model => {
      model.scene.updateMatrixWorld(true)
      model.scene.traverse(node => {
        if (!(node instanceof T.Mesh)) return
        node.castShadow = true
        node.receiveShadow = true
        if (node instanceof T.SkinnedMesh) {
          // The GLB stores vertices in bind space. Bound the animated pose
          // in metres, then convert to the mesh's local joint coordinates.
          // Miles needs extra room for his dive and fall animations.
          node.boundingSphere = new T.Sphere(new T.Vector3(0, 0.92, 0), name === 'miles' ? 2.2 : 1.55)
            .applyMatrix4(node.matrixWorld.clone().invert())
        }
        if (Array.isArray(node.material)) {
          for (const mat of node.material) if ('map' in mat && mat.map) mat.map.anisotropy = 4
        } else if (node.material.map) node.material.map.anisotropy = 4
        if (name === 'olivetree' || name === 'lagoonwillow') {
          node.material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => fadeNear(shader)
          fadeWhole(node.material)
        }
      })
      this.models[name] = { scene: model.scene, animations: model.animations }
    }).finally(() => this.loading.delete(name))
    this.loading.set(name, request)
    return request
  }

  async load(onProgress: () => void) {
    this.map.src = import.meta.env.BASE_URL + this.prefix + 'city/map.png'
    this.devinLogo.src = import.meta.env.BASE_URL + 'art/devin.svg'
    // Bound concurrent decoding and leave GPU uploads to the scenes that use the textures.
    const artTasks: (() => Promise<void>)[] = [
      ...art.map(name => async () => {
        const srgb = !['noise', 'grit', 'pacific', 'swell', 'vinyl', 'relief', 'foam', 'pits', 'reef',
          'patina', 'groundgrain', 'textiles', 'tread'].includes(name)
        const repeat = !['grove', 'blocks', 'strands', 'foundations', 'branches', 'mulch', 'planeleaf',
          'curbstone', 'interiors', 'concern', 'offices', 'foyers', 'shops', 'patina', 'apartments',
          'groundgrain', 'utilities', 'textiles', 'tread', 'reef'].includes(name)
        this.textures[name] = await this.artTexture(name, repeat, srgb, srgb ? 8 : 2)
        onProgress()
      }),
      async () => {
        this.region = await imageTexture('city/region.png')
      },
      async () => {
        this.peninsula = await imageTexture(this.prefix + 'city/peninsula.webp', false, true, 4)
      },
    ]
    const modelTasks: (() => Promise<void>)[] = models.map(name => async () => {
      await this.loadModel(name)
      onProgress()
    })
    await Promise.all([
      runPool(artTasks, 5, task => task()),
      runPool(modelTasks, 10, task => task()),
      this.map.decode(),
      this.devinLogo.decode(),
    ])
    const atlas = this.textures.strands
    for (const name of playerModels) {
      const hair: T.SkinnedMesh[] = []
      this.models[name].scene.traverse(node => {
        if (!(node instanceof T.SkinnedMesh)) return
        if (node.material.name === 'Strands') {
          strands(node.material, name, atlas)
          hair.push(node)
        } else if (node.material.name !== 'Face') fabric(node.material, name, this.textures.textiles)
        if (name === 'kim' && node.material.name === 'Material_0') {
          // Inside faces of the crossed back panels show through as flakes.
          node.material.side = T.FrontSide
          node.material.shadowSide = T.DoubleSide
          if (node.name !== 'crowd') pressCoat(node.geometry)
        }
        // The crowd version shares these vertices.
        if (name === 'max' && node.material.name === 'Material_0' && node.name !== 'crowd') mendJacket(node.geometry)
      })
      for (const mesh of hair) strandFringe(mesh, name, atlas)
    }
  }

  character(name: Character, clothing?: number) {
    const model = cloneSkeleton(this.models[name].scene)
    if (clothing !== undefined) {
      const materials = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
      const tone = new T.Color(clothing)
      model.traverse(node => {
        if (!(node instanceof T.SkinnedMesh) || node.material.name !== 'Material_0') return
        const source = node.material as T.MeshStandardMaterial
        let material = materials.get(source)
        if (!material) {
          material = source.clone()
          material.onBeforeCompile = source.onBeforeCompile
          material.customProgramCacheKey = () => source.customProgramCacheKey() + ':streetwear'
          material.userData.clothingTone = new T.Vector4(tone.r, tone.g, tone.b, 0.73)
          materials.set(source, material)
        }
        node.material = material
      })
    }
    const portrait = model.getObjectByName('portrait')
    const pedestrian = model.getObjectByName('pedestrian')
    if (portrait && pedestrian) {
      // Both levels share the same joint hierarchy and vertex attributes.
      const lod = new T.LOD()
      portrait.parent!.add(lod)
      lod.addLevel(portrait, 0)
      lod.addLevel(pedestrian, 19, 0.12)
    }
    return model
  }

  // Miles keeps the same outfit when changing between walking, driving
  // and transit. Skeleton clones share their source's clothing material.
  wardrobe() {
    const layers = new Map<T.MeshStandardMaterial, T.Texture>()
    this.models.miles.scene.traverse(node => {
      if (!(node instanceof T.SkinnedMesh) || node.material.name !== 'Material_0') return
      layers.set(node.material, node.material.map)
    })
    return (outfit?: 'chicago' | 'saltlake') => {
      for (const [layer, original] of layers) layer.map = outfit ? this.textures[outfit] : original
    }
  }

  object(name: Prop, size: number, byHeight = false) {
    const group = new T.Group()
    const mesh = this.models[name].scene.clone()
    // Batches extract this index buffer separately. Individual props only
    // use the full mesh, e.g. the meter next to the founder's desk.
    for (const name of ['middle', 'distant']) {
      const level = mesh.getObjectByName(name)
      if (level) level.visible = false
    }
    const box = new T.Box3().setFromObject(mesh)
    const span = box.getSize(new T.Vector3())
    const scale = size / (byHeight ? span.y : Math.max(span.x, span.z))
    const center = box.getCenter(new T.Vector3())
    // Asymmetric crowns can extend metres downwind of the trunk's surveyed position.
    if (mesh.userData.trunkOrigin) center.set(0, 0, 0)
    mesh.position.set(-center.x, -box.min.y, -center.z).multiplyScalar(scale)
    mesh.scale.multiplyScalar(scale)
    group.add(mesh)
    return group
  }
}
