import * as T from 'three'
import type { Assets } from './assets'
import { damp } from './math'
import { fadeNear } from './near-fade'

// The hand mesh uses the CC0 MakeHuman HM08 topology. The grip shapes share a
// wrist ring so the fingers can change pose without moving the sleeve seam.
const gestures: Record<string, string> = {
  wave: 'open', shrug: 'open', panic: 'open', jump: 'open', fall: 'open',
  run: 'grip', jog: 'grip', pick: 'grip', fist: 'fist', cheer: 'fist',
  push: 'fist', stomp: 'fist', thumb: 'raise', good: 'raise',
}

export class Hand {
  private weights: number[]
  private shapes: Record<string, number>
  private left: boolean
  private mesh: T.Mesh

  constructor(assets: Assets, model: T.Object3D, side: 'Left' | 'Right', root: T.Matrix4, player: boolean) {
    this.left = side === 'Left'
    const wrist = model.getObjectByName(side + 'Hand')!
    const { size, origin, tint } = wrist.userData.palm
    const mesh = assets.models.palm.scene.getObjectByName('Palm')!.clone() as T.Mesh
    mesh.position.fromArray(origin)
    mesh.scale.set(this.left ? size : -size, size, size)
    const material = (mesh.material as T.MeshStandardMaterial).clone()
    material.color.fromArray(tint)
    material.onBeforeCompile = shader => fadeNear(shader, player, root)
    mesh.material = material
    wrist.add(mesh)
    this.mesh = mesh
    this.weights = mesh.morphTargetInfluences!
    this.shapes = mesh.morphTargetDictionary!
  }

  // A posable hand has as many triangles as the rest of a distant pedestrian.
  detail(range: number) {
    this.mesh.castShadow = range < 28
    this.mesh.visible = range < 72
  }

  animate(dt: number, pose: string, time: number, holding: boolean, gripping: boolean | 'support') {
    let shape = gestures[pose]
    let strength = 1
    if (gripping) shape = gripping === true ? 'grip' : gripping
    else if (holding) shape = pose === 'text' ? 'phone' : 'call'
    else if (pose === 'text' || pose === 'tap' && !this.left) shape = 'point'
    else if (pose === 'talk' || pose === 'explain' || pose === 'debate' || pose === 'ask') {
      const emphasis = Math.sin(time * 5.2 + (this.left ? 1.3 : 0))
      shape = pose === 'explain' && !this.left ? 'point' : 'open'
      strength = 0.58 + 0.38 * emphasis
    } else if (pose === 'jog' || pose === 'run') strength = pose === 'run' ? 0.9 : 0.66
    const target = this.shapes[shape]
    for (let i = 0; i < this.weights.length; i++) {
      this.weights[i] = damp(this.weights[i], i === target ? strength : 0, 19, dt)
    }
  }
}
