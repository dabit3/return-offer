import type { Group } from 'three'
import { Actor } from './actors'
import type { Assets, Character } from './assets'
import type { City } from './city'
import type { Collision } from './collision'
import type { Place } from './locations'
import { bearing, distance, type Point } from './math'
import type { Line } from './sound'

export class LandmarkFounder {
  readonly place: Place
  private next = 0
  private speaking = false

  constructor(readonly spot: Point, arrival: Point, place: Omit<Place, 'x' | 'z' | 'yaw' | 'type'>,
    private title: string, private goal: string, private lines: [string, string, string]) {
    this.place = { ...place, ...arrival, type: 'place', yaw: bearing(arrival, spot) }
  }

  near(point: Point) {
    if (distance(point, this.spot) < 3) return { title: this.title, goal: this.goal, prompt: 'Hear the pitch' }
  }

  interact(point: Point): Line[] {
    if (!this.near(point)) return []
    const text = this.lines[this.next]
    this.next = (this.next + 1) % this.lines.length
    return [{ speaker: this.title, text, duration: 6, audio: '' }]
  }

  update(line?: Line) {
    this.speaking = line?.speaker === this.title
  }

  obstacle(collision: Collision) {
    collision.objects.add({ ...this.spot, yaw: 0, radius: .29, halfLength: .23, height: 1.7 })
  }

  build(root: Group, assets: Assets, city: City, character: Character, color: number, decorate?: (actor: Actor) => void) {
    const actor = new Actor(assets, character, color)
    actor.place(city, this.spot, bearing(this.spot, this.place))
    decorate?.(actor)
    actor.animate(.03)
    root.add(actor.root)
    let last = 0
    return (time: number, point: Point) => {
      const dt = Math.min(.08, Math.max(0, time - last))
      last = time
      const close = distance(point, this.spot) < 38
      actor.root.visible = close
      actor.root.matrixWorldAutoUpdate = close
      if (!close) return
      actor.pose(this.speaking ? 'talk' : 'idle')
      actor.animate(dt, undefined, point)
    }
  }
}
