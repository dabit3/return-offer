import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Group, Sprite } from 'three'
import { expect, it } from 'vitest'
import { BaySwimmer, swimmerSite } from '../src/bay-swimmer'
import { BayTraffic } from '../src/bay-traffic'
import { bridgeBeacons } from '../src/golden-gate'

it('cycles only the three swimmer pitches without changing the next line from out of range', () => {
  const swimmer = new BaySwimmer()
  expect(swimmer.near(swimmer.place)?.title).toBe('6 AM Bay Swimmer Founder')
  expect(swimmer.near(swimmerSite)).toBeUndefined()
  const first = swimmer.interact(swimmer.place)
  expect(first[0].text).toContain('Hypothermic Product-Market Fit')
  expect(swimmer.interact({ x: 0, z: 0 })).toEqual([])
  const rest = [swimmer.interact(swimmer.place)[0], swimmer.interact(swimmer.place)[0]]
  expect(rest.map(line => line.text)).toEqual(expect.arrayContaining([
    expect.stringContaining('time to first shiver'), expect.stringContaining('warmer intro'),
  ]))
  expect(swimmer.interact(swimmer.place)[0]).not.toEqual(rest[1])
})

it('keeps four moving vessels over water, including both sailing tacks', () => {
  const ground = gunzipSync(readFileSync('public/city/ground.gz'))
  const depth = (x: number, z: number) => {
    const first = 4097 * Math.round((z + 8192) / 4)
    const col = Math.round((x + 8192) / 4)
    let sum = 0
    for (let i = 0; i <= col; i++) sum += ground.readInt16LE(2 * (first + i))
    return sum / 50
  }
  const traffic = new BayTraffic()
  const shore = { x: -1984, z: -5436 }
  traffic.update(shore, 0)
  expect(traffic.children).toHaveLength(4)
  expect(traffic.getObjectByName('Golden Gate Ferry')).toBeDefined()
  const starts = traffic.children.map(boat => boat.position.clone())
  const heels = [new Set<number>(), new Set<number>(), new Set<number>()]
  traffic.update(shore, 110)
  traffic.children.forEach((boat, i) => expect(boat.position.distanceTo(starts[i])).toBeGreaterThan(10))
  for (let time = 0; time <= 370; time += 5) {
    traffic.update(shore, time)
    for (const { position: { x, z } } of traffic.children) expect(depth(x, z)).toBeLessThan(-2)
    heels.forEach((tacks, i) => tacks.add(Math.sign(traffic.children[i].children[0].rotation.z)))
  }
  heels.forEach(tacks => expect(tacks).toEqual(new Set([-1, 1])))
  traffic.update({ x: 3000, z: 1000 }, 0)
  expect(traffic.visible).toBe(false)
})

it('blinks the bridge lamps on both towers and brightens them in dusk and fog', () => {
  const bridge = new Group()
  const dusk = { value: 0 }, fog = { value: 0 }
  const update = bridgeBeacons(bridge, dusk, fog)
  expect(bridge.children.every(node => node instanceof Sprite)).toBe(true)
  expect(bridge.children.map(node => node.position.toArray())).toEqual([
    [-13.9, 232, -640], [13.9, 232, -640], [-13.9, 232, 640], [13.9, 232, 640],
  ])
  const lights = bridge.children.map(node => (node as Sprite).material)
  update(.04)
  const red = lights[0].color.r
  expect(lights.every(light => light.opacity === 1)).toBe(true)
  update(.7)
  expect(lights.every(light => light.opacity < .1)).toBe(true)
  dusk.value = 1
  fog.value = 1
  update(1.64)
  expect(lights.every(light => light.opacity === 1 && light.color.r > red)).toBe(true)
})
