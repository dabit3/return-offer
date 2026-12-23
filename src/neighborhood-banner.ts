import { clamp, segmentT, type Point } from './math'

type Vertex = readonly [x: number, z: number]

function district(name: string, tagline: string, outline: readonly Vertex[]) {
  const xs = outline.map(([x]) => x)
  const zs = outline.map(([, z]) => z)
  return {
    name, tagline,
    edges: outline.map(([x, z], i) => {
      const [nextX, nextZ] = outline[(i + 1) % outline.length]
      return [{ x, z }, { x: nextX, z: nextZ }] as const
    }),
    left: Math.min(...xs), right: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs),
  }
}

// World meters (x east, z south), following the street grid and shoreline around locations.ts.
const districts = [
  district("FISHERMAN'S WHARF", 'The seals declined a brand partnership', [
    [2360, -5550], [3180, -5780], [3690, -5700], [3850, -5290], [3740, -5200], [3570, -5150], [2420, -5000],
  ]),
  district('THE EMBARCADERO', 'Your ferry delay is a networking opportunity', [
    [3850, -5290], [4190, -5170], [4690, -4630], [5150, -4080], [5500, -3500], [5650, -2750],
    [5360, -2640], [5260, -3300], [4960, -3660], [4830, -3880], [4450, -4500], [4100, -4910], [3740, -5200],
  ]),
  district('NORTH BEACH', 'No laptop outlets since 1953', [
    [2960, -5060], [3570, -5150], [3740, -5200], [4100, -4910], [4220, -4260], [3670, -4170], [3060, -4075],
  ]),
  district('CHINATOWN', 'The line is for pastries, not a launch', [
    [3410, -4130], [3670, -4170], [4075, -4236], [4030, -3930], [3935, -3485],
    [3935, -3359], [3898, -3359], [3825, -3380], [3520, -3420],
  ]),
  district('UNION SQUARE', 'The rent gets more visitors than the store', [
    [3460, -3410], [3935, -3485], [3955, -3110], [3760, -2830], [3440, -2960],
  ]),
  district('TENDERLOIN', 'The tax break left with Twitter', [
    [2812, -2898], [3440, -2960], [3535, -3015], [3616, -2586], [3498, -2469], [3328, -2451], [2895, -2382],
  ]),
  district('FINANCIAL DISTRICT', 'Patagonia vests required past this point', [
    [4075, -4236], [4540, -4310], [4830, -3880], [4960, -3660], [4860, -3370], [4510, -3235],
    [4060, -3120], [3955, -3110], [3935, -3485], [4030, -3930],
  ]),
  district('SOMA', 'Demo day parking only', [
    [2760, -1730], [3760, -2830], [3955, -3110], [4060, -3120], [4510, -3235], [4860, -3370], [4960, -3660],
    [5260, -3300], [5360, -2640], [5420, -2110], [5250, -1850], [4880, -1760], [3800, -1400], [3140, -1240],
  ]),
  district('PRESIDIO', 'Your forest walk has no monetization plan', [
    [-2870, -5630], [-1380, -5740], [140, -5120], [120, -4560], [-220, -3960],
    [-1020, -3530], [-2830, -3020], [-3120, -3320], [-3010, -4690],
  ]),
  district('MARINA DISTRICT', '6 AM run club starts in 4 minutes', [
    [140, -5120], [910, -5340], [2070, -5400], [2240, -4530], [840, -4290], [120, -4560],
  ]),
  district('ALAMO SQUARE', 'The houses do not accept connection requests', [
    [1000, -2060], [1710, -2175], [1810, -1570], [1090, -1450],
  ]),
  district('HAYES VALLEY', 'Cerebral Valley · 19 stealth agents per block', [
    [1710, -2175], [2470, -2110], [2660, -1640], [2290, -1260], [1190, -1090], [1150, -1400], [1810, -1570],
  ]),
  district('GOLDEN GATE PARK', 'The grass is not an offsite booking', [
    [-5430, -1257], [-1399.25, -1487.75], [-370, -1651], [-310, -1040], [-240, -600], [-610, -440], [-5390, -515],
  ]),
  district('HAIGHT-ASHBURY', 'Vintage tees, contemporary valuations', [
    [-370, -1580], [1090, -1450], [1190, -1090], [970, -790], [660, -485], [-240, -600], [-310, -1040],
  ]),
  district('THE CASTRO', 'The street has better lighting than your deck', [
    [970, -790], [1720, -880], [1900, -620], [1860, 215], [1635, 440], [835, 245], [700, -120],
  ]),
  district('MISSION DISTRICT', '$18 burritos and Series A picnics', [
    [1900, -620], [2310, -1080], [2740, -1160], [3140, -1240], [3850, -1050], [4180, 290],
    [3710, 1910], [2400, 2240], [2190, 1050], [1860, 215],
  ]),
  district('TWIN PEAKS', 'A panoramic view of your burn rate', [
    [-60, 115], [700, -120], [835, 245], [1020, 670], [745, 1540], [175, 1460], [-245, 925],
  ]),
]

