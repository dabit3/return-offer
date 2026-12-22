import type { Point } from './math'

// The mapped record gives a footprint and one height. These profiles add what
// the survey leaves out: cladding, setbacks, tapers and crowns.

// Cladding cells in the office and facade atlases, and the metres each covers.
const cladding = {
  glass: [73, 35.4, 36], granite: [74, 29, 32], precast: [75, 17.8, 16.4],
  bands: [76, 27, 16.4], teal: [77, 32, 32], piers: [78, 36, 38],
  punched: [2, 8.2, 7], ribbed: [3, 9, 7], strips: [6, 9, 7], plain: [7, 7.4, 7],
  slate: [10, 9.6, 7], aqua: [11, 9, 7], blue: [9, 9, 7], copper: [5, 6.4, 6.6], stone: [64, 6, 6],
} satisfies Record<string, [tile: number, width: number, height: number]>

export type Cladding = keyof typeof cladding

// Without a size, a plan is the mapped footprint. Yaw is in degrees.
export interface Plan {
  size?: [width: number, depth: number]
  yaw?: number
  sides?: number
  teeth?: number
  at?: [x: number, z: number]
}

export interface Tier extends Plan {
  from: number
  to: number
  scale?: number
  tip?: number
  twist?: number
  slant?: number
  skin?: Cladding
}

type Crown =
  | { kind: 'mast', height: number, at?: [number, number], width?: number }
  | { kind: 'dome', height: number, radius: number, at: [number, number], color: number }
  | { kind: 'fan', radius: number, depth: number, yaw: number, at?: [number, number] }
  | { kind: 'spires', height: number, gap: number, yaw: number, at: [number, number] }
  | { kind: 'saddle', height: number, half: number, yaw: number }

export interface NamedTower extends Point {
  name: string
  skin: Cladding
  paint: number
  tiers: Tier[]
  fins?: { spacing: number, depth: number, color: number }
  braces?: { rows: number, columns: number, width: number, color: number, zigzag?: boolean }
  crowns: Crown[]
}

type Extras = Partial<Pick<NamedTower, 'fins' | 'braces' | 'crowns'>>

// Successive setbacks as [top of the tier, scale of the footprint].
const steps = (...levels: [to: number, scale: number][]): Tier[] =>
  levels.map(([to, scale], i) => ({ from: i ? levels[i - 1][0] : 0, to, scale }))
const slab = steps([1, 1])
const above = (podium: number, plan: Omit<Tier, 'from' | 'to'>, ...tiers: Tier[]): Tier[] =>
  [{ from: 0, to: podium }, { from: podium, to: tiers[0]?.from ?? 1, ...plan }, ...tiers]

const twisting = Array.from({ length: 12 }, (_, i): Tier => {
  const angle = (n: number) => 45 + 11 * Math.sin(n * Math.PI / 3)
  return { from: .16 + i * .07, to: .16 + (i + 1) * .07, size: [34, 34], yaw: angle(i), twist: angle(i + 1) - angle(i) }
})

function tower(name: string, x: number, z: number, skin: Cladding, paint: number,
  tiers = slab, extras: Extras = {}): NamedTower {
  return { name, x, z, skin, paint, tiers, crowns: [], ...extras }
}

