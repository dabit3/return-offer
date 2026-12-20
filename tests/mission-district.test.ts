import { describe, expect, it } from 'vitest'
import { City, Street, roadPose } from '../src/city'
import { MissionDistrict, doloresPark, valenciaStreet } from '../src/mission-district'
import { parkPoint } from '../src/south-park'
import { distance, offset } from '../src/math'
import { mouthTracks, VoiceDirector } from '../src/voice'

function district() {
  const city = new City(new Int16Array(), new Int16Array())
  city.streets.set('13065000', new Street([
    '13065000', 'Valencia St', 'Inner Mission', 5, 76, 12, 0, 10070, -45, 10094, 279,
  ]))
  return new MissionDistrict(city)
}

describe('Mission District pop-ups', () => {
  it('offers three searchable, walk-up map destinations', () => {
    const mission = district()
    expect(mission.places.map(place => place.id)).toEqual(['series-picnic', 'human-yoga', 'rent-service'])
    for (const place of mission.places) {
      expect(place.type).toBe('place')
      expect(place.keywords).toContain('Mission District')
      const stop = mission.near(place)!
      expect(stop.id).toBe(place.id)
      expect(distance(place, stop.position)).toBeCloseTo(3.15)
      expect(mission.near(offset(stop.position, stop.yaw, -4.05))).toBeUndefined()
      expect(stop.site).toBe(place.id === 'rent-service' ? valenciaStreet : doloresPark)
    }
  })

  it('reveals only the billboard that was interacted with and can replay dialogue without affecting other sessions', () => {
    const mission = district()
    const [picnic, yoga] = mission.places
    const stop = mission.near(picnic)!
    expect(mission.hasRevealed(picnic.id)).toBe(false)
    const dialogue = mission.interact(stop)
    expect(dialogue).toHaveLength(2)
    expect(dialogue[1].text).toContain('fold the blanket')
    expect(dialogue.every(line => line.speaker === 'Picnic Founder' && line.duration > 0)).toBe(true)
    expect(mission.hasRevealed(picnic.id)).toBe(true)
    expect(mission.hasRevealed(yoga.id)).toBe(false)
    expect(mission.interact(stop)).toEqual(dialogue)
    expect(district().hasRevealed(picnic.id)).toBe(false)
  })

  it('offers three voiced cat-sitting pitches at the Valencia rental kiosk', () => {
    const mission = district()
    const stop = mission.near(mission.places[2])!
    const director = new VoiceDirector()
    const pitches = Array.from({ length: 3 }, () => director.cast(mission.interact(stop)))
    for (const [pitch, reply] of pitches) {
      expect(pitch.line.text).toContain('cat')
      expect(mouthTracks[pitch.sample]).toBeTruthy()
      expect(mouthTracks[reply.sample]).toBeTruthy()
    }
    expect(new Set(pitches.map(([, reply]) => reply.sample)).size).toBe(3)
    expect(mission.hasRevealed('rent-service')).toBe(true)
  })

  it('does not intercept South Park or the Contactless gig start', () => {
    const mission = district()
    const deliveryStreet = new Street(['13064000', 'Valencia St', 'Inner Mission', 5, 76, 12, 0, 10016, -756, 10070, -45])
    expect(mission.near(roadPose(deliveryStreet, 23, 2.98))).toBeUndefined()
    expect(mission.near(parkPoint(2.4, -2.9))).toBeUndefined()
  })
})
