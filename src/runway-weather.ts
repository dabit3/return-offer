import type { PerspectiveCamera } from 'three'
import { Assignment, frameShot, type Crew, type Objective } from './assignment'
import type { Progress } from './career'
import { counters, CrewLines, helperLine, plans, practiceLine, walkoutLimit } from './crew-lines'
import { counterX, CrewYard, lane, servingAt } from './crew-yard'
import { clamp, mix, offset, smoothstep, type Point } from './math'
import type { Sprint } from './sprint'
import { spoken } from './voice'

const center = { x: -1835, z: -5383 }
const across = Math.PI / 2
export const yardPoint = (x: number, z: number) => offset(center, across, -z, x)
export const yardX = (p: Point) => (p.x - center.x) * Math.cos(across) + (p.z - center.z) * Math.sin(across)
const overheadAt = 4.2
const host = yardPoint(-6.7, 0.5)
const yardView = {
  fixedYaw: across,
  constrain(x: number, z: number) {
    const dx = x - center.x, dz = z - center.z
    const c = Math.cos(across), s = Math.sin(across)
    return yardPoint(clamp(dx * c + dz * s, lane.left, lane.right), clamp(dz * c - dx * s, lane.back, lane.front))
  },
}

const lines = [
  spoken('Mei', 'Stand at a counter to serve its line. Three walkouts and we miss the quarter, and I have to tell the board it was the fog.'),
  spoken('Mei', 'Stand at a counter to serve its line. Three walkouts and we’re done. The buyer paid, but the customers we skipped are still in line. We’re rich and hated.'),
  spoken('Mei', 'We served everyone, and we made payroll with money from customers. In this town, that’s considered retro. Now decide who carries the pager.'),
  spoken('Mei', 'We got through it by renting computers instead of hiring people. So I’m telling investors we’re an AI company. Now go decide who carries the pager.'),
]

function direction(from: number, to: number) {
  return Math.abs(to - from) < 0.4 ? '' : to > from ? 'RIGHT' : 'LEFT'
}

export class RunwayWeather extends Assignment {
  private phase: 'brief' | 'practice' | 'plan' | 'run' | 'outro' = 'brief'
  private yard?: CrewYard
  private run = new CrewLines()
  private at = -1

  constructor(crew: Crew) {
    super(crew, {
      id: 'runwayweather', name: 'Runway Weather', area: 'Crissy Field', type: 'story',
      ...center, yaw: across, payout: 0, result: 'Growth plan approved',
      brief: 'Keep Mei’s crews served for a quarter.',
    }, 'mei', lines, 'equity', ['click', 'ding', 'decline', 'pager', 'applause'])
  }

  override get spawn() { return { ...yardPoint(0, 0.6), yaw: across } }

  protected begin(progress: Progress) {
    const { city, assets } = this.crew
    this.phase = 'brief'
    this.at = -1
    if (!this.yard) {
      this.yard = new CrewYard(assets)
      this.yard.root.position.set(center.x, city.ground(center), center.z)
      this.yard.root.rotation.y = -across
      this.set.add(this.yard.root)
    }
    this.resetLines(progress.sprint)
    this.run.join(practiceLine)
    this.contact.place(city, host, across + Math.PI / 2)
    this.closedDriveway = { ...center, yaw: across, radius: 6.6, halfLength: 4.4 }
    this.say(this.run.sprint?.buyer ? 2 : 1)
  }

  private resetLines(sprint?: Sprint) {
    const yard = this.yard!
    this.run = new CrewLines(sprint, {
      joined: line => yard.join(line),
      served: (line, by) => {
        yard.leave(line, true)
        this.crew.sound.play(by === 'miles' ? 'ding' : 'click', by === 'miles' ? 0.55 : 0.45)
      },
      walked: line => {
        yard.leave(line, false)
        this.crew.sound.play('decline', 0.7)
      },
    })
    yard.reset(false)
  }

  private openPlans() {
    this.phase = 'plan'
    this.selected = 0
    this.saveStage('Retry quarter', () => {
      this.resetLines(this.run.sprint)
      this.at = -1
      this.phase = 'plan'
      this.selected = 0
    })
  }

  protected override get interactive() {
    return this.phase === 'practice' || this.phase === 'plan' || this.phase === 'run'
  }

  override get result() {
    const { plan, crews, cash } = this.run
    if (!plan || !this.run.done) return this.job.result
    return plan.name + ' · ' + crews + ' crews served · $' + cash + 'k left'
  }

  private cue(target: number) {
    const { controls } = this.crew
    const name = counters[target]
    const move = direction(yardX(this.crew.runner.position), counterX[target])
    if (this.at === target) return 'SERVING ' + name.toUpperCase()
    const hint = controls.touch ? ' / drag left stick' : controls.gamepad ? ' / left stick' : ' / hold A D or ← →'
    return (move ? move + ' TO ' : '') + name.toUpperCase() + (this.phase === 'practice' ? hint.toUpperCase() : '')
  }

