import { InstancedMesh, Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { SutroFounder, sutroFounderSite } from '../src/sutro-founder'
import { sutroBeacons, sutroTower, sutroTowerPad } from '../src/sutro-tower'

describe('Sutro Tower', () => {
  it('batches the three antenna beacons above the ridge and shares the scene weather and clock', () => {
    const time = { value: 0 }, dusk = { value: 0 }, fog = { value: 0 }
    const tower = sutroTower()
    expect(tower.position).toMatchObject(sutroTowerPad)
    expect(tower.children.every(child => child instanceof InstancedMesh)).toBe(true)
    const lights = sutroBeacons(time, dusk, fog)
    expect(lights.count).toBe(3)
    expect(lights.castShadow).toBe(false)
    expect(lights.material.uniforms.time).toBe(time)
    expect(lights.material.uniforms.dusk).toBe(dusk)
    expect(lights.material.uniforms.fog).toBe(fog)
    const matrix = new Matrix4()
    const points = Array.from({ length: lights.count }, (_, i) => {
      lights.getMatrixAt(i, matrix)
      return new Vector3().setFromMatrixPosition(matrix)
    })
    for (const point of points) {
      expect(point.y).toBeGreaterThan(296)
      expect(points.filter(other => point.distanceTo(other) > 30)).toHaveLength(2)
    }
  })

  it('cycles three pitches only when approached on foot at the overlook elevation', () => {
    const founder = new SutroFounder()
    const nearby = { x: sutroFounderSite.x + 2, y: 253, z: sutroFounderSite.z - 4 }
    expect(founder.near(nearby)).toBeUndefined()
    founder.open({ ground: () => nearby.y })
    expect(founder.near(nearby)).toMatchObject({
      title: 'EMF-Shielded Bio-Sovereign Founder', prompt: 'Hear the Faraday Pod pitch',
    })
    expect(founder.interact({ ...nearby, x: nearby.x + 5 })).toEqual([])
    expect(founder.interact({ ...nearby, y: nearby.y + 2 })).toEqual([])
    const first = founder.interact(nearby)
    expect(first[0].text).toContain('$12,000 Faraday Pod for Deep Work')
    const rest = [founder.interact(nearby)[0], founder.interact(nearby)[0]]
    expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
      expect.stringContaining('under Sutro Tower'), expect.stringContaining('founder mode'),
    ]))
    expect(founder.interact(nearby)[0]).not.toEqual(rest[1])
    founder.update(first[0])
    expect(founder.speaking).toBe(true)
    founder.update()
    expect(founder.speaking).toBe(false)
  })
})
