import type { Crew, Objective } from './assignment'
import { FounderStation } from './founder-station'

const stages = [
  {
    label: 'STAGE 1 / 4 · FAILOVER',
    goal: 'Backstage Wi-Fi dropped! Trigger cellular failover in green.',
    center: 0.36, tolerance: 0.125, period: 2.6,
  },
  {
    label: 'STAGE 2 / 4 · BENCHMARK',
    goal: 'Parallax heckler in row two! Run the live benchmark in green.',
    center: 0.66, tolerance: 0.115, period: 2.25,
  },
  {
    label: 'STAGE 3 / 4 · CLUSTER',
    goal: 'GPU cluster spiking! Fail over inference to standby in green.',
    center: 0.45, tolerance: 0.11, period: 1.95,
  },
  {
    label: 'STAGE 4 / 4 · LAUNCH',
    goal: '40k viewers on stream! Ship the flagship release in green.',
    center: 0.58, tolerance: 0.105, period: 1.7,
  },
]

export class TheKeynote extends FounderStation {
  private stage = 0
  private misses = 0

  protected get intro() {
    return 'Forty thousand people are watching the flagship demo, backstage Wi-Fi is flapping, and Parallax sent hecklers to row two. Hit each cue in the green window as the pace speeds up.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'thekeynote', name: 'The Keynote', area: 'Civic Center', type: 'story',
      x: 2848, z: -2146, yaw: -1.55, payout: 0, result: 'Flagship keynote shipped',
      brief: 'Run the live flagship product demo through escalating timed windows while backstage chaos hits.',
    }, 'dev', 'launch', '#7ce0ff', 'FLAGSHIP KEYNOTE')
  }

  protected reset() { this.stage = this.misses = 0 }
  protected open() { this.updateScreen(stages[0].label) }

  private cursor(clock: number) {
    const { period } = stages[this.stage]
    return (clock % period) / period
  }

  private green(cursor: number) {
    const { center, tolerance } = stages[this.stage]
    return Math.abs(cursor - center) <= tolerance
  }

  protected get work(): Omit<Objective, 'title'> {
    const { goal, center, tolerance } = stages[this.stage]
    const cursor = this.cursor(this.clock)
    const green = this.green(cursor)
    return {
      goal: this.hint || goal,
      timing: { cursor, center, tolerance },
      cue: { text: green ? 'SHIP LIVE' : 'HOLD STREAM', warning: !green },
      progress: this.stage / stages.length,
      prompt: 'Trigger cue',
    }
  }

  protected interact(dt: number) {
    if (!this.use) return
    if (!this.green(this.cursor(Math.max(0, this.clock - dt)))) {
      if (++this.misses === 3) {
        this.updateScreen('STREAM OFFLINE')
        this.fail('The livestream crashed mid-demo. Retry the keynote.')
      } else {
        this.reject('Stream stuttered. ' + (3 - this.misses) + ' misses left before the feed drops.')
      }
      return
    }
    this.hint = ''
    this.clock = 0
    if (++this.stage === stages.length) return this.succeed('STANDING OVATION',
      'Forty thousand viewers watched it ship without a single dropped frame. Three term sheets just hit your inbox — two VCs and a Big Tech acquirer.')
    this.crew.sound.play('click')
    this.updateScreen(stages[this.stage].label)
  }
}
