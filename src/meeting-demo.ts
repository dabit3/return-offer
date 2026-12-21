import type { Controls } from './controls'
import { floorPlan, MeetingSeats, type Direction, type Slide } from './meeting-seats'

function direction(x: number, y: number): Direction {
  return Math.abs(x) > Math.abs(y) ? x > 0 ? 'R' : 'L' : y > 0 ? 'D' : 'U'
}

export class MeetingDemo {
  readonly game = new MeetingSeats()
  previous = this.game.bots
  motion = 1
  hint = ''
  aiming?: Direction
  private held?: Direction
  private queued: Slide[] = []

  // The game commits a slide on input. Only bill bots visibly parked on a seat.
  get parked() {
    return this.game.bots.map((to, i) => {
      const from = this.previous[i]
      if (this.motion === 0) return floorPlan[from] === 'S'
      return (from === to || this.motion === 1) && floorPlan[to] === 'S'
    })
  }

  private input(controls: Controls): Slide | undefined {
    const { swipe, steering, forward } = controls
    const last = this.held
    const magnitude = Math.max(Math.abs(steering), Math.abs(forward))
    if (magnitude < .3) this.held = undefined
    else if (magnitude > .6) this.held = direction(steering, -forward)
    this.aiming = undefined
    if (controls.pressed('KeyE', 'Enter', 'KeyZ')) return 'Z'
    if (controls.pressed('KeyW', 'ArrowUp')) return 'U'
    if (controls.pressed('KeyS', 'ArrowDown')) return 'D'
    if (controls.pressed('KeyA', 'ArrowLeft')) return 'L'
    if (controls.pressed('KeyD', 'ArrowRight')) return 'R'
    if (swipe && controls.dragArea) {
      const dx = (swipe.x - swipe.startX) * controls.dragArea.width
      const dy = (swipe.y - swipe.startY) * controls.dragArea.height
      if (Math.hypot(dx, dy) >= 14) this.aiming = direction(dx, dy)
      if (swipe.ended) return this.aiming
    } else if (this.held !== last) return this.held
  }

  update(dt: number, controls: Controls) {
    this.motion = Math.min(1, this.motion + dt / .18)
    if (this.game.seated === 2) return
    const input = this.input(controls)
    if (input === 'Z' && this.queued.length && this.queued.at(-1) !== 'Z') {
      this.queued.pop()
      this.hint = 'Slide cancelled'
    } else if (input) this.queued.push(input)
    if (this.motion < 1) return
    const action = this.queued.shift()
    if (!action) return
    this.previous = this.game.bots
    const result = this.game.move(action)
    if (result === 'blocked') {
      this.hint = action === 'Z' ? 'No moves to undo' : 'Blocked! Try another direction.'
    } else {
      this.motion = 0
      this.hint = action === 'Z' ? 'Move undone' : ''
    }
    return result
  }
}
