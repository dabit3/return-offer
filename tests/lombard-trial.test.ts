import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { City, Street, STRIDE } from '../src/city'
import { offset } from '../src/math'
import {
  LombardTrial,
  lombardCheckpoints,
  lombardStart,
  lombardTrialId,
  lombardTrialTitle,
} from '../src/lombard-trial'
import { arrival } from '../src/locations'

afterEach(() => vi.unstubAllGlobals())

describe('Lombard Hairpin Time Trial', () => {
  it('follows the crooked Lombard Street switchbacks downhill and arrives at the start gantry', () => {
    const cityAsset = (name: string) => gunzipSync(readFileSync(new URL('../public/city/' + name + '.gz', import.meta.url)))
    const roads: ConstructorParameters<typeof Street>[0][] = JSON.parse(cityAsset('roads').toString())
    const lombard = new Street(roads.find(row => row[0] === '8448000')!)
    expect(lombard.name).toBe('Lombard St')
    expect(lombard.closest(lombardStart).distance).toBeLessThan(lombard.halfWidth)
    for (const cp of lombardCheckpoints) {
      expect(lombard.closest(cp).distance).toBeLessThan(lombard.halfWidth)
    }
    const encoded = cityAsset('ground')
    const heights = new Int16Array(encoded.buffer, encoded.byteOffset, encoded.byteLength / 2)
    for (const point of [lombardStart, lombardCheckpoints[lombardCheckpoints.length - 1]]) {
      const row = Math.floor((point.z + 8192) / 4) * STRIDE
      for (const start of [row, row + STRIDE]) {
        for (let i = start + 1; i < start + STRIDE; i++) heights[i] += heights[i - 1]
      }
    }
    const city = new City(heights, new Int16Array())
    expect(city.ground(lombardStart) - city.ground(lombardCheckpoints[lombardCheckpoints.length - 1])).toBeGreaterThan(18)
    const gig = { ...lombardStart, id: lombardTrialId, type: 'gig', name: lombardTrialTitle, area: 'Russian Hill' } as const
    expect(arrival(gig, city)).toBe(gig)
  })

  it('runs a 25s sequential checkpoint trial with funny callouts and ranked best times', () => {
    const trial = new LombardTrial()
    expect(trial.advance(lombardCheckpoints[0])).toBeUndefined()
    expect(trial.interact(lombardCheckpoints[0])).toBeUndefined()
    expect(trial.objective(lombardStart, true)).toMatchObject({
      goal: '25 seconds  ·  Unranked',
      prompt: 'Start Lombard Time Trial',
    })
    expect(trial.interact(lombardStart)).toBe('start')
    expect(trial.startCallout).toContain('Series B Drift Bro (20.4 s)')
    expect(trial.objective(lombardStart, true)).toMatchObject({
      seconds: 25,
      destination: lombardCheckpoints[0],
      direct: true,
    })

    // Out-of-order checkpoint does not trigger.
    expect(trial.advance(lombardCheckpoints[2])).toBeUndefined()

    const callouts: string[] = []
    for (let i = 0; i < lombardCheckpoints.length - 1; i++) {
      trial.tick(3.5, () => {})
      const step = trial.advance(lombardCheckpoints[i])
      expect(step?.kind).toBe('checkpoint')
      if (step?.kind === 'checkpoint') callouts.push(step.callout)
    }
    expect(callouts).toHaveLength(4)
    expect(callouts[0]).toContain('robotaxis')
    expect(callouts[1]).toContain('Hydrangea')

    trial.tick(2.4, () => {})
    const finishGate = lombardCheckpoints[lombardCheckpoints.length - 1]
    // Stopping 3m uphill before either side of the finish arch must not stop the clock.
    expect(trial.advance(offset(finishGate, finishGate.yaw, -3, -2.5))).toBeUndefined()
    expect(trial.advance(offset(finishGate, finishGate.yaw, -3, 2.5))).toBeUndefined()
    const finish = trial.advance(offset(finishGate, finishGate.yaw, 0, 2.5))
    expect(finish).toEqual({ kind: 'finish', elapsed: 16.4, record: true })
    expect(trial.rank).toBe(3)
    expect(trial.result?.text).toBe('Lombard cleared  ·  16.4 s  ·  Best 16.4 s  ·  #3/4')
    expect(trial.objective(lombardStart, true)).toMatchObject({
      goal: '25 seconds  ·  Best 16.4 s  ·  #3/4',
      prompt: 'Run Lombard again',
    })
  })

  it('announces clock warnings once, times out at 25s, and preserves faster cross-tab records', () => {
    let stored = '15.0'
    const setItem = vi.fn((_key: string, value: string) => { stored = value })
    vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
    const trial = new LombardTrial()
    expect(trial.best).toBe(15)

    const warn = vi.fn()
    trial.interact(lombardStart)
    trial.tick(16, warn)
    trial.tick(5, warn)
    expect(warn.mock.calls.map(([line]) => line.split(' · ')[0])).toEqual(['10s', '5s'])
    expect(trial.tick(4.5, warn)).toBe(true)
    expect(trial.result).toMatchObject({ failed: true, text: 'Hairpin clock expired  ·  Try again at the top of Lombard' })

    // Faster record from another tab is preserved.
    trial.interact(lombardStart)
    for (let i = 0; i < lombardCheckpoints.length - 1; i++) {
      trial.tick(3, () => {})
      trial.advance(lombardCheckpoints[i])
    }
    trial.tick(2, () => {})
    stored = '11.2'
    const finish = trial.advance(lombardCheckpoints[lombardCheckpoints.length - 1])
    expect(finish).toEqual({ kind: 'finish', elapsed: 14, record: false })
    expect(setItem).not.toHaveBeenCalled()
    expect(trial.best).toBe(11.2)
    expect(trial.rank).toBe(1)
  })
})