type District = typeof districts[number]

function contains(p: Point, area: District) {
  if (p.x < area.left || p.x > area.right || p.z < area.north || p.z > area.south) return false
  let inside = false
  for (const [a, b] of area.edges) {
    if ((a.z > p.z) !== (b.z > p.z) && p.x < a.x + (b.x - a.x) * (p.z - a.z) / (b.z - a.z)) inside = !inside
  }
  return inside
}

function districtAt(p: Point) {
  for (const area of districts) {
    if (contains(p, area)) return area
  }
}

export function neighborhoodAt(p: Point): Pick<District, 'name' | 'tagline'> | undefined {
  return districtAt(p)
}

function nearBorder(p: Point, area: District) {
  for (const [a, b] of area.edges) {
    const t = segmentT(p, a, b)
    const dx = p.x - (a.x + (b.x - a.x) * t)
    const dz = p.z - (a.z + (b.z - a.z) * t)
    if (dx * dx + dz * dz < 9 ** 2) return true
  }
  return false
}

const entryDwell = 0.45
const cooldown = 20
const fadeIn = 0.35
const hold = 2.8
const fadeOut = 0.65
const duration = fadeIn + hold + fadeOut

function ease(t: number) {
  return t * t * (3 - 2 * t)
}

export interface NeighborhoodBannerDisplay {
  readonly name: string
  readonly tagline: string
  readonly alpha: number
}

export class NeighborhoodBanner {
  private district: District | undefined
  private initialized = false
  private pending?: District
  private dwell = 0
  private clock = 0
  private lastShown = new Map<District, number>()
  private visible?: District
  private age = 0

  suppress() {
    this.visible = undefined
    this.pending = undefined
    this.dwell = 0
  }

  reset() {
    this.suppress()
    this.initialized = false
    this.district = undefined
    this.lastShown.clear()
  }

  travel(from: Point) {
    this.suppress()
    if (!this.initialized) {
      this.district = districtAt(from)
      this.initialized = true
    }
  }

  update(p: Point, dt: number, suppressed: boolean): NeighborhoodBannerDisplay | undefined {
    this.clock += dt
    if (suppressed) {
      this.suppress()
      return
    }
    const next = districtAt(p)
    if (!this.initialized) {
      this.district = next
      this.initialized = true
      return
    }
    this.age += dt
    if (next === this.district || (next ? nearBorder(p, next) : this.district && nearBorder(p, this.district))) {
      this.dwell = 0
    } else {
      if (next !== this.pending) {
        this.pending = next
        this.dwell = 0
      }
      this.dwell += dt
      if (this.dwell >= entryDwell) {
        this.district = next
        this.dwell = 0
        if (next && this.clock - (this.lastShown.get(next) ?? -Infinity) >= cooldown) {
          this.visible = next
          this.age = 0
          this.lastShown.set(next, this.clock)
        }
      }
    }
    if (!this.visible || this.age >= duration) return
    const alpha = ease(clamp(Math.min(this.age / fadeIn, (duration - this.age) / fadeOut), 0, 1))
    return { name: this.visible.name, tagline: this.visible.tagline, alpha }
  }
}
