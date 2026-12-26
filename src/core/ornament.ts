/**
 * What gives each style its looks beyond walls and roofs: piers, the walls' tops, entrances,
 * towers' heads, chimneys, what stands on flat roofs, tanks and trees. Each part draws around
 * a spot `building.ts` found free. Sizes are by eye, in cm. Rules in docs/building.md.
 */
import type { Piece, PieceKind } from './building'
import { FOUNDATION } from './layout'
import { STOREY, type Random, type Style, type Tone } from './styles'

const F = FOUNDATION
type Size = [w: number, d: number, h: number]
type More = Partial<Pick<Piece, 'turn' | 'rise' | 'overhead' | 'form'>>
/** Adds a piece: the middle of its bottom, then its size before the turn. */
export type Add = (
  kind: PieceKind,
  tone: Tone,
  at: [x: number, y: number, z: number],
  size: Size,
  more?: More,
) => void

/** A stretch of outer wall `n` cells long, nothing beyond it. */
export type Run = {
  n: number
  eaves: number
  /** The point `along` cm from its start and `out` cm outside of it. */
  at: (along: number, out: number) => [x: number, y: number]
  turn: 0 | 90
  /** Whether cell `k` has a gate or the entrance in it. */
  door: (k: number) => boolean
  /** Whether the roof along it is level with the wall's top. */
  level: boolean
}
/** Adds a piece at a spot of a run: along it, out from it and up. */
type Put = (
  kind: PieceKind,
  tone: Tone,
  spot: [along: number, out: number, z: number],
  size: Size,
  more?: More & { back?: boolean },
) => void
const putOn =
  (add: Add, run: Run): Put =>
  (kind, tone, [along, out, z], size, { back = false, ...more } = {}) =>
    add(kind, tone, [...run.at(along, out), z], size, {
      turn: back ? (run.turn ? 270 : 180) : run.turn,
      ...more,
    })

/** How far the top storey stands out with a visor, cm. */
export const VISOR = 160

/** What stands between the bays of an outer wall. */
export function piers(add: Add, style: Style, run: Run) {
  const { n, eaves, door } = run
  const put = putOn(add, run)
  for (let k = 0; k <= n; k++) {
    const end = k === 0 || k === n
    if (!end && Math.min(k, n - k) % style.bay) continue
    const x = k * F
    const byDoor = (k > 0 && door(k - 1)) || (k < n && door(k))
    /** Blocks on top of each other: how far out and up to where each one goes. */
    const steps = (tone: Tone, wide: number, of: [out: number, top: number][]) => {
      let z = 0
      for (const [out, top] of of) {
        put('pillar', tone, [x, 20 + out / 2, z], [wide, out, top - z])
        z = top
      }
    }
    switch (style.pier) {
      case 'pilaster':
        break
      case 'fin': {
        const [wide, deep, over] = end ? [170, 150, 240] : [80, 110, 150]
        steps('wall', wide, [[deep, eaves + over]])
        put('pillar', 'accent', [x, 20 + deep, STOREY], [wide * 0.35, 24, eaves + over - STOREY])
        put('beam', 'accent', [x, 20 + deep / 2, eaves + over], [wide + 30, deep + 30, 35])
        break
      }
      case 'buttress': {
        const deep = byDoor ? 0.5 : 1
        steps(k % 2 || end ? 'base' : 'wall', end ? 150 : 90, [
          [260 * deep, eaves * 0.35],
          [180 * deep, eaves * 0.7],
          [100 * deep, eaves],
        ])
        break
      }
      case 'pinnacle': {
        const deep = byDoor ? 0.6 : 1
        const wide = end ? 170 : 110
        steps('base', wide, [
          [240 * deep, eaves * 0.4],
          [170 * deep, eaves * 0.75],
          [120 * deep, eaves + 80],
        ])
        const tip = end ? 420 : 280
        put('beam', 'accent', [x, 80, eaves + 80], [wide + 30, 150, 30])
        put('pillar', 'roof', [x, 80, eaves + 110], [wide, wide, tip], { form: 'spire' })
        break
      }
      case 'post':
        put('pillar', 'frame', [x, 150, 0], [end ? 60 : 40, 40, eaves])
        break
      case 'frame': {
        const out = 230
        put('pillar', 'frame', [x, out, 0], [55, 55, eaves + 260], { form: 'round' })
        for (let z = STOREY; z <= eaves; z += STOREY)
          put('beam', 'frame', [x, out / 2 + 10, z - 25], [30, out - 20, 30])
        // a stay from the column's head back to the roof
        put('beam', 'frame', [x, out / 2 - 200, eaves + 215], [30, out + 400, 30], {
          overhead: true,
        })
        break
      }
    }
  }
  if (style.pier !== 'frame') return
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * F
    put('beam', 'frame', [x, 230, eaves + 215], [F, 30, 30])
    // cross braces in the first and last bay, and the middle one of a long wall
    const m = Math.min(k, n - 1 - k)
    const middle = n >= 9 && Math.abs(k + 0.5 - n / 2) < style.bay / 2
    if (n < 3 || !(m < 1 || middle)) continue
    for (let z = 0; z < eaves; z += STOREY) {
      if (door(k) && z < 2 * STOREY) continue
      put('beam', 'frame', [x, 230, z], [F, 20, 25], {
        rise: STOREY - 25,
        back: (z / STOREY + k) % 2 === 1,
      })
    }
  }
}

