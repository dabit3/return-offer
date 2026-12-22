import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error The browser drivers are plain JavaScript.
import { installMissionInput } from '../scripts/mission-input.mjs'

afterEach(() => vi.unstubAllGlobals())

function keynote(shot: number, cut: string) {
  const page = {} as { playMissionFrame(frame: object): Promise<object> }
  vi.stubGlobal('window', page)
  installMissionInput()
  const held = new Set<string>()
  let state: object = { action: 1, approached: 0, verified: 0, taken: 0 }
  return async (time: number, ...labels: string[]) => {
    state = await page.playMissionFrame({
      site: 'thekeynote', cut, i: time * 15, fps: 15, time, ...state, labels: ['Shot ' + shot + '/4  Goal', ...labels],
      down: (key: string) => held.add(key), up: (key: string) => held.delete(key), press: vi.fn(),
    })
    return [...held]
  }
}

describe('Keynote campaign input', () => {
  it.each(['2 misses left', '1 miss left'])('turns back onto gold after a deliberate miss with %s', async (left) => {
    const frame = keynote(1, 'miss')
    expect(await frame(1, 'TURN LEFT')).toEqual(['ArrowLeft'])
    expect(await frame(2, 'LIVE  1.0 / 5s')).toEqual([])
    expect(await frame(3, 'TWO ROBOTS  ·  TURN LEFT')).toEqual([])
    expect(await frame(4, 'Two robots on air · ' + left, 'TURN LEFT')).toEqual(['ArrowLeft'])
    expect(await frame(5, 'Two robots on air · ' + left, 'TURN RIGHT')).toEqual(['ArrowRight'])
  })

  it('holds its side when the copy slips in, and steps off the mark again on a retake', async () => {
    const frame = keynote(2, 'ok')
    expect(await frame(1, 'BLOCK RIGHT')).toEqual(['ArrowRight'])
    expect(await frame(2, 'LIVE  0.9 / 9s  ·  BLOCK RIGHT')).toEqual([])
    expect(await frame(3, 'LIVE  2.2 / 9s  ·  CUT IT OFF LEFT')).toEqual(['ArrowLeft'])
    expect(await frame(5, 'LIVE  4.0 / 9s  ·  BLOCK LEFT')).toEqual([])
    expect(await frame(5.1, 'TWO ROBOTS  ·  CHASE IT OUT')).toEqual([])
    expect(await frame(15, 'Two robots on air · 1 miss left', 'BLOCK RIGHT')).toEqual(['ArrowRight'])
    expect(await frame(17, 'Two robots on air · 1 miss left', 'BLOCK RIGHT')).toEqual(['ArrowRight'])
  })
})
