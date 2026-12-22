const room = [
  '.......',
  '..#A...',
  '#S..#S#',
  '...#.#.',
  '.B.##..',
]
export const floorPlan = room.join('')
// Right moves both bots, then Down moves only one. Nothing here can strand a bot.
export const warmupPlan = [
  '#A..S##',
  '#######',
  '#B...##',
  '####.##',
  '####S##',
].join('')
export const columns = room[0].length
export const directions = { U: -columns, R: 1, D: columns, L: -1 }
export type Direction = keyof typeof directions
export type Slide = Direction | 'Z'
export type Milestone = 'demo' | 'traction' | 'model'
export type Bots = [number, number]

export class MeetingSeats {
  readonly plan: string
  bots: Bots
  moves = ''
  private history: Bots[] = []
  private billed = false

  constructor(plan = floorPlan) {
    this.plan = plan
    this.bots = [plan.indexOf('A'), plan.indexOf('B')]
  }

  get seated() {
    return this.bots.filter(cell => this.plan[cell] === 'S').length
  }

  get canUndo() {
    return this.history.length > 0
  }

  preview(direction: Direction, bots = this.bots) {
    const delta = directions[direction]
    const next: Bots = [...bots]
    // Move the leading bot first so the other can follow it, but never pass it.
    const first = (next[0] - next[1]) * delta > 0 ? 0 : 1
    for (const i of [first, 1 - first]) {
      for (;;) {
        const to = next[i] + delta
        if (!this.plan[to] || this.plan[to] === '#' || to === next[1 - i]) break
        if (Math.abs(delta) === 1 && Math.floor(to / columns) !== Math.floor(next[i] / columns)) break
        next[i] = to
      }
    }
    return next
  }

  // The shortest way to fill both seats from here: how many slides, and the first one.
  get route(): { steps: number, first?: Direction } {
    const queue: { bots: Bots, steps: number, first?: Direction }[] = [{ bots: this.bots, steps: 0 }]
    const seen = new Set([this.bots.join()])
    for (const { bots, steps, first } of queue) {
      if (bots.every(cell => this.plan[cell] === 'S')) return { steps, first }
      for (const direction of Object.keys(directions) as Direction[]) {
        const next = this.preview(direction, bots)
        if (seen.has(next.join())) continue
        seen.add(next.join())
        queue.push({ bots: next, steps: steps + 1, first: first ?? direction })
      }
    }
    return { steps: Infinity }
  }

  move(action: Slide): Milestone | 'moved' | 'blocked' {
    if (this.seated === 2) return 'blocked'
    if (action === 'Z') {
      const previous = this.history.pop()
      if (!previous) return 'blocked'
      this.bots = previous
    } else {
      const next = this.preview(action)
      if (next.every((cell, i) => cell === this.bots[i])) return 'blocked'
      this.history.push(this.bots)
      this.bots = next
    }
    this.moves += action
    if (this.moves.length === 1) return 'demo'
    if (this.seated === 2) return 'model'
    if (this.seated === 1 && !this.billed) {
      this.billed = true
      return 'traction'
    }
    return 'moved'
  }
}

// A verified pitch must reach the claimed milestone on the last actual move.
export function replaySeats(moves: string) {
  const room = new MeetingSeats()
  let result
  for (const action of moves) {
    if (action !== 'Z' && !Object.hasOwn(directions, action)) return
    result = room.move(action as Slide)
    if (result === 'blocked') return
  }
  return result
}
