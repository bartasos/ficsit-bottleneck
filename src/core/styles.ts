/**
 * The styles a finished building can be in and what a seed picks from them: roofs, windows,
 * colours and the parts that `building.ts` and `ornament.ts` put up. Rules in docs/building.md.
 */

/** A wall's height, cm: buildings are as many of these high. */
export const STOREY = 400

/** What a piece is made of; each design gives every tone a colour. */
export type Tone =
  | 'base'
  | 'wall'
  | 'accent'
  | 'frame'
  | 'roof'
  | 'glass'
  | 'floor'
  | 'apron'
  | 'path'
  | 'light'
  | 'green'
/**
 * How a window is divided, or what is around it; without one it is a grid of small panes.
 * `jambs` is the part of a pointed `lancet` below its top storey.
 */
export type Pane = 'bars' | 'pane' | 'slot' | 'lancet' | 'jambs' | 'louvre'

export type RoofShape =
  | 'gable'
  | 'gables'
  | 'sawtooth'
  | 'monitor'
  | 'stepped'
  | 'flat'
  | 'vault'
  | 'waves'
  | 'butterfly'
  | 'shed'
  | 'basilica'
type Facade =
  'tall' | 'ribbon' | 'glazed' | 'high' | 'strips' | 'curtain' | 'checker' | 'rhythm' | 'punched'
type Colours = Record<Tone, string>
export type Palette = {
  name: string
  texture: 'brick' | 'concrete' | 'metal' | 'panel' | 'timber' | 'stone'
  roofing: 'ribs' | 'concrete' | 'tiles' | 'grass'
  colours: Colours
}

const palettes =
  (texture: Palette['texture'], roofing: Palette['roofing'], more: Partial<Colours> = {}) =>
  (name: string, colours: string): Palette => {
    const [base = '', wall = '', accent = '', frame = '', roof = ''] = colours.split(' ')
    return {
      name,
      texture,
      roofing,
      colours: {
        base,
        wall,
        accent,
        frame,
        roof,
        glass: '#9cc4d4',
        floor: '#8b8d90',
        apron: '#777a7d',
        path: '#a9a59b',
        light: '#ffe2a8',
        green: '#5d7a3c',
        ...more,
      },
    }
  }
const brick = palettes('brick', 'ribs')
const concrete = palettes('concrete', 'ribs')
const steel = palettes('metal', 'ribs')
const render = palettes('concrete', 'ribs', { glass: '#8fb3ad', path: '#b9b09c' })
const panel = palettes('panel', 'ribs', { glass: '#4f94bd' })
const raw = palettes('concrete', 'concrete', { glass: '#6f8e9c' })
const timber = palettes('timber', 'grass', { apron: '#87867c', path: '#b8a888' })
const stone = palettes('stone', 'tiles', { glass: '#c9b98a', path: '#9c958a' })

/** What stands along the walls between bays. */
type Pier = 'pilaster' | 'fin' | 'frame' | 'buttress' | 'pinnacle' | 'post'
/** What the walls end in at the top. */
type Crown = 'cornice' | 'steps' | 'visor' | 'eave'
type Entrance = 'canopy' | 'portal' | 'vestibule' | 'jaws' | 'pergola' | 'porch'
type Tower = 'cabin' | 'setback' | 'shaft' | 'slab' | 'lantern' | 'spire'
type Stack = 'square' | 'round' | 'bundle'
/** What stands on flat stretches of roof. */
type Rooftop = 'vents' | 'ducts' | 'masts' | 'scoops' | 'greenhouse' | 'solar' | 'tank'

type Some<T> = readonly [T, ...T[]]
/** What a style may pick from; an entry listed twice is picked twice as often. */
type School = {
  roofs: Some<RoofShape>
  facades: Some<Facade>
  panes: Some<Pane | null>
  palettes: Some<Palette>
  bays: Some<number>
  pitches: Some<1 | 2 | 4>
  stripes: Some<'none' | 'top' | 'second'>
  piers: Some<Pier>
  crowns: Some<Crown>
  entrances: Some<Entrance>
  tower: Tower
  towers: Some<number>
  stack: Stack
  stacks: Some<number>
  rooftops: Some<Rooftop | null>
  /** How often there are tanks in the yard, and how thickly trees stand around: 0 to 1. */
  tanks: number
  trees: Some<number>
}

