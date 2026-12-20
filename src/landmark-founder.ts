import { LOD, type Group } from 'three'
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

  build(root: Group, assets: Assets, city: City, character: Character, color: number,
    { decorate, lightweight = false }: { decorate?: (actor: Actor) => void, lightweight?: boolean } = {}) {
    const actor = new Actor(assets, character, color)
    actor.place(city, this.spot, bearing(this.spot, this.place))
    decorate?.(actor)
    const portraitParent = lightweight ? actor.model.getObjectByName('portrait')?.parent : undefined
    const lod = portraitParent instanceof LOD ? portraitParent : undefined
    if (lod) lod.autoUpdate = false
    if (lightweight) actor.root.traverse(node => { node.castShadow = false })
    actor.animate(.03)
    root.add(actor.root)
    let last = 0
    return (time: number, point: Point) => {
      const range = distance(point, this.spot)
      const close = range < 38
      actor.root.visible = close
      actor.root.matrixWorldAutoUpdate = close
      if (!close) {
        last = time
        return
      }
      if (lod) {
        const portrait = this.speaking && range < 8
        lod.levels[0].object.visible = portrait
        lod.levels[1].object.visible = !portrait
      }
      const elapsed = time - last
      const pose = this.speaking ? 'talk' : 'idle'
      if (lightweight && elapsed < (this.speaking ? 1 / 60 : 1 / 24) && actor.action === pose) return
      const dt = Math.min(.08, Math.max(0, elapsed))
      last = time
      actor.pose(pose)
      actor.animate(dt, undefined, point)
    }
  }
}
