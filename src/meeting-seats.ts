const room = [
  '.......',
  '..#A...',
  '#S..#S#',
  '...#.#.',
  '.B.##..',
]
export const floorPlan = room.join('')
export const columns = room[0].length
export const directions = { U: -columns, R: 1, D: columns, L: -1 }
export type Direction = keyof typeof directions
export type Slide = Direction | 'Z'
export type Milestone = 'demo' | 'traction' | 'model'
export type Bots = [number, number]

export class MeetingSeats {
  bots: Bots = [floorPlan.indexOf('A'), floorPlan.indexOf('B')]
  moves = ''
  private history: Bots[] = []
  private billed = false

  get seated() {
    return this.bots.filter(cell => floorPlan[cell] === 'S').length
  }

  get canUndo() {
    return this.history.length > 0
  }

  preview(direction: Direction) {
    const delta = directions[direction]
    const next: Bots = [...this.bots]
    // Move the leading bot first so the other can follow it, but never pass it.
    const first = (next[0] - next[1]) * delta > 0 ? 0 : 1
    for (const i of [first, 1 - first]) {
      for (;;) {
        const to = next[i] + delta
        if (!floorPlan[to] || floorPlan[to] === '#' || to === next[1 - i]) break
        if (Math.abs(delta) === 1 && Math.floor(to / columns) !== Math.floor(next[i] / columns)) break
        next[i] = to
      }
    }
    return next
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