/** How an outer wall ends at the top, over the band at its eaves. */
export function crown(add: Add, style: Style, run: Run, [closed0, closed1]: [boolean, boolean]) {
  const { n, eaves, level } = run
  const put = putOn(add, run)
  if (style.crown === 'steps' && level) {
    for (let k = 0; k < n; k++) {
      // the parapet climbs in steps toward the middle
      const q = n < 5 ? 0 : Math.min(k, n - 1 - k) / ((n - 1) / 2)
      const h = 120 + 90 * (q > 0.8 ? 3 : q > 0.55 ? 2 : q > 0.3 ? 1 : 0)
      const x = (k + 0.5) * F
      put('wall', 'wall', [x, 5, eaves], [F, 50, h], { overhead: true })
      put('beam', 'accent', [x, 5, eaves + h], [F, 90, 25], { overhead: true })
    }
  }
  if (style.crown === 'steps') {
    for (let k = 0; k < n; k++)
      for (const [z, h] of [
        [eaves - 130, 22],
        [eaves - 190, 22],
      ] as const)
        put('beam', 'accent', [(k + 0.5) * F, 26, z], [F, 34, h])
  }
  if (style.crown === 'eave') {
    for (let k = 0; k < n; k++) {
      const [a, b] = [k === 0 && !closed0 ? -200 : 0, k === n - 1 && !closed1 ? 200 : 0]
      const x = (k + 0.5) * F + (a + b) / 2
      put('beam', 'frame', [x, 110, eaves - 30], [F + b - a, 200, 30])
      put('beam', 'accent', [x, 205, eaves - 45], [F + b - a, 20, 60])
    }
  }
}

/** The top storey of a wall cell, brought forward over the ones below. */
export function visor(add: Add, run: Run, k: number, closed: [boolean, boolean]) {
  const put = putOn(add, run)
  const { n, eaves, level } = run
  const [a, b] = [
    k === 0 && !closed[0] ? -VISOR - 20 : 0,
    k === n - 1 && !closed[1] ? VISOR + 20 : 0,
  ]
  const x = (k + 0.5) * F + (a + b) / 2
  const wide = F + b - a
  const z = eaves - STOREY + 60
  put('wall', 'wall', [x, VISOR, z], [wide, 40, STOREY - 60 + (level ? 100 : 0)])
  put('beam', 'frame', [x, VISOR / 2, z], [wide, VISOR, 30])
  put('roof', 'roof', [x, VISOR / 2, eaves - 30], [wide, VISOR, 30], { overhead: true })
  for (const [end, side, shut] of [
    [0, 1, k === 0 && closed[0]],
    [n, -1, k === n - 1 && closed[1]],
  ] as const) {
    if (shut) put('wall', 'wall', [end * F + side * 20, VISOR / 2, z], [40, VISOR, STOREY - 60])
  }
}

