import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'
import { parkPoint } from './south-park'

const windows = [0.34, 0.63, 0.48]
const tolerance = 0.115
const launchGoal = 'Release 3 batches. Wait for green.'

export class PublicBeta extends FounderStation {
  private batch = 0
  private misses = 0
  protected get intro() { return 'Three batches, one tired server. Open the queue in green, unless you want your launch party to become an incident review.' }

  constructor(crew: Crew) {
    super(crew, {
      id: 'publicbeta', name: 'Controlled Launch', area: 'South Park', type: 'story',
      ...parkPoint(-11, 0), yaw: 0.96, payout: 0, result: 'Public beta live',
      brief: 'Meet Toni in South Park and release the waitlist in three batches.',
    }, 'toni', 'launch', '#8fc9ff', 'BETA QUEUE')
  }

  protected reset() { this.batch = this.misses = 0 }
  protected open() { this.updateScreen('BATCH 01  /  03') }

  private cursor(clock: number) { return (clock % 2.6) / 2.6 }
  private green(cursor: number) { return Math.abs(cursor - windows[this.batch]) <= tolerance }

  override get objective() {
    const task = super.objective
    return this.status === 'failed' && task ? { ...task, goal: launchGoal } : task
  }

  protected get work(): Omit<Objective, 'title'> {
    const cursor = this.cursor(this.clock)
    const green = this.green(cursor)
    return {
      goal: launchGoal,
      detail: this.batch + ' / ' + windows.length + ' batches released',
      feedback: this.hint,
      timing: { cursor, center: windows[this.batch], tolerance },
      cue: { text: green ? 'SEND NOW' : 'HOLD', warning: !green },
      progress: this.batch / windows.length, prompt: 'Release batch',
    }
  }

  protected interact(dt: number) {
    if (!this.use) return
    if (!this.green(this.cursor(Math.max(0, this.clock - dt)))) {
      if (++this.misses === 3) this.fail('The queue fell over. Retry the staged launch.')
      else {
        const left = 3 - this.misses
        this.reject('Last release missed green · ' + left + (left === 1 ? ' miss' : ' misses') + ' left until shutdown')
      }
      return
    }
    this.hint = ''
    this.clock = 0
    if (++this.batch === windows.length) return this.succeed('BETA LIVE', 'Three green lights. The first support ticket says it works better than doing the meeting.')
    this.crew.sound.play('click')
    this.updateScreen('BATCH 0' + (this.batch + 1) + '  /  03')
  }
}
