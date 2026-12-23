import type { start as startReplay } from '../server/replay/worker'
import { angleDelta, bearing, clamp, distance, type Point } from '../src/math'

type Run = ReturnType<typeof startReplay>
type Internals = {
  phase?: string, verified?: boolean, hit?: boolean, at: number, side: number, stage: number
  course: { clutter: { at: number, side: number, hit?: number }[] }
}

// The right answer to each question, by side job and phase.
const answers: Record<string, number> = {
  'attendance code': 0, 'exit books': 2, 'exit wire': 0, 'dinner reservation': 1, 'dinner send': 1,
  'dinner topic': 1, 'dinner access': 1, 'routine wardrobe': 0, 'theft identify': 0,
}
const pace: Record<string, [number, number, number]> = {
  'lombard-trial': [9, 9, 4], 'twin-peaks-drift': [19, 14, 6],
}

// Plays a side job from its on-screen objective, one recorded frame at a time.
export class Pilot {
  private wait = 0
  private held = 0

  constructor(private run: Run, private job: string) {}

  private drive(goal: Point) {
    const car = this.run.crew.driving.active!
    const [top, corner, slowest] = pace[this.job] ?? [24, 26, 5]
    let aim = goal
    if (pace[this.job]) {
      // Follow the bends instead of cutting straight to the next ring.
      const road = this.run.crew.city.closestStreet(car, undefined, 14)
      if (road) {
        const sign = Math.cos(road.street.sample(road.s).yaw - car.yaw) >= 0 ? 1 : -1
        const s = road.s + sign * (3.5 + car.speed * 0.42)
        if (s > 0 && s < road.street.length && distance(car, goal) > 7) aim = road.street.sample(s)
      }
    }
    const turn = angleDelta(car.yaw, bearing(car, aim))
    const target = clamp(top - Math.abs(turn) * corner, slowest, top)
    return [car.speed < target ? 1 : car.speed > target + 2 ? -1 : 0, clamp(turn * 2.4, -1, 1)]
  }

  // Office chairs steer around the clutter, then line up with the ramp.
  private steerChair({ at, side, course }: Internals) {
    const ahead = course.clutter.filter(item => item.hit === undefined && item.at > at && item.at < at + 16)
    const lanes = Array.from({ length: 17 }, (_, i) => -4 + i / 2)
    const clear = (lane: number) => Math.min(...ahead.map(item =>
      Math.abs(item.side - lane) > 1.05 ? 99 : item.at - at), 99)
    const target = at > 150 ? 0 : lanes.reduce((best, lane) =>
      clear(lane) - Math.abs(lane - side) > clear(best) - Math.abs(best - side) ? lane : best, side)
    return clamp((target - side) * 1.1, -1, 1)
  }

  frame(): number[] {
    const { assignment, voice, crew } = this.run
    const inside = assignment as unknown as Internals
    const { line } = voice
    this.held = line ? this.held + 1 : 0
    const cue = Number(!!line && this.held > line.duration * 60 + 2)
    if (cue) this.held = 0
    const frame = [0, 0, 0, 0, 0, 0, 0, -1, 0, cue, 0]
    const task = assignment?.objective
    this.wait--
    if (!task) return frame
    const goal = task.destination ?? task.locator?.point
    if (crew.driving.active && goal) [frame[0], frame[1]] = this.drive(goal)
    else if (inside.phase === 'race') frame[1] = this.steerChair(inside)
    else if (goal && distance(crew.runner.position, goal) > 0.4) {
      const turn = angleDelta(crew.runner.yawView, bearing(crew.runner.position, goal))
      frame[0] = Math.cos(turn)
      frame[1] = Math.sin(turn)
      frame[8] = 1
    }
    if (task.cue?.text === 'FREEZE') frame[0] = frame[1] = 0
    const { timing } = task
    if (timing && Math.abs(timing.cursor - timing.center) > timing.tolerance * 0.7) return frame
    if (this.wait > 0 || !task.prompt || !this.ready(inside)) return frame
    if (task.choices?.items.length) frame[7] = answers[this.job + ' ' + inside.phase] ?? 0
    frame[5] = 1
    this.wait = 14
    return frame
  }

  private ready(inside: Internals) {
    if (inside.phase === 'read') return !!inside.verified
    if (inside.phase === 'confirm') return !!inside.hit
    return this.job === 'burrito' || inside.phase === 'grid' || !this.run.crew.sound.speaking
  }
}
