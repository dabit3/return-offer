import { Group, Scene, Texture, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import type { Assets, Character } from '../src/assets'
import { Face } from '../src/face'
import { Sound } from '../src/sound'
import { spoken, mouthTracks } from '../src/voice'
import { drifterLines, type DrifterLine, StreetFights } from '../src/tenderloin'

vi.mock('../src/actors', () => ({
  Actor: class {
    root = new Group()
    model = new Group()
    expression: Face
    get position() { return this.root.position }
    constructor(_assets: Assets, name: Character, _clothing?: number, role?: string) {
      this.expression = new Face(this.model, name, new Texture(), role)
    }
    animate(dt: number, sound?: Sound) { this.expression.animate(dt, sound, 0, 0) }
  },
}))
vi.mock('../src/reach', () => ({ reachArm: () => () => {} }))

function setup() {
  const sound = new Sound()
  const fights = new StreetFights(new Scene(), { object: () => new Group(), speech: sound } as unknown as Assets, {} as never, {} as never)
  const slots = fights['slots']
  for (const slot of slots) slot.actor.root.visible = true
  const runner = { position: new Vector3(3290, 0, -2700), speed: 0, lastLook: 0 }
  const tick = (clock = 0) => {
    fights['scan'] = 1
    fights.update(.5, runner as never, true, clock)
    return slots.flatMap((slot, i) => slot.actor.expression['lips'].x > .01 ? [i] : [])
  }
  const play = (text: string) => {
    const line = spoken('drifter', text)
    const frame = [...mouthTracks[line.audio]].findIndex(x => /[B-H]/.test(x))
    Object.assign(sound, {
      context: { currentTime: 10 + frame / 50 - .03 },
      aside: { line, sample: line.audio, channel: {}, start: 10, until: 20 },
    })
  }
  return { slots, fights, tick, play, sound }
}

it.each(Object.keys(drifterLines) as DrifterLine[])('moves only the speaker\'s mouth for every %s line', kind => {
  const { slots, fights, tick, play, sound } = setup()
  for (let i = 0; i < drifterLines[kind].length; i++) {
    const index = (2 * i + 1) % slots.length
    fights['say'](kind, slots[index].actor)
    expect(tick()).toEqual([])
    play(fights.line!.text)
    expect(tick()).toEqual([index])
    Object.assign(sound, { aside: undefined })
    expect(tick()).toEqual([])
  }
})

it('ignores the previous line\'s audio once someone else speaks', () => {
  const { slots, fights, tick, play } = setup()
  fights['say']('mumble', slots[0].actor)
  play(fights.line!.text)
  expect(tick()).toEqual([0])
  fights['say']('wake', slots[6].actor)
  expect(tick()).toEqual([])
  play(fights.line!.text)
  expect(tick()).toEqual([6])
  expect(tick(fights.line!.until + 1)).toEqual([])
})

it.each(['clear', 'recycle'])('stops the mouth on %s', reason => {
  const { slots, fights, tick, play } = setup()
  fights['say']('escaped', slots[3].actor)
  play(fights.line!.text)
  expect(tick()).toEqual([3])
  if (reason === 'clear') fights.clear()
  else fights['hide'](slots[3])
  slots[3].actor.root.visible = true
  expect(tick()).toEqual([])
})
