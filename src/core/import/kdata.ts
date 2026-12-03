import { unzipSync } from 'fflate'
import * as v from 'valibot'
import {
  PACK_SCHEMA_VERSION,
  type DataPack,
  type Flow,
  type Form,
  type Item,
  type Machine,
  type Recipe,
  type Transport,
  type Unlock,
  type UnlockKind,
} from '../pack'

/** Result of an import: the pack, icon PNGs keyed by icon path, and non-fatal problems. */
export type KdataImport = {
  pack: DataPack
  icons: Map<string, Uint8Array>
  warnings: string[]
}

const SUPPORTED_SCHEMA = 2

/** Exported numbers are strings, often exact fractions: "6", "5/2", "193/146". */
export function parseNumber(value: string | number): number {
  if (typeof value === 'number') return value
  const [a, b] = value.split('/')
  return b === undefined ? Number(a) : Number(a) / Number(b)
}

const Num = v.pipe(v.union([v.string(), v.number()]), v.transform(parseNumber), v.finite())
const Id = v.string()

const Manifest = v.object({
  kind: v.literal('production-modeler-game-data'),
  schemaVersion: v.number(),
})

const Part = v.object({
  id: Id,
  name: v.string(),
  form: v.string(),
  icon: v.nullish(v.string()),
  stackSize: v.nullish(v.number()),
  sinkPoints: v.nullish(v.number()),
  sourceMod: v.string(),
})

const Port = v.object({ partId: Id, direction: v.picklist(['input', 'output']), perMinute: Num })

const RawRecipe = v.object({
  id: Id,
  name: v.string(),
  icon: v.nullish(v.string()),
  alternate: v.boolean(),
  duration: Num,
  ports: v.array(Port),
  producerIds: v.array(Id),
  progressionIds: v.array(Id),
  excludedFromModeler: v.boolean(),
  assemblyId: v.nullish(v.string()),
  sourceMod: v.string(),
})

const RawMachine = v.object({
  id: Id,
  name: v.string(),
  icon: v.nullish(v.string()),
  clock: v.object({ min: Num, max: Num }),
  power: v.object({ consumption: v.object({ average: Num }), exponent: Num }),
  productionBoost: v.nullish(v.object({ slots: v.number() })),
  sourceMod: v.string(),
})

const Progression = v.object({ id: Id, name: v.string(), tier: v.number() })

const Catalog = {
  parts: v.object({ dataVersion: v.string(), parts: v.array(Part) }),
  recipes: v.object({ recipes: v.array(RawRecipe) }),
  machines: v.object({ machines: v.array(RawMachine) }),
  progression: v.object({ progression: v.array(Progression) }),
  special: v.object({
    resourceSources: v.array(v.object({ resourceIds: v.array(Id) })),
    transports: v.optional(
      v.array(
        v.object({
          kind: v.string(),
          tier: v.number(),
          capacityPerMinute: Num,
          progressionIds: v.array(Id),
        }),
      ),
      [],
    ),
  }),
}

const FORMS: readonly string[] = ['solid', 'liquid', 'gas'] satisfies Form[]

// ponytail: unlock kind read from the schematic's folder (verified on an SF+ export, 2026-12);
// switch to an exported field if KModelerExporter ever adds one.
function unlockKind(progressionId: string): UnlockKind {
  if (progressionId.includes('/Events/') || progressionId.includes('XMas')) return 'event'
  if (progressionId.includes('/MAM/') || progressionId.includes('/Research/')) return 'research'
  if (progressionId.includes('/Alternative/') || progressionId.includes('/Alternate'))
    return 'alternate'
  if (progressionId.includes('/ResourceSink/') || progressionId.includes('/Sink/')) return 'shop'
  return 'milestone'
}

const iconEntry = (icon: string) => `assets/static/wiki${icon}.png`