/** What frames the main door: `x`, `y` its middle on the wall, `out` the way it looks along y. */
export function entrance(
  add: Add,
  style: Style,
  { x, y, out, wide, eaves }: { x: number; y: number; out: 1 | -1; wide: number; eaves: number },
) {
  const at = (dx: number, far: number, z: number): [number, number, number] => [
    x + dx,
    y + out * far,
    z,
  ]
  const both = (part: (s: 1 | -1) => void) => {
    part(-1)
    part(1)
  }
  const half = wide / 2
  // the gate is two storeys high where there is a third over it
  const over = eaves > 2 * STOREY ? 2 * STOREY : STOREY
  const lamps = (far: number) =>
    both((s) => add('lamp', 'light', at(s * half, far, STOREY * 0.75), [40, 40, 80]))
  switch (style.entrance) {
    case 'canopy':
      add('roof', 'accent', at(0, 300, over), [wide + 200, 600, 40])
      add('beam', 'accent', at(0, 60, over + 100), [wide * 0.7, 40, 180])
      both((s) => {
        add('pillar', 'frame', at(s * half, 60, 0), [200, 200, eaves + 200])
        add('pillar', 'frame', at(s * half, 540, 0), [60, 60, over])
      })
      lamps(200)
      break
    case 'portal': {
      // stepped shafts either side, rising toward the door, and a fan of fins over it
      const top = eaves + 400
      both((s) => {
        ;[0, 1, 2].forEach((i) => {
          const h = top - i * 260
          add('pillar', 'wall', at(s * (half + 60 + i * 130), 130 - i * 30, 0), [
            130,
            260 - i * 60,
            h,
          ])
          add('beam', 'accent', at(s * (half + 60 + i * 130), 130 - i * 30, h), [
            150,
            280 - i * 60,
            30,
          ])
        })
      })
      for (let i = -3; i <= 3; i++) {
        const h = top + 200 - over - Math.abs(i) * 110
        add('pillar', i % 2 ? 'wall' : 'accent', at((i * half) / 3.6, 90, over), [60, 90, h])
      }
      add('roof', 'accent', at(0, 200, over - 40), [wide - 20, 400, 40])
      lamps(300)
      break
    }
    case 'vestibule': {
      const deep = 700
      add('window', 'wall', at(0, deep, 0), [wide, 20, over - 100], { form: 'pane' })
      both((s) => {
        add('window', 'wall', at(s * half, deep / 2, 0), [deep, 20, over - 100], {
          turn: 90,
          form: 'pane',
        })
        add('pillar', 'frame', at(s * (half + 60), deep, 0), [50, 50, over + 700], {
          form: 'round',
        })
        add('beam', 'frame', at(s * (half + 60), deep / 2, over - 50), [deep, 20, 20], {
          turn: out > 0 ? 90 : 270,
          rise: 700,
        })
      })
      add('roof', 'accent', at(0, deep / 2 + 60, over - 100), [wide + 200, deep + 200, 35])
      break
    }
    case 'jaws': {
      // one heavy concrete frame thrust out over the path
      const [deep, h] = [620, over + 120]
      both((s) =>
        add('wall', 'wall', at(s * (half + 60), deep / 2, 0), [deep, 120, h], { turn: 90 }),
      )
      add('wall', 'wall', at(0, deep / 2 + 80, h), [wide + 240, deep + 160, 200])
      add('beam', 'accent', at(0, deep + 170, h + 50), [wide * 0.6, 30, 100])
      lamps(deep - 60)
      break
    }
    case 'pergola':
      for (let i = 0; i < 6; i++) {
        const far = 200 + i * 400
        both((s) => add('pillar', 'frame', at(s * (half + 40), far, 0), [40, 40, STOREY]))
        add('beam', 'frame', at(0, far, STOREY), [wide + 320, 30, 45])
      }
      both((s) => add('beam', 'frame', at(s * (half + 40), 1200, STOREY - 40), [40, 2300, 40]))
      for (let i = -2; i <= 2; i++)
        add('beam', 'accent', at((i * half) / 2.5, 1200, STOREY + 45), [20, 2300, 20])
      lamps(150)
      break
    case 'porch': {
      const deep = 480
      const rise = Math.round(half * 1.1)
      both((s) => {
        add('pillar', 'base', at(s * (half + 30), deep, 0), [150, 150, over + 160])
        add('pillar', 'roof', at(s * (half + 30), deep, over + 160), [150, 150, 480], {
          form: 'spire',
        })
        add('roof', 'roof', at((s * half) / 2, deep / 2, over), [half, deep + 60, 40], {
          turn: s > 0 ? 180 : 0,
          rise,
        })
        add('wall', 'wall', at((s * half) / 2, deep, over), [half, 40, 0], {
          turn: s > 0 ? 180 : 0,
          rise,
        })
        add('wall', 'base', at(s * (half + 10), deep / 2, 0), [deep, 60, STOREY], { turn: 90 })
      })
      add('pillar', 'accent', at(0, deep, over + rise), [70, 70, 260], { form: 'spire' })
      lamps(deep + 90)
      break
    }
  }
}

