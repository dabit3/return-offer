import type { PerspectiveCamera } from 'three'
import type { Crew, Objective } from './assignment'
import type { Progress } from './career'
import { FounderStation } from './founder-station'
import { sprintResult } from './sprint'
import { SprintFleet } from './sprint-fleet'
import { SprintFlight } from './sprint-flight'

export class NotAFeature extends FounderStation {
  protected override readonly usePrompt = 'Launch test drone'
  private flight!: SprintFlight
  private fleet?: SprintFleet

  protected get intro() {
    return 'We’ve got time to ship two things. Fix dispatch and the night shift for the people who already pay us. Or skip one, and sell that spot to a man with a hundred and twenty grand and no idea what we do.'
  }

  override get result() {
    return this.venture.sprint ? sprintResult(this.venture.sprint) : this.job.result
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'notafeature', name: 'Not a Feature', area: 'Crissy Field', type: 'story',
      x: -1836, z: -5370, yaw: Math.PI / 4, payout: 0, result: 'Sprint shipped',
      brief: 'Pilot Mei’s drone. Test two fixes or sell a slot for $120k.',
    }, 'mei', 'equity', '#8affdf', 'BAY FLIGHT TEST')
  }

  protected reset(progress: Progress) {
    this.flight = new SprintFlight(progress.renewal)
    if (this.fleet) this.fleet.root.visible = false
  }

  protected open() {
    if (!this.fleet) {
      this.fleet = new SprintFleet(this.crew.assets)
      this.set.add(this.fleet.root)
    }
    this.fleet.root.visible = true
    this.fleet.update(this.flight, 0)
    this.updateScreen('DRONE ONLINE  /  TWO SLOTS')
  }

  override camera(cam: PerspectiveCamera) {
    return this.phase === 'work' && this.fleet ? this.fleet.camera(cam, this.flight, this.crew.controls) : super.camera(cam)
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.phase === 'brief') return { goal: '', dialogue: true }
    return { goal: this.flight.hint, flight: this.flight, actionOnly: true }
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    const event = this.flight.advance(dt, controls.steering, controls.forward, controls.down('KeyE', 'Enter'), this.use)
    this.fleet!.update(this.flight, this.clock)
    if (!event) return
    if (event === 'missed') {
      this.mistake()
      sound.play('decline', .68)
      return
    }
    if (event !== 'ship') {
      sound.play(event === 'tested' ? 'ding' : 'click')
      return
    }
    const sprint = this.flight.result!
    this.venture.sprint = sprint
    this.fleet!.root.visible = false
    if (!sprint.buyer) return this.succeed('BOTH FIXES LIVE  /  0 WAITING',
      'Both fixes shipped. The buyer walked. We did the right thing, and it cost a hundred and twenty grand. Don’t make it a habit.')
    this.succeed('+$120K  /  ' + sprint.crews + ' WAITING ON ' + sprint.deferred.toUpperCase(),
      sprint.deferred === 'dispatch' ? 'The buyer paid for his dashboard. We never fixed the double orders, so one guy just got two lunches. He gave us five stars.'
        : 'The buyer paid. Nobody’s signed up for the night shift. It’s like the dishes in a hacker house. Everyone thinks it’s somebody else’s turn.')
  }
}
