import { Assignment, type Crew, type Objective } from './assignment'
import { roadPose, type City } from './city'
import { CoffeeRun, coffeePickup, coffeeRunId, coffeeYaw } from './coffee-run'
import { DeckDrop, deckDropId, deckHandoff, deckPickup } from './deck-drop'
import { localStreet } from './directions'
import type { Driving } from './driving'
import { FerryDash, ferryDashId, ferryDashStart } from './ferry-dash'
import { neighborhoods, type Place } from './locations'
import { LombardTrial, lombardStart, lombardStartYaw, lombardTrialId } from './lombard-trial'
import { bearing, type Point } from './math'
import type { Runner } from './runner'
import { ScooterSlalom, slalomCourse } from './scooter-slalom'
import { outsideDriftRoad, TwinPeaksDrift, twinPeaksDriftId, twinPeaksDriftStart } from './twin-peaks-drift'
import { lane } from './vehicle-motion'
import { ZeroDisengagement, demoStart, zeroDisengagementId } from './zero-disengagement'

type Pose = Point & { yaw: number }
type Outcome = 'gate' | 'done' | 'failed' | undefined
interface Result { text: string, failed: boolean, pay?: number }

interface Course {
  start: Pose
  car: boolean
  goal: string
  timer: { cancel(): void, result?: Result }
  begin(at: Point): unknown
  step(dt: number, from: Pose, crew: Crew, use: boolean): Outcome
  objective(at: Point): Objective | undefined
}

export interface TimedRuns {
  coffee: CoffeeRun
  slalom: ScooterSlalom
  deckDrop: DeckDrop
  lombardTrial: LombardTrial
  zeroDisengagement: ZeroDisengagement
  twinPeaksDrift: TwinPeaksDrift
  ferryDash: FerryDash
}

export const slalomId = 'scooter-slalom'
export const timedRunIds = [coffeeRunId, slalomId, deckDropId, lombardTrialId, zeroDisengagementId,
  twinPeaksDriftId, ferryDashId] as const
export type TimedRunId = typeof timedRunIds[number]
export const isTimedRun = (id: string): id is TimedRunId => (timedRunIds as readonly string[]).includes(id)

const silent = () => {}
const position = ({ runner, driving }: Crew): Pose => driving.active ?? { ...point(runner), yaw: runner.yaw }
const point = (runner: Runner) => ({ x: runner.position.x, z: runner.position.z })
const passed = (step: { kind: string } | undefined): Outcome => step && (step.kind === 'finish' ? 'done' : 'gate')

// The deck is picked up on the sidewalk. Start the car in the lane beside it.
function deckStart(city: City): Pose {
  const { street, s } = city.closestStreet(deckPickup, localStreet, 40)!
  const { yaw } = street.sample(s)
  const sign = street.oneWay || Math.cos(yaw - bearing(deckPickup, deckHandoff)) >= 0 ? 1 : -1
  const p = roadPose(street, s, street.oneWay ? 0 : sign * lane(street.halfWidth))
  return { x: p.x, z: p.z, yaw: sign > 0 ? p.yaw : p.yaw + Math.PI }
}

