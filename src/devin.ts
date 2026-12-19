import type { PerspectiveCamera, Vector3 } from 'three'
import { frameShot, type Objective } from './assignment'
import { offset } from './math'

interface Change {
  prompt: string
  summary: string
  patch: string[]
}

// Both missions let the player review the generated change and revise the
// request. Only merging commits a behavior to the physical device.
export class DevinSession {
  private repo: string
  private message: [string, string]
  private changes: Change[]
  private prompts: string[]
  private reviewing?: number
  selected = 0

  constructor(repo: string, message: [string, string], changes: Change[]) {
    this.repo = repo
    this.message = message
    this.changes = changes
    this.prompts = changes.map(change => change.prompt)
  }

  reset() {
    this.selected = 0
    this.reviewing = undefined
  }

  camera(cam: PerspectiveCamera, at: Vector3, facing: number) {
    const portrait = cam.aspect < 1
    const eye = offset(at, facing, 1.79, 1.13)
    const target = portrait ? offset(at, facing, 0.21, -0.04) : offset(at, facing, 0.49, -0.54)
    return frameShot(cam, eye, at.y + 1.74, target, at.y + (portrait ? 1.19 : 1.35), 33)
  }

  get items() {
    return this.reviewing === undefined ? this.prompts : ['Merge and deploy', 'Revise prompt']
  }

  get objective(): Objective {
    const change = this.reviewing === undefined ? undefined : this.changes[this.reviewing]
    return {
      title: 'Devin', goal: this.repo, dialogue: true,
      prompt: change ? 'Confirm' : 'Send to Devin',
      choices: {
        items: this.items, selected: this.selected,
        devin: {
          repo: this.repo,
          message: change ? [change.prompt, change.summary] : this.message,
          patch: change?.patch,
        },
      },
    }
  }

  confirm() {
    if (this.reviewing === undefined) {
      this.reviewing = this.selected
      this.selected = 0
    } else if (this.selected === 1) {
      this.selected = this.reviewing
      this.reviewing = undefined
    } else {
      return this.reviewing
    }
  }
}
