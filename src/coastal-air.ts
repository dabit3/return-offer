import { Quaternion, Vector3, type PerspectiveCamera } from 'three'

export class CoastalFogHistory {
  private readonly eye = new Vector3()
  private readonly rotation = new Quaternion()
  private fov = 0
  private aspect = 0
  private time = -Infinity

  invalidate() { this.time = -Infinity }

  refresh(camera: PerspectiveCamera, time: number) {
    const elapsed = time - this.time
    if (elapsed >= 0 && elapsed < .067 &&
        this.eye.distanceToSquared(camera.position) < .05 ** 2 &&
        1 - Math.abs(this.rotation.dot(camera.quaternion)) < 5e-8 &&
        Math.abs(this.fov - camera.fov) < .035 && this.aspect === camera.aspect) return false
    this.eye.copy(camera.position)
    this.rotation.copy(camera.quaternion)
    this.fov = camera.fov
    this.aspect = camera.aspect
    this.time = time
    return true
  }
}

export function panoramaHeading(azimuth: number, referenceU: number) {
  return (referenceU - 0.5) * 2 * Math.PI - azimuth
}

export const coastalAir = `
  float aerosolPhase(float alignment) {
    const float g = 0.65;
    const float peak = (1.-g)*(1.-g);
    return pow(peak / (peak + 2.*g*(1.-alignment)), 1.5);
  }

  vec3 horizonLight(float forward) {
    return mix(vec3(.41,.52,.65),vec3(1.30,.89,.55),forward);
  }

  // Integrate an exponential density profile between the camera and a
  // surface. Use the horizontal limit as the altitude difference vanishes.
  float atmosphericColumn(float lower, float rise, float scale) {
    float d = rise / scale;
    float mean = d < .01 ? 1.-.5*d : (1.-exp(-d))/d;
    return exp(-lower/scale)*mean;
  }

  vec3 airTransmission(vec3 ray, float distance, float eyeHeight) {
    float start = max(0.,eyeHeight);
    float end = max(0.,eyeHeight+ray.y*distance);
    float lower = min(start,end);
    float rise = abs(end-start);
    float spray = .000285 * atmosphericColumn(lower,rise,98.);
    float clearAir = .000052 * atmosphericColumn(lower,rise,2100.);
    return exp(-distance*(spray + clearAir*vec3(.53,.86,1.29)));
  }
`
