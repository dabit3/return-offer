// Plays a take from the on-screen cue alone, the way a first-time director would.
export function keynotePilot(kind: 'pan' | 'block' | 'walk' | 'cut') {
  let heading = 1, burst = 0
  return (cue: string, dt: number) => {
    const said = cue.endsWith('LEFT') ? -1 : cue.endsWith('RIGHT') ? 1 : 0
    if (kind === 'cut') return { side: 0, hold: /^(HOLD|LIVE)/.test(cue) }
    if (kind === 'pan') return { side: said, hold: false }
    if (kind === 'walk') return { side: heading = said || heading, hold: false }
    if (said && said !== heading) {
      heading = said
      burst = 1.25
    } else if (!burst) burst = .25
    if (burst > 0) burst = burst - dt || -1
    return { side: burst > 0 ? heading : 0, hold: false }
  }
}