/** What a square tower 2 foundations wide ends in, over the middle `x`, `y` of its roof. */
export function towerHead(add: Add, style: Style, x: number, y: number, top: number) {
  const corners = (d: number, part: (cx: number, cy: number) => void) => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) part(x + sx * d, y + sy * d)
  }
  const over = { overhead: true }
  switch (style.tower) {
    case 'cabin':
      break
    case 'setback': {
      let z = top
      for (const [w, h] of [
        [1200, 400],
        [850, 400],
        [500, 300],
      ] as const) {
        add('wall', 'wall', [x, y, z], [w, w, h], over)
        for (const i of [-0.3, 0, 0.3]) {
          add('pillar', 'accent', [x + i * w, y, z], [40, w + 40, h + 60], over)
          add('pillar', 'accent', [x, y + i * w, z], [w + 40, 40, h + 60], over)
        }
        z += h
      }
      add('pillar', 'accent', [x, y, z], [160, 160, 1100], { ...over, form: 'spire' })
      corners(F - 60, (cx, cy) =>
        add('pillar', 'accent', [cx, cy, top], [130, 130, 260], { ...over, form: 'spire' }),
      )
      break
    }
    case 'shaft':
      add('roof', 'accent', [x, y, top + 100], [2000, 2000, 40], over)
      corners(F + 40, (cx, cy) =>
        add('pillar', 'frame', [cx, cy, 0], [70, 70, top + 100], { form: 'round' }),
      )
      add('pillar', 'frame', [x, y, top + 140], [60, 60, 1300], { ...over, form: 'round' })
      for (const z of [500, 800, 1050])
        add('beam', 'frame', [x, y, top + 140 + z], [420 - z / 4, 20, 20], over)
      break
    case 'slab':
      add('wall', 'wall', [x, y, top - 500], [1960, 1960, 80])
      add('wall', 'wall', [x, y, top + 30], [1960, 1960, 170], over)
      for (const [dx, dy, turn] of [
        [0, 1, 0],
        [0, -1, 0],
        [1, 0, 90],
        [-1, 0, 90],
      ] as const)
        add('wall', 'wall', [x + dx * 960, y + dy * 960, top - 420], [1960, 40, 450], { turn })
      add('wall', 'base', [x - 300, y, top + 200], [700, 900, 300], over)
      break
    case 'lantern':
      add('roof', 'roof', [x, y, top + 100], [2100, 2100, 40], over)
      add('beam', 'accent', [x, y, top + 70], [2140, 2140, 30], over)
      corners(550, (cx, cy) =>
        add('plant', 'green', [cx, cy, top + 140], [420, 420, 420], { ...over, form: 'round' }),
      )
      break
    case 'spire':
      add('beam', 'accent', [x, y, top + 100], [1740, 1740, 50], over)
      add('pillar', 'roof', [x, y, top + 150], [1500, 1500, 2600], { ...over, form: 'spire' })
      corners(F - 40, (cx, cy) => {
        add('pillar', 'base', [cx, cy, top], [240, 240, 300], over)
        add('pillar', 'roof', [cx, cy, top + 300], [240, 240, 650], { ...over, form: 'spire' })
      })
      break
  }
}

