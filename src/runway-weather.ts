import type { PerspectiveCamera } from 'three'
import { frameShot, type Crew, type Objective } from './assignment'
import type { Progress } from './career'
import { FounderStation } from './founder-station'
import { bearing, offset } from './math'
import { months, plans, RunwayForecast, walkout } from './runway-forecast'

export class RunwayWeather extends FounderStation {
  private forecast!: RunwayForecast
  private signing = false
  private atDesk = false

  protected get intro() {
    return this.forecast.sprint?.buyer
      ? 'The buyer paid up. Some crews are still waiting. Hold to boost, release to save. Clear the queue and keep a year of runway.'
      : 'Hire for the quarter or pay for cloud bursts. Hold to boost, release to save. Clear the queue with a year of cash left.'
  }

  constructor(crew: Crew) {
    super(crew, {
      id: 'runwayweather', name: 'Runway Weather', area: 'Crissy Field', type: 'story',
      x: -1862, z: -5368, yaw: Math.PI / 4, payout: 0, result: 'Growth plan approved',
      brief: 'Run a quarter of live demand with Mei.',
    }, 'mei', 'equity', '#b6e497', 'RUNWAY WEATHER')
  }

  protected reset(progress: Progress) {
    this.forecast = new RunwayForecast(progress.sprint)
    this.signing = false
    this.atDesk = false
  }

  protected open() {
    this.atDesk = true
    const host = offset(this.job, this.job.yaw ?? 0, -.47, .28)
    this.contact.place(this.crew.city, host, bearing(host, this.crew.runner.position))
    this.updateScreen('$' + this.forecast.openingCash + 'K  /  ' + this.forecast.waiting + ' WAITING')
  }

  override camera(camera: PerspectiveCamera) {
    if (!this.atDesk || this.status !== 'running') return false
    const yaw = this.job.yaw ?? 0
    const floor = this.contact.position.y
    const portrait = camera.aspect < 1
    if (this.crew.sound.speaking) {
      return frameShot(camera, offset(this.contact.position, yaw, -1.85, -.94), floor + 1.55,
        offset(this.contact.position, yaw, 0, portrait ? 0 : -.18), floor + 1.34, portrait ? 44 : 29)
    }
    const eye = offset(this.job, yaw, -3.2, 3.2)
    return frameShot(camera, eye, floor + 1.74, offset(this.job, yaw, 0, portrait ? -1.15 : .2),
      floor + 1.14, portrait ? 66 : 34)
  }

  override get result() {
    const run = this.forecast
    if (!run?.plan) return this.job.result
    return run.plan.name + ' · ' + run.servedCrews + ' crews served · $' + run.cashK + 'k left'
  }

  protected get work(): Omit<Objective, 'title'> {
    const run = this.forecast
    return {
      goal: 'Clear the queue. Keep 12 months of cash.',
      detail: run.plan && run.warning ? 'Boost through the outage. ' + walkout + ' waiting = walkout.' :
        (!run.plan && run.waiting ? 'Boost early. ' : '') + 'At ' + walkout + ' waiting, crews walk.',
      progress: run.progress, runway: run,
      choices: run.plan ? undefined : { items: plans.map(plan => plan.name), selected: this.selected },
      actionOnly: !!run.plan,
      prompt: !run.plan ? 'Start quarter' : this.signing ? 'Release to start' :
        run.stalled ? run.boosting ? 'Keep holding' : 'Boost now' :
          run.boosting ? 'Release to save' : 'Hold to boost',
    }
  }

  protected interact(dt: number) {
    const { sound, controls } = this.crew
    const run = this.forecast
    if (!run.plan) {
      if (!this.select(plans.length)) return
      run.plan = plans[this.selected]
      this.signing = controls.down('KeyE', 'Enter')
      sound.play('click')
      this.updateScreen(run.plan.name.toUpperCase() + '  /  01')
      return
    }

    const held = controls.down('KeyE', 'Enter')
    if (this.signing && held) return
    this.signing = false
    const month = run.month
    const stalled = run.stalled
    const waiting = run.waiting
    if (held !== run.boosting) sound.play(held ? 'turn' : 'click', 0.65)
    const failure = run.advance(dt, held)
    if (failure) return this.fail(failure)
    if (!run.remaining) {
      return this.succeed('0 WAITING  /  $' + run.cashK + 'K', run.plan === plans[0]
        ? 'Three months of payroll. Zero crews waiting. Now make sure the pager knows who’s on call.'
        : 'Capacity can flex without a permanent hiring bill. Now put names on the alerts before the next shift logs in.')
    }
    if (run.stalled && !stalled) {
      sound.play('pager')
      this.updateScreen(run.outage!.name.toUpperCase() + '  /  BOOST')
    } else if (run.month !== month || stalled && !run.stalled) {
      sound.play('ding', 0.65)
      this.updateScreen(months[run.month].toUpperCase() + '  /  0' + (run.month + 1))
    }
    if (waiting < 24 && run.waiting >= 24) sound.play('decline', 0.5)
  }
}
