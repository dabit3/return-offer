import * as T from 'three'
import { HALF, STRIDE } from './city'
import type { City } from './city'
import { texture } from './assets'
import type { Assets } from './assets'
import { Lawn } from './lawn'
import { Footprints, impressions } from './footprints'
import type { addSky } from './sky'
import type { Weather } from './weather'
import { pavement } from './patina'
import { clamp, distance } from './math'
import type { Point } from './math'

const definitions = `
${pavement}
${impressions}
uniform sampler2D groundBase;
uniform sampler2D peninsula;
uniform sampler2D streets;
uniform sampler2D sidewalks;
uniform sampler2D deck;
uniform sampler2D sand;
uniform sampler2D lawns;
uniform sampler2D cliffs;
uniform sampler2D coarse;
uniform sampler2D grit;
uniform vec2 tileOrigin;
uniform float dusk, fog;
uniform bool detail;
varying vec3 world;
varying vec3 slope;

// Bilinear samples between two cover codes pass through the codes in between
// and trace each texel's corner. Classify whole texels, then blend the classes.
// Returns parking, footpath, sand and planting; the remainder is pavement.
// The incline is the gradient of their sum, per texel.
vec4 coverAreas(vec2 uv, out float planting, out vec2 incline) {
  ivec2 size = textureSize(groundBase,0);
  vec2 st = uv * vec2(size);
  ivec2 cell = ivec2(floor(st));
  vec2 f = fract(st) - .5;
  vec3 wx = vec3(.5*(.5-f.x)*(.5-f.x), .75-f.x*f.x, .5*(.5+f.x)*(.5+f.x));
  vec3 wy = vec3(.5*(.5-f.y)*(.5-f.y), .75-f.y*f.y, .5*(.5+f.y)*(.5+f.y));
  vec3 dx = vec3(f.x-.5,-2.*f.x,f.x+.5), dy = vec3(f.y-.5,-2.*f.y,f.y+.5);
  vec4 areas = vec4(0.);
  planting = 0.;
  incline = vec2(0.);
  for (int j=0; j<3; j++) for (int i=0; i<3; i++) {
    float code = texelFetch(groundBase,clamp(cell+ivec2(i-1,j-1),ivec2(0),size-1),0).g * 255.;
    float w = wx[i] * wy[j];
    if (code >= 36.) incline += vec2(dx[i]*wy[j],wx[i]*dy[j]);
    if (code >= 145.) { areas.w += w; planting += w*code; }
    else if (code >= 105.) areas.y += w;
    else if (code >= 60.) areas.z += w;
    else if (code >= 36.) areas.x += w;
  }
  planting /= max(areas.w,.001);
  return areas;
}

// A sidewalk's outer edge keeps a steady distance from its road. Recover that
// distance from the texels on both sides so an oblique edge runs straight.
float sidewalkEdge(vec2 uv, float streetDist, float open) {
  ivec2 size = textureSize(groundBase,0);
  vec2 st = uv * vec2(size);
  ivec2 cell = ivec2(floor(st));
  vec2 f = fract(st) - .5;
  vec2 inner = vec2(0.), outer = vec2(0.);
  for (int j=-3; j<=3; j++) for (int i=-3; i<=3; i++) {
    vec2 d = (vec2(i,j) - f) / 3.5;
    float w = max(0.,1.-dot(d,d));
    if (w == 0.) continue;
    vec2 land = texelFetch(groundBase,clamp(cell+ivec2(i,j),ivec2(0),size-1),0).rg * 255.;
    if (land.y < 36.) inner += vec2(land.x,1.) * w*w;
    else outer += vec2(land.x,1.) * w*w;
  }
  if (min(inner.y,outer.y) < .001) return open;
  inner.x = (inner.x/inner.y - 128.) / 16.;
  outer.x = (outer.x/outer.y - 128.) / 16.;
  float along = clamp(.5 + .75*((inner.x+outer.x)*.5 - streetDist),0.,1.);
  return mix(open,along,smoothstep(.45,1.,inner.x-outer.x));
}
`

