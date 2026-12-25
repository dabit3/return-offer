import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import production from '../scripts/voice-cast.json'
import { DeckDrop, deckPickup } from '../src/deck-drop'
import * as scripts from '../src/dialogue'
import { LombardTrial, lombardCheckpoints, lombardStart } from '../src/lombard-trial'
import { retakes } from '../src/retakes'
import { riders } from '../src/riders'
import { Shuffle } from '../src/shuffle'
import { audioFile, Sound } from '../src/sound'
import { overheard, streetReplies } from '../src/street-banter'
import { bulletins } from '../src/tech-radio'
import { mouthTracks, voiceId, VoiceDirector } from '../src/voice'
import voiceFiles from '../src/voice-files.json'

describe('the voice bank', () => {
  it('retains the production cast for scripts, radio, street voices and scene aliases', () => {
    const roles = new Set(Object.values(scripts).flat().map(line => line.speaker))
    roles.delete('Playback') // podcast-cut edits Miles's original recording
    for (const bulletin of bulletins) roles.add(bulletin.kind)
    for (const speaker of Object.keys(streetReplies)) roles.add(speaker)
    for (const alias of Object.keys(production.subtitle_speakers)) roles.add(alias)
    for (const speaker of roles) expect(production.cast, speaker).toHaveProperty(speaker)
    for (const voice of Object.values(production.cast)) expect(voice.voice_id).toMatch(/^[a-zA-Z0-9]{20}$/)
  })

  it('ships local MP3s and Rhubarb timing for every original and alternate take', () => {
    const files = new Set(readdirSync('public/audio'))
    const script = [...Object.values(scripts).flat(), ...bulletins]
    for (const { audio } of script) expect(mouthTracks[audio], audio).toBeTruthy()
    for (const [cue, variants] of Object.entries(retakes)) {
      expect(new Set(variants).size, cue).toBe(2)
      for (const key of [cue, cue + '-2', cue + '-3']) expect(mouthTracks[key], key).toBeTruthy()
    }
    for (const [key, shapes] of Object.entries(mouthTracks)) {
      const file = audioFile(key)
      expect(files.has(file), key).toBe(true)
      expect(statSync('public/audio/' + file).size, key).toBeGreaterThan(1000)
      expect(shapes, key).toMatch(/^[A-HX]+$/)
      expect(shapes, key).toMatch(/[A-H]/)
    }
  })

  it('keeps cached clips for old tabs and loads replacements from content-specific URLs', () => {
    const read = (file: string) => readFileSync('public/audio/' + file)
    expect(audioFile('finale07-2')).not.toBe('finale07-2.mp3')
    expect(audioFile('chase')).toBe('chase.mp3')
    for (const [key, stem] of Object.entries(voiceFiles)) {
      expect(mouthTracks[key], key).toBeTruthy()
      const file = audioFile(key)
      expect(file).toBe(stem + '.mp3')
      if (!stem.includes('.')) continue
      const clip = read(file)
      const hash = createHash('sha256').update(clip).digest('hex').slice(0, 12)
      expect(file).toBe(key + '.' + hash + '.mp3')
      expect(clip.equals(read(key + '.mp3'))).toBe(false)
    }
  })

  it('matches the voice to the speaker and script, including the street crowd', () => {
    for (const [speaker, lines] of Object.entries(streetReplies)) {
      for (const text of lines) expect(mouthTracks[voiceId(speaker, text)], text).toBeTruthy()
    }
    for (const { name, hello, bump, happy, late } of riders) {
      expect(production.cast).toHaveProperty(name)
      for (const text of [hello, bump, happy, late]) expect(retakes[voiceId(name, text)], text).toHaveLength(2)
    }
    for (const text of overheard) expect(mouthTracks[voiceId('pedestrian', text)], text).toBeTruthy()
    for (const line of scripts.firstHireLines) {
      expect(retakes[line.audio]).toHaveLength(2)
      expect(line.audio).toBe(voiceId('Kim', line.text))
      expect(line.audio).not.toBe(voiceId('Miles', line.text))
    }
  })
})

