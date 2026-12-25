import type { PerspectiveCamera } from 'three'
import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'
import { InviteLaunch, lanes, missLimit, type Step } from './invite-launch'
import { InviteStage } from './invite-stage'
import { parkPoint } from './south-park'

const touchHelp: Record<Step, string> = {
  pull: 'Pull the stick back', ease: 'Ease the stick forward', aim: 'Steer with the stick',
  lead: 'Steer onto the outline', launch: 'Tap ACT to launch',
}

export class PublicBeta extends FounderStation {
  protected override readonly usePrompt = 'Use invite launcher'
  private run!: InviteLaunch
  private stage?: InviteStage

  protected get intro() { return 'Anyone can join the beta, but we’re calling it invite-only so people will want it. Pull back until the ring’s on a cart, then launch the invites. The first cart’s parked. The next two move.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'publicbeta', name: 'Controlled Launch', area: 'South Park', type: 'story',
      ...parkPoint(-11, 0), yaw: 0.96, payout: 0, result: 'Public beta live',
      brief: 'Use Toni’s launcher. Land one batch in each cart.',
    }, 'toni', 'launch', '#8fc9ff', 'BETA QUEUE', ['applause'])
  }

  protected reset() {
    this.run = new InviteLaunch()
    if (this.stage) this.stage.root.visible = false
  }

  protected open() {
    if (!this.stage) {
      this.stage = new InviteStage(this.crew.assets, this.crew.city)
      this.set.add(this.stage.root)
    }
    this.updateScreen('BATCH 01  /  03')
    this.stage.update(this.run)
    this.stage.root.visible = this.phase === 'work'
  }

  override camera(cam: PerspectiveCamera) {
    return this.phase === 'work' && this.stage ? this.stage.camera(cam) : super.camera(cam)
  }

  override get objective() {
    const task = super.objective
    if (this.status !== 'failed' || !task) return task
    const cart = 'cart 0' + (this.run.landed + 1)
    return {
      ...task, goal: this.crew.controls.touch ? 'Three misses. Tap ACT to retry ' + cart + '.' : this.failure,
      prompt: 'Retry ' + cart, actionOnly: true, monitor: true,
      cue: { text: this.run.feedback, footer: true },
    }
  }

  override retryCheckpoint() {
    if (this.status !== 'failed') return false
    this.status = 'running'
    this.failure = ''
    this.run = new InviteLaunch(this.run.landed, true)
    this.stage!.update(this.run)
    this.crew.sound.play('click')
    return true
  }

  protected override get working() {
    return this.run.flight === undefined && !this.run.complete && !this.run.failed
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.phase === 'brief') return { goal: '', dialogue: true }
    const { landed, misses, feedback, flight, complete, step } = this.run
    const { controls } = this.crew
    const cart = 'cart 0' + (landed + 1)
    const flying = flight !== undefined
    const goals: Record<Step, string> = {
      pull: 'Pull back to reach ' + cart + '.',
      ease: 'Too far. Ease forward to ' + cart + '.',
      aim: 'Steer the ring over ' + cart + '.',
      lead: 'Cart 03 is fast. Aim at the green outline.',
      launch: 'On target. Launch!',
    }
    const pad = controls.gamepad
    const keys = controls.touch || flying || complete ? undefined : [
      { caps: pad ? ['L ↔'] : ['A', 'D'], label: 'Aim', active: step === 'aim' || step === 'lead' },
      { caps: [pad ? 'L ↓' : 'S'], label: 'Pull back', active: step === 'pull' },
      { caps: [pad ? 'L ↑' : 'W'], label: 'Ease', active: step === 'ease' },
      { caps: [controls.actionLabel], label: 'Launch', active: step === 'launch' },
    ]
    const help = keys?.map(({ caps, label }) => caps.join('/') + ' ' + label.toLowerCase()).join('   ·   ') ?? touchHelp[step]
    return {
      goal: complete ? 'Beta live!' : flying ? 'Invites away to ' + cart + '.' : goals[step],
      detail: landed + ' / ' + lanes.length + ' landed · ' + misses + ' / ' + missLimit + ' misses',
      feedback, progress: landed / lanes.length, monitor: true, actionOnly: true,
      cue: { footer: true, keys, text: complete ? 'ALL INVITES DELIVERED' : flying ? 'INVITES IN FLIGHT' : help },
    }
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    const run = this.run
    const event = run.advance(dt, controls.steering * dt * 4 + controls.lookX * 7,
      -controls.forward * dt * 4 + controls.lookY * 7, this.use)
    this.stage!.update(run)
    if (event === 'fire') {
      sound.play('click')
      sound.play('whoosh', .42, 1.3)
    }
    if (event === 'miss' || event === 'overload') {
      this.mistake()
      sound.play('bump', .38, .9)
      sound.play('decline', .68)
    }
    if (event === 'hit') {
      sound.play('bump', .62, 1.15)
      sound.play('ding', .62, 1 + (run.landed - 1) * .19)
      this.contact.pose('wave')
      if (run.complete) sound.play('applause', .42)
      else this.updateScreen('BATCH 0' + (run.landed + 1) + '  /  03')
    }
    if (!run.dent) return
    const age = run.time - run.dent.time
    if (age > 1.6) this.contact.pose('idle')
    if (age < (run.complete ? 1.6 : .75)) return
    if (run.failed) return this.showFailure('Three misses. The invites are all over the park.')
    if (!run.complete) return
    this.stage!.root.visible = false
    this.succeed('BETA LIVE', 'The beta’s live, and the server’s still up. I had twenty bucks on it crashing. Dev had fifty, and he built it.')
  }
}