const SCHOOLS = {
  works: {
    roofs: ['gable', 'gables', 'sawtooth', 'sawtooth', 'monitor', 'stepped', 'flat'],
    facades: ['tall', 'tall', 'ribbon', 'glazed', 'high'],
    panes: [null],
    palettes: [
      brick('red brick', '#4a4441 #a4513b #d9c7a3 #2c3034 #474d54'),
      brick('pale brick', '#6b5d50 #cbb08a #8c3f2e #33383b #7b4334'),
      brick('dark brick', '#2f2c2d #5e4540 #e08a2c #1f2225 #33373c'),
      concrete('sand and teal', '#6e6559 #d6c19b #2b7a78 #3a3a38 #2f5d5c'),
      steel('green steel', '#4d504c #4f6f5c #e3d3a4 #26302b #2f3f37'),
      steel('navy steel', '#4b4f55 #38506b #d9a441 #20262d #8c9298'),
    ],
    bays: [2, 2, 3, 3, 4],
    pitches: [1, 2, 2, 4],
    stripes: ['none', 'none', 'top', 'second'],
    piers: ['pilaster'],
    crowns: ['cornice'],
    entrances: ['canopy'],
    tower: 'cabin',
    towers: [0, 1, 1, 2],
    stack: 'square',
    stacks: [0, 1, 2, 3],
    rooftops: [null, 'vents', 'tank'],
    tanks: 0.4,
    trees: [0.03],
  },
  deco: {
    roofs: ['stepped', 'stepped', 'vault', 'flat'],
    facades: ['strips', 'strips', 'tall'],
    panes: ['bars'],
    palettes: [
      render('cream and gold', '#5a4c3c #e4d6b6 #c8963a #6d5636 #4f6a62'),
      render('black and gold', '#1d1c1e #34343a #d3a548 #8d6d33 #26262b'),
      render('ivory and jade', '#39514b #e6e2d2 #2f8a75 #2b4540 #35655a'),
      render('terracotta and cream', '#5b3a2d #c56f4c #efe0c0 #e2c793 #6a4436'),
      render('rose and plum', '#4b3142 #dcb3a4 #7c3f5e #54344a #5c4355'),
    ],
    bays: [2, 2, 3, 4],
    pitches: [2],
    stripes: ['none', 'none', 'top'],
    piers: ['fin'],
    crowns: ['steps'],
    entrances: ['portal'],
    tower: 'setback',
    towers: [1, 1, 2, 2, 4],
    stack: 'round',
    stacks: [0, 0, 2, 4],
    rooftops: [null],
    tanks: 0,
    trees: [0.03, 0.08],
  },
  frame: {
    roofs: ['flat', 'flat', 'vault', 'monitor', 'butterfly'],
    facades: ['curtain', 'glazed', 'checker', 'rhythm'],
    panes: ['pane', 'pane', null],
    palettes: [
      panel('white and red', '#5c6268 #e9eaea #d2382c #d2382c #c3c8cc'),
      panel('silver and yellow', '#4a4f55 #b9c0c6 #f0b51f #2d3238 #8b949b'),
      panel('graphite and cyan', '#24282d #474e57 #25b0c4 #c9d0d5 #383e45'),
      panel('white and blue', '#59616a #e4e6e6 #2464b4 #2464b4 #aab4bd'),
      panel('white and green', '#4c5552 #e6e9e4 #2f9e62 #e6e9e4 #9fb0a6'),
    ],
    bays: [2, 2, 3],
    pitches: [1, 2],
    stripes: ['none', 'none', 'second'],
    piers: ['frame'],
    crowns: ['cornice'],
    entrances: ['vestibule'],
    tower: 'shaft',
    towers: [0, 1, 1, 2],
    stack: 'bundle',
    stacks: [0, 1, 1, 2],
    rooftops: ['ducts', 'masts', 'masts', 'solar'],
    tanks: 0.5,
    trees: [0.05, 0.12],
  },
  raw: {
    roofs: ['flat', 'flat', 'stepped', 'shed', 'sawtooth'],
    facades: ['strips', 'high', 'punched', 'rhythm'],
    panes: ['slot', 'slot', 'pane'],
    palettes: [
      raw('raw concrete', '#6f6e6a #a5a39c #c4552d #5b5b58 #7e7d79'),
      raw('warm concrete', '#75695b #bcab92 #7d3b22 #5f564a #8b7f6e'),
      raw('dark concrete', '#3b3c3e #64666a #e0a02f #2c2d2f #4a4c4f'),
      raw('pale concrete', '#8d8a84 #cfccc4 #2c5f73 #77756f #a29f98'),
    ],
    bays: [2, 3, 3, 4],
    pitches: [1, 2],
    stripes: ['none'],
    piers: ['buttress'],
    crowns: ['visor', 'visor', 'cornice'],
    entrances: ['jaws'],
    tower: 'slab',
    towers: [1, 1, 2, 3],
    stack: 'square',
    stacks: [0, 0, 1, 2],
    rooftops: ['scoops', 'scoops', null],
    tanks: 0.2,
    trees: [0.05, 0.15],
  },
  garden: {
    roofs: ['waves', 'waves', 'vault', 'butterfly', 'shed', 'flat'],
    facades: ['curtain', 'glazed', 'rhythm', 'ribbon'],
    panes: ['louvre', 'pane'],
    palettes: [
      timber('cedar and green', '#6d675d #b0703f #e9dfca #4b3626 #7a9150'),
      timber('pale birch', '#8b877c #dcc49a #4d7a5b #8a6b45 #88a05c'),
      timber('charred timber', '#5c5a56 #37322f #d08b45 #c79a63 #6f8a4d'),
      timber('larch and white', '#a7a399 #c99a5b #f1efe8 #f1efe8 #7f9a57'),
    ],
    bays: [1, 2, 2],
    pitches: [1, 2],
    stripes: ['none'],
    piers: ['post'],
    crowns: ['eave'],
    entrances: ['pergola'],
    tower: 'lantern',
    towers: [0, 1, 1, 2],
    stack: 'round',
    stacks: [0],
    rooftops: ['greenhouse', 'greenhouse', 'solar'],
    tanks: 0,
    trees: [0.3, 0.45],
  },
  gothic: {
    roofs: ['basilica', 'basilica', 'gables', 'gable'],
    facades: ['tall', 'tall', 'strips'],
    panes: ['lancet'],
    palettes: [
      stone('sandstone and slate', '#7d6b52 #c7ad80 #7a3b2a #a08760 #454c57'),
      stone('grey stone and copper', '#53555a #8d8f92 #3f8f7b #6d7075 #4b9482'),
      stone('black stone and red', '#1f1f23 #45444b #a62f2b #2f2e35 #2b2a31'),
      palettes('brick', 'tiles', { glass: '#c9b98a' })(
        'brick and green copper',
        '#4b3530 #9a4a37 #d8c39a #d1b98c #5a9a83',
      ),
    ],
    bays: [2, 2, 3],
    pitches: [4],
    stripes: ['none'],
    piers: ['pinnacle'],
    crowns: ['cornice'],
    entrances: ['porch'],
    tower: 'spire',
    towers: [1, 2, 2, 4],
    stack: 'square',
    stacks: [0, 0, 2],
    rooftops: [null],
    tanks: 0,
    trees: [0.05, 0.15],
  },
} satisfies Record<string, School>
export type StyleName = keyof typeof SCHOOLS
export const STYLES = Object.keys(SCHOOLS) as [StyleName, ...StyleName[]]
export const palettesOf = (name: StyleName): readonly Palette[] => SCHOOLS[name].palettes

