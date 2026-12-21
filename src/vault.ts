import { Matrix4, Vector3 } from 'three'

// Local metres in the Fort Point asset. Both the bake and the live
// fixtures use this frame, including the rotation of the south wall.
export const angle = Math.atan2(2, 3)
export const fortOrigin = new Vector3(-2382.75, 2.76, -5590.5)
export const fortToWorld = new Matrix4().makeRotationY(angle).setPosition(fortOrigin)
export const pendants = [-2.7, -6.55, -9.44].map(z => new Vector3(7.4, 2.97, z))
export const gateLights = pendants.map(p => p.clone().applyMatrix4(fortToWorld))

export const grid = {
  first: new Vector3(6.32, .32, -12),
  spacing: new Vector3(.54, .77, .5),
  size: new Vector3(5, 4, 28),
}
