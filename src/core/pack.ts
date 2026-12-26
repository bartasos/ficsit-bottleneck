/** Internal game data model. Every importer produces a DataPack; nothing else reads an exporter's format. */

export const PACK_SCHEMA_VERSION = 5

/** `power` is electricity: generators make it as a flow in MW. */
export type Form = 'solid' | 'liquid' | 'gas' | 'power'

/** Id of the electricity item, so a generator's output is planned like any item. */
export const POWER = 'power'

export type Item = {
  id: string
  name: string
  form: Form
  icon: string | null
  stackSize: number
  sinkPoints: number
  mod: string
}

/** What unlocks a recipe. `tier` matters for milestones only: research entries mostly carry tier 0. */
export type UnlockKind = 'milestone' | 'research' | 'alternate' | 'shop' | 'event'
export type Unlock = {
  kind: UnlockKind
  tier: number
  name: string
  /** The schematic's asset path, as a save names it; absent in data imported before it was read. */
  id?: string
}

/** An item flow at 100 % clock. Fluids in m³, power in MW. */
export type Flow = { itemId: string; ratePerMin: number }

/** What building one of something costs: an item and how many. */
export type Cost = { itemId: string; amount: number }
/** A buildable by its game name, and what one costs. */
export type Buildable = {
  name: string
  cost: Cost[]
  /** Its class's asset path, as a machine's id; absent in data imported before it was read. */
  id?: string
  /** A splitter's, merger's or junction's, read from the game folder as a machine's are. */
  ports?: Port[]
}

export type Recipe = {
  id: string
  name: string
  icon: string | null
  alternate: boolean
  durationSec: number
  /** One flow per item; an item can be both input and output. */
  inputs: Flow[]
  outputs: Flow[]
  machineIds: string[]
  /** Empty = available from the start. */
  unlocks: Unlock[]
  /** Runs on an SF+ special building: a farming plot, Air Collector or turbine. */
  special: boolean
  /** Why the rates are the ideal case, or null when they are the game's. */
  note: string | null
  /** What one building can make of the first output, per minute, depending on where it stands (Air Collector); the recipe's rate is the default. */
  rateRange: { min: number; max: number } | null
  mod: string
}

export type Machine = {
  id: string
  name: string
  icon: string | null
  clockMin: number
  clockMax: number
  /** Average consumption at 100 % clock, MW. */
  powerMW: number
  powerExponent: number
  /** What one building of it costs to build. */
  cost: Cost[]
  /** With every somersloop slot filled: output × `multiplier`, power × `multiplier ** powerExponent`. Null without slots. */
  amplifier: { slots: number; multiplier: number; powerExponent: number } | null
  /** What unlocks the building; absent in data imported before they were read. */
  unlocks?: Unlock[]
  mod: string
  /** Read from the game folder, not the export; absent until it is read. */
  ports?: Port[]
  /**
   * What the building keeps clear, in its own frame, cm; for one that stands on a platform,
   * read from the game folder, the platform too. Absent when neither source has it.
   */
  footprint?: Box
  /** The solid boxes the footprint bounds, each on its own; absent in data imported before they were read. */
  boxes?: Box[]
}

export type Vec3 = { x: number; y: number; z: number }
export type Quat = { x: number; y: number; z: number; w: number }
export type Box = { min: Vec3; max: Vec3 }

export function rotate(q: Quat, v: Vec3): Vec3 {
  // v + 2w(q × v) + 2 q × (q × v)
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  }
}

/** Rounds away the float noise of rotating (6e-17 for 0); 0.001 cm is far below any use. */
export const tidy = (v: Vec3): Vec3 => ({ x: round(v.x), y: round(v.y), z: round(v.z) })
const round = (n: number) => Math.round(n * 1e6) / 1e6 || 0

/** The box around points. */
export function bounds(points: Vec3[]): Box {
  const along = (k: keyof Vec3) => points.map((p) => p[k])
  const at = (pick: (...n: number[]) => number) =>
    tidy({ x: pick(...along('x')), y: pick(...along('y')), z: pick(...along('z')) })
  return { min: at(Math.min), max: at(Math.max) }
}

/** The bounds of a box's corners, each put through `move`. */
export const movedBox = ({ min, max }: Box, move: (corner: Vec3) => Vec3): Box =>
  bounds(
    [min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => move({ x, y, z }))),
    ),
  )

/** A belt or pipe connection, in the building's frame. Lengths in cm, as the game has them. */
export type Port = {
  kind: 'belt' | 'pipe'
  direction: 'in' | 'out' | 'any'
  /** The game's component name, e.g. `Input0`. */
  name: string
  position: Vec3
  /** Unit vector the connection faces. */
  facing: Vec3
}

/** A belt or pipe tier; lifts and cosmetic variants share its entry. */
export type Transport = {
  kind: 'belt' | 'pipe'
  /** The Mk. number. */
  mk: number
  /** Items/min, or m³/min for pipes. */
  ratePerMin: number
  unlocks: Unlock[]
  /**
   * The belt or pipe, its cost per 2 m, and the lift of its Mk (belts only), its cost per 2 m
   * of height. Absent in data imported before they were read.
   */
  built?: Buildable
  lift?: Buildable
}

/** What a floor plan places besides buildings, belts, pipes and lifts. */
export type Fitting = 'splitter' | 'merger' | 'junction' | 'pole' | 'support' | 'foundation'

export type DataPack = {
  schemaVersion: number
  source: { format: 'kdata'; formatVersion: number; dataVersion: string }
  mods: string[]
  items: Item[]
  /** Ids of items taken from the map: ores, water, oil, gases. */
  raw: string[]
  recipes: Recipe[]
  machines: Machine[]
  transports: Transport[]
  /** Absent in data imported before they were read; one the export lacks is left out. */
  fittings?: Partial<Record<Fitting, Buildable>>
}

/** Lookups the UI and planner need, built once per loaded pack. */
export type PackIndex = {
  items: Map<string, Item>
  machines: Map<string, Machine>
  madeBy: Map<string, Recipe[]>
  usedIn: Map<string, Recipe[]>
}

export function indexPack(pack: DataPack): PackIndex {
  const madeBy = new Map<string, Recipe[]>()
  const usedIn = new Map<string, Recipe[]>()
  const add = (map: Map<string, Recipe[]>, id: string, r: Recipe) => {
    const list = map.get(id)
    if (list) list.push(r)
    else map.set(id, [r])
  }
  for (const r of pack.recipes) {
    for (const f of r.outputs) add(madeBy, f.itemId, r)
    for (const f of r.inputs) add(usedIn, f.itemId, r)
  }
  return {
    items: new Map(pack.items.map((i) => [i.id, i])),
    machines: new Map(pack.machines.map((m) => [m.id, m])),
    madeBy,
    usedIn,
  }
}

/**
 * Whether a recipe or transport can be used at milestone tier `tier`. Research,
 * alternate and shop unlocks count only when `includeResearch` is set; events never count.
 */
export function availableAtTier(
  unlockable: { unlocks: Unlock[] },
  tier: number,
  includeResearch = false,
): boolean {
  if (unlockable.unlocks.length === 0) return true
  return unlockable.unlocks.some((u) => unlocked(u, tier, includeResearch))
}

/** Whether one unlock counts at milestone tier `tier`, by the rules of `availableAtTier`. */
export const unlocked = (u: Unlock, tier: number, includeResearch = false) =>
  u.kind === 'milestone' ? u.tier <= tier : includeResearch && u.kind !== 'event'
