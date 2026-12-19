import * as T from 'three'
import type { Assets } from './assets'
import type { City, RailLine, Street } from './city'
import { roadPose } from './city'
import type { Collision } from './collision'
import { bearing, distance, offset } from './math'
import { Wires } from './overhead'
import { materialScan, relief } from './patina'
import { Scenery, label } from './scenery'

function banner(color: string, text: string) {
  const result = label(0.94, 2.46, 300, (c, w, h) => {
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#f9eca7'
    c.beginPath()
    c.arc(180, 140, 115, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#022a47'
    for (let i = 0; i < 9; i++) c.fillRect(i * 38, 152 + Math.sin(i * 1.71) * 93, 37, 218)
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.font = 'italic 800 101px "Barlow Condensed"'
    text.split(' ').forEach((word, i) => c.fillText(word, w / 2, 467 + i * 103, w - 38))
    c.font = '500 35px "IBM Plex Mono"'
    c.fillText('SF  /  PORT', w / 2, h - 29)
  })
  result.material.side = T.DoubleSide
  return result
}

const polished = new T.Color(0xc2bfac)
const joint = new T.Color(0x443e37)
const groove = new T.Color(0x231f1b)

function railMaterial(assets: Assets) {
  const steel = new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  })
  steel.onBeforeCompile = shader => {
    shader.uniforms.metals = { value: assets.textures.textiles }
    shader.vertexShader = 'varying vec2 trackUV;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntrackUV = uv;')
    shader.fragmentShader = materialScan + relief + 'varying vec2 trackUV; uniform sampler2D metals;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        // Wheels burnish the crown. Leave oxide along the margins and
        // a dark recessed seam in the flangeway and the cable slot.
        vec3 wear = scan(metals,vec2(2.,0.),trackUV*vec2(.37,.83)) - .5;
        float edge = abs(trackUV.x*2.-1.);
        float bright = smoothstep(.25,.43,vColor.r);
        float crown = bright*(1.-smoothstep(.38,.94,edge+wear.g*.39));
        float seam = 1.-smoothstep(.001,.009,abs(fract(trackUV.y/11.9+.5)-.5));
        vec3 oxide = vec3(.17,.094,.047)*(1.+wear.g*1.9);
        diffuseColor.rgb = mix(diffuseColor.rgb,oxide,(1.-crown)*bright*.88);
        diffuseColor.rgb *= max(.32,1. + wear.g*(1.6-crown) - .49*seam - .51*edge*edge);
        float profile = .0014*wear.r - .0024*seam - .0011*edge*edge;
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = grainNormal(-vViewPosition,normal,profile);
        roughnessFactor = .76-.5*crown+.13*wear.g;
        metalnessFactor = .33+.39*crown;
      `)
  }
  return steel
}

// Standard gauge on the F, narrow gauge and a central grip slot on the cable lines.
function railBed(city: City, line: RailLine, begin: number, end: number, steel: T.Material) {
  const { track, electric } = line
  const gauge = electric ? 1.435 : 1.067
  const bands: [number, number, T.Color][] = []
  for (const side of [-1, 1]) {
    const at = side * gauge * 0.5
    bands.push([at, 0.075, polished], [at - 0.069 * side, 0.065, groove], [at + 0.068 * side, 0.06, joint])
    if (!electric) bands.push([side * 0.067, 0.072, polished])
  }
  if (!electric) bands.push([0, 0.063, groove])
  const vertices: number[] = []
  const uv: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const steps = Math.ceil((end - begin) / 0.93)
  const stride = bands.length * 2
  const wire = new Wires()
  let previous: [number, number, number] | undefined
  for (let n = 0; n <= steps; n++) {
    const s = begin + (end - begin) * n / steps
    const p = roadPose(track, s)
    for (const [center, width, color] of bands) {
      const j = vertices.length / 3
      for (const side of [-1, 1]) {
        const q = offset(p, p.yaw, 0, center + side * width / 2)
        vertices.push(q.x, city.ground(q) + 0.028, q.z)
        uv.push((side + 1) / 2, s + center * 1.84)
        colors.push(color.r, color.g, color.b)
      }
      if (n) indices.push(j - stride, j - stride + 1, j, j, j - stride + 1, j + 1)
    }
    if (electric && (n % 5 === 0 || n === steps)) {
      const point: [number, number, number] = [p.x, city.ground(p) + 5.83, p.z]
      if (previous) wire.segment(previous, point)
      previous = point
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const bed = new T.Mesh(geo, steel)
  bed.receiveShadow = true
  if (electric) bed.add(wire.build())
  return bed
}

function masts(city: City, track: Street) {
  const signs = [banner('#c94834', 'BAY SIDE'), banner('#167870', 'SF TECH WEEK')]
  const group = new T.Group()
  const props = new Scenery()
  const wires = new Wires()
  for (const [i, s] of track.supports.entries()) {
    const p = roadPose(track, s, -1.9)
    const y = city.ground(p)
    props.cylinder([p.x, y + 3.66, p.z], 0.101, 7.4, 0x3b4545)
    props.cylinder([p.x, y + 0.74, p.z], 0.158, 1.52, 0x333c3b)
    const contact = roadPose(track, s)
    const wireY = city.ground(contact) + 5.83
    props.box([p.x, wireY + .26, p.z], [4.46, .093, .104], 0x3e4344, -p.yaw)
    for (const sign of [-1, 1]) {
      const arm = offset(p, p.yaw, 0, 1.9 * sign)
      wires.segment([arm.x, wireY + .28, arm.z], [p.x, y + 7.18, p.z])
      props.cylinder([arm.x, wireY + .13, arm.z], .067, .26, 0x31332f)
    }
    props.box([contact.x, wireY + .018, contact.z], [.105, .055, .16], 0x776751, -p.yaw)
    if (s > 900 && s < 1370) {
      const ad = signs[i % signs.length].clone()
      const sign = offset(p, p.yaw, 0.59)
      ad.position.set(sign.x, y + 4.24, sign.z)
      ad.rotation.y = Math.PI / 2 - p.yaw
      group.add(ad)
    }
  }
  group.add(props.build(), wires.build())
  return group
}

function cableStop(city: City, collision: Collision, track: Street, s: number) {
  for (const shift of [3, 0, -3, 6, -6, 9, -9]) {
    const at = roadPose(track, s + shift)
    const road = city.closestStreet(at, street => street.reserved, 8)
    if (!road) continue
    const center = road.street.sample(road.s)
    const side = (at.x - center.x) * Math.cos(at.yaw) + (at.z - center.z) * Math.sin(at.yaw)
    const curb = road.street.halfWidth - side
    // On Powell and Washington, some surveyed facades extend past the curb.
    // Keep the post on the outer edge of the reserved boarding lane there.
    for (const across of [curb + 0.65, curb + 1.35, curb + 1.95, curb + 0.29, 4.33]) {
      const sign = offset(at, at.yaw, 0, Math.max(3, across))
      const crossing = city.closestStreet(sign, street => street.name !== road.street.name && !street.name.endsWith(' Tunl'), 14)
      if (crossing && crossing.distance < crossing.street.halfWidth + 0.25) continue
      if (city.nearTracks(sign, 2.32) || collision.blocked(sign, 0.38)) continue
      city.addFixture('gripstand', sign, at.yaw + Math.PI)
      return
    }
  }
}

function boardingIsland(city: City, collision: Collision, line: RailLine, s: number, name: string) {
  const group = new T.Group()
  const props = new Scenery()
  const at = roadPose(line.track, s)
  const y = city.ground(at)
  const yaw = -at.yaw
  const pitch = Math.atan2(city.ground(offset(at, at.yaw, 9)) - city.ground(offset(at, at.yaw, -9)), 18)
  const slab = (x: number, z: number, width: number, length: number, color: number, top: number) => {
    const p = offset(at, at.yaw, z, x)
    props.box([p.x, y + Math.tan(pitch) * z + top - 0.092, p.z], [width, 0.184, length], color, yaw, pitch)
  }
  for (let i = -4; i <= 4; i++) {
    slab(3.205, i * 2.4, 3.07, 2.386, i % 3 ? 0xbab7ae : 0xb5b2a9, 0.039)
    slab(1.93, i * 2.4, 0.38, 2.38, 0xf3bf42, 0.049)
  }
  slab(4.645, 0, 0.2, 21.62, 0xc9c8c2, 0.112)
  const shelter = offset(at, at.yaw, 3.5, 3.59)
  if (!collision.blocked(shelter, 1.23)) city.addFixture('canopystop', shelter, at.yaw + Math.PI)
  const pole = offset(at, at.yaw, -6.37, 3.98)
  const base = city.ground(pole)
  props.cylinder([pole.x, base + 1.79, pole.z], 0.062, 3.64, 0x3b4547)
  city.addPole(pole)
  const stop = label(2.38, 0.6, 768, (c, w, h) => {
    c.fillStyle = '#1b242d'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#bb3224'
    c.fillRect(0, 0, 146, h)
    c.fillStyle = '#fffdf8'
    c.font = 'bold 133px Inter'
    c.fillText('F', 27, 146)
    c.font = '700 77px "Barlow Condensed"'
    c.fillText(name, 176, 88, w - 194)
    c.font = '500 42px Inter'
    c.fillText('To ' + line.towards, 177, 150, w - 195)
  })
  for (const side of [-1, 1]) {
    const panel = stop.clone()
    const p = offset(pole, at.yaw, 0, side * 0.08)
    panel.rotation.y = yaw + side * Math.PI / 2
    panel.position.set(p.x, base + 3.32, p.z)
    group.add(panel)
  }
  group.add(props.build())
  return group
}

function powellStation(city: City, collision: Collision) {
  const street = city.streets.get('8747103')!
  for (const s of [42, 55, 31, 24, 64]) {
    const p = roadPose(street, s, -street.halfWidth - 2.6)
    if (city.nearTracks(p, 4) || collision.blocked(p, 2.35)) continue
    city.addFixture('station', p, p.yaw + Math.PI / 2)
    break
  }
}

function wharfBridge(city: City, assets: Assets) {
  // The walkway spans both tracks at Pier 39. Its ends meet the garages
  // above the sidewalks, leaving the trolley wire and plaza clear below.
  const a = { x: 3482.5, z: -5400 }
  const b = { x: 3474.5, z: -5352 }
  const bridge = assets.object('wharfspan', distance(a, b))
  const span = new T.Box3().setFromObject(bridge).getSize(new T.Vector3())
  bridge.scale.set(5.37 / span.x, 3.2 / span.y, 1)
  bridge.rotation.y = -bearing(a, b)
  bridge.position.set((a.x + b.x) / 2, city.ground(a) + 6.64, (a.z + b.z) / 2)
  return bridge
}

export function rails(city: City, assets: Assets, collision: Collision) {
  const tracks = new T.Group()
  const steel = railMaterial(assets)
  tracks.add(wharfBridge(city, assets))
  powellStation(city, collision)
  for (const line of city.lines) {
    const { track } = line
    for (const [s, name] of line.stops) {
      if (line.electric) tracks.add(boardingIsland(city, collision, line, s, name))
      else cableStop(city, collision, track, s)
    }
    for (let start = 0; start < track.length; start += 198) {
      tracks.add(railBed(city, line, start, Math.min(track.length, start + 198), steel))
    }
    if (line.electric && track.supports.length) tracks.add(masts(city, track))
  }
  return tracks
}
