import * as T from 'three'
import type { Crew, Objective } from './assignment'
import type { Progress } from './career'
import { FounderStation } from './founder-station'
import { offset } from './math'

const steps = [
  {
    goal: 'You started here chasing a robotaxi as an intern. What rule stays on the wall?',
    items: ['Ship for real users', 'Chase the next hype', 'Never leave the office'],
    answer: 0,
    hint: 'Every breakthrough came from real users, not hype cycles.',
    prompt: 'Sign the plaque',
    status: 'FOUNDER ARC  /  SEALED',
  },
  {
    goal: 'A new intern just landed in San Francisco. What return offer do you sign?',
    items: ['Real ownership + equity', 'Unpaid coffee runs', 'NDA and a hoodie'],
    answer: 0,
    hint: 'Give the next intern the real ownership and equity you earned.',
    prompt: 'Issue return offer',
    status: 'RETURN OFFER  /  ISSUED',
  },
  {
    goal: 'Golden Gate behind you. Everything you built ahead. Ring the ceremonial bell.',
    items: ['Ring ceremonial bell'],
    answer: 0,
    hint: '',
    prompt: 'Ring ceremonial bell',
    status: '25 / 25  ·  RETURN OFFER',
  },
]

export class ReturnOffer extends FounderStation {
  private beat = 0
  private outcome: Progress['outcome']

  protected get intro() {
    return this.outcome === 'acquired'
      ? 'Right back by the Golden Gate where you started as an intern — except now you closed a landmark strategic exit with the whole team vested. Seal the arc and ring the ceremonial bell.'
      : 'Right back by the Golden Gate where you started as an intern — except now you lead an independent San Francisco company. Seal the arc and ring the ceremonial bell.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'returnoffer', name: 'Return Offer', area: 'Presidio', type: 'story',
      x: -1780, z: -5320, yaw: -0.6, payout: 0, result: 'Return offer delivered',
      brief: 'Close out the founder arc near the Golden Gate and ring the ceremonial bell.',
    }, 'priya', 'steiner', '#8dffcb', 'THE RETURN OFFER')
    const bellStand = new T.Group()
    const brass = new T.MeshStandardMaterial({ color: 0xf0c24b, metalness: 0.72, roughness: 0.24 })
    const postMat = new T.MeshStandardMaterial({ color: 0x203039, roughness: 0.6 })
    const base = new T.Mesh(new T.BoxGeometry(0.42, 0.1, 0.42), postMat)
    base.position.y = 0.05
    const post = new T.Mesh(new T.CylinderGeometry(0.04, 0.05, 1.65, 10), postMat)
    post.position.y = 0.88
    const arm = new T.Mesh(new T.BoxGeometry(0.32, 0.05, 0.05), postMat)
    arm.position.set(-0.14, 1.68, 0)
    const dome = new T.Mesh(new T.CylinderGeometry(0.06, 0.16, 0.26, 14), brass)
    dome.position.set(-0.24, 1.52, 0)
    const clapper = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), brass)
    clapper.position.set(-0.24, 1.37, 0)
    bellStand.add(base, post, arm, dome, clapper)
    const desk = offset(this.job, this.job.yaw ?? 0, 0, -1.3)
    const corner = offset(desk, this.job.yaw ?? 0, 0, -1.55)
    const ground = crew.city?.ground ? crew.city.ground(corner) : 0
    bellStand.position.set(corner.x, ground, corner.z)
    bellStand.rotation.y = -(this.job.yaw ?? 0)
    this.set.add(bellStand)
  }

  protected override begin(progress: Progress) {
    this.outcome = progress.outcome
    super.begin(progress)
  }

  protected reset() { this.beat = 0 }
  protected open() {
    this.updateScreen(this.outcome === 'acquired' ? 'EXIT CLOSED  /  PRESIDIO' : 'INDEPENDENT  /  PRESIDIO')
  }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, items, prompt } = steps[this.beat]
    return {
      goal: this.hint || goal,
      progress: this.beat / steps.length,
      choices: { items, selected: this.selected },
      cue: this.beat === steps.length - 1 ? { text: 'Presidio · Full city remains open for free roam and replay' } : undefined,
      prompt,
    }
  }

  protected interact() {
    const { items, answer, hint, status } = steps[this.beat]
    if (!this.select(items.length)) return
    if (this.selected !== answer) return this.reject(hint)
    if (++this.beat === steps.length) {
      this.crew.sound.play('ipoBell', 0.85)
      return this.succeed(status, this.outcome === 'acquired'
        ? 'From chasing a robotaxi as an intern to closing a landmark San Francisco exit with the whole team vested. The bell is rung, and the whole city stays open whenever you want to roam or replay.'
        : 'From chasing a robotaxi as an intern to leading an independent San Francisco company. The bell is rung, and the whole city stays open whenever you want to roam or replay.')
    }
    this.selected = 0
    this.hint = ''
    this.crew.sound.play('click')
    this.updateScreen(status)
  }
}
