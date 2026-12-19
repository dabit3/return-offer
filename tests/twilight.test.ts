import { describe, expect, it } from 'vitest'
import { Twilight } from '../src/twilight'

describe('twilight transition', () => {
  it('starts in golden hour and reverses smoothly without overshooting', () => {
    const twilight = new Twilight()
    expect(twilight.update(10)).toBe(0)
    twilight.enabled = true
    expect(twilight.update(.8)).toBeCloseTo(.15625)
    twilight.enabled = false
    expect(twilight.update(.4)).toBeCloseTo(.04296875)
    expect(twilight.update(10)).toBe(0)
    twilight.enabled = true
    expect(twilight.update(10)).toBe(1)
  })
})
