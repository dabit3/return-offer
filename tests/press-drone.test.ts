import { Scene, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { PressDrone } from '../src/press-drone'
import { ViralityHeat } from '../src/virality-heat'

describe('Tech Press paparazzi drone', () => {
  it('spawns at every 3+ star tier, follows the player, and reuses one drone after the heat cools', () => {
    const scene = new Scene()
    const drone = new PressDrone(scene, () => 0, vi.fn())
    const heat = new ViralityHeat()
    const player = new Vector3(20, 0, 30)
    heat.trigger('robotaxi-bump')
    heat.trigger('hill-jump')
    drone.update(.1, heat.stars, false, player, 0, 0)
    expect(drone.root.visible).toBe(false)
    heat.trigger('side-hustle-gate')
    for (const stars of [3, 4, 5]) {
      expect(heat.stars).toBe(stars)
      drone.update(.1, heat.stars, false, player, 0, 10)
      expect(drone.root.visible).toBe(true)
      expect(drone.root.position.z).toBeLessThan(player.z)
      expect(drone.root.position.y).toBeGreaterThan(player.y + 1.8)
      heat.trigger('stunt-jump')
    }
    heat.update(12, false)
    drone.update(.1, heat.stars, false, player, 0, 0)
    expect(drone.root.visible).toBe(false)
    heat.stuntJump(50)
    drone.update(.1, heat.stars, false, player, 0, 0)
    expect(drone.root.visible).toBe(true)
    expect(scene.children).toEqual([drone.root])
  })

  it('fires periodic flashes with one shutter each, and cancels the current burst on suppression', () => {
    const shutter = vi.fn()
    const drone = new PressDrone(new Scene(), () => 0, shutter)
    const player = new Vector3()
    for (let i = 0; i < 9; i++) drone.update(.1, 4, false, player, 0, 0)
    expect(drone.flash).toBeGreaterThan(.3)
    expect(shutter).toHaveBeenCalledOnce()
    for (let i = 0; i < 34; i++) drone.update(.1, 4, false, player, 0, 0)
    expect(drone.flash).toBeGreaterThan(0)
    expect(shutter).toHaveBeenCalledTimes(2)
    drone.update(.05, 4, true, player, 0, 0)
    expect(drone.root.visible).toBe(false)
    expect(drone.flash).toBe(0)
    drone.update(.1, 4, false, player, 0, 0)
    expect(drone.root.visible).toBe(true)
    expect(shutter).toHaveBeenCalledTimes(2)
  })
})
