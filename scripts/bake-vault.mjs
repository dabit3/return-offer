// node scripts/bake-vault.mjs — offline diffuse transfer for Fort Point.
// Only the small probe volume ships. The player and the masonry both
// sample it, even when the surfaces bouncing light are out of view.
import { readFile, writeFile } from 'node:fs/promises'
import { Box3, MeshBasicMaterial, Ray, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { SUN } from '../src/coastal-air.ts'
import { angle, grid, pendants } from '../src/vault.ts'
import { randomSource } from '../src/math.ts'

const file = await readFile('public/models/fortpoint.glb')
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
loader.register(() => ({ name: 'GeometryOnly', loadMaterial: async () => new MeshBasicMaterial() }))
const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
scene.updateMatrixWorld(true)

// Approximate diffuse reflectances, in linear RGB. Ignore the lamp glass:
// its luminous centre must be visible to a ray toward the fixture.
const albedo = {
  redbrick: [.39, .106, .057], granite: [.28, .26, .24], timber: [.18, .08, .04],
  yard: [.34, .31, .27], zinc: [.11, .13, .14], plaster: [.62, .54, .42],
}
const faces = []
scene.traverse(mesh => {
  if (!mesh.isMesh) return
  const material = mesh.name.split('_').at(-1)
  if (material === 'glass' || material === 'light') return
  const color = new Vector3(...(albedo[material] ?? [.29, .28, .26]))
  const { index, attributes } = mesh.geometry
  const vertex = i => new Vector3().fromBufferAttribute(attributes.position, index.getX(i)).applyMatrix4(mesh.matrixWorld)
  for (let i = 0; i < index.count; i += 3) {
    const face = new Triangle(vertex(i), vertex(i+1), vertex(i+2))
    face.color = color
    face.center = face.getMidpoint(new Vector3())
    faces.push(face)
  }
})

function partition(triangles) {
  const box = new Box3()
  for (const { a, b, c } of triangles) box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
  if (triangles.length <= 8) return { box, triangles }
  const { x, y, z } = box.getSize(new Vector3())
  const axis = x > y && x > z ? 'x' : y > z ? 'y' : 'z'
  triangles.sort((a, b) => a.center[axis] - b.center[axis])
  const mid = triangles.length >> 1
  return { box, left: partition(triangles.slice(0, mid)), right: partition(triangles.slice(mid)) }
}
const tree = partition(faces)
const hit = new Vector3(), scratch = new Vector3()
function cast(ray, limit = Infinity) {
  let nearest
  function visit(node) {
    if (!ray.intersectsBox(node.box) || node.box.distanceToPoint(ray.origin) >= limit) return
    if (!node.triangles) {
      visit(node.left)
      visit(node.right)
      return
    }
    for (const tri of node.triangles) {
      if (!ray.intersectTriangle(tri.a, tri.b, tri.c, false, scratch)) continue
      const distance = ray.origin.distanceTo(scratch)
      if (distance < limit) {
        limit = distance
        hit.copy(scratch)
        nearest = tri
      }
    }
  }
  visit(tree)
  return nearest
}

const random = randomSource(3271)
const sun = SUN.clone().applyAxisAngle(new Vector3(0, 1, 0), -angle)
const samples = 1024
const sky = [], lamps = []
const ray = new Ray(), shadow = new Ray(), normal = new Vector3(), weight = new Vector3()
function direction(v, y, azimuth) {
  const r = Math.sqrt(1 - y*y)
  return v.set(r * Math.cos(azimuth), y, r * Math.sin(azimuth))
}
function probe(p) {
  const diffuse = new Vector3(), glow = new Vector3()
  let visible = 0, solar = 0
  for (let i = 0; i < samples; i++) {
    ray.origin.copy(p)
    direction(ray.direction, 2 * (i + .5) / samples - 1, i * 2.39996323)
    weight.setScalar(1)
    for (let bounce = 0; bounce <= 3; bounce++) {
      const face = cast(ray)
      if (!face) {
        if (ray.direction.y > 0) {
          if (bounce === 0) visible += 2
          else diffuse.add(weight)
        }
        break
      }
      if (bounce === 3) break
      face.getNormal(normal)
      if (normal.dot(ray.direction) > 0) normal.negate()
      weight.multiply(face.color)
      ray.origin.copy(hit).addScaledVector(normal, .004)
      shadow.origin.copy(ray.origin)
      const cosine = sun.dot(normal)
      if (cosine > 0 && !cast(shadow.set(ray.origin, sun))) solar += cosine * weight.x
      for (const lamp of pendants) {
        const d = shadow.direction.subVectors(lamp, ray.origin)
        const distance = d.length()
        d.normalize()
        const energy = normal.dot(d) * Math.max(0, d.y)
        if (energy > 0 && !cast(shadow, distance)) glow.addScaledVector(weight, energy / (.18 + distance**2))
      }
      // Adding a uniform sphere to the normal gives a cosine-weighted hemisphere.
      direction(ray.direction, 2*random()-1, 2*Math.PI*random()).add(normal).normalize()
    }
  }
  const encode = v => Math.round(255 * Math.sqrt(Math.min(1, v / samples)))
  sky.push(...[...diffuse, visible].map(encode))
  lamps.push(...[...glow, solar].map(encode))
}

const { first, spacing, size } = grid
const slices = []
for (let z = 0; z < size.z; z++) {
  for (let y = 0; y < size.y; y++) for (let x = 0; x < size.x; x++) {
    probe(new Vector3(x, y, z).multiply(spacing).add(first))
  }
  slices.push(sky.splice(0))
  console.log('Baked layer', z+1, 'of', size.z)
}
const stride = size.x * size.y * 4
for (let i = 0; i < lamps.length; i += stride) slices.push(lamps.slice(i,i+stride))
await writeFile('src/vault-irradiance.json', '[\n' + slices.map(row => JSON.stringify(row)).join(',\n') + '\n]\n')