describe('shuffled conversations', () => {
  it('exhausts each bag and never repeats across refills even with a constant RNG', () => {
    for (const random of [() => 0, () => .5, () => .999]) {
      const deck = new Shuffle(3, random)
      let last = -1
      for (let i = 0; i < 20; i++) {
        const picks = [deck.next(), deck.next(), deck.next()]
        expect(picks[0]).not.toBe(last)
        expect(new Set(picks)).toEqual(new Set([0, 1, 2]))
        last = picks[2]
      }
    }
  })

  it('pairs every waterfront reply with its setup while retaining camera cues', () => {
    const director = new VoiceDirector()
    const lines = scripts.driver.slice(0, 3)
    const seen = new Set()
    for (let i = 0; i < 3; i++) {
      const takes = director.cast(lines)
      const first = takes[0].sample
      const suffix = first.slice(lines[0].audio.length)
      seen.add(first)
      for (const [index, { line, sample }] of takes.entries()) {
        const original = lines[index]
        expect(line.audio).toBe(original.audio)
        expect(line.speaker).toBe(original.speaker)
        expect(sample).toBe(original.audio + suffix)
        expect(line.text).toBe(suffix ? retakes[line.audio][Number(suffix.slice(1)) - 2] : original.text)
        expect(line.duration).toBeCloseTo(mouthTracks[sample].length / 50)
      }
      director.cast(scripts.driver.slice(4, 6))
    }
    expect(seen).toEqual(new Set(['driver01', 'driver01-2', 'driver01-3']))
  })

  it('moves a rider’s mouth with the take that is playing', () => {
    const sound = new Sound()
    const [{ name, hello }] = riders
    const context = { currentTime: 10 }
    const line = { speaker: name, text: hello }
    const sample = voiceId(name, hello)
    expect(sound.remark).toBeUndefined()
    Object.assign(sound, { context, aside: { line, sample, start: 10, until: 20 } })
    expect(sound.remark).toBeUndefined()
    Object.assign(sound['aside']!, { channel: {} })
    const track = mouthTracks[sample]
    const i = [...track].findIndex(shape => shape !== 'X' && shape !== 'A')
    context.currentTime = 10 + i / 50 - .03
    expect(sound.remark).toEqual({ line, mouthShape: track[i] })
    context.currentTime = 10 + track.length / 50
    expect(sound.remark!.mouthShape).toBe('X')
  })

  it('retains history through retries, even in subtitles-only play', () => {
    vi.stubGlobal('AudioContext', undefined)
    try {
      const sound = new Sound()
      const seen = new Set()
      for (let i = 0; i < 3; i++) {
        sound.say(...scripts.driver.slice(0, 3))
        sound.clear()
        sound.say(...scripts.driver.slice(0, 3))
        sound.update(0, { x: 0, z: 0 })
        const line = sound.line!
        const take = [scripts.driver[0].text, ...retakes.driver01].indexOf(line.text)
        const key = take ? 'driver01-' + (take + 1) : 'driver01'
        seen.add(line.text)
        sound.update(.24, { x: 0, z: 0 })
        expect(sound.mouthShape).toBe(mouthTracks[key][13])
        sound.clear()
        sound.releaseMissionDialogue()
        expect(sound.speaking).toBe(false)
      }
      expect(seen.size).toBe(3)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the same shuffled passenger text for subtitles and audio on each run', () => {
    const sound = new Sound()
    const cue = "Don't touch the wheel, the board is watching!"
    const choices = Array.from({ length: 3 }, () => sound.comment('VC Passenger', cue).text)
    expect(new Set(choices)).toEqual(new Set([cue, ...retakes[voiceId('VC Passenger', cue)]]))
    expect(sound.speaking).toBe(false)
  })

  it('voices each race announcement three ways without changing the clock or leaderboard target', () => {
    const sound = new Sound()
    const trial = new LombardTrial()
    const drop = new DeckDrop()
    const callouts: string[] = []
    for (const best of [undefined, 26, 23, 18, 14, 10]) {
      trial.best = drop.best = best
      callouts.push(trial.startCallout, drop.pickupCallout)
    }
    trial.interact(lombardStart)
    for (const checkpoint of lombardCheckpoints.slice(0, -1)) {
      const step = trial.advance(checkpoint)
      if (step?.kind === 'checkpoint') callouts.push(step.callout)
    }
    trial.tick(21, text => callouts.push(text))
    drop.interact(deckPickup)
    drop.tick(31, text => callouts.push(text))
    expect(new Set(callouts).size).toBe(17)
    for (const cue of new Set(callouts)) {
      const takes = Array.from({ length: 3 }, () => sound.comment('Robotaxi traffic', cue).text)
      expect(new Set(takes).size, cue).toBe(3)
      const target = cue.match(/\(\d+\.\d s\)|^\d+s · /)?.[0]
      if (target) for (const text of takes) expect(text).toContain(target)
    }
  })
})
