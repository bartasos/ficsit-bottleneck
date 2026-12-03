/** Internal game data model. Every importer produces a DataPack; nothing else reads an exporter's format. */

export const PACK_SCHEMA_VERSION = 3

export type Form = 'solid' | 'liquid' | 'gas'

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
export type Unlock = { kind: UnlockKind; tier: number; name: string }

/** An item flow at 100 % clock. Fluids in m³. */
export type Flow = { itemId: string; ratePerMin: number }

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
  /** Runs on an SF+ special building (crop, air collector, slug hatchery, …) that needs its own model. */
  special: boolean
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
  somersloopSlots: number
  mod: string
}

/** A belt or pipe tier; lifts and cosmetic variants share its entry. */
export type Transport = {
  kind: 'belt' | 'pipe'
  /** The Mk. number. */
  mk: number
  /** Items/min, or m³/min for pipes. */
  ratePerMin: number
  unlocks: Unlock[]
}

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
  return unlockable.unlocks.some((u) =>
    u.kind === 'milestone' ? u.tier <= tier : includeResearch && u.kind !== 'event',
  )
}
