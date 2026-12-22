import { Group, PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { BoardBudget } from '../src/board-budget'
import { screenAt } from '../src/keynote-shot'
import { offset } from '../src/math'
import { NotAFeature } from '../src/not-a-feature'
import { PublicBeta } from '../src/public-beta'
import { TermSheetWar } from '../src/term-sheet-war'
import { TheKeynote } from '../src/the-keynote'

const job = { x: 40, z: -60, yaw: .7 }

it.each([
  ['Public Beta', PublicBeta], ['Board Budget', BoardBudget], ['Not a Feature', NotAFeature],
  ['Term Sheet War', TermSheetWar],
] as const)('frames the %s screen without Miles in front of it', (_name, Mission) => {
  const station = new Group()
  station.position.y = 3
  const mission = Object.assign(Object.create(Mission.prototype), { job, station, status: 'running', phase: 'brief' })
  const screen = mission.consolePoint, miles = mission.approach
  for (const aspect of [16 / 9, 667 / 375, 390 / 844]) {
    const camera = new PerspectiveCamera(50, aspect, .1, 200)
    expect(mission.camera(camera)).toBe(true)
    camera.updateMatrixWorld()
    const across = (p: { x: number, z: number }, y: number) => new Vector3(p.x, 3 + y, p.z).project(camera)
    const edges = [-.7, .7].map(x => across(offset(screen, job.yaw, .22, x), 1.5).x)
    const body = [-.27, .27].map(x => across(offset(miles, job.yaw, 0, x), 1.3).x)
    const left = Math.min(...edges), right = Math.max(...edges)
    const covered = Math.min(right, Math.max(...body)) - Math.max(left, Math.min(...body))
    expect(covered / (right - left)).toBeLessThan(.15)
    for (const x of [...edges, ...body]) expect(Math.abs(x)).toBeLessThan(1)
  }
  mission.phase = 'walk'
  expect(mission.camera(new PerspectiveCamera())).toBe(false)
})

it('holds the whole Keynote display clear of Miles during the briefing', () => {
  const station = new Group()
  station.position.y = 3
  const yaw = -1.55
  const mission = Object.assign(Object.create(TheKeynote.prototype), { job: { ...job, yaw }, station, status: 'running', phase: 'brief' })
  for (const aspect of [16 / 9, 844 / 390, 390 / 844]) {
    const camera = new PerspectiveCamera(50, aspect, .1, 200)
    expect(mission.camera(camera)).toBe(true)
    camera.updateMatrixWorld()
    const across = (p: { x: number, z: number }, y: number) => new Vector3(p.x, 3 + y, p.z).project(camera)
    const display = [-screenAt.halfWidth, screenAt.halfWidth].flatMap(side =>
      [.6, 3.9].map(y => across(offset(mission.consolePoint, yaw, screenAt.forward, side), y)))
    const miles = [-.3, .3].map(side => across(offset(mission.approach, yaw, 0, side), 1.3).x)
    for (const p of display) expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(.97)
    expect(Math.min(...miles)).toBeGreaterThan(Math.max(...display.map(p => p.x)))
    expect(Math.max(...miles)).toBeLessThan(.97)
  }
})
