import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Assets } from './assets'
import type { Building, City } from './city'
import type { Collision } from './collision'
import { lombardHomes } from './lombard-block'
import { grantCorner, grantGallery, pagoda } from './grant-avenue'
import { doolanLarson, haightHouse, haightWindows } from './haight-ashbury'
import { roomProjection, paneReflection, type WindowReflection } from './reflection'
import { clamp, distance, randomSource, type Point } from './math'
import { Scenery } from './scenery'
import { podium, pyramid } from './tower-bases'
import { apartmentGlass, openings, sashMap } from './apartments'
import { architecturalPaint, patina } from './patina'
import { bayTrim, windowTrim } from './ironwork'
import { Hardware } from './hardware'
import { roofLayer } from './skylight'
import { ShopSigns, shopStreet } from './shop-signs'
import { theatreLot } from './castro-block'
import { claddingCell, duplicateOutline, namedTower, planRing } from './named-towers'
import type { Crown, NamedTower } from './named-towers'

// Each shop has a single room spanning both windows and the recessed door.
// Indices are one-based, in reading order in the 4x3 interior atlas.
const interiors: Partial<Record<number, number>> = {
  28: 9, 29: 1, 30: 2, 31: 8, 32: 1, 33: 11, 34: 9, 36: 3, 37: 4, 38: 6, 39: 4,
  46: 12, 47: 12, 48: 10, 49: 6, 51: 1, 52: 1, 53: 9, 54: 3, 55: 3, 56: 5,
  58: 7, 59: 8, 61: 2, 62: 7, 89: 2, 93: 2, 97: 2,
}
const doorDepth = 0.24

// Width and height in metres of each repeat in the 3 x 2 office atlas.
// These panels span several storeys, including their spandrels and blinds.
const officesStart = 73
const lobbiesStart = 79
const modules = [
  [35.4, 36], [29, 32], [17.8, 16.4], [27, 16.4], [32, 32], [36, 38],
]

// Group adjacent panes on each floor of the six curtain-wall scans.
const interiorLighting = `
  const vec2 floors[6] = vec2[6](vec2(7,9),vec2(4,8),vec2(3,3),vec2(6,6),vec2(5,8),vec2(5,10));
  vec3 occupiedRoom(float cell, vec2 st, vec3 ray, float range, vec3 paint) {
    bool office = cell >= ${officesStart}. && cell < ${lobbiesStart}.;
    vec2 rooms = office ? floors[int(cell)-${officesStart}] : vec2(1.);
    vec2 panel = st * rooms;
    vec2 id = floor(panel);
    vec3 seed = fract(anchor*.017 + vec3(id,.0)*vec3(.137,.193,1.));
    seed += dot(seed,seed.yzx+24.19);
    vec3 pick = fract((seed.xxy+seed.yzz)*seed.zyx);
    float lit = smoothstep(.44,.94,pick.x+.14*dusk);
    vec3 lamp = mix(vec3(1.,.39,.12),vec3(1.,.75,.46),pick.y);
    if (office) {
      lamp = mix(lamp,vec3(.66,.83,1.),smoothstep(.48,.84,pick.z));
      vec2 span = room.xy/rooms;
      vec2 p = fract(panel)-.5;
      float ceiling = smoothstep(-.33,.38,p.y);
      // Look through a bank of windows into one shared office. Fade to
      // the ceiling gradient before the furniture becomes subpixel.
      if (range < 145. && lit > 0. && min(span.x,span.y) > .01) {
        vec2 uv = roomUV(p*span,span,ray,facadeNormal,0.);
        vec2 tile = pick.y < .28 ? vec2(1,2) : pick.y < .68 ? vec2(2,2) : vec2(2,1);
        vec2 coord = (tile+.02+.96*uv)/vec2(4.,3.);
        vec3 officeColor = textureLod(interiors,coord,max(0.,log2(range*.17))).rgb;
        lamp *= mix(.22+3.1*officeColor,vec3(1.),smoothstep(62.,145.,range));
      }
      lit *= .25 + .57*ceiling;
    }
    float detail = dot(paint,vec3(.3,.6,.1));
    float shade = .24 + min(1.,sqrt(max(0.,detail))*2.);
    return mix(lamp*lit*shade,vec3(.125,.096,.074),smoothstep(175.,510.,range))*dusk;
  }
`

// A footprint's bounding-box centre can sit in an open courtyard. Fit the
// mechanical plant inside the largest inscribed circle of the roof triangles.
function roofSpace(points: T.Vector2[], triangles: number[][]) {
  let x = 0, z = 0, radius = 0
  for (const [i, j, k] of triangles) {
    const a = points[i], b = points[j], c = points[k]
    const u = b.distanceTo(c), v = c.distanceTo(a), w = a.distanceTo(b)
    const perimeter = u + v + w
    const r = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / perimeter
    if (!(r > radius)) continue
    x = (a.x * u + b.x * v + c.x * w) / perimeter
    z = (a.y * u + b.y * v + c.y * w) / perimeter
    radius = r
  }
  return { x, z, radius }
}

const shopInterior = `
  ${roomProjection}
  uniform sampler2D interiors, foyers;
  flat varying vec3 room;
  flat varying vec2 facadeNormal;
  vec3 insideShop(vec3 ray, vec2 st) {
    bool lobby = room.z > 12.;
    vec2 span = vec2(room.x, room.y * (lobby ? 1. : .875));
    vec2 p = (st * room.xy) - span * 0.5;
    float recess = room.z < 0. ? ${doorDepth} : 0.;
    vec2 uv = roomUV(p, span, ray, facadeNormal, recess);
    float id = abs(room.z) - 1.;
    if (lobby) {
      id -= 12.;
      vec2 tile = vec2(mod(id,2.), 1.-floor(id/2.));
      return texture2D(foyers, .5 * (tile + .012 + clamp(uv,0.,1.) * .976)).rgb;
    }
    vec2 origin = vec2(mod(id,4.), 2.-floor(id/4.));
    vec2 coord = (origin + vec2(.008,.016) + clamp(uv,0.,1.) * vec2(.984,.968)) / vec2(4.,3.);
    return texture2D(interiors, coord).rgb;
  }
`

// The street reflection pass shares the same UV layout and cropped shop fronts.
export const sampleFacade = `
  float cell = floor(surface.z + 0.5);
  vec2 st = surface.xy;
  vec2 gradX = dFdx(st), gradY = dFdy(st);
  vec4 face;
  bool housing = cell < 28. || (cell >= 83. && cell < 89.);
  bool wharf = cell >= 40. && cell < 46.;
  float elevation = cell < 28. ? cell : wharf ? cell-12. : cell-49.;
  if (housing || wharf) {
    vec2 dims = vec2(8.,5.);
    vec2 origin = vec2(mod(elevation,8.), 4.-floor(elevation/8.));
    vec2 coords = (origin + .012 + fract(st)*.976)/dims;
    face = textureGrad(facades,coords,gradX/dims,gradY/dims);
  } else if (cell < 64. || cell == 89. || cell == 90.) {
    float id = cell < 40. ? cell-28. : cell < 64. ? cell-34. : cell-59.;
    vec2 dims = vec2(4.,8.);
    vec2 origin = vec2(mod(id,4.),7.-floor(id/4.));
    vec2 coords = (origin + .012 + fract(st)*.976)/dims;
    face = textureGrad(shops,coords,gradX/dims,gradY/dims);
  } else if (cell == 64.) {
    face = vec4(textureGrad(sandstone,st,gradX,gradY).rgb,0.);
  } else if (cell >= ${lobbiesStart}. && cell < 83.) {
    face = vec4(.049,.097,.13,.95);
  } else if (cell >= ${officesStart}. && cell < ${lobbiesStart}.) {
    vec2 origin = vec2(mod(cell-${officesStart}.,3.), 1.-floor((cell-${officesStart}.)/3.));
    vec2 dims = vec2(3.,2.);
    vec2 coords = (origin + .015625 + fract(st)*.96875)/dims;
    face = textureGrad(offices,coords,gradX/dims,gradY/dims);
  } else {
    // Two courses of masonry, two of entrances, then the hardware strip.
    float id = cell >= 91. ? cell - 83. : cell - 65.;
    vec2 dims = vec2(4.,5.);
    vec2 origin = vec2(mod(id,4.), 4.-floor(id/4.));
    vec2 coords = (origin + vec2(.012,.023) + fract(st)*vec2(.976,.954))/dims;
    face = textureGrad(foundations,coords,gradX/dims,gradY/dims);
  }
`