export type Style = {
  name: StyleName
  roof: RoofShape
  /** The spine's roof, where the chain is split. */
  ridge: RoofShape
  facade: Facade
  pane: Pane | null
  palette: Palette
  /** Cells between piers. */
  bay: number
  /** Metres a roof climbs per foundation, at most. */
  pitch: 1 | 2 | 4
  /** How many halls the floor may be cut into. */
  halls: number
  /** Which storey is in the accent tone. */
  stripe: 'none' | 'top' | 'second'
  /** The side of the main entrance: 1 toward +y, -1 toward -y. */
  front: 1 | -1
  pier: Pier
  crown: Crown
  entrance: Entrance
  annex: boolean
  tower: Tower
  towers: number
  stack: Stack
  stacks: number
  rooftop: Rooftop | null
  tanks: boolean
  trees: number
}

/** Numbers from 0 to 1 from a seed (mulberry32): the same ones every time. */
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export type Random = () => number
export const pick = <T>(r: Random, from: readonly [T, ...T[]]): T =>
  from[Math.floor(r() * from.length)] ?? from[0]

/** The choices a seed stands for, whatever the floor. */
export function styleOf(seed: number): Style {
  const r = random(seed)
  const name = pick(r, STYLES)
  const of: School = SCHOOLS[name]
  return {
    name,
    roof: pick(r, of.roofs),
    ridge: pick(r, of.roofs),
    facade: pick(r, of.facades),
    pane: pick(r, of.panes),
    palette: pick(r, of.palettes),
    bay: pick(r, of.bays),
    pitch: pick(r, of.pitches),
    halls: pick(r, [1, 2, 2, 3, 3, 4]),
    stripe: pick(r, of.stripes),
    front: pick(r, [1, -1]),
    pier: pick(r, of.piers),
    crown: pick(r, of.crowns),
    entrance: pick(r, of.entrances),
    annex: r() < 0.65,
    tower: of.tower,
    towers: pick(r, of.towers),
    stack: of.stack,
    stacks: pick(r, of.stacks),
    rooftop: pick(r, of.rooftops),
    tanks: r() < of.tanks,
    trees: pick(r, of.trees),
  }
}

