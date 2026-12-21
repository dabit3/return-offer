import type { Line } from './sound'
import visemes from './visemes.json' with { type: 'json' }
import { retakes } from './retakes'
import { Shuffle } from './shuffle'

// Free-roam and workstation scripts live with their scenes. A text change
// must never play the previous recording under the new subtitle.
export function voiceId(speaker: string, text: string) {
  let id = 2166136261
  for (const ch of speaker + ':' + text) id = Math.imul(id ^ ch.charCodeAt(0), 16777619)
  return 'vo-' + (id >>> 0).toString(36)
}

export const mouthTracks: Record<string, string> = visemes

// Retakes can be shorter than the default take. The simulation and replay
// both wait for at least the shortest performance of the queued line.
export function shortestCue(line: Line) {
  let seconds = line.duration
  for (let i = 0; i < (retakes[line.audio]?.length ?? 0); i++) {
    const track = mouthTracks[line.audio + '-' + (i + 2)]
    if (track) seconds = Math.min(seconds, Math.max(1.2, track.length / 50))
  }
  return seconds
}

export function spoken(speaker: string, text: string, audio = voiceId(speaker, text)): Line {
  return { speaker, text, audio, duration: Math.max(1.2, (mouthTracks[audio]?.length ?? text.length * 3) / 50) }
}

export interface Take {
  line: Line
  sample: string
  cancel?: () => void
}

export class VoiceDirector {
  private decks = new Map<string, Shuffle>()

  cast(lines: Line[]): Take[] {
    const takes: Take[] = lines.map(line => ({ line, sample: line.audio }))
    const first = takes.find(take => retakes[take.sample])
    if (!first) return takes
    const key = first.sample
    const deck = this.decks.get(key) ?? new Shuffle(1 + retakes[key].length)
    this.decks.set(key, deck)
    const choice = deck.next()
    // If the player restarts before this exchange begins, it wasn't heard.
    first.cancel = () => deck.putBack(choice)
    if (choice === 0) return takes
    for (const take of takes) {
      const { line } = take
      const text = retakes[line.audio]?.[choice - 1]
      if (!text) continue
      // Cameras, cutaways and mission triggers use the canonical cue, not
      // the file that supplies this performance's voice and mouth track.
      take.sample = line.audio + '-' + (choice + 1)
      const track = mouthTracks[take.sample]
      take.line = { ...line, text, duration: track ? Math.max(1.2, track.length / 50) : line.duration }
    }
    return takes
  }
}
