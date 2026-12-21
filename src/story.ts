import type { Assignment, Crew } from './assignment'
import type { Marina } from './marina'
import type { Residence } from './residence'
import { AcquiHireRumor } from './acqui-hire-rumor'
import { BoardBudget } from './board-budget'
import { FirstHire } from './first-hire'
import { Incident } from './incident'
import { IncidentReview } from './incident-review'
import { Labeling } from './labeling'
import { Interview } from './interview'
import { MorningAfter } from './morning-after'
import { NotAFeature } from './not-a-feature'
import { PaidPilot } from './paid-pilot'
import { Pitch } from './pitch'
import { Podcast } from './podcast'
import { PublicBeta } from './public-beta'
import { Renewal } from './renewal'
import { RunwayWeather } from './runway-weather'
import { RoadTest } from './road-test'
import { Release } from './release'
import { ReturnOffer } from './return-offer'
import { SecondShift } from './second-shift'
import { SeriesARoom } from './series-a-room'
import { ShowYourWork } from './show-your-work'
import { Startup } from './startup'
import { TermSheetWar } from './term-sheet-war'
import { TheKeynote } from './the-keynote'

// The game and the verifier advance through this order, starting after Localhost.
type StoryMission = (crew: Crew, marina: Marina, house: Residence) => Assignment
export const story: readonly StoryMission[] = [
  crew => new Interview(crew),
  crew => new Incident(crew),
  (crew, marina) => new Labeling(crew, marina),
  crew => new RoadTest(crew),
  crew => new Release(crew),
  crew => new Startup(crew),
  (crew, _marina, house) => new Podcast(crew, house),
  (crew, marina) => new Pitch(crew, marina),
  crew => new FirstHire(crew),
  crew => new PublicBeta(crew),
  crew => new BoardBudget(crew),
  crew => new IncidentReview(crew),
  crew => new MorningAfter(crew),
  crew => new PaidPilot(crew),
  crew => new Renewal(crew),
  crew => new NotAFeature(crew),
  crew => new RunwayWeather(crew),
  crew => new SecondShift(crew),
  crew => new ShowYourWork(crew),
  crew => new SeriesARoom(crew),
  crew => new AcquiHireRumor(crew),
  crew => new TheKeynote(crew),
  crew => new TermSheetWar(crew),
  crew => new ReturnOffer(crew),
]