  protected get task(): Objective {
    const title = this.job.name
    const run = this.run
    const { controls } = this.crew
    if (this.phase === 'brief') return {
      title, goal: 'Mei’s briefing', detail: 'Serve crews for 3 months. 3 walkouts and you fail.', prompt: this.introPrompt, actionOnly: true,
    }
    if (this.phase === 'outro') return { title, goal: '', dialogue: true }
    const footer = (controls.touch || controls.gamepad) && controls.shortScreen
    if (this.phase === 'practice') {
      const text = this.cue(practiceLine)
      return {
        title, goal: 'Run to ' + counters[practiceLine] + '. Stand there to serve the crew.',
        detail: 'Standing at a counter serves the person at the front.',
        actionOnly: true, progress: run.work[practiceLine],
        cue: { text, warning: false, footer },
      }
    }
    if (this.phase === 'plan') {
      const cloud = run.burstBudget(plans[1])
      return {
        title, goal: 'Pick how to cover the quarter.',
        detail: 'Hire: $60k/mo, a helper works ' + counters[helperLine] + '. Flex cloud: $40k/mo, ' + cloud +
          ' cloud bursts serve every counter at once.',
        choices: { items: ['Quarter hire · helper at ' + counters[helperLine], 'Flex cloud · ' + cloud + ' bursts'], selected: this.selected },
        prompt: 'Open the counters',
      }
    }
    // Finish the line at this counter unless a crew elsewhere is close to leaving.
    const oldest = run.busiest
    const target = this.at >= 0 && run.lines[this.at].length && !run.urgent(oldest) ? this.at : oldest
    const hurry = target >= 0 && target !== this.at && run.urgent(target)
    const lost = this.yard!.lostLine
    const walks = run.walkouts + '/' + walkoutLimit + ' walkouts'
    const slow = run.slow && run.slowed(run.slow.line) ? run.slow.name + ' · Each ' + counters[run.slow.line] + ' crew takes longer.' : ''
    return {
      title,
      goal: run.monthName + ' · ' + walks,
      detail: lost >= 0 ? 'A ' + counters[lost] + ' crew walked out.' : slow || (run.helper ? 'Your hire runs ' + counters[helperLine] + '. You run ' + counters.filter((_, i) => i !== helperLine).join(' and ') + '.' : run.bursts ? 'A burst serves every counter at once.' : undefined),
      progress: run.progress, actionOnly: true,
      prompt: run.bursts && run.queued && !run.burst ? 'Cloud burst · ' + run.bursts + ' left' : undefined,
      cue: target < 0 ? { text: 'NEXT CREWS COMING', warning: false, footer } : {
        text: this.cue(target) + (hurry ? ' · ' + run.secondsLeft(target) + 'S' : ''), warning: hurry, footer,
      },
    }
  }

  protected play(dt: number) {
    const { runner, sound, controls } = this.crew
    const run = this.run
    this.yard!.update(dt, this.elapsed, run, this.phase === 'run' || this.phase === 'practice' ? this.at : -1)
    if (this.phase === 'brief') {
      this.face(dt, host, 'idle')
      if (!sound.speaking || this.skipIntro() || this.clock >= overheadAt) {
        this.phase = 'practice'
        this.contact.pose('idle')
      }
      return
    }
    if (this.phase === 'outro') {
      this.face(dt, host, 'idle')
      if (!sound.speaking) this.finish()
      return
    }
    if (this.phase === 'plan') {
      runner.freeze(across, dt)
      runner.pose('idle')
      if (!this.select(plans.length)) return
      const plan = plans[this.selected]
      sound.play('click')
      this.yard!.hire(plan === plans[0])
      run.open(plan)
      if (run.backlog) sound.play('pager', 0.6)
      this.phase = 'run'
      return
    }
    runner.look(dt, controls)
    runner.move(dt, controls, yardView)
    this.at = servingAt(yardX(runner.position))
    if (this.phase === 'practice') {
      run.advance(dt, this.at)
      if (!run.queued) {
        this.openPlans()
        sound.play('turn', 0.6)
      }
      return
    }
    if (this.use && run.rent()) sound.play('turn', 0.8)
    const month = run.month
    const walked = run.walkouts
    if (run.advance(dt, this.at)) {
      for (let i = walked; i < Math.min(run.walkouts, walkoutLimit); i++) this.mistake()
      if (run.walkouts >= walkoutLimit) {
        return this.showFailure(walkoutLimit + ' crews walked out. Run to the red countdown first' +
          (run.bursts ? ', and use a cloud burst when two lines wait.' : '.'))
      }
    }
    if (run.done) {
      this.phase = 'outro'
      this.contact.pose('talk')
      sound.play('applause', 0.45)
      this.say(run.helper ? 3 : 4)
      return
    }
    if (run.month !== month) sound.play(run.slowed(run.slow?.line ?? -1) ? 'pager' : 'ding', 0.6)
  }

  override camera(cam: PerspectiveCamera) {
    if (!this.yard || this.status === 'ready') return false
    const y = this.yard.root.position.y
    const wide = this.phase === 'brief' ? smoothstep(0.6, overheadAt, this.clock) : 1
    const portrait = cam.aspect < 1
    const back = portrait ? 6.5 : 8.4
    const eye: Point = yardPoint(mix(-3.2, 0, wide), mix(2.6, back, wide))
    const focus: Point = yardPoint(mix(-5.5, 0, wide), mix(0.3, -1.7, wide))
    const fov = Math.max(45, Math.atan(0.5 / cam.aspect) * 360 / Math.PI)
    return frameShot(cam, eye, y + mix(1.75, portrait ? 11.5 : 6.4, wide), focus, y + mix(1.3, 0.7, wide), fov)
  }
}