function course(id: TimedRunId, city: City, runs: Partial<TimedRuns>): Course {
  switch (id) {
    case coffeeRunId: {
      const run = runs.coffee ?? new CoffeeRun()
      return {
        timer: run, start: { ...coffeePickup, yaw: coffeeYaw }, car: false, goal: 'Sprint the coffee to Ferry Plaza.',
        begin: at => run.interact(at),
        step: (dt, _, crew, use) => run.tick(dt) ? 'failed' : use && run.interact(position(crew)) ? 'done' : undefined,
        objective: at => run.objective(at, true),
      }
    }
    case slalomId: {
      const map = slalomCourse(city)
      const run = runs.slalom ?? new ScooterSlalom(map.start, map.gates)
      return {
        timer: run, start: map.start, car: false, goal: 'Hit every green marker.',
        begin: at => run.start(at),
        step: (dt, _, crew) => {
          const step = run.tick(dt, position(crew))
          return step === 'finished' ? 'done' : step
        },
        objective: at => run.objective(at, true, false),
      }
    }
    case deckDropId: {
      const run = runs.deckDrop ?? new DeckDrop()
      return {
        timer: run, start: deckStart(city), car: true, goal: 'Drive the deck to the bottom of the hill.',
        begin: () => run.interact(deckPickup),
        step: (dt, _, crew) => run.tick(dt, silent) ? 'failed' : run.deliver(position(crew)) ? 'done' : undefined,
        objective: at => run.seconds === undefined ? undefined : run.objective(at, false),
      }
    }
    case lombardTrialId: {
      const run = runs.lombardTrial ?? new LombardTrial()
      return {
        timer: run, start: { ...lombardStart, yaw: lombardStartYaw }, car: true, goal: 'Drive every ring down the hairpins.',
        begin: at => run.interact(at),
        step: (dt, _, crew) => run.tick(dt, silent) ? 'failed' : passed(run.advance(position(crew))),
        objective: at => run.objective(at, true),
      }
    }
    case zeroDisengagementId: {
      const run = runs.zeroDisengagement ?? new ZeroDisengagement()
      return {
        timer: run, start: demoStart, car: true, goal: 'Drive through all six gates.',
        begin: at => run.start(at),
        step: (dt, from, { driving }) =>
          run.tick(dt) ? 'failed' : passed(run.advance(from, driving.active!, driving.bumped)),
        objective: at => run.objective(at, true, false),
      }
    }
    case twinPeaksDriftId: {
      const run = runs.twinPeaksDrift ?? new TwinPeaksDrift()
      const slid = (driving: Driving) => driving.bumped || outsideDriftRoad(city, driving.active!)
      return {
        timer: run, start: twinPeaksDriftStart, car: true, goal: 'Drive through all six rings.',
        begin: at => run.start(at),
        step: (dt, from, { driving }) => {
          // The drift counts only the part of the last frame before the ring.
          const gate = run.advance(from, driving.active!, driving.slip, slid(driving), dt)
          return run.tick(dt) ? 'failed' : passed(gate)
        },
        objective: at => run.objective(at, true, false),
      }
    }
    case ferryDashId: {
      const run = runs.ferryDash ?? new FerryDash()
      return {
        timer: run, start: ferryDashStart, car: true, goal: 'Drive through all seven arches.',
        begin: at => run.start(at),
        step: (dt, from, { driving }) =>
          run.tick(dt) ? 'failed' : passed(run.advance(from, driving.active!, driving.bumped)),
        objective: at => run.objective(at, true, false),
      }
    }
  }
}

function place(id: TimedRunId, city: City): Place {
  if (id === slalomId) {
    const { start, gates } = slalomCourse(city)
    return new ScooterSlalom(start, gates).place
  }
  return neighborhoods(city).find(place => place.id === id)!
}

// The first clear of a timed run counts toward the score. It always starts from
// the same spot, in the same car, on an empty course that the server can replay.
export class TimedRun extends Assignment {
  private course: Course
  private started = false

  constructor(crew: Crew, id: TimedRunId, runs: Partial<TimedRuns> = {}) {
    const map = course(id, crew.city, runs)
    super(crew, {
      ...place(id, crew.city), type: 'gig', payout: 0, result: 'Timed run cleared',
      brief: map.goal + ' Your first finish counts toward your score.',
    }, undefined, [], 'mission')
    this.course = map
  }

  override get spawn() { return this.course.start }
  override get result() { return this.course.timer.result?.text ?? this.job.result }

  // The finish time sets the pay, once per run.
  collect() {
    const { result } = this.course.timer
    const pay = result?.pay
    if (result) result.pay = undefined
    return pay
  }

  protected begin() {
    this.started = false
    this.course.timer.cancel()
    if (this.course.car) this.crew.driving.stage(this.course.start)
  }

  // The clock waits for the first move.
  protected override get interactive() { return this.started }

  protected get task(): Objective {
    if (this.started) return this.course.objective(position(this.crew)) ?? { title: this.job.name, goal: this.course.goal }
    return { title: this.job.name, goal: this.course.goal + ' The clock starts when you move.', prompt: 'Start' }
  }

  private park() {
    const { driving } = this.crew
    if (!driving.active) return
    driving.disembark(driving.active)
    driving.clear()
  }

  protected play(dt: number) {
    const { runner, driving, controls, sound } = this.crew
    if (!this.started) {
      runner.look(dt, controls)
      if (!this.use && !controls.forward && !controls.side) return
      this.started = true
      this.course.begin(this.course.start)
      sound.play('take', 0.54)
      return
    }
    const { x, z, yaw } = position(this.crew)
    if (driving.active) driving.update(dt, controls)
    else this.walk(dt)
    const step = this.course.step(dt, { x, z, yaw }, this.crew, this.use)
    if (step === 'gate') sound.play('bell', 0.52)
    if (step === 'done') {
      sound.play('ipoBell', 0.62)
      this.park()
      this.finish()
    } else if (step === 'failed') {
      const reason = this.course.timer.result?.text ?? 'Out of time.'
      this.park()
      this.fail(reason.split(/ {1,2}· /)[0] + '.')
    }
  }

  override leave() {
    this.park()
    this.course.timer.cancel()
    super.leave()
  }
}
