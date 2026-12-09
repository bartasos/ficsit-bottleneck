import { num, obj, refPackage } from './cleaner'
import type { Mount } from './io-store'
import { Loader, readProperties, type Package, type Value } from './package'

/** An item and how much of it a cycle moves, as stored: a fluid in litres. */
export type Load = { itemId: string; amount: number }

/**
 * What a boiler turns into what, as SF+ keeps it: a data asset, not a recipe
 * (docs/game-data.md#heaters-and-boilers). A cycle takes `seconds` divided by the
 * curve's value at the heater's temperature.
 */
export type Boiling = {
  /** The asset's package name. */
  id: string
  /** 1 for the Boiler Mk.1, 2 for the Mk.2. */
  tier: number
  input: Load
  output: Load
  seconds: number
  curve: { heat: number; value: number }[]
}

/** One fuel a heater burns: `fuel` in and `waste` out every `seconds`, whatever the boiler does. */
export type Burn = {
  id: string
  /** The kind of heater that takes it: Biomass, Coal, Solution or Nuclear. */
  heater: string
  fuel: Load
  waste: Load | null
  seconds: number
  /** The temperature the heater holds on this fuel, °C. */
  heat: number
}

export type Steam = { boilings: Boiling[]; burns: Burn[] }

// ponytail: found by folder, like the Filtrator's assets (cleaner.ts)
const ASSET = /\/assetdatas\/rrd\/rp\/(boiler|heater)\/[^/]+$/

/**
 * What the class leaves unsaid when an asset does not store a value. 6 s is seen two ways:
 * the Boiler Mk.1's description gives its rates, and they fit only 6 s; the Mk.1 steam
 * turbine stores no time and the export, read from the running game, says 6. A heater's
 * time is taken to be the same, which is not checked. 500 °C is what the Solid Fuel
 * Heater's description calls its default temperature.
 */
const DEFAULT_SECONDS = 6
const DEFAULT_HEAT = 500

/** Boilers' and heaters' data among the folder's packages; an asset that can't be read is a warning. */
export async function readSteam(
  mount: Mount,
  loader: Loader,
): Promise<Steam & { warnings: string[] }> {
  const boilings: Boiling[] = []
  const burns: Burn[] = []
  const warnings: string[] = []
  for (const path of [...mount.paths.keys()].filter((p) => ASSET.test(p)).sort()) {
    try {
      const pkg = await loader.package(path)
      const data = pkg?.exports[0]?.data
      if (!pkg || !data) continue
      const props = readProperties(pkg.names, data)
      if (props.mIsDisabled === true) continue
      const load = async (v: Value | undefined): Promise<Load | null> => {
        const itemId = (await refPackage(loader, pkg, obj(v)?.ItemClass))?.name
        const amount = num(obj(v)?.Amount)
        return itemId && amount > 0 ? { itemId, amount } : null
      }
      const input = await load(props.mInput)
      if (!input) continue // the boilers' curves sit in the same folder
      const seconds = num(props.mDuration) || DEFAULT_SECONDS
      const output = await load(props.mOutput)
      if (props.mBoilerCurve === undefined) {
        const [, heater = 'Biomass'] = String(props.mType ?? '').split('::')
        const heat = num(props.mMaxHeatValue) || DEFAULT_HEAT
        burns.push({ id: pkg.name, heater, fuel: input, waste: output, seconds, heat })
      } else if (output) {
        const curve = curveOf(await refPackage(loader, pkg, props.mBoilerCurve))
        boilings.push({ id: pkg.name, tier: num(props.mTier) || 1, input, output, seconds, curve })
      }
    } catch (e) {
      warnings.push(`${path}: ${(e as Error).message}`)
    }
  }
  return { boilings, burns, warnings }
}

function curveOf(pkg: Package | null): Boiling['curve'] {
  const data = pkg?.exports[0]?.data
  if (!pkg || !data) return []
  const keys = obj(readProperties(pkg.names, data).FloatCurve)?.Keys
  return (Array.isArray(keys) ? keys : []).map((k) => ({
    heat: num(obj(k)?.Time),
    value: num(obj(k)?.Value),
  }))
}
