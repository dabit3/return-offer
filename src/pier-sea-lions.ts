import type { Site } from './landmarks'
import { LandmarkFounder } from './landmark-founder'

export const seaLionDocks: Site = { name: 'Pier 39 Sea Lion Docks', x: 3447, z: -5425, range: 130, models: [] }
export const seaLionRaft = { x: 3447, z: -5438 }

export function marineFounder() {
  return new LandmarkFounder({ x: 3447, z: -5423.95 }, { x: 3448.2, z: -5422 }, {
    id: 'pier39-sea-lion-docks', name: seaLionDocks.name, area: 'Fisherman’s Wharf · Pier 39',
    keywords: 'K-Dock sea lions boardwalk marine consensus pinniped AI founder',
    pitch: -.13,
  }, 'Marine-Consensus AI Founder', 'Pier 39 · Pinniped Consensus Protocol', [
    'We replaced our consensus algorithm with sea lions. We’ve had 99.9% uptime. The rest of the time, somebody brought fish.',
    'When a node barks twice, it wins the election. When it barks three times, we call that an all-hands.',
    'Our moat is literal. The first investor to swim across gets a board seat. The second gets the wet board.',
  ])
}