export function facadeMaterial(assets: Assets, windows: WindowReflection, dusk: { value: number }) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
  })
  const sashes = sashMap()
  material.onBeforeCompile = shader => {
    shader.uniforms.dusk = dusk
    shader.uniforms.facades = { value: assets.textures.blocks }
    shader.uniforms.shops = { value: assets.textures.shops }
    shader.uniforms.sashes = { value: sashes }
    shader.uniforms.apartments = { value: assets.textures.apartments }
    shader.uniforms.patina = { value: assets.textures.patina }
    shader.uniforms.offices = { value: assets.textures.offices }
    shader.uniforms.interiors = { value: assets.textures.interiors }
    shader.uniforms.foyers = { value: assets.textures.foyers }
    shader.uniforms.foundations = { value: assets.textures.foundations }
    shader.uniforms.weather = { value: assets.textures.noise }
    shader.uniforms.sandstone = { value: assets.textures.stonewall }
    Object.assign(shader.uniforms, windows.uniforms)
    shader.vertexShader = `
      attribute vec4 tile;
      varying vec3 surface, world;
      flat varying vec3 room;
      flat varying vec2 facadeNormal;
      flat varying vec3 anchor;
    ` + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        surface = vec3(uv, tile.x);
        room = tile.yzw;
        facadeNormal = normal.xz;
        vec2 panel = uv * room.xy;
        anchor = position - vec3(normal.z * panel.x, panel.y, -normal.x * panel.x);
        anchor = floor(anchor * 8. + .5) * .125;
        world = position;
      `)
    shader.fragmentShader = `
      uniform sampler2D facades, shops, foundations, offices, weather, sandstone;
      uniform float dusk;
      ${paneReflection}
      varying vec3 surface;
      varying vec3 world;
      ${shopInterior}
      ${apartmentGlass}
      ${interiorLighting}
      ${patina}
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        ${sampleFacade}
        vec3 wall = face.rgb;
        float glass = smoothstep(0.055,0.94,face.a);
        float range = length(vViewPosition);
        float transmission = room.z == 0. ? 0. : smoothstep(0.22,0.68,face.a)
          * (1.-smoothstep(15.,28.,range)) * (1.-smoothstep(0.86,0.875,st.y));
        if (room.z > 12.) transmission = 1.-smoothstep(38.,90.,range);
        bool roof = dot(facadeNormal,facadeNormal) < .5;
        vec2 metres = roof ? world.xz : vec2(dot(world.xz, vec2(facadeNormal.y,-facadeNormal.x)),world.y);
        bool brick = cell < 2. || cell == 12. || cell == 14. || cell == 40. || cell == 54.
          || cell == 55. || cell == 56. || cell == 83. || cell == 85. || cell == 94.;
        bool timber = cell == 4. || cell == 13. || cell == 84. || (cell >= 16. && cell <= 20.)
          || cell == 25. || cell == 27. || cell == 90. || cell == 91. || cell == 96. || cell == 98.;
        bool concrete = cell == 8. || cell == 41. || (cell >= 64. && cell < 83.) || cell == 97.;
        bool clapboard = cell == 13. || cell == 4. || cell == 84. || cell == 27.
          || cell == 91. || cell == 96. || cell == 98.;
        float materialType = roof ? 5. : brick ? 7. : clapboard ? 3. : timber ? 2. : concrete ? 1. : 0.;
        vec2 period = roof ? vec2(6.) : clapboard ? vec2(2.8,1.35) : timber ? vec2(.74,1.3)
          : brick ? vec2(.92) : vec2(1.72);
        vec3 detail = detailScan(materialType,metres/period);
        vec3 streak = detailScan(6.,metres/vec2(2.41,3.27));
        float wet = texture2D(weather,metres*vec2(.56,.071)).g - .51;
        float dirt = texture2D(weather,metres*.116).g - .51;
        float aged = (detail.g * .92 + detail.b * .27 + wet * .33 + dirt * .45);
        if (roof) wall *= max(.22,1. + detail.g * 1.55);
        wall *= mix(max(.18,1.+aged),1.+streak.b*.44,glass);
        vec3 ray = normalize(world - cameraPosition);
        vec4 flatView = vec4(0.);
        if (housing && glass > .05 && range < 94.) {
          flatView = upstairs(elevation, st, ray, range, wall);
          flatView.a *= glass;
        }
        diffuseColor.rgb *= wall * (1.-.96*transmission) * (1.-flatView.a);
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(clamp(.82 - detail.b*.32, .52,.98),clamp(.176+streak.g*.4,.09,.36),glass);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        float relief = dot(sqrt(face.rgb), vec3(.23,.52,.25));
        float height = relief * (brick ? .019 : .011) + detail.r * (timber ? .0023 : .0041);
        normal = grainNormal(-vViewPosition, normal, mix(height, streak.r * .00018, glass));
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float fresnel = pow(1. - clamp(dot(normal,normalize(vViewPosition)), 0., 1.),3.);
        vec3 environment = (.063+.38*fresnel+.21*max(0.,ray.y))*vec3(.28,.45,.62);
        environment *= mix(vec3(1.),vec3(.24,.35,.6),dusk);
        vec3 outward = transformDirectionByInverseViewMatrix(normal,viewMatrix);
        environment = streetView(world, outward, environment, range, fresnel, glass);
        totalEmissiveRadiance += glass * (environment * (1.-streak.g*.35) + vec3(.013,.012,.01)*streak.b);
        totalEmissiveRadiance += flatView.rgb * flatView.a * (1.-fresnel);
        if (dusk > .001 && glass > .04 && !roof) {
          vec3 indoor = occupiedRoom(cell,st,ray,range,wall);
          totalEmissiveRadiance += indoor * glass * (1.-max(flatView.a,transmission)) * (1.-.7*fresnel);
        }
        if (transmission > 0.001) {
          vec3 inside = insideShop(ray, st);
          vec3 strength = vec3(room.z > 12. ? .55 : .34) + vec3(1.65,1.02,.57)*dusk;
          totalEmissiveRadiance += inside * transmission * strength * (1. - .82*fresnel);
        }
      `)
  }
  const hardware = new T.MeshStandardMaterial({
    map: assets.textures.foundations, metalness: .34, roughness: .46,
  })
  return { walls: material, trim: architecturalPaint(assets.textures.patina), hardware }
}

const walls = [0, 1, 2, 3, 4, 5, 7, 12, 13, 14, 15, 83, 84, 85, 86, 87, 88]
const downtown = [2, 6, 7, 8, 9, 10, 11, 12, 3, 83, 85, 88]
const westSide = [7, 13, 15, 84, 86, 87, 88]
const houses = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27]
const southOfMarket = [0, 1, 2, 6, 9, 10, 12, 14, 83, 85]
const military = [7, 12, 13, 13, 14, 15]
const waterfront = [42, 43, 44, 45]
const shops = [29, 31, 32, 33, 34, 35, 37, 38, 39, 49, 50, 52, 56, 57, 59, 60]
const piers = [46, 47, 32, 52, 37]
const offices = [30, 36, 39, 54, 55, 58, 61, 62]
const chinatown = [28, 32, 34, 53, 56]
const mission = [31, 34, 48, 49, 52, 54, 57, 59, 60, 32, 33, 35, 38, 39, 55, 56]
const castro = [29, 32, 33, 34, 51, 52, 57, 60]
const haight = [37, 29, 33, 32, 39, 52, 35, 60, 37, 56]
const fabrics: Record<number, number> = {
  28: 0x236855, 29: 0x374643, 31: 0x923127, 32: 0x325755, 34: 0x315573,
  37: 0x732c3c, 38: 0x973928, 46: 0x244678, 47: 0xa23335, 48: 0x863526,
  49: 0x23676a, 52: 0x46583b, 53: 0x993023, 56: 0x672521, 59: 0xce5026, 60: 0x373329,
}

// Coordinates are measured on each elevation in the facade atlas. Keep the
// door level even when the two ends of the shop are a metre apart in height.
type Entrance = [left: number, right: number, head: number]
const entrances: Partial<Record<number, Entrance>> = {
  17: [0.214, 0.354, 0.224], 19: [0.758, 0.881, 0.274],
  22: [0.295, 0.46, 0.267], 23: [0.232, 0.384, 0.197], 26: [0.79, 0.956, 0.247],
  27: [0.739, 0.893, 0.214],
  28: [0.406, 0.603, 0.72], 29: [0.379, 0.62, 0.702], 30: [0.343, 0.663, 0.826],
  31: [0.395, 0.603, 0.53], 32: [0.367, 0.635, 0.697], 33: [0.363, 0.642, 0.773],
  34: [0.414, 0.596, 0.529], 36: [0.398, 0.606, 0.593], 37: [0.376, 0.625, 0.614],
  38: [0.392, 0.603, 0.567], 39: [0.409, 0.59, 0.599],
  46: [0.395, 0.605, 0.578], 47: [0.427, 0.58, 0.502], 48: [0.41, 0.598, 0.502],
  49: [0.364, 0.628, 0.633], 51: [0.717, 0.878, 0.502], 52: [0.654, 0.812, 0.584],
  53: [0.402, 0.605, 0.533], 54: [0.394, 0.61, 0.501], 55: [0.41, 0.596, 0.63],
  56: [0.405, 0.594, 0.579], 57: [0.145, 0.337, 0.55], 58: [0.358, 0.648, 0.79],
  59: [0.41, 0.595, 0.482], 60: [0.774, 0.952, 0.62], 61: [0.357, 0.65, 0.585],
  62: [0.401, 0.605, 0.785],
  89: [.379, .621, .79], 90: [.744, .91, .812],
  91: [.389, .613, .8], 92: [.346, .557, .92], 93: [.34, .664, .785],
  94: [.346, .656, .846], 95: [.36, .636, .866], 96: [.402, .596, .724],
  97: [.405, .597, .868], 98: [.384, .618, .757],
}

const woodEntries = [91, 96, 98, 92, 93, 89]
const masonryEntries = [89, 94, 95, 97, 93, 92]
const vestibules = [89, 93, 95, 97, 94]
const entryHeight: Record<number, number> = {
  89: 3.53, 90: 3.03, 91: 3.29, 92: 2.88, 93: 3.13, 94: 3.06, 95: 3.12, 96: 3.29, 97: 2.95, 98: 3.15,
}

// House photographs include a garage, a transom or a raised sill and up
// to three rows of windows. Fit that first floor at human scale, then
// select the number of upper rows that fit below the surveyed roof.
const floors: Partial<Record<number, [doorHeight: number, base: number, ...cuts: number[]]>> = {
  17: [2.16, .304, .619], 19: [2.68, .312, .614], 20: [2.44, .308, .613],
  22: [2.26, .322, .658], 23: [2.67, .241, .473, .695],
  26: [2.32, .268, .614], 27: [2.33, .287, .603],
}

function threshold(city: City, a: T.Vector2, b: T.Vector2, [u0, u1]: Entrance, tile: number) {
  const length = a.distanceTo(b)
  const center = (u0 + u1) * .5
  const width = clamp((u1 - u0) * length, .84, tile < 28 ? 1.24 : 2.35)
  const start = Math.max(.012, center - width / (2 * length))
  const end = Math.min(.988, center + width / (2 * length))
  const jamb = (t: number) => city.height(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
  const left = jamb(start), right = jamb(end)
  return { floor: Math.max(left, right) + .038, step: .12 + Math.abs(left - right), start, end }
}

type Bay = [start: number, end: number]
const bayWindows: Partial<Record<number, [sill: number, ...bays: Bay[]]>> = {
  16: [0.116, [0.04, 0.39], [0.603, 0.955]],
  17: [0.304, [0.065, 0.42], [0.587, 0.93]],
  18: [0.214, [0.02, 0.298], [0.698, 0.979]],
  20: [0.308, [0.051, 0.402], [0.59, 0.936]],
  23: [0.241, [0.224, 0.783]],
}

function storefronts(x: number, z: number, pier: boolean, height: number) {
  if (pier) return piers
  if (x > 3440 && x < 3990 && z < -3400 && z > -4140) return chinatown
  if (x > 1820 && x < 3210 && z > -1140 && z < 1630) return mission
  if (x > 1100 && x < 1750 && z > -690 && z < 380) return castro
  if (height > 32 || (x > 3350 && z > -3320 && z < -1120)) return offices
  return shops
}

// Long walls cross multiple terrain triangles. A low spot between the two
// endpoints must also have a foundation, including under closed party walls.
function grade(city: City, a: T.Vector2, b: T.Vector2) {
  const segments = Math.ceil(a.distanceTo(b) / 2)
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const y = city.height(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
    low = Math.min(low, y)
    high = Math.max(high, y)
  }
  return { low, high }
}

const disc = new T.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI / 2)
// One quarter of Saint Mary's roof, a pair of hyperbolic paraboloids rising
// from a unit square to a narrow cross. Instances scale it to the cathedral.
const slot = .048
const quarterShell = mergeGeometries([-1, 1].map(side => {
  const surface = new T.PlaneGeometry(1, 1, 8, 14)
  const { position, uv } = surface.attributes
  for (let i = 0; i < position.count; i++) {
    const t = uv.getY(i), s = side > 0 ? uv.getX(i) : 1 - uv.getX(i)
    const corner = 1 + (slot - 1) * t
    position.setXYZ(i, side * (slot + (corner - slot) * s), t, 1 + (corner - 1) * s)
  }
  return surface.deleteAttribute('uv').deleteAttribute('normal')
}))
quarterShell.computeVertexNormals()

class Shells {
  private positions: number[] = []
  private uvs: number[] = []
  private tints: number[] = []
  private cells: number[] = []
  private indices: number[] = []
  private detail = new Scenery()
  private fittings = new Scenery()
  private hardware = new Hardware(this.fittings)
  private signs = new ShopSigns()
  private masonry = 66
  private locations = new Map<number, T.Vector2[]>()
  private hue = new T.Color()

  // Avoid repeating the same sign or house next door. On a dense
  // block, repeat the elevation whose nearest copy is farthest away.
  private elevation(choices: number[], start: number, position: T.Vector2) {
    let best = 0
    let separation = -1
    for (let i = 0; i < choices.length; i++) {
      const tile = choices[(start + i) % choices.length]
      let nearest = Infinity
      for (const shop of this.locations.get(tile) ?? []) {
        nearest = Math.min(nearest, shop.distanceToSquared(position))
      }
      if (nearest > separation) {
        best = tile
        separation = nearest
      }
      if (nearest >= 26 * 26) break
    }
    const locations = this.locations.get(best) ?? []
    locations.push(position)
    this.locations.set(best, locations)
    return best
  }

  private vertex(x: number, y: number, z: number, u: number, v: number, tint: number) {
    this.positions.push(x, y, z)
    this.uvs.push(u, v)
    this.tints.push(tint * this.hue.r, tint * this.hue.g, tint * this.hue.b)
  }

  private wall(a: T.Vector2, b: T.Vector2, floor: number, top: number, tile: number,
    tint: number, baseShade: number, u: number, v: number, u0 = 0, v0 = 0) {
    const i = this.positions.length / 3
    this.vertex(a.x, floor, a.y, u0, v0, tint * baseShade)
    this.vertex(b.x, floor, b.y, u, v0, tint * baseShade)
    this.vertex(b.x, top, b.y, u, v, tint)
    this.vertex(a.x, top, a.y, u0, v, tint)
    // Exclude the narrow door jambs. Recover the entire facade's dimensions
    // from the crop so that adjacent glass panels share a coordinate system.
    const lobby = tile >= lobbiesStart && tile < 83
    const room = lobby ? 13 + tile - lobbiesStart : u - u0 > .03 ? interiors[tile] ?? 0 : 0
    const interior = room || openings[tile] || (tile >= officesStart && tile < lobbiesStart)
    const width = interior && u > u0 ? a.distanceTo(b) / (u - u0) : 0
    const height = interior && v > v0 ? (top - floor) / (v - v0) : 0
    const door = !lobby && u0 > 0 && u < 1
    for (let corner = 0; corner < 4; corner++) this.cells.push(tile, width, height, door ? -room : room)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  private doorway(a: T.Vector2, b: T.Vector2, sill: ReturnType<typeof threshold>, header: number, tile: number,
    tint: number, yaw: number, door: Entrance, limit: number, from = 0, to = 1) {
    const [u0, u1, v] = door
    const { floor, step } = sill
    const left = a.clone().lerp(b, sill.start)
    const right = a.clone().lerp(b, sill.end)
    const height = floors[tile]?.[0] ?? Math.max(2.11, v * (header - floor))
    const lintel = Math.min(header - .048, floor + height)
    const depth = doorDepth
    const inset = new T.Vector2(-Math.sin(yaw), -Math.cos(yaw)).multiplyScalar(depth)
    const l = left.clone().add(inset)
    const r = right.clone().add(inset)
    const center = l.clone().lerp(right, 0.5)
    const width = left.distanceTo(right)
    // The atlas already includes the jambs. Fold the very edge of the crop
    // into the reveal, leaving the rest of the photographed frontage intact.
    const start = from === 0 ? a : a.clone().lerp(b, from)
    const end = to === 1 ? b : a.clone().lerp(b, to)
    this.wall(start, left, floor, lintel, tile, tint, 0.76, u0, v, from)
    this.wall(right, end, floor, lintel, tile, tint, 0.76, to, v, u1)
    this.wall(left, l, floor, lintel, tile, tint * 0.54, 0.62, u0, v, u0 - 0.015)
    this.wall(r, right, floor, lintel, tile, tint * 0.54, 0.62, u1 + 0.015, v, u1)
    this.wall(l, r, floor, lintel, tile, tint * 0.84, 0.68, u1, v, u0)
    this.wall(start, end, lintel, header, tile, tint, 1, to, limit, from, v)
    const reveal = center.clone().addScaledVector(inset, -.5)
    this.detail.box([reveal.x, lintel, reveal.y], [width + 0.125, 0.089, depth + 0.16], 0x575149, yaw)
    this.detail.box([reveal.x, floor - step / 2, reveal.y], [width + 0.1, step, depth + 0.26], 0xb6aca0, yaw)
    // Extend the threshold down to the low jamb on a cross slope. Bury
    // the other end in the grade so each tread ends flush with the path.
    const treads = Math.min(3, Math.floor((step - .1) / .18))
    for (let j = 1; j <= treads; j++) {
      const run = .106 * j
      const p = reveal.clone().addScaledVector(inset, -run / depth)
      const rise = step * j / (treads + 1)
      this.detail.box([p.x, floor - (step + rise) / 2, p.y],
        [width + .12, step - rise, depth + .26 + 2*run], 0xaba497, yaw)
    }
    if (tile >= 89) {
      const panel = a.clone().lerp(b, tile === 89 ? .652 : tile === 90 ? .69 : .76)
      const electronic = tile === 89 || tile === 93 || tile === 94 || tile === 97
      this.hardware.mount(electronic ? 'keypad' : 'buzzer', panel, floor + 1.38, yaw)
    }
    if ((tile < 28 || tile === 90) && width > .65) {
      const slot = tile === 20 ? height * .097 / v : .57
      this.hardware.mount('letters', center, floor + slot, yaw)
    } else if (tile >= 28 && (tile <= 89 || tile === 93 || tile === 95) && width > 1.1) {
      const brass = tile === 89 || tile === 37 || tile === 39
      const metal = brass ? 0xb3996b : 0x989893
      for (const side of [-1, 1]) {
        const pos = l.clone().lerp(r, .5 + side * .063 / width)
        const pull = pos.clone().addScaledVector(inset, -.071 / depth)
        this.fittings.cylinder([pull.x, floor + 1.035, pull.y], .017, .366, metal)
        for (const y of [.908, 1.162]) {
          this.fittings.tube([pos.x, floor + y, pos.y], [pull.x, floor + y, pull.y], .014, metal)
        }
      }
    }
  }

  private upperFloors(a: T.Vector2, b: T.Vector2, bottom: number, top: number, high: number,
    tile: number, tint: number, yaw: number) {
    const [, ...cuts] = floors[tile]!
    const count = clamp(Math.round((top - bottom) / 3.12), 1, cuts.length)
    const sill = cuts[cuts.length - count]
    const windows = bayWindows[tile]
    if (windows) {
      const [, ...bays] = windows
      this.bays(a, b, bottom, top, tile, tint, yaw, [sill, ...bays])
    } else {
      this.wall(a, b, bottom, top, tile, tint, .87, 1, 1, 0, sill)
      windowTrim(this.fittings, a, b, yaw, bottom, top, high, tile, 1, (top - bottom) / (1 - sill))
    }
  }

  private bays(a: T.Vector2, b: T.Vector2, bottom: number, top: number, tile: number,
    tint: number, yaw: number, [sill, ...bays]: [number, ...Bay[]]) {
    const width = a.distanceTo(b)
    const out = new T.Vector2(Math.sin(yaw), Math.cos(yaw))
    const depth = clamp(width * .081, .36, .72)
    const point = (u: number, d = 0) => a.clone().lerp(b, u).addScaledVector(out, d)
    const panel = (a: T.Vector2, b: T.Vector2, from: number, to: number, shade: number) => {
      this.wall(a, b, bottom, top, tile, tint, shade, to, 1, from, sill)
      bayTrim(this.fittings, a, b, tile, from, to, top, bottom, (top - bottom) / (1 - sill))
    }
    let previous = 0
    for (const [start, end] of bays) {
      const shoulder = (end - start) * .24
      const left = point(start + shoulder, depth)
      const right = point(end - shoulder, depth)
      this.wall(point(previous), point(start), bottom, top, tile, tint, 0.91, start, 1, previous, sill)
      panel(point(start), left, start, start + shoulder, .92)
      panel(left, right, start + shoulder, end - shoulder, .97)
      panel(right, point(end), end - shoulder, end, .92)
      const p = point((start + end) / 2, depth / 2)
      const span = width * (end - start)
      const trim = tile === 18 ? 0x94765b : 0xe8decc
      this.detail.box([p.x, bottom, p.y], [span + .065, .143, depth + .093], trim, yaw)
      this.detail.box([p.x, bottom - .105, p.y], [span - .09, .102, depth + .025], trim, yaw)
      this.detail.box([p.x, top, p.y], [span + 0.21, 0.24, depth + 0.27], trim, yaw)
      this.detail.box([p.x, top - .15, p.y], [span + .105, .078, depth + .16], trim, yaw)
      for (const edge of [left, right]) {
        this.detail.box([edge.x, (top + bottom) / 2, edge.y], [0.074, top - bottom, 0.08], trim, yaw)
      }
      previous = end
    }
    this.wall(point(previous), b, bottom, top, tile, tint, 0.91, 1, 1, previous, sill)
  }

  // The grey two-flat has a door on either side of the garage. Set the
  // three thresholds independently and run level siding up to the bays.
  private duplex(city: City, a: T.Vector2, b: T.Vector2, top: number, yaw: number, tint: number, high: number) {
    const point = (t: number) => a.clone().lerp(b, t)
    const bays = bayWindows[20]!
    const ledge = Math.min(top, high + 2.87)
    const apron = (start: T.Vector2, end: T.Vector2, floor: number, head: number) => {
      const slope = grade(city, start, end)
      this.foundation(city, start, end, slope.low, slope.high, floor, false, false)
      if (ledge > head) {
        // Sample only the uninterrupted siding between the two projecting bays.
        this.wall(start, end, head, ledge, 20, tint, .84, .562, .893, .438, Math.max(.32, .893 - (ledge - head) / 8))
      }
    }
    const entry = (from: number, to: number, door: Entrance) => {
      const sill = threshold(city, a, b, door, 20)
      const { floor } = sill
      const height = Math.min(2.76, ledge - floor)
      apron(point(from), point(to), floor, floor + height)
      this.doorway(a, b, sill, floor + height, 20, tint, yaw, door, bays[0], from, to)
    }
    entry(0, .231, [.057, .178, .272])
    entry(.769, 1, [.82, .94, .272])
    const left = point(.231), right = point(.769)
    const center = point(.5)
    const floor = city.height(center.x, center.y) + .025
    const head = Math.min(ledge, floor + 2.69)
    apron(left, right, floor, head)
    this.wall(left, right, floor, head, 20, tint, .79, .769, bays[0], .231)
    this.detail.box([center.x, head - .07, center.y], [left.distanceTo(right), .14, .23], 0xd8d3c9, yaw)
    if (top > ledge) this.upperFloors(a, b, ledge, top, high, 20, tint, yaw)
    return top
  }

  private frontage(city: City, a: T.Vector2, b: T.Vector2, top: number, yaw: number, tile: number, tint: number,
    { low, high }: ReturnType<typeof grade>) {
    if (tile === 20) return this.duplex(city, a, b, top, yaw, tint, high)
    const door = entrances[tile]
    const sill = door && threshold(city, a, b, door, tile)
    const floor = sill?.floor ?? (low + high) / 2
    const shop = tile >= 28
    const storey = entryHeight[tile] ?? 3.94
    const header = shop ? Math.min(floor + storey, top) : top
    const height = header - floor
    this.foundation(city, a, b, low, high, Math.min(floor, top), false)
    if (height <= 0) return top
    const plan = floors[tile]
    if (door && sill && plan) {
      const ledge = Math.min(top, Math.max(floor + plan[0] * plan[1] / door[2], high + 2.35))
      this.doorway(a, b, sill, ledge, tile, tint, yaw, door, plan[1])
      if (top > ledge) this.upperFloors(a, b, ledge, top, high, tile, tint, yaw)
      return top
    }
    const windows = bayWindows[tile]
    // Keep overhanging bays above head height even on the uphill side.
    const limit = windows ? Math.min(1, Math.max(windows[0], (high + 2.55 - floor) / height)) : 1
    if (door && sill && height > 2.65) {
      this.doorway(a, b, sill, header, tile, tint, yaw, door, limit)
    } else {
      this.wall(a, b, floor, floor + height * limit, tile, tint, 0.72, 1, limit)
    }
    if (windows && limit < 1) {
      const [, ...bays] = windows
      this.bays(a, b, floor + height * limit, top, tile, tint, yaw, [limit, ...bays])
    }
    if (shop) {
      const center = a.clone().lerp(b, 0.5)
      const start = city.height(a.x, a.y) - 0.19
      this.detail.box([a.x, (start + header) / 2, a.y], [0.22, header - start, 0.33], 0x574e49, yaw)
      this.detail.box([center.x, header, center.y], [a.distanceTo(b), 0.17, 0.45], 0x524d47, yaw)
      if (tile === 89) {
        this.detail.box([center.x, header - .32, center.y], [a.distanceTo(b)*.52, .135, 1.42], 0x302f2b, yaw)
        this.fittings.box([center.x, header - .4, center.y], [a.distanceTo(b)*.51, .037, 1.43], 0xb29c72, yaw)
      }
    } else if (!windows) {
      windowTrim(this.fittings, a, b, yaw, floor, top, high, tile, 1, height)
    }
    return header
  }

  // Continue the same courses across the wings of a stepped lobby. Only
  // standalone artwork should be stretched to fit an individual panel.
  private foundation(city: City, a: T.Vector2, b: T.Vector2, low: number, high: number, base: number,
    brick: boolean, services = true) {
    const width = a.distanceTo(b)
    const foot = low - 0.88
    const rise = base - low
    if (width < .01 || base <= foot) return
    const pick = randomSource(Math.imul(a.x * 8, 73856093) ^ Math.imul(a.y * 8, 19349663))
    if (a.x > 800 && base - high > 1.9 && width > 4.2 && width < 10 && pick() < .31) {
      const art = [69, 70, 71, 72][Math.floor(pick() * 4)]
      this.wall(a, b, foot, base, art, .91, .52, 1, 1, 0, 1 - (base - foot) / (rise + .05))
      return
    }
    const tile = brick ? 40 : this.masonry
    const height = brick ? 3.75 : tile === 67 ? 2.1 : 3.2
    const span = brick ? height : height * 2
    const u = (a.dot(b) - a.lengthSq()) / (width * span)
    this.wall(a, b, foot, base, tile, .86, .49, u + width / span, base / height, u, foot / height)
    if (services && rise > .78) this.hardware.basement(city, a, b, base)
  }

  // A lobby stays at human scale on a long wall. The uphill side and
  // downhill side can expose completely different amounts of basement.
  private tenement(city: City, left: T.Vector2, right: T.Vector2, top: number, yaw: number,
    tint: number, brick: boolean, garage: boolean) {
    const width = left.distanceTo(right)
    const margin = Math.max(0, .5 - (garage ? 5.47 : 5.91) / (2 * width))
    const west = left.clone().lerp(right, margin)
    const east = right.clone().lerp(left, margin)
    const choices = brick || top - city.height(left.x, left.y) > 15 ? masonryEntries : woodEntries
    const seed = randomSource(Math.imul(left.x * 8, 73856093) ^ Math.imul(left.y * 8, 19349663))
    const entry = garage ? 90 : this.elevation(choices, Math.floor(seed() * choices.length), west)
    const base = this.frontage(city, west, east, top, yaw, entry, tint, grade(city, west, east))
    if (margin > 0) {
      for (const [a, b] of [[left, west], [east, right]]) {
        const { low, high } = grade(city, a, b)
        this.foundation(city, a, b, low, high, base, brick)
      }
    }
    return base
  }

  // The blank side of a house can face a cross street with a full storey
  // of rise. Step the plinth at whole window rows so no pane ends in paving.
  private sideWall(city: City, a: T.Vector2, b: T.Vector2, top: number, yaw: number, tile: number,
    tint: number, repeats: number, slope: ReturnType<typeof grade>) {
    const width = a.distanceTo(b)
    const rows = openings[tile]?.[1].length ?? (tile === 6 || tile === 8 ? 3 : 2)
    const floors = Math.max(1, Math.round((top - slope.high - 0.5) / 3.25))
    const spacing = clamp((top - slope.high - 0.5) / floors, 2.75, 3.7)
    const segments = Math.min(repeats, 1 + Math.floor((slope.high - slope.low) / 1.8))
    for (let n = 0; n < segments; n++) {
      const start = Math.round(n * repeats / segments)
      const end = Math.round((n + 1) * repeats / segments)
      const left = a.clone().lerp(b, start / repeats)
      const right = a.clone().lerp(b, end / repeats)
      const { low, high } = segments === 1 ? slope : grade(city, left, right)
      const span = width * (end - start) / repeats
      const brick = tile === 0 || tile === 1 || tile === 83 || tile === 14
      const entry = n === Math.floor(segments / 2) && span > 4.6 && span < 18 &&
        top - high > 3.55 && high - low < 5.1 && tile !== 8
      let base: number
      let count: number
      if (entry) {
        const garage = !brick && top - high <= 12 && high - low <= 1.15
        base = this.tenement(city, left, right, top, yaw, tint, brick, garage)
        count = top - base < 2.25 ? 0 : Math.round((top - base) / 3.2)
        if (!count && base < top) this.wall(left, right, base, top, brick ? 40 : 65, tint, .71, 1, (top - base) / 3)
      } else {
        count = Math.max(0, Math.floor((top - high - .28) / spacing))
        base = top - spacing * count
        this.foundation(city, left, right, low, high, base, brick)
      }
      if (!count) continue
      this.wall(left, right, base, top, tile, tint, 0.75, end - start, 1, 0, 1 - count / rows)
      windowTrim(this.fittings, left, right, yaw, base, top, high, tile, end - start, rows * (top - base) / count)
      const mid = left.lerp(right, 0.5)
      this.detail.box([mid.x, base, mid.y], [span, 0.16, 0.26], brick ? 0x75635b : 0xb4aa9e, yaw)
    }
  }

  private awning(a: T.Vector2, b: T.Vector2, yaw: number, y: number, fabric: number, stripe: boolean) {
    const width = a.distanceTo(b) - 0.31
    const center = a.clone().lerp(b, 0.5)
    const point = (z: number, height: number): [number, number, number] =>
      [center.x + Math.sin(yaw) * z, height, center.y + Math.cos(yaw) * z]
    this.detail.box(point(0.61, y - 0.18), [width, 0.065, 1.35], fabric, yaw, 0.32)
    this.detail.box(point(1.23, y - 0.51), [width, 0.27, 0.07], fabric, yaw)
    if (stripe) this.detail.box(point(1.23, y - 0.57), [width, 0.046, 0.08], 0xe3d9b3, yaw)
    for (const side of [a, b]) {
      const x = side.x * 0.86 + center.x * 0.14
      const z = side.y * 0.86 + center.y * 0.14
      this.detail.beam([x, y - 1, z], [x + Math.sin(yaw) * 1.19, y - 0.42, z + Math.cos(yaw) * 1.19],
        0.041, 0x3c3e37)
    }
  }

  // The glazing follows a different contour than the supported floors.
  // Each set of adjoining panes looks into one room, even around a bend.
  lobby(city: City, b: Building, polygon: number[], close: boolean) {
    this.hue.setRGB(1, 1, 1)
    this.masonry = 67
    const curved = b.code === 2
    const sections = curved ? 8 : 2
    const top = city.ground(b) + (curved ? podium.soffit : pyramid.soffit) + .08
    const metal = curved ? 0x838e92 : 0x51483b
    const point = (i: number) => {
      const offset = (2 * i) % polygon.length
      return new T.Vector2(polygon[offset] / 4, polygon[offset + 1] / 4)
    }
    const points = Array.from({ length: polygon.length / 2 + 1 }, (_, i) => point(i))
    let floor = 0, width = 0, previous = 0
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], end = points[i + 1]
      const length = a.distanceTo(end)
      const { low, high } = grade(city, a, end)
      const hall = Math.floor(i / sections)
      const section = i % sections
      if (!section) {
        floor = high + .1
        width = length
        previous = 0
        for (let j = i + 1; j < i + sections; j++) {
          floor = Math.max(floor, grade(city, points[j], points[j + 1]).high + .1)
          width += points[j].distanceTo(points[j + 1])
        }
      }
      const tile = lobbiesStart + (hall % 2 ? 2 + (hall >> 1 & 1) : curved ? 0 : 1)
      this.wall(a, end, floor, top, tile, .88, .8, (previous + length) / width, 1, previous / width)
      previous += length
      this.foundation(city, a, end, low, high, floor, false, false)
      if (!close) continue
      const yaw = -Math.atan2(end.y - a.y, end.x - a.x)
      const entrance = section === sections / 2 && !(hall % 2)
      const panes = Math.max(2, Math.round(length / 1.48))
      const trim = (t: number, y: number, width: number, height: number, depth: number, color: number, out = 0) => {
        const p = a.clone().lerp(end, t)
        this.detail.box([p.x + Math.sin(yaw) * out, y, p.y + Math.cos(yaw) * out],
          [width, height, depth], color, yaw)
      }
      for (let n = 0; n < panes; n++) {
        const height = entrance && Math.abs(n / panes - .5) * length < 1.24 ? top - floor - 2.66 : top - floor
        trim(n / panes, top - height / 2, n ? .065 : .115, height, .145, metal)
      }
      trim(.5, floor, length + .03, .18, .24, metal)
      for (let y = top - 3.15; y > floor + 2.15; y -= 3.15) trim(.5, y, length, .094, .13, metal)
      if (!entrance) continue
      const door = Math.min(length - .14, 2.48)
      trim(.5, floor + 1.31, .06, 2.62, .12, metal)
      trim(.5, floor + 2.66, door, .19, .28, metal)
      for (const side of [-1, 1]) {
        trim(.5 + side * door / (2 * length), floor + 1.31, .09, 2.62, .12, metal)
        trim(.5 + side * .115 / length, floor + 1.23, .04, 1.06, .07, 0xdfd4bb, .1)
      }
    }
  }

  // A facade panel between two perimeter edges, vertical or raked.
  private panel(a: T.Vector3, b: T.Vector3, c: T.Vector3, d: T.Vector3, tile: number, u0: number, u1: number, v0: number) {
    const i = this.positions.length / 3
    this.vertex(a.x, a.y, a.z, u0, v0, .86)
    this.vertex(b.x, b.y, b.z, u1, v0, .86)
    this.vertex(c.x, c.y, c.z, u1, 1, 1)
    this.vertex(d.x, d.y, d.z, u0, 1, 1)
    const width = a.distanceTo(b) / Math.max(.001, u1 - u0)
    const height = a.distanceTo(d) / Math.max(.001, 1 - v0)
    for (let corner = 0; corner < 4; corner++) this.cells.push(tile, width, height, 0)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  private cap(ring: T.Vector3[], tile = 41, shade = .9, under = false) {
    const start = this.positions.length / 3
    for (const p of ring) {
      this.vertex(p.x, p.y, p.z, p.x / 9, p.z / 9, shade)
      this.cells.push(tile, 0, 0, 0)
    }
    for (const [a, c, d] of T.ShapeUtils.triangulateShape(ring.map(p => new T.Vector2(p.x, p.z)), [])) {
      this.indices.push(start + a, start + (under ? c : d), start + (under ? d : c))
    }
  }

  // Setbacks and crowns above the surveyed footprint's first roof.
  private crown(named: NamedTower, points: T.Vector2[], ground: number, height: number) {
    const footprint = points.map(p => ({ x: p.x, z: p.y }))
    let x = 0, z = 0, area = 0
    for (const [i, a] of footprint.entries()) {
      const b = footprint[(i + 1) % footprint.length]
      const cross = (a.x - footprint[0].x) * (b.z - footprint[0].z) - (b.x - footprint[0].x) * (a.z - footprint[0].z)
      x += cross * (a.x + b.x + footprint[0].x) / 3
      z += cross * (a.z + b.z + footprint[0].z) / 3
      area += cross
    }
    const center = { x: x / area, z: z / area }
    let summit = -Infinity
    for (const [index, tier] of named.tiers.entries()) {
      const { from, to, scale = 1, tip = 1, twist = 0, slant = 0 } = tier
      const bottom = ground + height * from, top = ground + height * to
      const [tile, width, rise] = claddingCell(tier.skin ?? named.skin)
      const lower = planRing(tier, footprint, center, scale)
      const span = Math.max(...lower.map(p => distance(p, center)))
      const upper = planRing(tier, footprint, center, scale * tip, twist)
        .map(p => new T.Vector3(p.x, top + slant * (.5 + (p.x - center.x) / (2 * span)), p.z))
      const feet = lower.map(p => new T.Vector3(p.x, bottom, p.z))
      if (index) this.cap(feet, 41, .6, true)
      const hue = this.hue.clone()
      if (tier.paint !== undefined) this.hue.set(tier.paint)
      summit = Math.max(summit, top)
      let u = 0
      for (const [i, a] of feet.entries()) {
        const j = (i + 1) % feet.length
        const b = feet[j], c = upper[j], d = upper[i]
        const length = a.distanceTo(b)
        if (length < .05) continue
        // The first tier's walls already reach the pavement.
        if (index) this.panel(a, b, c, d, tile, u, u + length / width, 1 - (top - bottom) / rise)
        u += length / width
        const yaw = -Math.atan2(b.z - a.z, b.x - a.x)
        if (!slant && tip === 1 && !twist && !tier.teeth) {
          const color = new T.Color(named.paint).multiplyScalar(.9)
          this.detail.box([(a.x + b.x) / 2, top, (a.z + b.z) / 2], [length + .3, .9, .5], color, yaw)
        }
        const { fins, band, braces } = named
        if (band && to === named.tiers[named.tiers.length - 1].to) {
          this.detail.box([(a.x + b.x) / 2, top - band.height / 2 + .5, (a.z + b.z) / 2],
            [length + .7, band.height, (fins?.depth ?? .3) * 2 + .2], band.color, yaw)
        }
        if (fins && length > fins.spacing) {
          const count = Math.round(length / fins.spacing)
          for (let n = 0; n <= count; n++) {
            const p = a.clone().lerp(b, n / count)
            const foot = index ? bottom : bottom + Math.min(9, height * .06)
            this.detail.box([p.x, (foot + top) / 2, p.z], [.42, top - foot, fins.depth * 2], fins.color, yaw)
          }
        }
        if (braces && length > 8 && (index || named.tiers.length === 1)) {
          const point = (s: number, t: number) => {
            const p = a.clone().lerp(b, s).lerp(d.clone().lerp(c, s), t)
            return [p.x + Math.sin(yaw) * .3, p.y, p.z + Math.cos(yaw) * .3] as [number, number, number]
          }
          const columns = Math.max(1, Math.round(length / braces.bay))
          for (let row = 0; row < braces.rows; row++) {
            const y0 = row / braces.rows, y1 = (row + 1) / braces.rows
            for (let column = 0; column < columns; column++) {
              const left = column / columns, right = (column + 1) / columns
              const rising = (row + i) % 2 === 0
              if (!braces.zigzag || rising) this.detail.beam(point(left, y0), point(right, y1), braces.width, braces.color)
              if (!braces.zigzag || !rising) this.detail.beam(point(right, y0), point(left, y1), braces.width, braces.color)
            }
          }
          this.detail.beam(point(0, 0), point(0, 1), braces.width, braces.color)
        }
      }
      this.hue.copy(hue)
      if (index) this.cap(upper)
      else if (slant) this.cap(upper)
    }
    const at = (offset: [number, number] = [0, 0]) => ({ x: center.x + offset[0], z: center.z + offset[1] })
    const trim = new T.Color(named.paint).multiplyScalar(.97)
    if (!named.crowns.length && !named.tiers[named.tiers.length - 1].slant) {
      const top = named.tiers[named.tiers.length - 1]
      const side = Math.sqrt(Math.abs(area) / 2)
      const reach = top.size ? Math.min(side * .4, Math.min(...top.size) * .7) : side * (top.scale ?? 1) * (top.tip ?? 1) * .48
      const { x, z } = at(top.at)
      const yaw = -Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x)
      this.detail.box([x, ground + height * top.to + 1.6, z], [reach, 3.2, reach * .7], 0x8d908f, yaw)
    }
    for (const crown of named.crowns) {
      if (crown.kind === 'mast') {
        const { x, z } = at(crown.at)
        const width = crown.width ?? .5
        this.detail.box([x, summit + crown.height * .2, z], [width * 2.4, crown.height * .4, width * 2.4], trim)
        this.detail.cylinder([x, summit + crown.height / 2, z], width / 2, crown.height, 0xd4d7d6)
      } else if (crown.kind === 'dome') {
        const x = (points.reduce((n, p) => Math.max(n, p.x), -Infinity) + points.reduce((n, p) => Math.min(n, p.x), Infinity)) / 2 + crown.at[0]
        const z = (points.reduce((n, p) => Math.max(n, p.y), -Infinity) + points.reduce((n, p) => Math.min(n, p.y), Infinity)) / 2 + crown.at[1]
        this.detail.cylinder([x, summit + 1.2, z], crown.radius, 2.4, trim)
        this.detail.cylinder([x, summit + 2.5, z], crown.radius * 1.12, .35, crown.color)
        this.detail.sphere([x, summit + 2.6, z], [crown.radius, crown.height * .42, crown.radius], crown.color)
        const peak = summit + 2.4 + crown.height * .42
        this.detail.cylinder([x, peak + .7, z], .5, 1.8, trim)
        this.detail.cylinder([x, peak + 3.4, z], .09, 4, 0xc6a95b)
      } else if (crown.kind === 'fan') {
        this.fan(at(crown.at), summit, crown.radius, crown.depth, crown.yaw * Math.PI / 180)
      } else if (crown.kind === 'spires') this.church(crown, center, ground, summit)
      else this.cathedral(crown, center, summit)
    }
  }

  // Twin belfries either side of a gabled nave.
  private church(crown: Extract<Crown, { kind: 'spires' }>, center: Point, ground: number, summit: number) {
    const yaw = crown.yaw * Math.PI / 180
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const middle = { x: center.x + crown.at[0], z: center.z + crown.at[1] }
    const gold = 0xd0b265, white = 0xf3efe6, shadow = 0x3a3d40
    const nave = 30, apex = summit + 13
    const roof = (x: number, z: number, y: number) =>
      new T.Vector3(middle.x + c * x + s * z, y, middle.z - s * x + c * z)
    const half = crown.gap / 2, eave = half - 4.3
    this.loft([roof(eave, 3, summit), roof(eave, 3 - nave, summit), roof(-eave, 3 - nave, summit), roof(-eave, 3, summit)],
      [roof(0, 3, apex), roof(0, 3 - nave, apex), roof(0, 3 - nave, apex), roof(0, 3, apex)], 64)
    for (const side of [-1, 1]) {
      this.detail.beam(roof(side * eave, 3, summit).toArray(), roof(0, 3, apex).toArray(), .9, white)
    }
    const rose = roof(0, 3.1, summit + 3).toArray()
    this.detail.solid(disc, rose, [2.9, 2.9, .5], white, yaw)
    this.detail.solid(disc, rose, [2.3, 2.3, .7], shadow, yaw)
    this.detail.box(roof(0, 3, apex + 1.4).toArray(), [.22, 2.8, .22], gold)
    this.detail.box(roof(0, 3, apex + 1.9).toArray(), [1.4, .22, .22], gold, yaw)
    for (const side of [-1, 1]) {
      const { x, z } = roof(side * half, 0, 0)
      const plan = (size: number, y: number, sides?: number) =>
        planRing({ size: [size, size], yaw: crown.yaw, sides }, [], { x, z }).map(p => new T.Vector3(p.x, y, p.z))
      const at = (share: number) => summit + crown.height * share
      // The shaft starts below grade because the lot falls away to the west.
      this.loft(plan(8, ground - 9), plan(8, at(.27)), 64)
      this.detail.box([x, at(.27), z], [8.7, .8, 8.7], white, yaw)
      this.loft(plan(6.4, at(.27)), plan(6, at(.52)), 64)
      this.detail.box([x, at(.52), z], [6.9, .7, 6.9], white, yaw)
      for (const [across, out] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = roof(side * half + across * 3.05, out * 3.05, at(.38)).toArray()
        this.detail.box(p, [across ? .4 : 2.3, 6.4, across ? 2.3 : .4], shadow, yaw)
        this.detail.box([p[0], p[1] + 3.5, p[2]], [across ? .7 : 3, .6, across ? 3 : .7], white, yaw)
      }
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = roof(side * half + dx * 3.4, dz * 3.4, 0)
        const pinnacle = (size: number, y: number) =>
          planRing({ size: [size, size], yaw: crown.yaw }, [], p).map(q => new T.Vector3(q.x, y, q.z))
        this.loft(pinnacle(1.3, at(.27)), pinnacle(1.1, at(.44)), 64)
        this.loft(pinnacle(1.4, at(.44)), pinnacle(.1, at(.56)), 64)
      }
      this.loft(plan(4.6, at(.52), 8), plan(4.2, at(.7), 8), 64)
      this.detail.cylinder([x, at(.7), z], 2.6, .6, white)
      this.loft(plan(3.6, at(.7), 8), plan(.3, at(1), 8), 64)
      this.detail.box([x, at(1) + .9, z], [.18, 2.2, .18], gold)
      this.detail.box([x, at(1) + 1.3, z], [1.2, .18, .18], gold, yaw)
    }
  }

  // Eight smooth hyperbolic paraboloids carry a square plan up to a cross.
  private cathedral(crown: Extract<Crown, { kind: 'saddle' }>, center: Point, summit: number) {
    const yaw = crown.yaw * Math.PI / 180
    const { half, height } = crown
    const shell = 0xf1efe9, glass = 0x23282d, gap = slot * half
    for (let quarter = 0; quarter < 4; quarter++) {
      this.detail.solid(quarterShell, [center.x, summit, center.z], [half, height, half], shell, yaw + quarter * Math.PI / 2)
      const angle = yaw + quarter * Math.PI / 2
      const out = (r: number) => [center.x + Math.sin(angle) * r, center.z + Math.cos(angle) * r]
      const [x, z] = out(half - .4)
      this.detail.box([x, summit + height / 2, z], [gap * 2, height, .5], glass, angle)
      const [rx, rz] = out(half / 2)
      this.detail.box([rx, summit + height, rz], [gap * 2, .5, half], glass, angle)
    }
    const peak = summit + height
    this.detail.cylinder([center.x, peak + 8, center.z], .22, 16.8, 0xd6cba8)
    this.detail.box([center.x, peak + 12.6, center.z], [4.6, .4, .4], 0xd6cba8, yaw)
  }

  private loft(lower: T.Vector3[], upper: T.Vector3[], tile: number) {
    for (const [i, a] of lower.entries()) {
      const j = (i + 1) % lower.length
      this.panel(a, lower[j], upper[j], upper[i], tile, 0, a.distanceTo(lower[j]) / 6, 1 - a.distanceTo(upper[i]) / 6)
    }
  }

  // The Marriott's mirrored half-round window, glazed on both ends.
  private fan(p: { x: number, z: number }, base: number, radius: number, depth: number, yaw: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const at = (u: number, y: number, v: number) => new T.Vector3(p.x + c * u + s * v, base + y, p.z - s * u + c * v)
    const segments = 18
    for (let i = 0; i < segments; i++) {
      const a = i * Math.PI / segments, b = (i + 1) * Math.PI / segments
      const edge = (angle: number, v: number) => at(Math.cos(angle) * radius, Math.sin(angle) * radius, v)
      const half = depth / 2
      this.panel(edge(a, half), edge(a, -half), edge(b, -half), edge(b, half), 41, 0, 3, .6)
      for (const side of [1, -1]) {
        const start = side > 0 ? a : b, end = side > 0 ? b : a
        const hub = at(0, 0, side * half)
        this.panel(hub, edge(start, side * half), edge(end, side * half), hub, 77, 0, .14, .9)
        if (i % 3 === 0) {
          this.detail.beam(hub.toArray(), edge(a, side * half).toArray(), .35, 0xc9c4bb)
        }
      }
    }
  }

  add(city: City, b: Building, collision?: Collision) {
    const close = !!collision
    const { polygon, x, z, code } = b
    const doolan = doolanLarson(b)
    const height = doolan ? b.height - 2.3 : b.height
    const rng = randomSource(x * 9127 + z * 223)
    const points: T.Vector2[] = []
    let base = Infinity
    let ceiling = -Infinity
    for (let i = 0; i < polygon.length; i += 2) {
      const ax = polygon[i] * 0.25
      const az = polygon[i + 1] * 0.25
      const y = city.height(ax, az)
      base = Math.min(base, y)
      ceiling = Math.max(ceiling, y)
      points.push(new T.Vector2(ax, az))
    }
    const roof = Math.max(ceiling + Math.min(4.9, height * 0.76), (base + ceiling) * 0.5 + height)
    const named = namedTower(b)
    const top = named ? roof - height * (1 - named.tiers[0].to) : roof
    const presidio = x < -270 && z < -3500 && x > -3340
    const transmitter = distance(b, { x: -211.875, z: 536.375 }) < 1
    const pier = z < -5325 && z > -5970 && x > 2320 && x < 3820 && height < 21
    const residential = !presidio && !pier && !doolan && height > 5 && (height < 14.5 && b.radius < 14 || lombardHomes(x, z))
    const market = !presidio && height > 6 && (x > 900 || doolan || rng() < 0.26) && !residential && named?.skin !== 'stone'
    const soma = x > 3320 && z > -3100 && z < -1090
    const palette = pier ? waterfront : presidio ? military : height >= 24 ? downtown
      : x < -1200 ? westSide : soma ? southOfMarket : walls
    const tint = named ? 1 : doolan ? 1.26 : 0.79 + rng() * 0.36
    const corner = grantCorner(b)
    const cell = named && claddingCell(named.skin)
    const tile = cell ? cell[0] : doolan ? 2 : corner ? (corner === 'Sing Chong' ? 86 : 5) : height >= 56 ? officesStart + Math.floor(rng() * modules.length)
      : palette[Math.floor(rng() * palette.length)]
    const curtain = cell ? [cell[1], cell[2]] : modules[tile - officesStart]
    const choice = Math.floor(rng() * houses.length)
    const house = residential ? this.elevation(houses, choice, new T.Vector2(x, z)) : houses[choice]
    const roofTint = 0.62 + rng() * 0.6
    const roofTile = presidio ? 40 : 41
    const finish = randomSource(x * 691 + z * 3529)
    this.masonry = 65 + Math.floor(randomSource(Math.imul(x * 8, 9719) ^ Math.imul(z * 8, 46349))() * 4)
    const paint = [0xece2d5, 0xfcf7ee, 0xfbfafa, 0xdce6eb, 0xe7e4d6, 0xd5e1d8, 0xf2ddd3, 0xf1e8cf]
    this.hue.set(paint[Math.floor(finish() * paint.length)])
      .lerp(new T.Color(0xffffff), curtain ? .56 : .13)
    if (named) this.hue.set(named.paint)
    // Bleach the tan sandstone courses to pale stone before painting them.
    if (named?.skin === 'stone') this.hue.multiply(new T.Color(1.05, 1.34, 2.3))
    this.hue.multiplyScalar(1.13)
    const stores = doolan ? [33, 37, 32] : storefronts(x, z, pier, height)
    const shop = Math.floor(rng() * stores.length)
    if (corner) pagoda(this.detail, this.fittings, corner, top)
    if (doolan) haightHouse(this.detail, this.fittings, this.signs, b, top)
    const baseIndex = this.positions.length / 3
    for (const p of points) {
      this.vertex(p.x, top, p.y, p.x / 9, p.y / 9, roofTint)
      this.cells.push(roofTile, 0, 0, 0)
    }
    const triangles = T.ShapeUtils.triangulateShape(points.slice(), [])
    for (const [a, c, d] of triangles) {
      this.indices.push(baseIndex + a, baseIndex + d, baseIndex + c)
    }
    let perimeter = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      const next = points[(i + 1) % points.length]
      const len = a.distanceTo(next)
      if (len < 0.05) continue
      if (transmitter) {
        // Split-level concrete service building at the foot of Sutro Tower.
        const yaw = -Math.atan2(next.y - a.y, next.x - a.x)
        const cx = (a.x + next.x) / 2, cz = (a.y + next.y) / 2
        const foot = grade(city, a, next).low - .7
        this.wall(a, next, foot, top, 65, 1.22, .55, len / 8, 1, 0, 1 - (top - foot) / 5)
        this.detail.box([cx, top, cz], [len + .17, .43, .31], 0x7c7770, yaw)
        if (close && len > 6) {
          const vent = Math.min(7, len * .65)
          this.detail.box([cx, top - 1.78, cz], [vent, 1.92, .21], 0x32332e, yaw)
          for (let j = 0; j < 11; j++) {
            this.detail.box([cx, top - .83 - j * .181, cz], [vent + .13, .087, .39], 0xa5a296, yaw)
          }
        }
        continue
      }
      // The Palace exhibition hall follows a long segmented curve behind the colonnades.
      if (code === 5) {
        this.wall(a, next, base - 1.4, top, 64, 0.97, 0.55, len / 6, 2.4)
        if (close) {
          const angle = -Math.atan2(next.y - a.y, next.x - a.x)
          const bays = Math.max(1, Math.round(len / 7))
          const mid = a.clone().lerp(next, 0.5)
          this.detail.box([mid.x, top, mid.y], [len + 0.2, 0.53, 1.02], 0xb49b75, angle)
          this.detail.box([mid.x, top - 1.4, mid.y], [len + 0.2, 0.32, 0.75], 0xdebc90, angle)
          for (let bay = 0; bay < bays; bay++) {
            const p = a.clone().lerp(next, bay / bays)
            this.detail.box([p.x, top - 7.53, p.y], [0.98, 13.9, 0.94], 0xcbab7c, angle)
            this.detail.box([p.x, top - 1.96, p.y], [1.36, 0.68, 1.28], 0xd2aa80, angle)
          }
        }
        continue
      }
      const bayWidth = tile === 1 || tile === 4 || tile === 3 ? 10.3 : tile >= 83 || tile >= 13 && tile <= 15 ? 6.64 : 8.8
      const repeats = Math.max(1, Math.round(len / bayWidth))
      const front = residential && len > 4.5 && len < 13
      const yaw = -Math.atan2(next.y - a.y, next.x - a.x)
      const cx = (a.x + next.x) / 2
      const cz = (a.y + next.y) / 2
      // Keep modules continuous around serrated corners, and across
      // the change from the distant envelope to the detailed ground floor.
      const office = (left: T.Vector2, right: T.Vector2, bottom: number) => {
        const u = (perimeter + a.distanceTo(left)) / curtain[0]
        this.wall(left, right, bottom, top, tile, tint, .75,
          u + left.distanceTo(right) / curtain[0], 1, u, 1 - (top - bottom) / curtain[1])
      }
      const exposed = close && len > 3.2 &&
        !collision.building({ x: cx + Math.sin(yaw), z: cz + Math.cos(yaw) }, 0.11)
      const street = exposed && !pier && len > 5.5 && height > 5 && height < 31 && !theatreLot(polygon)
        ? shopStreet(city, { x: cx, z: cz }, yaw) : undefined
      const shopFront = market && len > 5.5 || !!street
      if (exposed && front && !street) {
        this.frontage(city, a, next, top, yaw, house, tint, grade(city, a, next))
      } else if (pier || (shopFront && exposed)) {
        const rise = Math.abs(city.height(a.x, a.y) - city.height(next.x, next.y))
        const panels = Math.max(1, Math.round(len / (rise > len * 0.11 ? 5.6 : 8.25)))
        const businesses = street === 'Haight St' && !doolan ? haight : stores
        const moduleHeight = (openings[tile]?.[1].length ?? 2) * 3.35
        let trimBase = -Infinity
        let highestCurb = -Infinity
        for (let n = 0; n < panels; n++) {
          const left = a.clone().lerp(next, n / panels)
          const right = a.clone().lerp(next, (n + 1) / panels)
          const index = shop + i + n
          let lower = base - 1.3
          if (shopFront && exposed) {
            let storefront = height > 45 && n !== Math.floor(panels / 2) ? 61
              : this.elevation(businesses, index, left.clone().lerp(right, 0.5))
            const slope = grade(city, left, right)
            const vestibule = n === Math.floor(panels / 2) && businesses === shops && panels >= 2
            if (vestibule && finish() < .58) storefront = this.elevation(vestibules, index, left)
            lower = this.frontage(city, left, right, top, yaw, storefront, tint, slope)
            trimBase = Math.max(trimBase, lower)
            highestCurb = Math.max(highestCurb, slope.high)
            if (street && (n % 2 === 0 || street === 'Grant Ave')) {
              this.signs.add(this.fittings, street, left, right, yaw, storefront, lower + .21, top, !!corner)
            }
            const fabric = fabrics[storefront]
            if (fabric && lower - slope.high > 3.56 && (pier || rng() < 0.56)) {
              this.awning(left, right, yaw, lower - 0.61, fabric, rng() < 0.58)
            }
          }
          if (lower >= top) continue
          if (pier) {
            const siding = waterfront[index % waterfront.length]
            this.wall(left, right, lower, top, siding, tint, 0.68, 1, siding === 42 ? 1 : 2)
            if (close) {
              const band = index % 2 ? 0x552e23 : 0x204759
              this.detail.box([left.x, (top + lower) / 2, left.y], [0.35, top - lower, 0.56], 0xf4e7d1, yaw)
              this.detail.box([(left.x + right.x) / 2, lower, (left.y + right.y) / 2],
                [len / panels, 0.4, 2.5], band, yaw)
            }
          } else if (curtain) {
            office(left, right, lower)
          } else {
            // Step the shops independently, but keep all upper windows on
            // the same floor lines by measuring their UVs down from the roof.
            this.wall(left, right, lower, top, tile, tint, 0.76, repeats * (n + 1) / panels, 1,
              repeats * n / panels, 1 - (top - lower) / moduleHeight)
          }
        }
        if (exposed && !pier && !curtain) {
          windowTrim(this.fittings, a, next, yaw, trimBase, top, highestCurb, tile, repeats, moduleHeight)
          if (corner) grantGallery(this.detail, this.fittings, a, next, yaw, trimBase, top, corner === 'Sing Chong')
          if (doolan && (Math.sin(yaw) > .9 || Math.cos(yaw) > .9)) haightWindows(this.fittings, cx, cz, yaw, top)
        }
      } else if (curtain) {
        office(a, next, base - 1.3)
      } else if (exposed && height > 3.5) {
        this.sideWall(city, a, next, top, yaw, tile, tint, repeats, grade(city, a, next))
      } else {
        const bottom = close ? grade(city, a, next).low - 0.8 : base - 1.3
        const levels = Math.max(0.5, Math.round((top - bottom) / 3.35) * 0.5)
        this.wall(a, next, bottom, top, front ? house : tile, tint, height > 24 ? 0.62 : 0.73,
          front ? 1 : repeats, front ? 1 : levels)
      }
      perimeter += len
      if (!close || len < 3.2) continue
      this.detail.box([cx, top, cz], [len + 0.24, 0.29, 0.46], presidio ? 0x87422f : 0xab9d90, yaw)
      if (exposed && !curtain && !pier && !presidio) {
        const light = front || tile === 4 || tile === 5 || tile === 84 || tile === 88
        const trim = light ? 0xf4e9d6 : tile === 1 || tile === 14 ? 0x826b5e : 0xbcae9a
        this.detail.box([cx, top - .32, cz], [len, .095, .35], trim, yaw)
        this.detail.box([cx, top + .148, cz], [len + .31, .092, light ? .81 : .56], trim, yaw)
        if (light && len > 5) {
          const brackets = Math.min(24, Math.floor(len / .59))
          for (let j = 0; j < brackets; j++) {
            const t = (j + .5) / brackets
            const x = a.x + (next.x - a.x) * t + Math.sin(yaw) * .202
            const z = a.y + (next.y - a.y) * t + Math.cos(yaw) * .202
            this.fittings.box([x, top - .08, z], [.138, .36, .189], trim, yaw, .39)
          }
        }
        if (len > 5.9 && finish() > .39 && height < 32) {
          const x = a.x + Math.cos(yaw) * .19 + Math.sin(yaw) * .115
          const z = a.y - Math.sin(yaw) * .19 + Math.cos(yaw) * .115
          const foot = city.height(x, z) + .13
          const copper = finish() > .5 ? 0x695342 : 0x4f5c58
          this.fittings.cylinder([x, (top + foot) / 2, z], .056, top - foot, copper)
          for (let y = foot + .31; y < top; y += 3.33) {
            this.fittings.box([x, y, z], [.138, .084, .253], 0x4a433b, yaw)
          }
        }
      }
    }
    if (named) this.crown(named, points, roof - height, height)
    else if (curtain && b.radius > 12) {
      const { x, z, radius } = roofSpace(points, triangles)
      if (radius < 1.5) return
      const yaw = -Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x)
      const w = Math.min(15, radius * 1.36)
      const rise = 1.5 + 3.6 * rng()
      this.detail.box([x, top + rise * .5, z], [w, rise, w * .72], 0x949694, yaw)
      this.detail.box([x, top + rise, z], [w + .52, .28, w * .72 + .52], 0x505759, yaw)
      for (const side of [-1, 1]) {
        const u = x + side * w * .27 * Math.cos(yaw)
        const v = z - side * w * .27 * Math.sin(yaw)
        this.detail.box([u, top + rise + .56, v], [w * .41, 1.1, w * .54], 0x7d8281, yaw)
      }
    } else if (close && !doolan && height > 10 && b.radius > 10 && b.radius < 60) {
      const { x, z, radius } = roofSpace(points, triangles)
      if (radius < 1) return
      const w = Math.min(.21 * b.radius, 6.1, radius * 1.14)
      this.detail.box([x, top + 0.65, z], [w, 1.3, w * 1.21], 0x989992)
      this.detail.box([x, top + 1.32, z], [w * 1.08, 0.15, w * 1.25], 0x535557)
    }
  }

  build(material: ReturnType<typeof facadeMaterial>, close: boolean) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.tints, 3))
    geometry.setAttribute('tile', new T.Float32BufferAttribute(this.cells, 4))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material.walls)
    if (close) mesh.layers.enable(roofLayer)
    mesh.castShadow = close
    mesh.receiveShadow = true
    const group = this.detail.build(material.trim, close)
    if (close && geometry.attributes.position.count) {
      const fittings = this.fittings.build(material.trim)
      this.hardware.build(fittings, material.hardware)
      this.signs.build(fittings)
      if (fittings.children.length) {
        geometry.computeBoundingSphere()
        const near = new T.LOD()
        near.position.copy(geometry.boundingSphere!.center)
        fittings.position.copy(near.position).negate()
        near.addLevel(fittings, 0)
        near.addLevel(new T.Group(), geometry.boundingSphere!.radius + 73, .08)
        group.add(near)
      }
    }
    group.add(mesh)
    return group
  }
}

export function buildings(city: City, material: ReturnType<typeof facadeMaterial>, items: Building[], collision?: Collision) {
  const builder = new Shells()
  for (const building of items) {
    if (building.lobby) {
      builder.lobby(city, building, building.lobby, !!collision)
      continue
    }
    if (distance(building, { x: -2402, z: -5644 }) < 61 || duplicateOutline(building)) continue
    builder.add(city, building, collision)
  }
  return builder.build(material, !!collision)
}