/** A seed for another design: another style than `seed`'s, and another roof. */
export function nextSeed(seed: number, r: Random = Math.random): number {
  const was = styleOf(seed)
  for (;;) {
    const next = Math.floor(r() * 2 ** 32)
    const style = styleOf(next)
    if (style.name !== was.name && style.roof !== was.roof) return next
  }
}

/** One foundation of a roof across its span: how high its two edges stand over the eaves, cm. */
export type Slope = { a: number; b: number; glass?: boolean }

/** `n` cells in groups as near `size` as they come, wider ones first in the middle's favour. */
function groups(n: number, size: number): number[] {
  const k = Math.max(1, Math.round(n / size))
  const sizes = Array.from({ length: k }, () => Math.floor(n / k))
  let left = n - Math.floor(n / k) * k
  // the spare cells from the middle out, in pairs, so the row stays symmetric where it can
  for (let d = 0; left > 0 && d < k; d++) {
    for (const i of new Set([Math.floor((k - 1) / 2) - d, Math.ceil((k - 1) / 2) + d])) {
      if (left > 0 && sizes[i] !== undefined) {
        sizes[i] += 1
        left--
      }
    }
  }
  return sizes
}
export const gable = (n: number, pitch: number, from = 0): Slope[] =>
  Array.from({ length: n }, (_, k) => {
    const top = (i: number) => from + Math.min(i, n - i) * pitch
    // an odd span has a flat strip of glass for its ridge
    const flat = n % 2 === 1 && k === (n - 1) / 2
    return flat ? { a: top(k), b: top(k), glass: true } : { a: top(k), b: top(k + 1) }
  })

/** Slopes that climb by each of `climbs`, metres, then come down the same way; a flat ridge for an odd span. */
const arch = (n: number, climbs: number[]): Slope[] => {
  const up: Slope[] = []
  let z = 0
  for (const m of climbs.slice(0, Math.floor(n / 2))) up.push({ a: z, b: (z += m * 100) })
  const ridge = n % 2 ? [{ a: z, b: z, glass: true }] : []
  return [...up, ...ridge, ...up.map(({ a, b }) => ({ a: b, b: a })).reverse()]
}
/** How a vault climbs over half its span, steepest first. */
const vaulted = (half: number) =>
  half < 3
    ? [2, 1]
    : [
        4,
        2,
        ...Array.from({ length: half - 2 }, (_, k) => (k < Math.ceil((half - 2) / 3) + 1 ? 1 : 0)),
      ]