export const namedTowers: NamedTower[] = [
  tower('555 California', 4075.125, -3565, 'granite', 0xb9a49b, steps([.945, 1], [1, .9])),
  tower('181 Fremont', 4817.375, -3304.875, 'glass', 0xc4e6e2,
    above(.05, { size: [38, 38], yaw: 45, tip: .6 }), {
      braces: { rows: 4, columns: 1, width: 1.3, color: 0xdfe6e6, zigzag: true },
      crowns: [{ kind: 'mast', height: 17, width: .7 }],
    }),
  tower('345 California Center', 4366.5, -3619.125, 'punched', 0x9ba0a6, [
    { from: 0, to: .7 },
    { from: .7, to: 1, size: [29, 29], yaw: 53, at: [-20, 3.4] },
    { from: .7, to: 1, size: [29, 29], yaw: 53, at: [20, -3.4] },
    { from: .7, to: .93, size: [16, 9], yaw: 9, skin: 'glass' },
  ], { crowns: [
    { kind: 'mast', height: 32, at: [-14, 2.4], width: 1.2 }, { kind: 'mast', height: 32, at: [14, -2.4], width: 1.2 },
  ] }),
  tower('Millennium Tower', 4743.625, -3376, 'glass', 0xb9dcef, [{ from: 0, to: .955 }, { from: .955, to: 1, slant: 11 }]),
  tower('Salesforce West', 4647.875, -3388.125, 'precast', 0xf4f2ed, steps([.84, 1], [.91, .9], [.96, .8], [1, .68])),
  tower('101 California', 4571.625, -3652.5, 'glass', 0xa9bccb,
    above(.13, { size: [56, 56], sides: 40, teeth: 1.5, at: [14.5, 1.5] })),
  tower('Park Tower at Transbay', 4910.125, -3373.875, 'glass', 0x9fc3df,
    steps([.68, 1], [1, .68])),
  tower('Spear Tower', 4889.875, -3697.5, 'precast', 0xe6cfae, steps([.82, 1], [1, .76])),
  tower('Steuart Tower', 4953.125, -3706.75, 'precast', 0xe6cfae),
  tower('Four Embarcadero Center', 4740, -3920.125, 'precast', 0xb6a392, steps([.72, 1], [.86, .84], [.94, .66], [1, .46])),
  tower('Three Embarcadero Center', 4636.75, -3901.25, 'precast', 0xc4ae99, steps([.86, 1], [.94, .82], [1, .6])),
  tower('Two Embarcadero Center', 4539.25, -3889.25, 'precast', 0xc4ae99, steps([.88, 1], [.95, .84], [1, .64])),
  tower('One Embarcadero Center', 4439.75, -3829.5, 'precast', 0x9b9187, steps([.88, 1], [.95, .86], [1, .7])),
  tower('One Sansome Street', 4292.875, -3378, 'strips', 0xdbe7e2, steps([.93, 1], [1, .84])),
  tower('44 Montgomery', 4249.125, -3306.875, 'piers', 0xc2c7ca, slab, { fins: { spacing: 3.1, depth: .75, color: 0xd9dcdb } }),
  tower('575 Market', 4375.125, -3283.25, 'punched', 0xf0e2c4),
  tower('One Rincon Hill South', 5107.375, -2867.25, 'teal', 0xb8e6df, steps([.93, 1], [1, .76])),
  tower('One Rincon Hill North', 5106.375, -2931.625, 'teal', 0xb8e6df, steps([.95, 1], [1, .84])),
  tower('The Avery', 4900.625, -3098.75, 'glass', 0x94b8d4,
    above(.16, { size: [34, 30], yaw: 45, at: [12, -12] })),
  tower('First Market Tower', 4480.625, -3388.75, 'precast', 0xf3eee2, slab, { fins: { spacing: 3.6, depth: .7, color: 0xe6dfd0 } }),
  tower('One Front Street', 4501.125, -3528.125, 'bands', 0xf1f3f4),
  tower('McKesson Plaza', 4171.5, -3195.875, 'granite', 0xa39f92, slab, { fins: { spacing: 4.2, depth: .5, color: 0x6e6558 } }),
  tower('333 Bush', 4135.875, -3399, 'ribbed', 0xecd1b0, steps([.8, 1], [.87, .88], [.93, .74], [.97, .6], [1, .44])),
  tower('One Montgomery Tower', 4114.875, -3243.625, 'punched', 0xcfa495),
  tower('555 Mission', 4531.625, -3169.625, 'glass', 0xbfd8e2, steps([.95, 1], [1, .88])),
  tower('425 Market', 4568.625, -3464.875, 'bands', 0xc6cdd4),
  tower('Hilton San Francisco Tower I', 3440.5, -2819.875, 'plain', 0xf2e3c5, steps([.95, 1], [1, 1.03])),
  tower('706 Mission', 4153, -2886.5, 'glass', 0xbccfe0, steps([.94, 1], [1, .8]), { fins: { spacing: 6.5, depth: .6, color: 0xf0f1ef } }),
  tower('Pacific Gas & Electric Building', 4781.5, -3529.625, 'precast', 0xa9afb2),
  tower('45 Fremont', 4656.75, -3469.25, 'strips', 0xd8c4a4),
  tower('100 Pine Center', 4495.5, -3621.375, 'bands', 0xd6d6d0),
  tower('St. Regis Museum Tower', 4231.625, -2975.375, 'punched', 0xe3e6df,
    above(.2, { scale: .74 } as Plan, { from: .93, to: 1, scale: .6, skin: 'glass' })),
  tower('50 California', 4637.5, -3784.375, 'piers', 0x9f8a77, slab, { fins: { spacing: 1.9, depth: .55, color: 0xa2917e } }),
  tower('650 California', 3947.125, -3649.25, 'punched', 0xffffff),
  tower('Four Seasons Hotel', 4032.375, -2912.125, 'bands', 0x8d949b, steps([.14, 1], [.94, .7], [1, .6])),
  tower('One California', 4653.75, -3689.5, 'piers', 0xc9d6dd, slab, { fins: { spacing: 4.4, depth: .7, color: 0xe9ebe9 } }),
  tower('333 Market', 4635.375, -3546.75, 'piers', 0xb09c84, slab, { fins: { spacing: 4.1, depth: .55, color: 0x9a8871 } }),
  tower('Grand Hyatt', 3769.375, -3234.125, 'plain', 0xe9d9bf, [{ from: 0, to: .92 }, { from: .92, to: 1, tip: .86, skin: 'slate' }]),
  tower('JPMorgan Chase Building', 4455.125, -3198.375, 'teal', 0xa2c0bd, steps([.88, 1], [.95, .9], [1, .8])),
  tower('595 Market', 4336, -3247.25, 'bands', 0xffffff, above(.06, { size: [49, 49], sides: 8, yaw: 22.5 })),
  tower('45 Lansing', 4957.5, -2874.5, 'plain', 0xe8ebee, above(.12, { size: [26, 24], yaw: 45 })),
  tower('Lumina I', 5118.25, -3151.125, 'teal', 0xb6dcf2, steps([.94, 1], [1, .8])),
  tower('Lumina II', 5155.25, -3187.125, 'teal', 0xb6dcf2, steps([.94, 1], [1, .8])),
  tower('The Infinity I', 5165.625, -3264.125, 'teal', 0xc1dce2, steps([.95, 1], [1, .85])),
  tower('The Infinity II', 5233.375, -3268.125, 'teal', 0xc1dce2, steps([.95, 1], [1, .85])),
  tower('MIRA', 5139, -3323.75, 'plain', 0xf4f7fa, [{ from: 0, to: .16 }, ...twisting]),
  tower('123 Mission', 4894.5, -3536.75, 'punched', 0xd8c3b6),
  tower('505 Montgomery', 4111.875, -3773.25, 'punched', 0xeceae3,
    [{ from: 0, to: .88 }, { from: .88, to: 1, tip: .55, skin: 'slate' }], { crowns: [{ kind: 'mast', height: 12 }] }),
  tower('Russ Building', 4149.125, -3487, 'ribbed', 0xe0bd8c, [
    { from: 0, to: .66 }, { from: .66, to: .93, size: [31, 37], yaw: 9 }, { from: .93, to: 1, size: [25, 30], yaw: 9 },
  ], { crowns: [{ kind: 'mast', height: 9 }] }),
  tower('San Francisco Marriott Marquis', 4015.25, -2820.25, 'ribbed', 0xbfb8b0, [
    { from: 0, to: .2 },
    { from: .2, to: .46, size: [88, 40], yaw: 45 }, { from: .46, to: .66, size: [70, 36], yaw: 45 },
    { from: .66, to: .82, size: [50, 32], yaw: 45 }, { from: .82, to: .92, size: [27, 28], yaw: 45 },
  ], { crowns: [{ kind: 'fan', radius: 13, depth: 29, yaw: 45 }] }),
  tower('140 New Montgomery', 4405.375, -2965.75, 'ribbed', 0xe0dfda, steps([.8, 1], [.9, .88], [.96, .74], [1, .5]),
    { crowns: [{ kind: 'mast', height: 14, width: .35 }] }),
  tower('450 Sutter', 3714.25, -3296, 'ribbed', 0xeadbbd, steps([.96, 1], [1, .84])),
  tower('San Francisco Marriott Union Square', 3673.5, -3281.5, 'plain', 0xc9b69c, above(.14, { scale: .72 })),
  tower('101 Montgomery', 4185.875, -3380.125, 'precast', 0xefe7d6, [{ from: 0, to: .87 }, { from: .87, to: 1, tip: .5 }]),
  tower('100 Van Ness', 2714.75, -1857.5, 'blue', 0xc0dcec),
  tower('Fox Plaza', 2848.5, -1900.375, 'precast', 0xf4f1e6),
  tower('One Maritime Plaza', 4473.125, -3955.375, 'granite', 0x79706a, slab,
    { braces: { rows: 6, columns: 2, width: .95, color: 0x8f8378 } }),
  tower('Shell Building', 4407.25, -3506.25, 'ribbed', 0xe6cda4, steps([.62, 1], [.84, .82], [.93, .68], [1, .5])),
  tower('One Bush Plaza', 4404.875, -3438.875, 'teal', 0xb7d4c0),
  tower('100 First Plaza', 4622.625, -3254.25, 'punched', 0xdcbfb0, steps([.52, 1], [.68, .9], [.82, .78], [.92, .64], [1, .48])),
  tower('535 Mission', 4570.75, -3206.625, 'glass', 0xaecbe2, [{ from: 0, to: .95 }, { from: .95, to: 1, slant: 5 }]),
  tower('100 Montgomery', 4242.5, -3371, 'piers', 0xefd9b5),
  tower('180 Montgomery', 4225.875, -3416.5, 'strips', 0xb59f86),
  tower('580 California', 4041.125, -3661.875, 'punched', 0xcfcac4,
    [{ from: 0, to: .9 }, { from: .9, to: 1, tip: .74, skin: 'slate' }]),
  tower('601 California', 3990, -3591.5, 'strips', 0xd6dfe6, [
    { from: 0, to: .16, scale: .9 }, { from: .16, to: .3, scale: 1.04 }, { from: .3, to: 1, scale: .92 },
  ]),
  tower('425 California', 4286.25, -3643.875, 'piers', 0x83847f, slab, { fins: { spacing: 2.6, depth: .5, color: 0x969488 } }),
  tower('Hobart Building', 4264, -3273.25, 'punched', 0xe2c7a0, [
    { from: 0, to: .62 }, { from: .62, to: .92, size: [19, 31], sides: 24, yaw: 9 },
    { from: .92, to: 1, size: [17, 28], sides: 24, yaw: 9, tip: .55, skin: 'slate' },
  ]),
  tower('Hunter-Dulin Building', 4182.5, -3305, 'ribbed', 0xdfbd99, [
    { from: 0, to: .7 }, { from: .7, to: .88, scale: .84 }, { from: .88, to: 1, scale: .84, tip: .42, skin: 'slate' },
  ]),
  tower('88 Kearny', 4111.125, -3184.75, 'punched', 0xf3dfb8, steps([.93, 1], [1, .8])),
  tower('KPMG Building', 4377.75, -3200.75, 'punched', 0xb9c6c0, steps([.72, 1], [.9, .86], [1, .7])),
  tower('101 Second Street', 4479.875, -3120.5, 'aqua', 0xe2ece6, steps([.94, 1], [1, .84])),
  tower('150 California', 4539.75, -3742.875, 'punched', 0xdfd8c8, steps([.92, 1], [1, .82])),
  tower('222 Second Street', 4558.125, -2927, 'glass', 0x7f9bb0),
  tower('50 Beale', 4717.375, -3471, 'granite', 0x6b625b),
  tower('199 Fremont', 4858.625, -3329.75, 'precast', 0xd0cdc8, steps([.88, 1], [.95, .84], [1, .64])),
  tower('350 Mission', 4697.625, -3430.125, 'glass', 0x96bbda),
  tower('Bank of California Building', 4248, -3695.625, 'slate', 0xc4c3bd),
  tower('Westin St. Francis Tower', 3584.5, -3077.125, 'ribbed', 0xc6b596, [{ from: 0, to: .95 }, { from: .95, to: 1, scale: 1.03 }]),
  tower('Mark Hopkins Hotel', 3505.125, -3495, 'plain', 0xefd6b2, [
    { from: 0, to: .56 }, { from: .56, to: .88, size: [27, 27], yaw: 9 }, { from: .88, to: 1, size: [23, 23], yaw: 9, skin: 'glass' },
  ], { crowns: [{ kind: 'mast', height: 9 }] }),
  tower('McAllister Tower', 3164.875, -2350.875, 'ribbed', 0xd2ab83, steps([.66, 1], [.86, .72], [.94, .56], [1, .4])),
  tower('Central Tower', 4091.125, -3018.25, 'plain', 0xf6f3ea, steps([.8, 1], [.92, .8], [1, .58])),
  tower('Fairmont Tower', 3551, -3640, 'plain', 0xe9dcc5, steps([.92, 1], [1, .86])),
  tower('InterContinental San Francisco', 3988.875, -2449.625, 'aqua', 0xc4efe6, above(.2, { scale: .74 })),
  tower('Parc 55', 3613.875, -2763, 'plain', 0xe8d8c8, steps([.36, 1], [.7, .78], [.85, .62], [1, .44])),
  tower('San Francisco Federal Building', 3320.875, -2158.125, 'bands', 0xb8bcbc),
  tower('Sentinel Building', 3974.625, -4042.375, 'copper', 0x7fa58c, slab,
    { crowns: [{ kind: 'dome', at: [13.8, 4.2], radius: 3.1, height: 9.5, color: 0x5e8b76 }] }),
  tower('Saints Peter and Paul Church', 3499.125, -4618.125, 'stone', 0xfffaf0, slab,
    { crowns: [{ kind: 'spires', at: [1.4, 19.4], gap: 27, yaw: 9.8, height: 35 }] }),
  tower('Cathedral of Saint Mary of the Assumption', 2170.125, -2692.125, 'stone', 0xf4f0e8, [{ from: 0, to: .5 }],
    { crowns: [{ kind: 'saddle', half: 31, height: 48, yaw: 9 }] }),
]

