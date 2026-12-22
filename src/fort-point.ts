import { Mesh, MeshStandardMaterial } from 'three'
import type { Assets } from './assets'
import type { City } from './city'
import type { Collision, Wall } from './collision'
import { clamp, offset, type Point } from './math'
import { LandmarkFounder } from './landmark-founder'
import { Scenery } from './scenery'
import { angle, fortOrigin } from './vault'

type Ring = [number, number][]

export interface FortPlan {
  apron: Ring
  perimeter: Ring
  solids: [x: number, z: number, yaw: number, width: number, depth: number, bottom: number, top: number][]
}

// Local X follows the south wall. The parade is below the parking apron.
const c = Math.cos(angle), s = Math.sin(angle)
const base = fortOrigin.y, tier = 4.03
// Carries the apron back over a gap in the terrain under Marine Drive.
const approach: Ring = [[-2318.25, -5558.75], [-2329.55, -5554.5], [-2327.7, -5548.7], [-2316.4, -5553]]
export const fortPointAt = (x: number, z: number) => offset(fortOrigin, -angle, -z, x)

export function defenseTechFounder() {
  const title = 'Sovereign-Cloud Defense-Tech Founder'
  const pitch = 'Air-Gapped Brick-and-Mortar Inference Bunkers'
  return new LandmarkFounder(fortPointAt(13.4, 5.6), fortPointAt(14.8, 7.4), {
    id: 'fort-point-brick-archway', name: 'Fort Point Historic Brick Archway', area: 'Presidio · Golden Gate Bridge',
    keywords: 'Fort Point red brick Civil War fort arched casemates Golden Gate Bridge south anchorage ' + title + ' ' + pitch,
  }, title, pitch, [
    pitch + ' — our latency is classified, and our moat is the actual bay.',
    'The data never leaves the premises. Neither does the intern carrying it up three flights of stairs.',
    'We pivoted to brick as a service. Each additional nine of uptime is another foot of wall.',
  ])
}

function inside(x: number, z: number, ring: Ring) {
  let hit = false
  let a = ring[ring.length - 1]
  for (const b of ring) {
    if ((a[1] > z) !== (b[1] > z) && x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])) hit = !hit
    a = b
  }
  return hit
}

function level(u: number, v: number, floor: number) {
  // The three cast-iron flights stack directly above one another. Use the
  // closest ramp to the feet so a jump can't switch the current floor.
  if (v >= -15.45 && v <= -13.06 && u >= 14.8 && u <= 22) {
    const ascent = (u - 14.8) / 7.2
    return ascent + clamp(Math.round((floor - base) / tier - ascent), 0, 2)
  }
  const n = clamp(Math.round((floor - base) / tier), 0, 3)
  if (n && v < -15.45 && v > -34 && u > -7.75 + (v + 34) * (-13.25 / 23.25)) {
    // The central parade ground is open to the sky.
    const east = v < -25.7 ? 30 + (v + 34) * 5.35 / 8.3 : 27 - (v + 10.75) * 8.35 / 14.95
    if (u < east) return 0
  }
  return n
}

export function fortWalk(site: Point, plan: FortPlan, city: City, collision: Collision) {
  city.addSurface(-2452, -5670, -2316, -5548, {
    height(x, z, terrain, floor = base) {
      if (inside(x, z, approach)) return 3.2 - terrain
      if (!inside(x, z, plan.apron)) return 0
      const u = (x - site.x) * c - (z - site.z) * s
      const v = (x - site.x) * s + (z - site.z) * c
      if (v >= 0 && v < 3.56 && Math.abs(u - 7.4) < 1.75) return base + .44 * v / 3.56 - terrain
      if (!inside(u, v, plan.perimeter)) return 3.2 - terrain
      return base + tier * level(u, v, floor) - terrain
    },
  })

  const walls: Wall[] = plan.solids.map(([u, v, yaw, width, depth, low, high]) => ({
    x: site.x + u * c + v * s, z: site.z - u * s + v * c, yaw: -angle - yaw,
    radius: width / 2, halfLength: depth / 2, bottom: base + low, top: base + high,
  }))
  collision.interiors.push({ ...site, radius: 74, halfLength: 84, yaw: 0, ceiling: Infinity, walls })
}

export function buildFort(site: Point, assets: Assets, dusk: { value: number }) {
  const fort = assets.models.fortpoint.scene.clone()
  fort.position.set(site.x, base, site.z)
  fort.rotation.y = angle
  const brick = fort.getObjectByName('shell_redbrick')
  if (brick instanceof Mesh && brick.material instanceof MeshStandardMaterial) {
    const material = brick.material.clone()
    brick.updateWorldMatrix(true, false)
    const brickToFort = fort.matrixWorld.clone().invert().multiply(brick.matrixWorld)
    // Bake the wash into the brick draw instead of adding realtime point lights.
    material.onBeforeCompile = shader => {
      shader.uniforms.fortDusk = dusk
      shader.uniforms.fortBrickToFort = { value: brickToFort }
      shader.vertexShader = 'uniform mat4 fortBrickToFort; varying vec3 fortMasonry;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfortMasonry = (fortBrickToFort * vec4(position, 1.0)).xyz;')
      shader.fragmentShader = 'uniform float fortDusk; varying vec3 fortMasonry;\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float rise = max(fortMasonry.y, 0.0);
          float bay = abs(mod(fortMasonry.x + 2.6, 5.2) - 2.6);
          float gate = abs(abs(fortMasonry.x - 7.4) - 2.1);
          float beamWidth = 0.55 + rise * 0.18;
          float wash = exp(-pow(min(bay, gate) / beamWidth, 2.0) - rise * 0.18);
          wash *= max(exp(-abs(fortMasonry.z + 0.25) * 0.48), 0.64 * exp(-abs(fortMasonry.z + 36.0) * 0.32));
          totalEmissiveRadiance += vec3(1.0, 0.38, 0.12) * wash * mix(0.34, 1.2, fortDusk);
        `)
    }
    brick.material = material
  }
  const fixtures = new Scenery()
  for (const x of [-31.2, -20.8, -10.4, 0, 5.3, 9.5, 15.6, 26, 31.2])
    fixtures.box([x, .048, -.02], [.31, .04, .22], 0xe9a465)
  fort.add(fixtures.build(new MeshStandardMaterial({
    emissive: 0xc36e26, emissiveIntensity: .42, roughness: .77,
  }), false))
  return fort
}
