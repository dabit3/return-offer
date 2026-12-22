import { expect, it, vi } from 'vitest'
import { Game } from '../src/game'
import { Traffic } from '../src/traffic'

vi.mock('../src/world', () => ({ World: vi.fn() }))
vi.mock('../src/scenery', async original => ({
  ...await original<typeof import('../src/scenery')>(), contactTexture: () => null,
}))

const roads = ['drive', 'corner', 'away'].map(id => ({ id, length: 100 }))
const [drive, corner, away] = roads

function scene() {
  const moving = roads.map(street => ({ street, car: { root: { visible: true } } }))
  const traffic = Object.assign(Object.create(Traffic.prototype), {
    moving, parked: [], feeders: new Set(), traversing: new Map(), collision: { objects: new Set() },
    city: { streets: new Map(roads.map(road => [road.id, road])) },
    directions: { exits: () => [{ street: corner }] },
  })
  const opening = { stage: 'chase', next: 'chase', road: drive, leave() {}, step() { this.stage = this.next } }
  const game = Object.assign(Object.create(Game.prototype), {
    traffic, opening, controls: {}, sound: {}, career: { campaign: { input() {}, flush() {} } }, inOpening: true,
  })
  const enter = (stage: string) => { opening.next = stage; game.updateOpening(1 / 60) }
  return { traffic, enter, shown: () => moving.map(d => d.car.root.visible), moving }
}

it('keeps traffic running through the chase and clears the road on the cut to the dance', () => {
  const { traffic, enter, shown } = scene()
  for (const stage of ['chase', 'verify']) {
    enter(stage)
    expect(traffic.closedStreet).toBeUndefined()
    expect(shown()).toEqual([true, true, true])
  }
  enter('dance')
  expect(shown()).toEqual([false, false, true])
  expect([drive, corner, away].map(road => traffic.closed(road))).toEqual([true, true, false])
})

it('hides cars only on the dance and pickup cuts, and keeps the road closed between them', () => {
  const { traffic, enter, shown, moving } = scene()
  enter('dance')
  moving[1].car.root.visible = true
  for (const stage of ['dance', 'unlocked']) {
    enter(stage)
    expect(shown()).toEqual([false, true, true])
    expect(traffic.closed(drive)).toBe(true)
  }
  enter('take')
  expect(shown()).toEqual([false, false, true])
  enter('return')
  expect(traffic.closed(drive)).toBe(true)
})
