import type { Controls } from './controls'
import { dealSplit, type DealOutcome, type DealTerms } from './deal'

// R/H or A feed You and Team. K transfers control; V is the escrow vault.
const boards = {
  independent: ['R.#..Y', '....#.', '......', 'H#.V#T'],
  acquired:    ['..K.#Y', 'A.....', '.#....', '...#VT'],
}
export const wireCols = boards.independent[0].length
export const wireRows = boards.independent.length

export class ClosingWires {
  readonly board: string
  readonly routes
  readonly split
  private repeat = 0
  get repeating() { return this.repeat > 0 }
  private lastTouch = -1

  constructor(readonly outcome: DealOutcome, terms: DealTerms) {
    const apex = outcome === 'acquired'
    const board = boards[outcome].join('')
    this.board = board
    this.split = dealSplit(outcome, terms)
    const founder = {
      bank: apex ? 'Apex' : 'Redwood', payee: 'You', path: [board.indexOf(apex ? 'A' : 'R')],
      target: board.indexOf('Y'), via: board.indexOf('K'), gate: 'Keys',
    }
    const team = {
      bank: apex ? 'Apex' : 'Harbor', payee: 'Team', path: [board.indexOf(apex ? 'A' : 'H')],
      target: board.indexOf('T'), via: this.split.teamDays ? board.indexOf('V') : -1, gate: 'Escrow',
    }
    this.routes = this.split.teamDays ? [founder, team] : [team, founder]
  }

  get active() {
    return this.routes.find(wire => wire.path.at(-1) !== wire.target)
  }

  private move(dx: number, dy: number) {
    const wire = this.active!
    const { path, via, target } = wire
    const head = path.at(-1)!
    const x = head % wireCols + dx, next = head + dx + dy * wireCols
    if (x < 0 || x >= wireCols || next < 0 || next >= this.board.length) return 'Edge of the board'
    if (this.board[next] === '#') return 'Blocked · Go around the red tiles'
    if (next === path.at(-2)) {
      path.pop()
      return ''
    }
    if (this.routes.some(other => other.path.includes(next))) return 'Wires cannot cross · Undo to reroute'
    if (this.routes.some(other => other !== wire && (next === other.target || next === other.via)))
      return 'Reserved for the other wire'
    if (next === target && via >= 0 && !path.includes(via)) return 'Route through ' + wire.gate + ' first'
    path.push(next)
    return ''
  }

  trace(dt: number, controls: Controls) {
    const wire = this.active
    if (!wire) return
    if (controls.pressed('KeyE', 'Enter')) {
      this.lastTouch = -1
      const path = wire.path.length > 1 ? wire.path : this.routes[0].path
      if (path.length < 2) return
      path.pop()
      return ''
    }
    const { swipe } = controls
    if (swipe) {
      const x = Math.floor(swipe.x * wireCols), y = Math.floor(swipe.y * wireRows)
      if (x < 0 || x >= wireCols || y < 0 || y >= wireRows) return
      const cell = x + y * wireCols
      if (cell === this.lastTouch) return
      this.lastTouch = cell
      const head = wire.path.at(-1)!
      const dx = x - head % wireCols, dy = y - Math.floor(head / wireCols)
      if (dx && dy) return 'Move along a row or column'
      // Fast swipes must still visit every intervening tile.
      for (let i = 0; i < Math.abs(dx || dy); i++) {
        const error = this.move(Math.sign(dx), Math.sign(dy))
        if (error || wire !== this.active) return error
      }
      return ''
    }
    this.lastTouch = -1
    const dx = controls.steering || Number(controls.pressed('KeyD', 'ArrowRight')) - Number(controls.pressed('KeyA', 'ArrowLeft'))
    const dy = -controls.forward || Number(controls.pressed('KeyS', 'ArrowDown')) - Number(controls.pressed('KeyW', 'ArrowUp'))
    if (Math.max(Math.abs(dx), Math.abs(dy)) < .5) {
      this.repeat = 0
      return
    }
    this.repeat -= dt
    if (this.repeat > 0 && !controls.pressed('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight')) return
    this.repeat = .25
    return Math.abs(dx) > Math.abs(dy) ? this.move(Math.sign(dx), 0) : this.move(0, Math.sign(dy))
  }
}
