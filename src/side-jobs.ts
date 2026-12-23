import { Angel } from './angel'
import type { Assignment, Crew } from './assignment'
import { Attendance } from './attendance'
import { ChairRace } from './chair-race'
import { Checkout } from './checkout'
import { Delivery } from './delivery'
import { Dinner } from './dinner'
import { BoulderingGym } from './gym'
import { LocalChanges } from './local-changes'
import type { Residence } from './residence'
import { Routine } from './routine'
import { TimedRun, timedRunIds, type TimedRuns } from './timed-run'
import type { Traffic } from './traffic'

export interface SideWorld {
  house: Residence
  // Only in the browser. The server builds its own.
  gym?: BoulderingGym
  traffic?: Traffic
  runs?: TimedRuns
}

// The game and the replay worker build side jobs from the same list. Keys are job IDs.
export const sideJobs: Record<string, (crew: Crew, world: SideWorld) => Assignment> = {
  attendance: crew => new Attendance(crew),
  burrito: crew => new Delivery(crew),
  chairs: crew => new ChairRace(crew),
  tip: crew => new Checkout(crew),
  routine: (crew, { house, gym, traffic }) => new Routine(crew, house, gym ?? new BoulderingGym(crew), traffic),
  dinner: crew => new Dinner(crew),
  exit: crew => new Angel(crew),
  theft: crew => new LocalChanges(crew),
  ...Object.fromEntries(timedRunIds.map(id => [id, (crew: Crew, { runs }: SideWorld) => new TimedRun(crew, id, runs)])),
}
