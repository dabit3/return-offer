import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { fetchAsset } from './city'
import { materialScan, relief } from './patina'

const formats = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

// The body scans share a normalised bind pose (-1 at the soles, 1 at
// the crown). Project the weave before skinning so folds carry the fibres
// along when a sleeve bends. Keep exposed forearms and legs clear.
function fabric(material: T.MeshStandardMaterial, name: Character, sheet: T.Texture) {
  const jersey = ['miles', 'gabe', 'dev', 'juno', 'max', 'joy', 'snatcher'].includes(name)
  const shorts = ['joy', 'kyle', 'otto'].includes(name)
  const cuff = name === 'otto' ? .38 : ['gabe', 'dev'].includes(name) ? .288 : .57
  const cut = new T.Vector4(jersey ? 1 : name === 'asha' ? 2 : 0,
    ['miles', 'priya', 'gabe', 'toni', 'isaac', 'carmen'].includes(name) ? 2 : 0,
    shorts ? -.313 : -.875, cuff)
  material.onBeforeCompile = function (shader) {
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
      float sleeve = smoothstep(.22,.32,abs(cloth.x));
      float fabricMask = (1.-smoothstep(cut.w-.035,cut.w,abs(cloth.x))) *
        smoothstep(cut.z,cut.z+.04,cloth.y) *
        (1.-smoothstep(.54,.68,cloth.y)*(1.-smoothstep(.09,.17,abs(cloth.x))));
      float visibleWeave = fabricMask * (1. - smoothstep(2.,6.,vViewPosition.z));
      ${tone ? `float torso = smoothstep(-.05,.05,cloth.y) * (1.-smoothstep(.32,.42,cloth.y)) *
        (1.-smoothstep(.17,.28,abs(cloth.x)));
      float clothShade = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
      diffuseColor.rgb = mix(diffuseColor.rgb,clothShade * clothingTone.rgb,torso * clothingTone.a);` : ''}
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

// Each lock has a scalp normal and a pigment baked into its vertices. The
// front and back of a curl share the same light direction and soft rim.
function strands(material: T.MeshStandardMaterial, atlas: T.Texture) {
  material.map = atlas
  material.alphaTest = 0.53
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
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

export async function texture(path: string, repeat = false, srgb = false, anisotropy = 1) {
  // Decode the large atlases while the rest of the city downloads. WebGL ignores
  // flipY and premultiplyAlpha on ImageBitmap, so apply them during decode.
  const response = await fetchAsset(path)
  const image = await createImageBitmap(await response.blob(), {
    imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  })
  const tex = new T.Texture(image)
  tex.needsUpdate = true
  tex.addEventListener('dispose', () => image.close())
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

function collectMaterialTextures(material: T.Material, out: Set<T.Texture>) {
  const record = material as unknown as Record<string, unknown>
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
    const tex = record[key]
    if (tex instanceof T.Texture) out.add(tex)
  }
}

function uploadAndRelease(textures: Iterable<T.Texture>, upload: (map: T.Texture) => void) {
  const bitmaps = new Set<ImageBitmap>()
  for (const tex of textures) {
    upload(tex)
    const image = tex.image
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) bitmaps.add(image)
  }
  for (const bitmap of bitmaps) bitmap.close()
}

export class Assets {
  static readonly total = models.length + art.length
  textures = {} as Record<Art, T.Texture>
  models = {} as Record<Asset, Pick<GLTF, 'scene' | 'animations'>>
  private loading = new Map<Asset, Promise<void>>()
  private upload?: (map: T.Texture) => void
  region!: T.Texture
  peninsula!: T.Texture
  map = new Image()
  devinLogo = new Image()
  private readonly prefix: string

  constructor(compact = false) {
    this.prefix = compact ? 'mobile/' : ''
  }

  artTexture(name: Art | 'saltmarsh', repeat: boolean, srgb: boolean, anisotropy: number) {
    return texture(this.prefix + 'art/' + name + '.webp', repeat, srgb, anisotropy)
  }

  loadModel(name: Asset) {
    if (this.models[name]) return Promise.resolve()
    const pending = this.loading.get(name)
    if (pending) return pending
    const request = formats.loadAsync(import.meta.env.BASE_URL + this.prefix + 'models/' + name + '.glb').then(model => {
      const textures = new Set<T.Texture>()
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
          for (const mat of node.material) {
            if ('map' in mat && mat.map) mat.map.anisotropy = 4
            collectMaterialTextures(mat, textures)
          }
        } else {
          if (node.material.map) node.material.map.anisotropy = 4
          collectMaterialTextures(node.material, textures)
        }
      })
      if (this.upload && textures.size) uploadAndRelease(textures, this.upload)
      this.models[name] = { scene: model.scene, animations: model.animations }
    }).finally(() => this.loading.delete(name))
    this.loading.set(name, request)
    return request
  }

  async load(onProgress: () => void, upload: (map: T.Texture) => void) {
    this.upload = upload
    this.map.src = import.meta.env.BASE_URL + this.prefix + 'city/map.png'
    this.devinLogo.src = import.meta.env.BASE_URL + 'art/devin.svg'
    // Bound concurrent image and GLB decoding so peak startup RAM stays low,
    // and close decoded ImageBitmaps immediately after uploading to WebGL.
    const artTasks: (() => Promise<void>)[] = [
      ...art.map(name => async () => {
        const srgb = !['noise', 'grit', 'pacific', 'swell', 'vinyl', 'relief', 'foam', 'pits', 'reef',
          'patina', 'groundgrain', 'textiles', 'tread'].includes(name)
        const repeat = !['grove', 'blocks', 'strands', 'foundations', 'branches', 'mulch', 'planeleaf',
          'curbstone', 'interiors', 'concern', 'offices', 'foyers', 'shops', 'patina', 'apartments',
          'groundgrain', 'utilities', 'textiles', 'tread', 'reef'].includes(name)
        const tex = await this.artTexture(name, repeat, srgb, srgb ? 8 : 2)
        upload(tex)
        if (name !== 'pacific') releaseBitmap(tex)
        this.textures[name] = tex
        onProgress()
      }),
      async () => {
        this.region = await texture('city/region.png')
        upload(this.region)
        releaseBitmap(this.region)
      },
      async () => {
        this.peninsula = await texture(this.prefix + 'city/peninsula.webp', false, true, 4)
        upload(this.peninsula)
        releaseBitmap(this.peninsula)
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
      this.models[name].scene.traverse(node => {
        if (!(node instanceof T.SkinnedMesh)) return
        if (node.material.name === 'Strands') strands(node.material, atlas)
        else if (node.material.name !== 'Face') fabric(node.material, name, this.textures.textiles)
      })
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