const byPosition = new Map(namedTowers.map(t => [`${t.x},${t.z}`, t]))

export const namedTower = (p: Point) => byPosition.get(`${p.x},${p.z}`)
export const claddingCell = (name: Cladding) => cladding[name]

// The survey holds a second, slightly smaller outline inside two towers.
// The larger one is drawn because it is what players bump into.
const duplicates = new Set(['2715.875,-1857', '2849.625,-1899.75'])
export const duplicateOutline = (p: Point) => duplicates.has(`${p.x},${p.z}`)

// Clockwise like the city's building contours.
export function planRing(plan: Plan, footprint: Point[], center: Point, scale = 1, twist = 0): Point[] {
  const [dx, dz] = plan.at ?? [0, 0]
  const x = center.x + dx, z = center.z + dz
  if (!plan.size) return footprint.map(p => ({ x: x + (p.x - center.x) * scale, z: z + (p.z - center.z) * scale }))
  const yaw = ((plan.yaw ?? 0) + twist) * Math.PI / 180
  const [w, d] = plan.size.map(length => length * scale / 2)
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const outline = plan.sides
    ? Array.from({ length: plan.sides }, (_, i) => {
        const angle = -i * 2 * Math.PI / plan.sides!
        const inset = i % 2 ? (plan.teeth ?? 0) * scale : 0
        return [(w - inset) * Math.cos(angle), (d - inset) * Math.sin(angle)]
      })
    : [[w, d], [w, -d], [-w, -d], [-w, d]]
  return outline.map(([u, v]) => ({ x: x + c * u + s * v, z: z - s * u + c * v }))
}