const groundColor = `
vec2 p = world.xz;
vec2 tile = detail ? (p - tileOrigin + 2.5) / 1028. : p / 16384. + 0.5;
vec3 data = texture2D(groundBase, vec2(tile.x, 1.0 - tile.y)).rgb;
vec3 wash = texture2D(coarse, p / 258.).rgb;
vec3 small = texture2D(coarse, p / 26.).rgb;
float dist = length(world-cameraPosition);
float coarseRock = (1.0-abs(slope.y)) * 3.6 + wash.b*0.55;
float rockMix = smoothstep(0.57,1.14,coarseRock);
float streetDist = (data.r*255.-128.)/16.;
float edge = min(1.2, 0.035 + fwidth(streetDist)*0.58);
float paved = smoothstep(-edge,edge,streetDist);
float variation = (small.g-0.5)*0.38 + (small.b-0.5)*0.2;
// Green encodes pavement, parking, beach, footpath, lawn and coastal
// scrub. Above 218/255 it also carries local vegetation density.
float cover = data.g * 255.;
float lot = smoothstep(32.,46.,cover) * (1.-smoothstep(52.,67.,cover));
float trail = smoothstep(93.,117.,cover) * (1.-smoothstep(126.,164.,cover));
float park = smoothstep(125.,169.,cover + variation*110.);
float wild = smoothstep(211.,225.,cover);
float sandy = smoothstep(52.,77.,cover) * (1.-smoothstep(93.,117.,cover));
float tidal = 1.-smoothstep(0.08,1.8,world.y+variation);
sandy = max(sandy, tidal * (1.-rockMix));
float walkZone = 1.-smoothstep(24.,48.,cover);
// Derivatives are only defined outside the branch below.
float coverWidth = fwidth(cover);
vec2 across = dFdx(p), down = dFdy(p);
float crisp = detail ? 1.-smoothstep(55.,85.,dist) : 0.;
// Away from an edge the filtered sample is the texel's own code.
ivec2 landSize = textureSize(groundBase,0);
ivec2 texel = clamp(ivec2(vec2(tile.x,1.-tile.y) * vec2(landSize)),ivec2(0),landSize-1);
float own = crisp > 0. ? texelFetch(groundBase,texel,0).g * 255. : cover;
if (crisp > 0. && coverWidth + abs(cover-own) > .5) {
  float planting;
  vec2 incline;
  vec4 areas = coverAreas(vec2(tile.x,1.-tile.y),planting,incline);
  incline *= vec2(landSize) * vec2(1.,-1.) / 1028.;
  float open = dot(areas,vec4(1.));
  areas /= max(open,.001);
  if (open > .01 && open < .99 && data.r > .02) open = sidewalkEdge(vec2(tile.x,1.-tile.y),streetDist,open);
  float rim = min(.5,.035 + .58*(abs(dot(incline,across)) + abs(dot(incline,down))));
  float hard = 1.-smoothstep(.5-rim,.5+rim,open + variation*.16);
  vec4 zones = smoothstep(vec4(.32),vec4(.68),areas + variation*vec4(0.,.4,0.,.7));
  zones.xz *= 1.-hard;
  walkZone = mix(walkZone,hard,crisp);
  lot = mix(lot,zones.x,crisp);
  trail = mix(trail,zones.y,crisp);
  sandy = mix(sandy,max(zones.z,tidal*(1.-rockMix)),crisp);
  park = mix(park,zones.w,crisp);
  cover = mix(cover,planting,crisp*step(.01,areas.w));
  wild = smoothstep(211.,225.,cover);
}
float edgeArea = smoothstep(-1.84,-1.54,streetDist);
float strip = smoothstep(-0.36,-0.25,streetDist);
vec4 slab = concrete(sidewalks,p,wash.g);
vec3 cement = slab.rgb;
float fine = 1.-smoothstep(14.,67.,dist);
vec2 sandUV = vec2(p.x-p.y*.062, p.y+p.x*.062) / vec2(6.9,4.2);
vec3 ripple = groundSample(vec2(0.),sandUV);
float tideLine = 1.-smoothstep(.68,1.35,world.y + small.g*.24 + ripple.r*.18);
float wetSand = tideLine * sandy * (1.-rockMix);
float film = wetSand * (1. - smoothstep(.33,.81, world.y + variation*.68));
vec3 printRelief = shoePrint(p, sandy * (1.-rockMix) * (1.-edgeArea) * (1.-walkZone) * fine);
vec3 soil = texture2D(sand, p/5.2).rgb * vec3(1.81,1.86,1.97);
// The receding wash flattens the ripple marks. Fine streaks of mineral
// sand follow the retreating water across the smoother, reflective strip.
vec3 fines = texture2D(coarse, vec2(p.y + p.x*.13, p.x)*vec2(.34,.098)).rgb;
soil = mix(soil, vec3(.251,.201,.157), wetSand*.61);
soil *= (.88+.27*small.r) * (1. + ripple * (.73-.49*tideLine));
soil *= 1. + wetSand * (.43*(fines.g-.5) + .31*(fines.r-.5));
soil *= 1. - printRelief.g * .42 + printRelief.b * .165;
vec3 grass = texture2D(lawns, p/5.2).rgb;
vec3 dry = vec3(1.06,1.02,0.78);
vec3 green = vec3(0.34,0.84,0.65);
grass *= mix(green,dry,smoothstep(0.31,0.84,wash.r*0.74+small.r*0.3));
grass *= 0.64+0.66*wash.b;
vec3 brush = mix(vec3(1.06,.89,.63),vec3(.23,.53,.40),smoothstep(215.,251.,cover+variation*96.));
grass = mix( grass, grass*brush*(.48+.91*small.g), wild);
vec3 thatch = groundSample(vec2(1.,0.),vec2(-p.y,p.x)/1.95);
grass *= max(vec3(.36),1. + thatch * fine * 1.86);
vec3 earth = soil * vec3(.53,.48,.41) * (.72+.55*wash.b);
vec3 land = mix(mix(earth,soil,sandy), grass, park);
land = mix(land,cement, max(walkZone, edgeArea));
// Blend the cliff projections along the local slope. The same rock used
// to stretch into vertical streaks on the cross faces at Lands End.
vec3 rock = texture2D(cliffs,p/5.1).rgb;
if (rockMix > .001) {
  vec3 w = pow(abs(slope),vec3(4.));
  w /= max(.001,w.x+w.y+w.z);
  rock = w.y*rock + w.x*texture2D(cliffs,world.zy/4.1).rgb + w.z*texture2D(cliffs,world.xy/4.1).rgb;
}
float cliff = rockMix*(1.-.65*trail);
land = mix(land,rock*(.8+wash.r*.5),cliff);
float curb = strip - smoothstep(-0.11,-0.04,streetDist);
land = mix(land, cement*1.2,curb);
land *= 1.0 - 0.24*exp(-abs(streetDist+0.08)*7.);
vec3 road = texture2D(streets,p/5.95).rgb;
vec3 tar = roadGrain(p);
float repair = smoothstep(.34,.72,small.b*.72 + wash.r*.28);
road *= max(vec3(.33),1. + tar * (.51 + 1.34 * repair) * fine);
road = pow(road,vec3(1.15))*vec3(0.87,0.92,0.99);
road *= (0.83+0.28*wash.g+0.18*small.b);
float gravel = 1.0-smoothstep(0.04,0.69,streetDist+variation);
float runnel = gravel * smoothstep(.36,.65,small.g + .25*fines.g);
road *= 1.0 + .36*gravel - .24*runnel - .144*smoothstep(.72,.86,small.r);
vec2 tire = (streetDist + variation*.68 - vec2(1.21,2.83)) * 2.81;
float track = max(exp(-tire.x*tire.x),exp(-tire.y*tire.y));
float seam = (1. - smoothstep(.018,.09,abs(tar.r + .34*small.b - .23)))
  * smoothstep(.47,.73,small.r + .21*fines.r) * fine;
road *= 1. - track * (.058 + small.r*.13) - repair*.075 - .20*seam;
float asphalt = max(paved,lot*(1.-edgeArea));
// Moisture collects first in the wheel ruts and along the gutter.
// Exposed aggregate breaks the film up, even on a level street.
float hollow = .39*small.r + .32*fines.g + .21*wash.b + .08*small.g + .17*track + .26*runnel - .31*tar.g;
float moisture = .14+.72*dusk+.86*fog;
float damp = asphalt * fine * smoothstep(.973,.999,slope.y) *
  smoothstep(.74,.84,hollow+.14*fog+.098*dusk) * moisture;
road *= 1.-.39*damp;
land = mix(land,road,asphalt);
float wharf = step(3397.,p.x) * step(p.x,3525.) * step(p.y,-5402.) * smoothstep(1.1,2.0,world.y);
if (wharf > 0.) {
  vec3 wood = texture2D(deck,p.yx / vec2(4.4,3.2)).rgb;
  wood *= vec3(1.02,0.97,0.89)*(0.78+small.g*0.5);
  land = mix(land,wood,wharf);
}
land *= mix(0.48,1.,smoothstep(0.12,1.18,world.y+small.r*0.22));
land *= mix(0.24,1.,data.b);
// A four-metre composite of USDA NAIP imagery from USGS covers the
// peninsula. Fade to it before the block meshes and local land tiles end.
vec3 survey = texture2D(peninsula,vec2(p.x,-p.y)/12288.+0.5).rgb;
vec3 hills = mix(vec3(.041,.061,.032),vec3(.18,.145,.088),wash.g);
hills *= .63+.6*texture2D(coarse,p/1370.).g;
float reach = max(abs(p.x),abs(p.y));
// Past the survey, carry its blurred edge out and into the bay hills, so Daly City and
// Candlestick fade out instead of ending at a straight line.
vec3 edgeTone = texture2D(peninsula,clamp(vec2(p.x,-p.y)/12288.+0.5,.002,.998),7.).rgb;
vec3 beyond = mix(edgeTone,hills,smoothstep(6144.,8192.,reach));
land = mix(land,mix(survey,beyond,smoothstep(5850.,6144.,reach)),smoothstep(560.,1130.,dist));
diffuseColor.rgb = land;
`