/** Reads a `ProductionModeler.kdata` export (KModelerExporter) into a DataPack. Throws on an unusable file. */
export function importKdata(zip: Uint8Array): KdataImport {
  const files = unzip(
    zip,
    (name) =>
      name === 'kdata.json' || (name.startsWith('catalog/') && name !== 'catalog/i18n.json'),
  )
  const read = <S extends v.GenericSchema>(name: string, schema: S): v.InferOutput<S> => {
    const bytes = files[name]
    if (!bytes) throw new Error(`Not a .kdata export: ${name} is missing`)
    const result = v.safeParse(schema, JSON.parse(new TextDecoder().decode(bytes)))
    if (!result.success) {
      const [first, ...rest] = result.issues
      throw new Error(
        `${name} has an unexpected format:\n${v.summarize([first, ...rest.slice(0, 4)])}`,
      )
    }
    return result.output
  }

  const manifest = read('kdata.json', Manifest)
  if (manifest.schemaVersion !== SUPPORTED_SCHEMA) {
    throw new Error(
      `Unsupported .kdata schema version ${manifest.schemaVersion} (supported: ${SUPPORTED_SCHEMA})`,
    )
  }
  const parts = read('catalog/parts.json', Catalog.parts)
  const rawRecipes = read('catalog/recipes.json', Catalog.recipes).recipes
  const rawMachines = new Map(
    read('catalog/machines.json', Catalog.machines).machines.map((m) => [m.id, m]),
  )
  const progression = new Map(
    read('catalog/progression.json', Catalog.progression).progression.map((p) => [p.id, p]),
  )
  const special = read('catalog/special.json', Catalog.special)
  // what miners, pumps and extractors take from the map
  const extracted = new Set(special.resourceSources.flatMap((s) => s.resourceIds))

  const warnings: string[] = []
  const unlocks = (ids: string[], what: string): Unlock[] =>
    ids.flatMap((id) => {
      const p = progression.get(id)
      if (!p) warnings.push(`${what}: unknown unlock ${id}`)
      return p ? [{ kind: unlockKind(id), tier: p.tier, name: p.name }] : []
    })
  const items = new Map<string, Item>()
  for (const p of parts.parts) {
    if (!FORMS.includes(p.form)) continue // buildings and other non-flowing descriptors
    items.set(p.id, {
      id: p.id,
      name: p.name,
      form: p.form as Form,
      icon: p.icon ?? null,
      stackSize: p.stackSize ?? 0,
      sinkPoints: p.sinkPoints ?? 0,
      mod: p.sourceMod,
    })
  }

  const recipes: Recipe[] = []
  const machineIds = new Set<string>()
  for (const r of rawRecipes) {
    if (r.excludedFromModeler) continue // building costs and other non-production recipes
    const unknown = r.ports.find((p) => !items.has(p.partId))
    if (unknown) {
      warnings.push(`Recipe "${r.name}" skipped: unknown item ${unknown.partId}`)
      continue
    }
    const flows = (direction: 'input' | 'output'): Flow[] => {
      const rates = new Map<string, number>()
      for (const p of r.ports) {
        if (p.direction !== direction) continue
        // fluids are exported x1000 (20 m³ = 20000)
        const rate = items.get(p.partId)?.form === 'solid' ? p.perMinute : p.perMinute / 1000
        // the same item can fill two ports (SF+ Monochrome Crushed …): one flow, summed
        rates.set(p.partId, (rates.get(p.partId) ?? 0) + rate)
      }
      return [...rates].map(([itemId, ratePerMin]) => ({ itemId, ratePerMin }))
    }
    const producers = r.producerIds.filter((id) => rawMachines.has(id))
    producers.forEach((id) => machineIds.add(id))
    recipes.push({
      id: r.id,
      name: r.name,
      icon: r.icon ?? null,
      alternate: r.alternate,
      durationSec: r.duration,
      inputs: flows('input'),
      outputs: flows('output'),
      machineIds: producers,
      unlocks: unlocks(r.progressionIds, `Recipe "${r.name}"`),
      special: r.assemblyId != null,
      mod: r.sourceMod,
    })
  }

  const machines: Machine[] = [...rawMachines.values()]
    .filter((m) => machineIds.has(m.id))
    .map((m) => ({
      id: m.id,
      name: m.name,
      icon: m.icon ?? null,
      clockMin: m.clock.min,
      clockMax: m.clock.max,
      powerMW: m.power.consumption.average,
      powerExponent: m.power.exponent,
      somersloopSlots: m.productionBoost?.slots ?? 0,
      mod: m.sourceMod,
    }))

  // lifts and cosmetic variants (Clean Pipeline) repeat a belt or pipe tier: one entry, unlocks merged
  const transports = new Map<string, Transport>()
  for (const t of special.transports) {
    if (t.kind !== 'belt' && t.kind !== 'pipe') continue
    const key = `${t.kind} ${t.tier}`
    const found = transports.get(key)
    const more = unlocks(t.progressionIds, `${t.kind} Mk.${t.tier}`)
    if (found) found.unlocks.push(...more)
    else {
      const ratePerMin = t.kind === 'pipe' ? t.capacityPerMinute / 1000 : t.capacityPerMinute
      transports.set(key, { kind: t.kind, mk: t.tier, ratePerMin, unlocks: more })
    }
  }

  // equipment, trophies and other parts no production recipe touches are left out
  const flowing = new Set(recipes.flatMap((r) => [...r.inputs, ...r.outputs].map((f) => f.itemId)))
  const keptItems = [...items.values()].filter((i) => flowing.has(i.id))

  const used = [...keptItems, ...recipes, ...machines]
  const wanted = new Set(used.flatMap((x) => (x.icon ? [iconEntry(x.icon)] : [])))
  const pngs = unzip(zip, (name) => wanted.has(name))
  const icons = new Map<string, Uint8Array>()
  for (const x of used) {
    const png = x.icon ? pngs[iconEntry(x.icon)] : undefined
    if (x.icon && png) icons.set(x.icon, png)
    else x.icon = null
  }

  return {
    pack: {
      schemaVersion: PACK_SCHEMA_VERSION,
      source: {
        format: 'kdata',
        formatVersion: manifest.schemaVersion,
        dataVersion: parts.dataVersion,
      },
      mods: [...new Set(used.map((x) => x.mod))].sort(),
      items: keptItems,
      raw: keptItems.filter((i) => extracted.has(i.id)).map((i) => i.id),
      recipes,
      machines,
      transports: [...transports.values()],
    },
    icons,
    warnings,
  }
}

function unzip(zip: Uint8Array, want: (name: string) => boolean) {
  try {
    return unzipSync(zip, { filter: (f) => want(f.name) })
  } catch {
    throw new Error('Not a .kdata export: the file is not a zip archive')
  }
}
