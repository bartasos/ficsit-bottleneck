import type { Mount } from './io-store'
import { Loader, readProperties, type Package, type Value } from './package'

/** An item and how much of it per `seconds`; a fluid in m³. */
export type Amount = { itemId: string; amount: number; seconds: number }

/**
 * One fluid the Filtrator takes, as SF+ keeps it: a data asset, not a recipe
 * (docs/game-data.md#known-gaps). Every part runs at once, each on its own time.
 */
export type Filtration = {
  /** The asset's package name. */
  id: string
  fluidIn: Amount
  fluidOut: Amount | null
  solids: Amount[]
  /** The filtration medium, used up while it runs. */
  filter: Amount | null
}

// ponytail: found by folder, as the class is native to a mod and has no name in the game's
// script objects; a mod keeping such assets elsewhere is not seen
const ASSET = /\/assetdatas\/cleaner\/[^/]+$/

export const obj = (v: Value | undefined): { [key: string]: Value } | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as { [key: string]: Value }) : null
export const num = (v: Value | undefined): number => (typeof v === 'number' ? v : 0)

/** The package a reference in `pkg` names; null for none and for the game's `Desc_None`. */
export async function refPackage(
  loader: Loader,
  pkg: Package,
  v: Value | undefined,
): Promise<Package | null> {
  const ref = num(obj(v)?.ref)
  const to = ref ? await loader.resolve(pkg, Loader.refIndex(pkg, ref)) : null
  return to && 'pkg' in to && !to.pkg.name.endsWith('/Desc_None') ? to.pkg : null
}

/** The Filtrator's fluids among the folder's packages; an asset that can't be read is a warning. */
export async function readFiltrations(
  mount: Mount,
  loader: Loader,
): Promise<{ filtrations: Filtration[]; warnings: string[] }> {
  const filtrations: Filtration[] = []
  const warnings: string[] = []
  for (const path of [...mount.paths.keys()].filter((p) => ASSET.test(p)).sort()) {
    try {
      const pkg = await loader.package(path)
      const data = pkg?.exports[0]?.data
      if (!pkg || !data) continue
      const found = await filtration(loader, pkg, readProperties(pkg.names, data))
      if (found) filtrations.push(found)
    } catch (e) {
      warnings.push(`${path}: ${(e as Error).message}`)
    }
  }
  return { filtrations, warnings }
}

async function filtration(
  loader: Loader,
  pkg: Package,
  props: { [key: string]: Value },
): Promise<Filtration | null> {
  const item = async (v: Value | undefined) => (await refPackage(loader, pkg, v))?.name ?? null
  const seconds = num(props.mProductionTime)
  // an `FItemAmount`, a fluid's in litres
  const fluid = async (v: Value | undefined): Promise<Amount | null> => {
    const itemId = await item(obj(v)?.ItemClass)
    const amount = num(obj(v)?.Amount) / 1000
    return itemId && amount > 0 ? { itemId, amount, seconds } : null
  }
  // a slot; one whose amount or time is left at the class default (not stored) is not known
  const slot = async (v: Value | undefined): Promise<Amount | null> => {
    const itemId = await item(obj(v)?.mProduceItem)
    const amount = num(obj(v)?.mProduceAmount)
    const time = num(obj(v)?.mProductionTime)
    return itemId && amount > 0 && time > 0 ? { itemId, amount, seconds: time } : null
  }
  const fluidIn = await fluid(props.mInFluid)
  if (!fluidIn || seconds <= 0) return null
  const slots = Array.isArray(props.mBypassProducts) ? props.mBypassProducts : []
  const solids = (await Promise.all(slots.map(slot))).filter((s) => s !== null)
  return {
    id: pkg.name,
    fluidIn,
    fluidOut: await fluid(props.mOutFluid),
    solids,
    filter: await slot(props.mCleanerItemInfo),
  }
}
