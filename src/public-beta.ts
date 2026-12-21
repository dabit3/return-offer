import type { PerspectiveCamera } from 'three'
import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'
import { InviteLaunch, lanes, missLimit } from './invite-launch'
import { InviteStage } from './invite-stage'
import { parkPoint } from './south-park'

export class PublicBeta extends FounderStation {
  protected override readonly usePrompt = 'Use invite launcher'
  private run!: InviteLaunch
  private stage?: InviteStage

  protected get intro() { return 'One batch per cart. Aim ahead of the green cart and pull back to launch farther.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'publicbeta', name: 'Controlled Launch', area: 'South Park', type: 'story',
      ...parkPoint(-11, 0), yaw: 0.96, payout: 0, result: 'Public beta live',
      brief: 'Use Toni’s launcher. Land invites in three moving carts.',
    }, 'toni', 'launch', '#8fc9ff', 'BETA QUEUE')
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
    this.run = new InviteLaunch(this.run.landed)
    this.stage!.update(this.run)
    this.crew.sound.play('click')
    return true
  }

  protected override get working() {
    return this.run.flight === undefined && !this.run.complete && !this.run.failed
  }

  protected get work(): Omit<Objective, 'title'> {
    if (this.phase === 'brief') return { goal: '', dialogue: true }
    const { landed, misses, feedback, flight, complete } = this.run
    const { controls } = this.crew
    const aim = controls.touch ? 'Stick: aim & pull back'
      : controls.gamepad ? 'Stick: aim, pull back & ease forward'
        : 'A/D aim   ·   S pull back   ·   W ease'
    const help = aim + '   ·   ' + controls.actionLabel + ' launch'
    return {
      goal: complete ? 'Beta live!' : 'Aim ahead of green cart 0' + (landed + 1) + '.',
      detail: landed + ' / ' + lanes.length + ' landed · ' + misses + ' / ' + missLimit + ' misses',
      feedback, progress: landed / lanes.length, monitor: true, actionOnly: true,
      cue: { footer: true, text: complete ? 'ALL INVITES DELIVERED' : flight !== undefined ? 'INVITES IN FLIGHT' : help },
    }
  }

  protected interact(dt: number) {
    const { controls, sound } = this.crew
    const run = this.run
    const event = run.advance(dt, controls.steering * dt * 4 + controls.lookX * 7,
      -controls.forward * dt * 4 + controls.lookY * 7, this.use)
    this.stage!.update(run)
    if (event === 'fire') sound.play('click')
    if (event === 'miss' || event === 'overload') {
      this.mistake()
      sound.play('decline', .68)
    }
    if (event === 'hit' && !run.complete) {
      sound.play('ding')
      this.updateScreen('BATCH 0' + (run.landed + 1) + '  /  03')
    }
    if (!run.dent || run.time - run.dent.time < .75) return
    if (run.failed) return this.showFailure('Three misses. The queue fell over.')
    if (!run.complete) return
    this.stage!.root.visible = false
    this.succeed('BETA LIVE', 'Three carts loaded. The server’s still up. I just lost twenty bucks.')
  }
}