/** One chimney in a cell with its middle at `x`, `y`. */
export function stack(add: Add, style: Style, x: number, y: number, top: number) {
  const round = { form: 'round' } as const
  switch (style.stack) {
    case 'square':
      add('pillar', 'base', [x, y, 0], [600, 600, STOREY])
      add('pillar', 'wall', [x, y, STOREY], [400, 400, top - STOREY])
      add('beam', 'accent', [x, y, top - 2 * STOREY], [440, 440, 200])
      add('beam', 'frame', [x, y, top - 60], [460, 460, 60])
      break
    case 'round':
      add('pillar', 'base', [x, y, 0], [700, 700, STOREY])
      add('pillar', 'wall', [x, y, STOREY], [560, 560, STOREY])
      add('pillar', 'wall', [x, y, 2 * STOREY], [440, 440, top - 2 * STOREY], round)
      for (const [z, h] of [
        [top - 500, 60],
        [top - 380, 60],
        [top - 80, 80],
      ] as const)
        add('beam', 'accent', [x, y, z], [470, 470, h], round)
      break
    case 'bundle':
      for (const [dx, dy, less] of [
        [-140, -90, 0],
        [140, -90, 250],
        [0, 150, 500],
      ] as const) {
        add('pillar', 'accent', [x + dx, y + dy, 0], [170, 170, top - less], round)
        add('beam', 'roof', [x + dx, y + dy, top - less], [200, 200, 50], round)
      }
      for (let z = 2 * STOREY; z < top - 500; z += 2 * STOREY)
        add('beam', 'frame', [x, y, z], [560, 480, 30])
      for (const dx of [-270, 270])
        for (const dy of [-230, 230])
          add('pillar', 'frame', [x + dx, y + dy, 0], [35, 35, top - 600])
      break
  }
}

/** A level foundation of roof that nothing stands on: `u` across the hall, `w` along it. */
export type Flat = { u: number; w: number; x: number; y: number; z: number }