function terrainMaterial(assets: Assets, tracks: Footprints, weather: Weather, map?: T.Texture, x = 0, z = 0) {
  const art = assets.textures
  const material = new T.MeshStandardMaterial({ roughness: 0.93 })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      dusk: weather.dusk,
      fog: weather.fog,
      groundBase: { value: map || assets.region },
      peninsula: { value: assets.peninsula },
      tileOrigin: { value: new T.Vector2(x, z) },
      detail: { value: !!map },
      streets: { value: art.street },
      sidewalks: { value: art.walk },
      groundGrain: { value: art.groundgrain },
      deck: { value: art.boardwalk },
      sand: { value: art.dune },
      tracks: { value: tracks.map },
      tread: { value: art.tread },
      lawns: { value: art.turf },
      cliffs: { value: art.cliff },
      coarse: { value: art.noise },
      grit: { value: art.grit },
    })
    shader.vertexShader = 'varying vec3 world; varying vec3 slope;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nworld=position; slope=normal;',
    )
    shader.fragmentShader = definitions + shader.fragmentShader
      .replace('#include <map_fragment>', groundColor)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor -= wharf*.24 + asphalt*(.126+.13*small.g+.058*track+.092*seam);
        roughnessFactor = mix(roughnessFactor,.29+.085*small.g,damp*(1.-wharf));
        roughnessFactor = mix(roughnessFactor,.44+ripple.g*.14,wetSand);
        roughnessFactor = mix(roughnessFactor,.214+.073*fines.b,film);
        roughnessFactor += printRelief.g * (.31*wetSand - .06);
      `)
      .replace('#include <normal_fragment_maps>', `
        vec2 bumps = texture2D(grit, p/5.95).rg * 2. - 1.;
        float grains = soil.g*.006 + ripple.g*.0026;
        grains = mix(grains, .00081*ripple.g + .0006*fines.r, wetSand);
        float surfaceHeight = mix(grains,thatch.g*.016,park);
        surfaceHeight = mix(surfaceHeight,slab.a,max(walkZone,edgeArea));
        surfaceHeight = mix(surfaceHeight,rock.g*.083,cliff);
        surfaceHeight = mix(surfaceHeight,tar.g*.0041+road.g*.006,asphalt);
        surfaceHeight += printRelief.r * .013;
        normal = grainNormal(-vViewPosition,normal,surfaceHeight*fine);
        normal = normalize(normal + mat3(viewMatrix)*vec3(bumps.x,0.,-bumps.y)*(.21*asphalt*(1.-.87*damp)));
      `)
      .replace('#include <opaque_fragment>', `
        #include <opaque_fragment>
        // Negative alpha tags the thin film in the linear HDR buffer.
        // Fixed-point targets clamp to zero and keep the PBR response.
        float coat = max(damp,film*(1.-printRelief.g)) * (1.-wharf);
        if (coat > .02) gl_FragColor.a = -coat;
      `)
  }
  return material
}

// Terrain is in absolute city coordinates. Neighboring LODs share the full-resolution
// elevation samples. A buried skirt at each boundary covers the coarse edge's chords.
function patch(city: City, x0: number, z0: number, span: number, step: number, regional = false) {
  const segments = span / step
  const size = segments + 3
  const vertices = new Float32Array(size * size * 3)
  const normals = new Float32Array(vertices.length)
  const indices = new Uint16Array((size - 1) ** 2 * 6)
  const heights = regional ? city.bay : city.heights
  const stride = regional ? 1025 : STRIDE
  const spacing = regional ? 64 : 4
  const scale = regional ? 0.5 : 0.02
  const center = (stride - 1) / 2
  let pos = 0
  let count = 0
  let maxY = -Infinity
  const last = size - 1
  for (let j = 0; j < size; j++) {
    const z = z0 + clamp(j - 1, 0, segments) * step
    const row = z / spacing + center
    for (let i = 0; i < size; i++) {
      const x = x0 + clamp(i - 1, 0, segments) * step
      const col = x / spacing + center
      const sample = row * stride + col
      const y = heights[sample] * scale
      // Sample across patch edges, including where adjacent levels use different strides.
      // Skirts reuse the edge normal so they cannot darken the surrounding pavement.
      const nx = col === 0 || col === stride - 1 ? 0 : (heights[sample - 1] - heights[sample + 1]) * scale
      const nz = row === 0 || row === stride - 1 ? 0 : (heights[sample - stride] - heights[sample + stride]) * scale
      const ny = 2 * spacing
      const norm = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz)
      normals[pos] = nx * norm
      normals[pos + 1] = ny * norm
      normals[pos + 2] = nz * norm
      maxY = Math.max(maxY, y)
      const border = !i || !j || i === last || j === last
      vertices[pos++] = x
      vertices[pos++] = y - (border ? step * 1.2 : 0)
      vertices[pos++] = z
      if (j === last || i === last) continue
      const a = j * size + i
      indices[count++] = a
      indices[count++] = a + size
      indices[count++] = a + 1
      indices[count++] = a + size
      indices[count++] = a + size + 1
      indices[count++] = a + 1
    }
  }
  if (maxY < 0) return
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(vertices, 3))
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geometry.setIndex(new T.BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()
  return geometry
}

interface Chunk extends Point {
  map: string
  step: number
  mesh: T.Mesh
}

export class Terrain {
  readonly lawn: Lawn
  readonly tracks: Footprints
  private city: City
  private assets: Assets
  private distant: T.Material
  private chunks: Chunk[] = []
  private tiles = new Map<string, { material: T.Material, texture: T.Texture<ImageBitmap> }>()
  private loading = new Map<string, Promise<void>>()
  private last = { x: Infinity, z: Infinity }

  constructor(scene: T.Scene, city: City, assets: Assets, time: { value: number }, detailed: { value: boolean },
    shore: ReturnType<typeof addSky>, private weather: Weather) {
    this.lawn = new Lawn(scene, assets, time, detailed)
    this.tracks = new Footprints(city, time, shore, this.lawn)
    this.city = city
    this.assets = assets
    this.distant = terrainMaterial(assets, this.tracks, weather)
    for (let x = -32768; x < 32768; x += 4096) {
      for (let z = -32768; z < 32768; z += 4096) {
        if (x >= -HALF && z >= -HALF && x < HALF && z < HALF) continue
        const geometry = patch(city, x, z, 4096, 64, true)
        if (geometry) {
          const mesh = new T.Mesh(geometry, this.distant)
          mesh.matrixAutoUpdate = false
          mesh.matrixWorldAutoUpdate = false
          mesh.updateMatrix()
          mesh.updateMatrixWorld(true)
          scene.add(mesh)
        }
      }
    }
    for (let x = -HALF; x < HALF; x += 512) {
      for (let z = -HALF; z < HALF; z += 512) {
        const geometry = patch(city, x, z, 512, 32)
        if (!geometry) continue
        const mesh = new T.Mesh(geometry, this.distant)
        mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        mesh.matrixWorldAutoUpdate = false
        mesh.updateMatrix()
        mesh.updateMatrixWorld(true)
        scene.add(mesh)
        this.chunks.push({
          x: x + 256, z: z + 256,
          map: Math.floor(x / 1024) + '_' + Math.floor(z / 1024),
          step: 32, mesh,
        })
      }
    }
  }

  private load(name: string) {
    if (!this.city.tiles.has(name) || this.tiles.has(name)) return
    const pending = this.loading.get(name)
    if (pending) return pending
    const request = texture('city/land/' + name + '.webp', false, false, 8)
      .then(tex => {
        const [x, z] = name.split('_').map(Number)
        const material = terrainMaterial(this.assets, this.tracks, this.weather, tex, x * 1024, z * 1024)
        this.tiles.set(name, { material, texture: tex })
        this.lawn.invalidate()
        for (const chunk of this.chunks) {
          if (chunk.map === name && chunk.step < 32) chunk.mesh.material = material
        }
      })
      .catch(err => console.warn('Local terrain texture unavailable', err))
      .finally(() => this.loading.delete(name))
    this.loading.set(name, request)
    return request
  }

  update(p: Point) {
    this.lawn.update(p, this.city, this.tiles)
    if (distance(p, this.last) < 48) return
    this.last = { x: p.x, z: p.z }
    const needed = new Set<string>()
    for (const chunk of this.chunks) {
      const d = distance(p, chunk)
      const level = d < 585 ? 4 : d < 1030 ? 8 : d < 1640 ? 16 : 32
      if (d < 1750) needed.add(chunk.map)
      if (level === chunk.step) continue
      const geometry = patch(this.city, chunk.x - 256, chunk.z - 256, 512, level)
      if (!geometry) continue
      chunk.mesh.geometry.dispose()
      chunk.mesh.geometry = geometry
      chunk.step = level
      chunk.mesh.material = level < 32 ? this.tiles.get(chunk.map)?.material ?? this.distant : this.distant
      chunk.mesh.castShadow = level === 4
    }
    for (const [name, tile] of this.tiles) {
      if (!needed.has(name)) {
        tile.material.dispose()
        tile.texture.dispose()
        this.tiles.delete(name)
      }
    }
    for (const name of needed) void this.load(name)
  }

  async ready(p: Point) {
    this.update(p)
    const local = this.chunks.filter(chunk => distance(chunk, p) < 585)
    await Promise.all(local.map(chunk => this.load(chunk.map)))
    this.lawn.update(p, this.city, this.tiles)
  }
}