/** A roof over `n` foundations, at most about `most` cm high. */
export function slopesOf(shape: RoofShape, n: number, pitchM: number, most: number): Slope[] {
  const steepest = (span: number) =>
    [4, 2, 1].map((m) => m * 100).find((p) => p <= pitchM * 100 && p * span <= most) ?? 100
  if (shape === 'gable' && n >= 2) return gable(n, steepest(Math.floor(n / 2)))
  if (shape === 'gables' && n >= 4) {
    const spans = groups(n, n >= 12 ? 4 : n >= 6 ? 3 : 2)
    return spans.flatMap((s) => gable(s, steepest(1)))
  }
  if (shape === 'sawtooth' && n >= 2) {
    return groups(n, 2).flatMap((s) => {
      const up = 400 / s >= 200 ? 200 : 100
      return Array.from({ length: s }, (_, k) => ({ a: k * up, b: (k + 1) * up }))
    })
  }
  if (shape === 'monitor' && n >= 3) {
    const middle = Math.max(1, Math.round(n / 3 / 2) * 2 - (n % 2))
    const side = (n - middle) / 2
    const up = side * 100 <= most ? 100 : 0
    const wing = Array.from({ length: side }, (_, k) => ({
      a: k * up,
      b: (k + 1) * up,
    }))
    const lantern = gable(middle, 100, side * up + STOREY).map((s) => ({
      ...s,
      glass: false,
    }))
    return [...wing, ...lantern, ...wing.map(({ a, b }) => ({ a: b, b: a })).reverse()]
  }
  if (shape === 'basilica' && n >= 4) {
    // a steep nave over lower aisles, its own windows between the two
    const middle = Math.min(6, Math.max(2, Math.round(n / 2 / 2) * 2)) - (n % 2 ? 1 : 0)
    const side = (n - middle) / 2
    const up = side * 100 <= most / 2 ? 100 : 0
    const wing = Array.from({ length: side }, (_, k) => ({ a: k * up, b: (k + 1) * up }))
    const nave = gable(middle, steepest(middle / 2), side * up + STOREY)
    return [
      ...wing,
      ...nave.map((s) => ({ ...s, glass: false })),
      ...wing.map(({ a, b }) => ({ a: b, b: a })).reverse(),
    ]
  }
  if (shape === 'vault' && n >= 4) {
    return groups(n, n > 14 ? 10 : n).flatMap((s) => arch(s, vaulted(Math.floor(s / 2))))
  }
  if (shape === 'waves' && n >= 4) {
    return groups(n, n % 4 && n % 5 === 0 ? 5 : 4).flatMap((s) => arch(s, [2, 1, 0]))
  }
  if (shape === 'butterfly' && n >= 4) {
    return groups(n, n > 12 ? 8 : n).flatMap((s) => {
      const half = Math.floor(s / 2)
      const up = steepest(half)
      const wing = Array.from({ length: half }, (_, k) => ({
        a: (half - k) * up,
        b: (half - k - 1) * up,
      }))
      const gutter = s % 2 ? [{ a: 0, b: 0 }] : []
      return [...wing, ...gutter, ...wing.map(({ a, b }) => ({ a: b, b: a })).reverse()]
    })
  }
  if (shape === 'shed' && n >= 2) {
    const whole = n * 100 <= Math.min(most, STOREY * 2) ? n : 5
    return groups(n, whole).flatMap((s) =>
      Array.from({ length: s }, (_, k) => ({ a: k * 100, b: (k + 1) * 100 })),
    )
  }
  if (shape === 'stepped' && n >= 5) {
    const tread = Math.max(1, Math.round(n / 6))
    const steps = Math.min(2, Math.floor(most / STOREY))
    return Array.from({ length: n }, (_, k) => {
      const z = Math.min(steps, Math.floor(Math.min(k, n - 1 - k) / tread)) * STOREY
      return { a: z, b: z }
    })
  }
  // flat, and spans too narrow for the shape: strips of glass, never at an edge
  return Array.from({ length: n }, (_, k) => {
    const m = Math.min(k, n - 1 - k)
    return { a: 0, b: 0, glass: m > 0 && m % 3 === 1 }
  })
}

/** Whether a wall cell is a window: cell `k` of a run of `n`, storey `s` of `storeys`. */
export function glazed(
  facade: Facade,
  bay: number,
  k: number,
  n: number,
  s: number,
  storeys: number,
) {
  const m = Math.min(k, n - 1 - k)
  const top = storeys >= 4 ? storeys - 2 : storeys - 1
  if (facade === 'curtain') return n < 5 || m >= 1
  if (s < 1) return false
  if (n < 3) return s <= top
  switch (facade) {
    case 'tall':
      return s <= top && m % bay !== 0
    case 'ribbon':
      return m >= 1 && s % 2 === 1
    case 'glazed':
      return s <= top && (m >= 1 || n < 5)
    case 'high':
      return m >= 1 && s >= storeys - 2
    case 'strips':
      return m % 2 === 1
    case 'checker':
      return m >= 1 && (m + s) % 2 === 0
    case 'rhythm':
      return m >= 1 && (m * 5 + s * 3) % 7 < 4
    case 'punched':
      return m >= 1 && m % 3 !== 0 && s <= top
  }
}
