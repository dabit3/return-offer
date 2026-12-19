import { Euler, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { panoramaHeading } from '../src/coastal-air'

it.each([-2.3, 0, 3.1])('registers the sky and environment with the sun at azimuth %s', azimuth => {
  const referenceU = 0.594
  const heading = panoramaHeading(azimuth, referenceU)
  const sun = new Vector3(Math.cos(azimuth), 0, Math.sin(azimuth))
  // Three inverts scene.environmentRotation before sampling the panorama.
  sun.applyEuler(new Euler(0, -heading, 0))
  const environmentU = 0.5 + Math.atan2(sun.z, sun.x) / (2 * Math.PI)
  const skyU = 0.5 + (azimuth + heading) / (2 * Math.PI)
  expect(skyU).toBeCloseTo(referenceU)
  expect(environmentU).toBeCloseTo(skyU)
})
