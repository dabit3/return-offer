import * as T from 'three'
import type { Block, City, Fixture, Street, StreetSection } from './city'
import { crossingLanes, minMarkedSpan, roadPose, stopBar, stripeCenter } from './city'
import type { Assets } from './assets'
import { distance, offset, randomSource } from './math'
import { contactTexture, ModelBatch, Scenery, type XYZ } from './scenery'
import { trolleybus, Wires } from './overhead'
import { materialScan, pavement, relief } from './patina'
import { atEighteenth, castroPromenade } from './castro-block'
import { honorWalk } from './honor-walk'

// The stickers on long poles sit at reach height. Use the bare part of
// the same galvanized sheet on the upper shafts and the overhead fittings.
const lampGlass = 0xc7bba3

function galvanized(assets: Assets, dusk: { value: number }) {
  const mat = new T.MeshStandardMaterial({ roughness: .64, metalness: .22 })
  mat.onBeforeCompile = shader => {
    shader.uniforms.fittings = { value: assets.textures.utilities }
    shader.uniforms.dusk = dusk
    shader.uniforms.lampGlass = { value: new T.Color(lampGlass) }
    shader.vertexShader = 'varying vec3 wrap;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float h = length(instanceMatrix[1].xyz);
        float y = (position.y + .5) * h;
        float turn = fract(dot(instanceMatrix[3].xz,vec2(.423,.361)));
        wrap = vec3(uv.x+turn,y,step(3.,h)*step(.26,turn));
      `)
    shader.fragmentShader = materialScan + relief + `
      uniform sampler2D fittings;
      uniform float dusk;
      uniform vec3 lampGlass;
      varying vec3 wrap;
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float paper = smoothstep(.82,.89,wrap.y)*(1.-smoothstep(1.66,1.81,wrap.y))*wrap.z;
        vec3 post = scan(fittings,vec2(2.,0.),vec2(.12+.093*sin(6.283*wrap.x),wrap.y*.69));
        vec3 flyer = scan(fittings,vec2(2.,0.),vec2(wrap.x,wrap.y-.82));
        diffuseColor.rgb *= .5 + 2.42*post.g;
        diffuseColor.rgb = mix(diffuseColor.rgb,flyer,paper);
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = grainNormal(-vViewPosition,normal,mix(post.g*.0014,flyer.g*.004,paper));
        roughnessFactor += .21*paper;
        metalnessFactor *= 1.-paper;
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        #ifdef USE_COLOR
          if (dusk > .001 && distance(vColor.rgb,lampGlass) < .001)
            totalEmissiveRadiance += vec3(5.,2.12,.54) * dusk;
        #endif
      `)
  }
  return mat
}

export function streetMaterials(assets: Assets, dusk: { value: number }) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .78 })
  mat.polygonOffset = true
  mat.polygonOffsetFactor = -1
  mat.polygonOffsetUnits = -1
  mat.onBeforeCompile = shader => {
    shader.uniforms.dirt = { value: assets.textures.noise }
    shader.uniforms.groundGrain = { value: assets.textures.groundgrain }
    shader.uniforms.covers = { value: assets.textures.utilities }
    shader.uniforms.street = { value: assets.textures.street }
    shader.vertexShader = 'attribute vec3 stamp; varying vec3 detail; varying vec3 world;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nworld=position; detail=stamp;')
    shader.fragmentShader = pavement + materialScan + `
      varying vec3 detail;
      varying vec3 world;
      uniform sampler2D dirt, covers, street;
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 tar = roadGrain(world.xz);
        float metal = 0.;
        float height = tar.g*.0033;
        if (detail.z < 0.) {
          vec2 stamp = texture2D(dirt,world.xz*.69).rg;
          float chalk = stamp.r*.69+texture2D(dirt,world.xz/11.).g*.31;
          float rim = smoothstep(.70,1.,abs(detail.x*2.-1.));
          float wear = chalk + .57*tar.g - .17*rim;
          float close = 1.-smoothstep(22.,63.,length(vViewPosition));
          float chips = smoothstep(.18,.29,wear + (stamp.g-.5)*.18);
          if (wear < mix(.13,.208,close)) discard;
          diffuseColor.rgb *= mix(.62+.38*chalk,.49+.57*wear,close);
          diffuseColor.rgb *= mix(1.,.72+.28*chips,close);
          height += .0015*chips*close;
        } else {
          vec2 st = detail.xy;
          float tile = round(detail.z);
          vec2 cell = vec2(mod(tile,3.),1.-floor(tile/3.));
          vec3 cover = scan(covers,cell,st);
          vec2 delta = abs(st-.5);
          float edge = max(delta.x,delta.y);
          if (tile < 2.5) {
            float radius = tile < 1.5 ? length(delta) : edge;
            if (radius > .466 + .065*tar.r) discard;
            metal = 1.-smoothstep(.425,.451,radius);
            diffuseColor.rgb = cover * vec3(.88,.91,.94);
            height = clamp(cover.g,.04,.44) * .017;
          } else {
            // Blend the repair into the same aggregate as the road.
            float blend = 1.-smoothstep(.27,.49,edge-.11*tar.g);
            vec3 base = texture2D(street,world.xz/5.95).rgb;
            if (blend < .01) discard;
            vec3 asphalt = mix(base * (1. + tar),cover,blend);
            diffuseColor.rgb = pow(max(asphalt,vec3(.001)),vec3(1.15)) * vec3(.84,.89,.96);
            height += cover.g*.008*blend;
          }
        }
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = grainNormal(-vViewPosition,normal,height);
        roughnessFactor = mix(.79,.49,metal);
        metalnessFactor = metal*.53;
      `)
  }
  return { markings: mat, hardware: galvanized(assets, dusk) }
}

const yellow = new T.Color(0xe2ac44)
const white = new T.Color(0xe6e3cf)
const green = new T.Color(0x449773)
const decal = new T.Color(0xffffff)
const flag = [0xe53538, 0xff842c, 0xffce32, 0x189958, 0x2169c0, 0x8a459e].map(c => new T.Color(c))

export { roadPose }

// The middle stall on Mission is the founders' two-hour office.
export const missionParking = { street: '9121000', start: 45.9, length: 6.4, width: 2.45 }

// On the block outside Orbit, southbound cyclists pass between the loading
// area and the sidewalk. The taxi and lane markings share the same setback.
export const orbitCycleway = { street: '5691000', width: 1.76 }

const patch = new T.PlaneGeometry().rotateX(-Math.PI / 2)
const occlusion = new T.MeshBasicMaterial({
  transparent: true, map: contactTexture(), depthWrite: false, opacity: 0.47,
})

// Project the contact patch onto the hillside. Poles stay upright, crates and bikes tilt with it.
export function sidewalk(city: City, items: Fixture[], assets: Assets) {
  const models = new ModelBatch()
  const racks = new Scenery()
  const shadows = new T.InstancedMesh(patch, occlusion, items.length)
  const node = new T.Object3D()
  for (const [i, p] of items.entries()) {
    const { x, z, yaw, radius, halfLength, rotation, model, height } = p
    const y = city.ground(p)
    const slope = (a: number) => Math.atan(city.ground(offset(p, a, 0.5)) - city.ground(offset(p, a, -0.5)))
    const pitch = slope(yaw)
    const roll = slope(yaw + Math.PI / 2)
    node.position.set(x, y + 0.022, z)
    node.rotation.set(pitch, -yaw, roll, 'YXZ')
    node.scale.set(0.37 + radius * 3.4, 1, 0.37 + halfLength * 3.4)
    node.updateMatrix()
    shadows.setMatrixAt(i, node.matrix)
    const lean = model === 'fruit' || model === 'pallet' || model === 'bike' || model === 'trash' || model === 'chalk'
    const foundation = model === 'station' ? 0.59 : 0.019
    models.add(model, [x, y - foundation, z], height, rotation, 1, lean ? slope(-rotation) : 0,
      lean ? slope(Math.PI / 2 - rotation) : 0)
    if (model === 'bike') {
      const a = offset(p, yaw, -0.35, 0.19)
      const b = offset(p, yaw, 0.35, 0.19)
      for (const end of [a, b]) racks.cylinder([end.x, city.ground(end) + 0.39, end.z], 0.035, 0.84, 0x52595a)
      racks.tube([a.x, city.ground(a) + 0.8, a.z], [b.x, city.ground(b) + 0.8, b.z], 0.035, 0x52595a)
    }
  }
  const group = models.build(assets)
  group.add(shadows, racks.build())
  return group
}

const stripeHalfLength = 1.38

// One-way carriageways can overlap at a junction. Leave the whole
// controlled crossing (including its stop bar) clear of extra stripes.
function overlapsCrossing(x: number, z: number, { center, width }: Block['crosswalks'][number]) {
  const dx = x - center.x, dz = z - center.z
  const sin = Math.sin(center.yaw), cos = Math.cos(center.yaw)
  const along = dx * sin - dz * cos
  const side = dx * cos + dz * sin
  const padding = 1.6 // stripe radius plus clearance for the stop bar
  // Don't leave a second row under a car waiting at the stop line.
  return along > stripeCenter - stopBar - padding - 3 && along < padding + stripeHalfLength &&
    Math.abs(side) < width + padding
}

class Paint {
  private vertices: number[] = []
  private colors: number[] = []
  private indices: number[] = []
  private stamps: number[] = []
  city: City
  constructor(city: City) { this.city = city }

  line(road: Street, start: number, end: number, side: number, width: number, color: T.Color, tile = -1) {
    const num = Math.ceil((end - start) / (tile < 0 ? 1.5 : .36))
    if (num < 1) return
    const base = this.vertices.length / 3
    const rise = tile < 0 ? .019 : tile < 3 ? .025 : .012
    for (let i = 0; i <= num; i++) {
      const p = roadPose(road, start + (end - start) * i / num, side)
      const dx = Math.cos(p.yaw) * width * 0.5
      const dz = Math.sin(p.yaw) * width * 0.5
      for (const sign of [-1, 1]) {
        const x = p.x + dx * sign
        const z = p.z + dz * sign
        this.vertices.push(x, this.city.height(x, z) + rise, z)
        this.colors.push(color.r, color.g, color.b)
        this.stamps.push((sign + 1) / 2, i / num, tile)
      }
      if (i) {
        const j = base + i * 2
        this.indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
      }
    }
  }

  // Run the stripes all the way across the street, sampling the grade
  // across both lanes. The white edges share the ordinary zebra footprint.
  rainbow(road: Street, at: number, end: number) {
    const steps = Math.ceil(road.halfWidth * 3)
    const direction = end ? -1 : 1
    for (const [j, color] of [white, ...flag, white].entries()) {
      const edge = color === white
      const center = edge ? (j ? 1.31 : -1.31) : (j - 3.5) * .376
      const half = edge ? .095 : .188
      for (let i = 0; i <= steps; i++) {
        const side = (road.halfWidth - .13) * (i / steps * 2 - 1)
        const n = this.vertices.length / 3
        for (const sign of [-1, 1]) {
          const p = road.sample(at + direction * (center + sign * half), side)
          this.vertices.push(p.x, this.city.ground(p) + .023, p.z)
          this.colors.push(color.r, color.g, color.b)
          this.stamps.push((1 + sign) / 2, i / steps, -1)
        }
        if (i) this.indices.push(n - 2, n - 1, n, n, n - 1, n + 1)
      }
    }
  }

  utilities(section: StreetSection, first: number, last: number) {
    const { road } = section
    const rand = randomSource(Number(road.id) ^ 13759)
    for (let s = first + 6 + rand() * 12; s < last - 3; s += 18 + 17 * rand()) {
      // Consume the same draws on both halves of a streaming boundary.
      const sign = rand() > .5 ? 1 : -1
      const choice = rand()
      const variation = rand()
      if (s < section.start || s >= section.end) continue
      if (choice < .31 && road.sidewalk > 2.12 && road.points.length === 2) {
        this.line(road, s - .48, s + .48, sign * (road.halfWidth + 1.53), .86, decal, 2)
      } else if (choice < .68) {
        const drain = choice < .5
        const d = drain ? .49 : .42
        const side = drain ? 1.08 : road.halfWidth - 1.54
        if (this.city.nearTracks(roadPose(road, s, sign * side), 1.32)) continue
        this.line(road, s - d, s + d, sign * side, d * 2, decal, drain ? 0 : 1)
      } else {
        const d = 1.16 + variation * .72
        const side = sign * (road.halfWidth - 2.18)
        if (this.city.nearTracks(roadPose(road, s, side), 1.92)) continue
        this.line(road, s - d, s + d, side, 2.05, decal, choice < .83 ? 3 : 4)
      }
    }
  }

  build(material: T.Material) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('stamp', new T.Float32BufferAttribute(this.stamps, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    mesh.receiveShadow = true
    return mesh
  }
}

function streetLamp(props: Scenery, lamps: T.Vector3[], center: XYZ, size: XYZ) {
  props.sphere(center, size, lampGlass)
  lamps.push(new T.Vector3(...center))
}

// The same trolley poles that carry the contact wires support the
// pedestrian fixtures and paired flag brackets above the widened walk.
function castroLights(city: City, { road, start, end }: StreetSection, props: Scenery, lamps: T.Vector3[]) {
  const metal = 0x39423e
  for (const s of road.supports) {
    if (s < start || s >= end) continue
    for (const side of [-1, 1]) {
      const pole = roadPose(road, s, side * (road.halfWidth + .49))
      const ground = city.ground(pole)
      const at = (d: number, h: number, fold = 0): XYZ => {
        const p = offset(pole, pole.yaw, fold, side * d)
        return [p.x, ground + h, p.z]
      }
      props.tube(at(0, 4.05), at(1.15, 4.05), .048, metal)
      props.tube(at(0, 3.56), at(.81, 4.04), .034, metal)
      props.cylinder(at(1.02, 3.96), .24, .14, metal)
      streetLamp(props, lamps, at(1.02, 3.88), [.187, .114, .187])
      for (const h of [4.39, 6.17]) {
        props.cylinder(at(0, h), .142, .098, metal)
        props.tube(at(0, h), at(1.39, h), .023, metal)
        props.sphere(at(1.39, h), [.046, .046, .046], 0xb69555)
      }
      for (const [j, color] of flag.entries()) {
        const h = 6.02 - j * .296
        props.beam(at(.15, h), at(.71, h, .06), .018, color, .297)
        props.beam(at(.71, h, .06), at(1.33, h), .018, color, .297)
      }
    }
  }
}

export function streetDecor(city: City, sections: StreetSection[], materials: ReturnType<typeof streetMaterials>, lamps: T.Vector3[]) {
  const area = new T.Group()
  const lines = new Paint(city)
  const props = new Scenery()
  const wires = new Wires()
  for (const section of sections) {
    const { road } = section
    if (road.trolley) trolleybus(city, section, props, wires)
    const width = road.halfWidth
    const marine = road.name === 'Marine Dr'
    const buffer = road.buffer
    const [startControl, endControl] = road.controls
    const first = startControl ? startControl.setback + stopBar : buffer
    const last = road.length - (endControl ? endControl.setback + stopBar : buffer)
    const begin = Math.max(first, section.start)
    const end = Math.min(last, section.end)
    if (begin >= end) continue
    const major = road.grade <= 4 || width >= 6.4
    if (width >= 4.65 && !marine && road.grade > 1) lines.utilities(section, first, last)
    // Narrow local streets with no parking lanes have an unmarked center.
    if (!road.oneWay && (marine || major || (width >= 4 && road.sidewalk >= 1.8))) {
      lines.line(road, begin, end, -0.115, 0.117, yellow)
      lines.line(road, begin, end, 0.115, 0.117, yellow)
    }
    if (road.oneWay || width > 7) {
      const count = Math.max(2, Math.round(width / 1.9))
      for (let j = 1; j < count; j++) {
        const side = -width + j * width * 2 / count
        if (!road.oneWay && Math.abs(side) < 0.5) continue
        const dash = first + 1 + 9 * Math.ceil((begin - first - 1) / 9)
        for (let s = dash; s < Math.min(end, last - 3); s += 9) lines.line(road, s, s + 3, side, 0.133, white)
      }
    }
    for (const sign of [-1, 1]) {
      if (road.id === orbitCycleway.street && sign === 1) {
        const edge = width - orbitCycleway.width
        lines.line(road, begin, end, edge, 0.14, white)
        lines.line(road, begin, end, width - 0.103, 0.11, white)
        const firstStripe = first + 8 * Math.ceil((begin - first) / 8)
        for (let s = firstStripe; s < end; s += 8) {
          lines.line(road, s, Math.min(last, s + 2.51), width - 0.913, 1.48, green)
        }
        continue
      }
      if (road.id === missionParking.street && sign === 1) {
        const { start, length, width: depth } = missionParking
        const stop = start + 3 * length
        if (begin < start) lines.line(road, begin, Math.min(end, start), width - 0.45, 0.1, white)
        if (end > stop) lines.line(road, Math.max(begin, stop), end, width - 0.45, 0.1, white)
        if (begin < stop && end > start) {
          lines.line(road, Math.max(begin, start), Math.min(end, stop), width - depth, 0.105, white)
          for (let i = 0; i <= 3; i++) {
            const at = start + i * length
            if (at >= begin && at < end) lines.line(road, at - 0.052, at + 0.052, width - depth / 2, depth, white)
          }
        }
        continue
      }
      if (width > 4.5 || marine) lines.line(road, begin, end, sign * (width - 0.45), 0.1, white)
      if (road.name === 'Market St') {
        lines.line(road, begin, end, sign * (width - 1.53), 1.62, green)
      }
    }
    if (marine || road.grade === 1 || end - begin < minMarkedSpan) continue
    for (const [i, control] of road.controls.entries()) {
      if (road.mergedEnd === i) continue
      if (!control && (!major || road.length < 42)) continue
      const setback = control?.setback ?? buffer
      const at = road.crosswalk(i)
      if (at < section.start || at >= section.end) continue
      const nearby = city.nearby(road.sample(at), 48).flatMap(b => b.crosswalks)
        .filter(c => !control || (control.phase >= 0 && c.control.phase === control.phase &&
          c.control.cross === control.cross && c.width > width))
      // Only trim duplicate paint where every path ends inside another lane.
      const separate = nearby.length > 0 && crossingLanes.some(d => [at - d, at + d].some(s =>
        [-1, 1].every(sign => city.clearOfRoads(roadPose(road, s, sign * road.landing), 'paint'))))
      let shared = false
      if (atEighteenth(road.id, i)) lines.rainbow(road, at, i)
      else {
        const half = control?.sharedStripe ? .96 : stripeHalfLength
        const runs: number[][] = [[]]
        for (let side = -width + .65; side < width; side += 1.12) {
          const p = roadPose(road, at, side)
          if (!separate && nearby.some(c => overlapsCrossing(p.x, p.z, c))) {
            shared = true
            if (runs.at(-1)!.length) runs.push([])
          } else if (width - side >= .29) runs.at(-1)!.push(side)
        }
        for (const run of runs) {
          // A detached stripe or pair on a redundant row doesn't span even one lane.
          if (shared && run.length < 3) continue
          for (const side of run) {
            const stripe = Math.min(.53, 2 * (width - side - .17))
            lines.line(road, at - half, at + half, side, stripe, white)
          }
        }
      }
      if (control && !shared) {
        const bar = i ? road.length - setback - stopBar : setback + stopBar
        const span = road.oneWay ? 2 * width : width
        lines.line(road, bar - 0.16, bar + 0.16, road.oneWay ? 0 : (i ? 1 : -1) * width / 2, span - 0.32, white)
      }
    }
    if (castroPromenade(road.id)) {
      honorWalk(city, section, area)
      castroLights(city, section, props, lamps)
      continue
    }
    const rng = randomSource(Number(road.id))
    const park = road.area === 'Presidio' || road.area === 'Golden Gate Park'
    for (let s = first + 7; s < end; s += 31 + rng() * 10) {
      let sign = rng() > 0.5 ? 1 : -1
      if (s < begin) continue
      let p = roadPose(road, s, sign * (width + 0.69))
      if (!city.clearOfRoads(p)) {
        sign = -sign
        p = roadPose(road, s, sign * (width + 0.69))
        if (!city.clearPoleSite(p)) continue
      }
      const y = city.ground(p)
      if (y < 1.1 || city.nearby(p, 1.6).some(block => block.trees.some(tree => distance(tree, p) < 1.6))) continue
      const h = park ? 5.1 : 8.2
      const color = park ? 0x364337 : 0x727975
      props.cylinder([p.x, y + h / 2, p.z], 0.097, h, color)
      props.cylinder([p.x, y + 0.42, p.z], 0.176, 0.92, color)
      props.cylinder([p.x, y + .072, p.z], .207, .146, color)
      props.cylinder([p.x, y + .879, p.z], .184, .049, color)
      props.cylinder([p.x, y + .932, p.z], .139, .097, color)
      const end = offset(p, p.yaw, 0, sign * -1.82)
      const elbow = offset(p, p.yaw, 0, sign * -0.61)
      props.tube([p.x, y + h - 0.57, p.z], [elbow.x, y + h - 0.14, elbow.z], 0.068, color)
      props.tube([elbow.x, y + h - 0.14, elbow.z], [end.x, y + h, end.z], 0.058, color)
      props.sphere([end.x, y + h - 0.045, end.z], [0.34, 0.12, 0.34], 0x646a65)
      streetLamp(props, lamps, [end.x, y + h - .114, end.z], [.28, .064, .28])
    }
  }
  area.add(lines.build(materials.markings), props.build(materials.hardware))
  if (sections.some(section => section.road.trolley)) area.add(wires.build())
  return area
}
