import * as T from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import { downhill, flights, gardenClearance, halfWalk, hill, plantingRows, railOffset, treadDepth, treadHeight } from './lombard-block'
import { bearing, clamp, mix, offset, randomSource } from './math'
import { architecturalPaint, pavement } from './patina'
import { freezeScenery, paintedSurface, Scenery, type XYZ } from './scenery'

function brickwork(assets: Assets) {
  const material = new T.MeshStandardMaterial({ roughness: .87, side: T.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.uniforms.groundGrain = { value: assets.textures.groundgrain }
    shader.vertexShader = 'varying vec2 bricks;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbricks = uv;')
    shader.fragmentShader = pavement + 'varying vec2 bricks;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float d = abs(bricks.x);
        vec2 grain = groundSample(vec2(1.,1.),bricks/1.7).rg;
        float dirt = roadGrain(bricks).g;
        vec2 grid = bricks / vec2(.23,.112);
        vec2 aa = fwidth(grid);
        grid.x += .5 * mod(floor(grid.y),2.);
        vec2 edge = abs(fract(grid)-.5) + grain.r*.019;
        vec2 joints = 1.-smoothstep(vec2(.454)-aa*.45,vec2(.5)+aa*.45,edge);
        float bond = mix(joints.x*joints.y,.9,clamp(max(aa.x,aa.y),0.,1.));
        float shade = fract(sin(dot(floor(grid),vec2(117.1,71.7)))*43758.54);
        vec3 clay = mix(vec3(.23,.081,.056),vec3(.42,.182,.115),mix(shade,.5,min(aa.y,1.)));
        clay *= .74 + .26 * smoothstep(.22,.61,abs(d-1.36));
        vec3 paver = mix(vec3(.105,.069,.055),clay,bond);
        float seam = smoothstep(.48,.5,abs(fract(bricks.y/.93)-.5));
        vec3 stone = vec3(.41,.376,.324)*(1.-seam*.36);
        diffuseColor.rgb = d < 2.16 ? paver : stone;
        diffuseColor.rgb *= (1.+grain.g*1.15+dirt*.94) * (1.-.48*smoothstep(2.03,2.34,d)*(1.-step(2.4,d)));
        float depth = grain.g*.004 + (d < 2.16 ? bond*.005 : -seam*.004);
      `)
      .replace('#include <normal_fragment_maps>', 'normal = grainNormal(-vViewPosition,normal,depth);')
  }
  return material
}

function switchbacks(city: City, assets: Assets) {
  const upper = city.streets.get('8449000')!, lower = city.streets.get('8448000')!
  const terrace = city.streets.get('9264000')!
  const points = [...upper.points.slice(0, -1), ...lower.points].map(p => new T.Vector3(p.x, 0, p.z))
  const curve = new T.CatmullRomCurve3(points)
  const count = Math.ceil(curve.getLength() / .42)
  let path = curve.getSpacedPoints(count)
  // Fair the survey corners before offsetting either curb. Independent
  // segment normals would overlap the inner courses at a tight hairpin.
  for (let i = 0; i < 4; i++) path = path.map((p, j) => j < 2 || j > count - 2 ? p :
    p.clone().multiplyScalar(.5).addScaledVector(path[j - 2], .25).addScaledVector(path[j + 2], .25))
  const apron = [[2.16, 0], [2.32, -.012], [2.34, .131], [2.38, .151], [2.56, .151], [2.57, -.08]]
  const section = [...apron.map(([d, h]) => [-d, h]).reverse(),
    ...Array.from({ length: 9 }, (_, i) => [(i - 4) * .432, 0]), ...apron]
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  let s = 0
  for (let i = 12; i <= count - 12; i++) {
    const p = path[i], yaw = bearing(path[i - 1], path[i + 1])
    s += p.distanceTo(path[i - 1])
    const ramp = clamp((terrace.closest(p).distance - 3.8) / 1.3, 0, 1)
    for (const [j, [d, h]] of section.entries()) {
      const q = offset(p, yaw, 0, d)
      const n = vertices.length / 3
      vertices.push(q.x, city.terrainHeight(q.x, q.z) + .042 + h * (d < 0 ? ramp : 1), q.z)
      uvs.push(d, s)
      if (i === 12 || !j) continue
      const prev = n - section.length
      indices.push(prev - 1, n - 1, n, prev - 1, n, prev)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, brickwork(assets))
  mesh.receiveShadow = true
  return mesh
}

function stairways(city: City, assets: Assets) {
  const stone = new Scenery()
  const iron = 0x35443c
  for (const { start, end, d } of flights) {
    const depth = treadDepth(end - start)
    const edge = railOffset(d)
    let last: XYZ | undefined
    for (let i = 0; i < Math.round((end - start) / depth); i++) {
      const s = start + depth * i
      const p = hill(s + depth / 2, d)
      const a = treadHeight(city, s, d - halfWalk), b = treadHeight(city, s, d + halfWalk)
      const y = (a + b) / 2
      const roll = Math.atan2(b - a, 2 * halfWalk)
      stone.box([p.x, y - .161, p.z], [2 * halfWalk, .32, depth], 0xada598, -downhill, 0, roll)
      const lip = hill(s + depth - .019, d)
      stone.box([lip.x, y - .015, lip.z], [2 * halfWalk, .035, .068], 0xccc0ac, -downhill, 0, roll)
      const curb = hill(s + depth / 2, edge)
      stone.box([curb.x, treadHeight(city, s, edge) - .075, curb.z], [.156, .33, depth], 0x857e71, -downhill)
      if (i % 4 && s + depth < end - .01) continue
      const post = hill(s + .12, edge)
      const base = treadHeight(city, s, edge)
      const top: XYZ = [post.x, base + .95, post.z]
      stone.cylinder([post.x, base + .5, post.z], .029, .91, iron)
      stone.cylinder([post.x, base + .106, post.z], .069, .044, iron)
      if (last) {
        stone.tube(last, top, .036, iron)
        stone.tube([last[0], last[1] - .45, last[2]], [top[0], top[1] - .45, top[2]], .018, iron)
      }
      last = top
    }
  }
  return stone.build(architecturalPaint(assets.textures.patina))
}

function gardenBed(city: City, assets: Assets) {
  const clearance = gardenClearance(city)
  const bed = new T.PlaneGeometry(132, 19.7, 198, 30)
  const { position, uv } = bed.attributes
  for (let i = 0; i < position.count; i++) {
    const s = position.getX(i), d = .22 - position.getY(i)
    const p = hill(s, d)
    const edge = Math.min(clearance(p), 66 - Math.abs(s))
    position.setXYZ(i, p.x, city.terrainHeight(p.x, p.z) + clamp(.055 + edge * .13, -.08, .165), p.z)
    uv.setXY(i, s / 3, d / 3)
  }
  bed.computeVertexNormals()
  const mesh = new T.Mesh(bed, new T.MeshLambertMaterial({ map: assets.textures.turf, color: 0xaaa58a }))
  mesh.receiveShadow = true
  return mesh
}

// A single lacecap floret texture, tinted and crossed in pairs per head.
function flowerHeads() {
  const random = randomSource(1922)
  const material = paintedSurface(384, 384, c => {
    c.translate(192, 192)
    for (let i = 0; i < 170; i++) {
      const r = Math.sqrt(random()) * 158
      const theta = random() * Math.PI * 2
      const x = r * Math.cos(theta), y = r * Math.sin(theta)
      const value = (.58 + random() * .44) * (1 - .32 * y / 158 - .19 * r / 158)
      c.fillStyle = new T.Color().setScalar(value).getStyle()
      for (let j = 0; j < 4; j++) {
        const t = theta + j * Math.PI / 2
        c.beginPath()
        c.ellipse(x + 11 * Math.cos(t), y + 11 * Math.sin(t), 13, 9, t, 0, Math.PI * 2)
        c.fill()
      }
      c.fillStyle = '#e6d78e'
      c.fillRect(x - 3, y - 3, 6, 6)
    }
  })
  material.side = T.DoubleSide
  material.map!.anisotropy = 2
  return material
}

function hydrangeas(city: City, assets: Assets) {
  const rand = randomSource(8448)
  const leaves = new Scenery(), flowers = new Scenery()
  const shrub = new T.PlaneGeometry()
  const uv = shrub.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * .97 + 1.015) / 4, (uv.getY(i) * .97 + .015) / 3)
  const foliage = new T.MeshLambertMaterial({ map: assets.textures.grove, side: T.DoubleSide, alphaTest: .4 })
  const card = new T.PlaneGeometry()
  const petals = [0xf6d5cd, 0xffffff, 0xaebaf5, 0xda91b7, 0x9984ce, 0xf3e8cd]
  const greens = [0xb5e294, 0xb8cf7e, 0x9ac291, 0xc8e598]
  for (const { start, end, d } of plantingRows(city)) {
    for (let s = start; s <= end; s++) {
      const p = hill(s + rand() * .24 - .12, d + rand() * .24 - .12)
      const y = city.ground(p)
      const high = .53 + rand() * .27 + .13 * Math.sin(.66 * s + d * .4)
      const leaf = greens[Math.floor(rand() * greens.length)]
      const color = petals[Math.floor((s + 70 + d * .4 + rand()) / 2.8) % petals.length]
      for (let i = 0; i < 4; i++) {
        const yaw = i * 1.57 + rand() * .6
        const at = offset(p, yaw, .29)
        leaves.solid(shrub, [at.x, y + high * .54, at.z], [1.65, high + .42, 1], leaf, -yaw, .17 + rand() * .63)
      }
      if (rand() < .36) continue
      for (let i = 0; i < 5; i++) {
        const at = offset(p, i * 1.257, .35 * rand())
        const size = mix(.21, .42, rand())
        const position: XYZ = [at.x, y + high + rand() * .21, at.z]
        const yaw = rand() * Math.PI
        flowers.solid(card, position, [size, size, 1], color, yaw, -.57)
        flowers.solid(card, position, [size, size, 1], color, yaw + 1.57, -.52)
      }
    }
  }
  return new T.Group().add(gardenBed(city, assets), leaves.build(foliage), flowers.build(flowerHeads(), false))
}

export function lombardGardens(city: City, assets: Assets) {
  const root = new T.Group().add(switchbacks(city, assets), stairways(city, assets), hydrangeas(city, assets))
  freezeScenery(root)
  return root
}