/** What stands on a hall's level roofs; `along` is the turn of a piece that lies along it. */
export function rooftop(add: Add, style: Style, r: Random, flats: Flat[], along: 0 | 90) {
  const over = { overhead: true }
  const spin = along ? 0 : 90
  const by = (f: Flat, a: number, c: number): [number, number] =>
    along ? [f.x + c, f.y + a] : [f.x + a, f.y + c]
  const us = [...new Set(flats.map((f) => f.u))].sort((a, b) => a - b)
  const middle = us[Math.floor(us.length / 2)]
  if (middle === undefined) return
  const rowAt = (u: number) => flats.filter((f) => f.u === u).sort((a, b) => a.w - b.w)
  switch (style.rooftop) {
    case 'vents':
      for (const f of rowAt(middle).filter((_, i) => i % 3 === 1)) {
        add('pillar', 'frame', [f.x, f.y, f.z], [180, 180, 170], { ...over, form: 'round' })
        add('beam', 'accent', [f.x, f.y, f.z + 170], [270, 270, 50], { ...over, form: 'round' })
      }
      break
    case 'tank': {
      const row = rowAt(middle)
      const f = row[Math.floor(r() * row.length)]
      if (!f) break
      for (const dx of [-170, 170])
        for (const dy of [-170, 170])
          add('pillar', 'frame', [f.x + dx, f.y + dy, f.z], [35, 35, 350], over)
      add('beam', 'frame', [f.x, f.y, f.z + 350], [460, 460, 30], over)
      add('pillar', 'accent', [f.x, f.y, f.z + 380], [440, 440, 420], { ...over, form: 'round' })
      add('pillar', 'roof', [f.x, f.y, f.z + 800], [500, 500, 180], { ...over, form: 'cone' })
      break
    }
    case 'ducts': {
      // where skylights break it up least
      const longest = us.reduce((a, b) => (rowAt(b).length > rowAt(a).length ? b : a))
      const row = rowAt(longest)
      row.forEach((f, i) => {
        const [last, next] = [row[i - 1]?.w === f.w - 1, row[i + 1]?.w === f.w + 1]
        for (const [c, wide] of [
          [-130, 130],
          [90, 90],
        ] as const) {
          const [x, y] = by(f, 0, c)
          add('beam', 'accent', [x, y, f.z + 110], [F, wide, wide], { ...over, turn: along })
          // bent down through the roof where the duct ends
          for (const [end, more] of [
            [-1, last],
            [1, next],
          ] as const) {
            if (more) continue
            const [ex, ey] = by(f, end * (F / 2 - wide / 2), c)
            add('pillar', 'accent', [ex, ey, f.z], [wide, wide, 110], over)
          }
        }
        const [x, y] = by(f, 0, 0)
        if (i % 3 === 1) add('wall', 'wall', [x, y, f.z], [300, 560, 260], { ...over, turn: along })
        else add('beam', 'frame', [x, y, f.z + 30], [40, 480, 80], { ...over, turn: along })
      })
      break
    }
    case 'masts':
      for (const f of rowAt(middle).filter((_, i, all) => i % 4 === Math.min(2, all.length >> 1))) {
        const h = 1300
        add('pillar', 'frame', [f.x, f.y, f.z], [70, 70, h], { ...over, form: 'round' })
        for (const s of [-1, 1]) {
          const turn = (along: 0 | 90) => (s < 0 ? along : along ? 270 : 180)
          const [cx, cy] = by(f, 0, s * F)
          add('beam', 'frame', [cx, cy, f.z + 60], [2 * F, 14, 25], {
            ...over,
            turn: turn(spin),
            rise: h - 160,
          })
          const [ax, ay] = by(f, (s * F) / 2, 0)
          add('beam', 'frame', [ax, ay, f.z + 60], [F, 14, 25], {
            ...over,
            turn: turn(along),
            rise: h - 400,
          })
        }
      }
      break
    case 'scoops':
      for (const f of flats) {
        if ((f.u - (us[0] ?? 0)) % 3 !== 1 || f.w % 3 !== 1) continue
        add('wall', 'wall', [f.x, f.y, f.z], [380, 380, 120], { ...over, turn: along })
        add('wall', 'wall', [f.x, f.y, f.z + 120], [380, 380, 0], {
          ...over,
          turn: along,
          rise: 260,
        })
        const [x, y] = by(f, 192, 0)
        add('beam', 'glass', [x, y, f.z + 130], [10, 320, 220], { ...over, turn: along })
      }
      break
    case 'solar': {
      for (const u of us) {
        if ((u - (us[0] ?? 0)) % 2) continue
        for (const f of rowAt(u).slice(1, -1))
          add('skylight', 'glass', [f.x, f.y, f.z + 40], [480, 740, 20], {
            ...over,
            turn: spin,
            rise: 150,
          })
      }
      break
    }
    case 'greenhouse': {
      const row = rowAt(middle)
      const start = Math.max(0, Math.floor(row.length / 2) - 1)
      const house = row.slice(start, start + 3)
      house.forEach((f, i) => {
        for (const s of [-1, 1] as const) {
          const [x, y] = by(f, 0, s * 300)
          add('window', 'wall', [x, y, f.z], [F, 20, 260], { ...over, turn: along, form: 'pane' })
          const [sx, sy] = by(f, 0, s * 150)
          add('skylight', 'glass', [sx, sy, f.z + 260], [300, F, 15], {
            ...over,
            turn: s < 0 ? spin : spin ? 270 : 180,
            rise: 150,
          })
          if ((s < 0 ? i === 0 : i === house.length - 1) || house.length === 1) {
            const [ex, ey] = by(f, (s * F) / 2, 0)
            add('window', 'wall', [ex, ey, f.z], [600, 20, 260], {
              ...over,
              turn: spin,
              form: 'pane',
            })
          }
        }
      })
      for (const f of flats) {
        if (house.includes(f) || r() > 0.3) continue
        const size = r() < 0.5 ? 180 : 260
        const at: [number, number, number] = [f.x + (r() - 0.5) * 400, f.y + (r() - 0.5) * 400, f.z]
        add('plant', 'green', at, [size, size, size], { ...over, form: 'round' })
      }
      break
    }
  }
}

/** A tank in the yard, in a cell with its middle at `x`, `y`. */
export function yardTank(add: Add, x: number, y: number, h: number) {
  const round = { form: 'round' } as const
  add('pillar', 'base', [x, y, 0], [740, 740, 40], round)
  add('pillar', 'roof', [x, y, 40], [680, 680, h], round)
  add('beam', 'accent', [x, y, h * 0.75], [700, 700, 80], round)
  add('pillar', 'frame', [x, y, 40 + h], [700, 700, 110], { form: 'cone' })
}

/** A tree on the ground beside the yard, the foundations' height below the floor. */
export function tree(add: Add, r: Random, x: number, y: number) {
  const size = [450, 600, 750][Math.floor(r() * 3)] ?? 600
  if (r() < 0.3)
    add('plant', 'green', [x, y, -100], [size * 0.7, size * 0.7, size * 1.7], { form: 'cone' })
  else add('plant', 'green', [x, y, -100], [size, size, size * 1.25])
}
