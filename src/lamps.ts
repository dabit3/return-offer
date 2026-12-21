import { Matrix4, Vector3, Vector4, type Object3D } from 'three'
import { smoothstep } from './math'

const budget = 12

// Combine each pair of porcelain bulbs across the aisle into one source.
export const cableLights = [-1.54, 0, 1.54]
export const streetcarLights = [-4.39, -2.32, -.38, 2.89, 5.35]

class CabinLight extends Vector3 {
  constructor(readonly car: Object3D, readonly station: number) { super() }
}

// Lit in the half-resolution bounce pass rather than adding a chain
// of point lights to every material in the city, including the mirrors.
export class Lamps {
  blocks?: ReadonlyMap<number, { lamps?: Vector3[] }>
  interior: Vector3[] = []
  fixtures: Vector3[] = []
  headlights?: Object3D
  readonly beamSpace = { value: new Matrix4() }
  readonly beamSpan = { value: 0 }
  readonly count = { value: 0 }
  readonly points = { value: Array.from({ length: budget }, () => new Vector4()) }
  private readonly nearby: Vector3[] = []
  private readonly cabins: CabinLight[] = []

  addCar(car: Object3D, electric: boolean) {
    for (const z of electric ? streetcarLights : cableLights) this.cabins.push(new CabinLight(car, z))
  }

  update(eye: Vector3, dusk: number) {
    const { nearby, points, headlights } = this
    // Centre the projector between the two lenses of the active car.
    // The beam group follows the suspension even with the exterior hidden.
    this.beamSpan.value = 0
    if (headlights?.visible && headlights.parent?.visible) {
      const { x, y, z } = headlights.children[1].position
      this.beamSpan.value = x
      this.beamSpace.value.makeTranslation(0, y, z).premultiply(headlights.matrixWorld).invert()
    }
    nearby.length = 0
    if (dusk > .001 && this.blocks) {
      for (const { lamps } of this.blocks.values()) {
        if (!lamps) continue
        for (const lamp of lamps) if (eye.distanceToSquared(lamp) < 72 ** 2) nearby.push(lamp)
      }
    }
    if (dusk > .001) for (const lamp of this.fixtures) if (eye.distanceToSquared(lamp) < 72 ** 2) nearby.push(lamp)
    for (const lamp of this.interior) if (eye.distanceToSquared(lamp) < 36 ** 2) nearby.push(lamp)
    for (const lamp of this.cabins) {
      if (!lamp.car.visible) continue
      lamp.set(0, 2.94, lamp.station).applyMatrix4(lamp.car.matrixWorld)
      if (eye.distanceToSquared(lamp) < 36 ** 2) nearby.push(lamp)
    }
    if (nearby.length > budget) nearby.sort((a, b) => eye.distanceToSquared(a) - eye.distanceToSquared(b))
    // Fade to the first omitted light so that changing the nearest twelve
    // can't turn an entire pool on or off in a single frame.
    const limit = nearby.length > budget ? eye.distanceTo(nearby[budget]) : 72
    this.count.value = Math.min(nearby.length, budget)
    for (let i = 0; i < this.count.value; i++) {
      const lamp = nearby[i]
      const cabin = lamp instanceof CabinLight
      const inside = cabin || this.interior.includes(lamp)
      const radius = inside ? Math.min(limit, 36) : limit
      const fade = 1 - smoothstep(radius * .72, radius, eye.distanceTo(lamp))
      // Negative power flags the short throw inside a carriage.
      const power = cabin ? -(.18 + .29*dusk) : inside ? 1 : dusk * 9
      points.value[i].set(lamp.x - eye.x, lamp.y - eye.y, lamp.z - eye.z, fade * power)
    }
  }
}

export const poolLighting = `
  uniform vec4 lampPoints[${budget}];
  uniform int lampCount;
  uniform mat4 beamSpace;
  uniform float beamSpan;
  // Trace just the first metre toward the strongest light. Ignore large
  // depth jumps (a foreground silhouette, not a blocker near the receiver).
  float fixtureShadow(vec3 point, vec3 delta) {
    vec3 stepToLight = delta * min(.09,.17/length(delta));
    float shadow = 0.;
    for (int i=1; i<=6; i++) {
      vec3 p = point + float(i)*stepToLight;
      if (p.z >= -.1) break;
      vec2 uv = .5 - .5*p.xy/(projectionScale*p.z);
      if (any(greaterThan(abs(uv-.5),vec2(.5)))) break;
      float gap = -p.z - viewDepth(uv);
      shadow = max(shadow,smoothstep(.012,.09,gap)*(1.-smoothstep(.16,.56,gap)));
    }
    return shadow;
  }

  // Split the low beams, dip the hot spots and cut off above eye level.
  // Test the actual surface normal, so a bank or a kerb catches the light.
  vec3 headlights(vec3 point, vec3 normal, float power) {
    vec3 p = (beamSpace * vec4(eye + viewToWorld * point,1.)).xyz;
    float t = -p.z;
    if (t < .1 || t > 38.) return vec3(0.);
    mat3 toBeam = mat3(beamSpace) * viewToWorld;
    vec3 n = normalize(toBeam * normal);
    float slope = p.y / t;
    float dip = smoothstep(-.35,-.1,slope) * (1.-smoothstep(-.038,.023,slope));
    float light = 0.;
    for (int i=0; i<2; i++) {
      float side = i == 0 ? -1. : 1.;
      vec3 delta = vec3(side*beamSpan,0.,0.) - p;
      float angle = delta.x/t + side*.065;
      float beam = exp(-21.*angle*angle);
      light += beam * max(0.,dot(n,normalize(delta)));
    }
    light *= dip * power * (1.-smoothstep(24.,38.,t)) * 180. / (56.+t*t);
    if (light > .002) light *= 1.-.85*fixtureShadow(point,-p*toBeam);
    return vec3(1.,.88,.67) * min(light,1.3);
  }
  vec3 fixtures(vec3 point, vec3 normal) {
    vec3 pos = viewToWorld * point;
    normal = viewToWorld * normal;
    vec3 key = vec3(0.);
    float peak = 0.;
    float light = 0.;
    for (int i = 0; i < lampCount; i++) {
      vec4 lamp = lampPoints[i];
      vec3 delta = lamp.xyz - pos;
      float d2 = dot(delta,delta);
      float inv = inversesqrt(d2+.18);
      float beam = smoothstep(.39,.98,delta.y*inv);
      if (lamp.w < 0.) beam = smoothstep(.06,.78,delta.y*inv) * (1.-smoothstep(4.,7.,d2));
      float incidence = max(0., dot(normal,delta)*inv);
      float irradiance = abs(lamp.w) * incidence * beam * inv*inv;
      if (irradiance > peak) {
        peak = irradiance;
        key = delta;
      }
      light += irradiance;
    }
    if (peak > .01 && point.z > -24.) {
      float weight = smoothstep(.01,.04,peak) * smoothstep(-24.,-14.,point.z);
      light -= .81 * peak * weight * fixtureShadow(point,key * viewToWorld);
    }
    return vec3(4.6,2.02,.62) * min(light, .48);
  }
`
