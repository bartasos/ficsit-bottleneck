import { unzipSync } from 'fflate'
import * as v from 'valibot'
import {
  PACK_SCHEMA_VERSION,
  POWER,
  rotate,
  tidy,
  type Box,
  type Cost,
  type DataPack,
  type Fitting,
  type Flow,
  type Form,
  type Item,
  type Machine,
  type Recipe,
  type Transport,
  type Unlock,
  type UnlockKind,
  type Vec3,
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
  cost: v.optional(v.array(v.object({ partId: Id, amount: Num })), []),
  productionBoost: v.nullish(
    v.object({
      slots: v.number(),
      baseMultiplier: v.optional(Num, 1),
      multiplierPerSlot: v.optional(Num, 0),
      powerExponent: v.optional(Num, 1),
    }),
  ),
  progressionIds: v.optional(v.array(Id), []),
  /** Refined Power generators: power by the RPM of the attached turbine. */
  rpmGeneratorProfile: v.nullish(v.object({ curve: v.array(v.object({ rpm: Num, power: Num })) })),
  sourceMod: v.string(),
})

/** How SF+ runs a special recipe: the buildings involved and what limits them. */
const Assembly = v.object({
  id: Id,
  roles: v.array(v.object({ id: v.string(), machineIds: v.array(Id) })),
  turbineRpm: v.nullish(Num),
  unsupportedReason: v.nullish(v.string()),
  airCollectorProfile: v.nullish(
    v.object({ partId: Id, minimumAmount: Num, maximumAmount: Num, productionTime: Num }),
  ),
})

const Progression = v.object({ id: Id, name: v.string(), tier: v.number() })

const Xyz = v.object({ x: v.number(), y: v.number(), z: v.number() })
const Clearance = v.object({
  Type: v.string(),
  ClearanceBox: v.object({ Min: Xyz, Max: Xyz }),
  RelativeTransform: v.optional(
    v.object({
      Rotation: v.object({ X: v.number(), Y: v.number(), Z: v.number(), W: v.number() }),
      Translation: Xyz,
      Scale3D: Xyz,
    }),
  ),
})
/** A buildable's record in the export's wiki data: its class defaults, the clearance boxes among them. */
const BuildingRecord = v.object({
  classPath: Id,
  classData: v.nullish(v.object({ mClearanceData: v.optional(v.array(Clearance)) })),
})
const BUILDINGS = 'wiki/records/building.json'

const Catalog = {
  parts: v.object({ dataVersion: v.string(), parts: v.array(Part) }),
  recipes: v.object({ recipes: v.array(RawRecipe) }),
  machines: v.object({ machines: v.array(RawMachine) }),
  progression: v.object({ progression: v.array(Progression) }),
  special: v.object({
    assemblies: v.optional(v.array(Assembly), []),
    resourceSources: v.array(v.object({ resourceIds: v.array(Id) })),
    transports: v.optional(
      v.array(
        v.object({
          id: Id,
          name: v.string(),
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

/** The fittings a floor plan places, by the last part of their class path. */
const FITTINGS: Record<string, Fitting> = {
  Build_ConveyorAttachmentSplitter: 'splitter',
  Build_ConveyorAttachmentMerger: 'merger',
  Build_PipelineJunction_Cross: 'junction',
  Build_ConveyorPoleStackable: 'pole',
  Build_PipeSupportStackable: 'support',
  Build_Foundation_8x1_01: 'foundation',
}

const TURBINE_NOTE =
  'Power at the turbine’s full RPM on the best generator it fits, one generator per turbine; the export does not verify the platform.'

// ponytail: straight lines between curve keys, not the game's cubic tangents; every turbine
// RPM in the SF+ export sits on a key or past the last one (verified 2026-12)
function curvePower(curve: { rpm: number; power: number }[], rpm: number): number {
  const keys = [...curve].sort((a, b) => a.rpm - b.rpm)
  const i = keys.findIndex((k) => k.rpm >= rpm)
  const [a, b] = [keys[i - 1], keys[i]]
  if (!b) return keys.at(-1)?.power ?? 0
  if (!a || b.rpm === rpm) return b.power
  return a.power + ((b.power - a.power) * (rpm - a.rpm)) / (b.rpm - a.rpm)
}

/** Reads a `ProductionModeler.kdata` export (KModelerExporter) into a DataPack. Throws on an unusable file. */
export function importKdata(zip: Uint8Array): KdataImport {
  const files = unzip(
    zip,
    (name) =>
      name === 'kdata.json' ||
      name === BUILDINGS ||
      (name.startsWith('catalog/') && name !== 'catalog/i18n.json'),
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
  const assemblies = new Map(special.assemblies.map((a) => [a.id, a]))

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
  const costOf = (m: v.InferOutput<typeof RawMachine>): Cost[] =>
    m.cost.flatMap((c) => {
      if (items.has(c.partId)) return [{ itemId: c.partId, amount: c.amount }]
      warnings.push(`Building "${m.name}": unknown cost item ${c.partId}, left out`)
      return []
    })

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
    // Air, turbines, seed extraction: no unlock of their own, they come with the building
    const unlockIds = r.progressionIds.length
      ? r.progressionIds
      : [...new Set(producers.flatMap((id) => rawMachines.get(id)?.progressionIds ?? []))]
    const assembly = r.assemblyId == null ? undefined : assemblies.get(r.assemblyId)
    const outputs = flows('output')
    let note = assembly?.unsupportedReason ?? null
    if (assembly?.turbineRpm != null) {
      const rpm = assembly.turbineRpm
      const generators = assembly.roles.filter((g) => g.id === 'generator')
      const mw = Math.max(
        0,
        ...generators.flatMap((g) =>
          g.machineIds.map((id) =>
            curvePower(rawMachines.get(id)?.rpmGeneratorProfile?.curve ?? [], rpm),
          ),
        ),
      )
      if (mw > 0) outputs.unshift({ itemId: POWER, ratePerMin: mw }) // the main output
      note = TURBINE_NOTE
    }
    const air = assembly?.airCollectorProfile
    // amounts per cycle of productionTime seconds, fluids x1000
    const perMin = (amount: number) =>
      air
        ? ((items.get(air.partId)?.form === 'solid' ? amount : amount / 1000) * 60) /
          air.productionTime
        : 0
    recipes.push({
      id: r.id,
      name: r.name,
      icon: r.icon ?? null,
      alternate: r.alternate,
      durationSec: r.duration,
      inputs: flows('input'),
      outputs,
      machineIds: producers,
      unlocks: unlocks(unlockIds, `Recipe "${r.name}"`),
      special: r.assemblyId != null,
      note,
      rateRange: air ? { min: perMin(air.minimumAmount), max: perMin(air.maximumAmount) } : null,
      mod: r.sourceMod,
    })
  }
  const powered = recipes.find((r) => r.outputs.some((f) => f.itemId === POWER))
  if (powered) {
    items.set(POWER, {
      id: POWER,
      name: 'Power',
      form: 'power',
      icon: null,
      stackSize: 0,
      sinkPoints: 0,
      mod: powered.mod,
    })
  }

  const boxes = footprints(files[BUILDINGS], machineIds, warnings)
  const machines: Machine[] = [...rawMachines.values()]
    .filter((m) => machineIds.has(m.id))
    .map((m) => ({
      ...boxes.get(m.id),
      id: m.id,
      name: m.name,
      icon: m.icon ?? null,
      clockMin: m.clock.min,
      clockMax: m.clock.max,
      powerMW: m.power.consumption.average,
      powerExponent: m.power.exponent,
      cost: costOf(m),
      amplifier: amplifier(m.productionBoost),
      mod: m.sourceMod,
    }))

  // lifts and cosmetic variants (Clean Pipeline) repeat a belt or pipe tier: one entry, unlocks merged
  const transports = new Map<string, Transport>()
  for (const t of special.transports) {
    if (t.kind !== 'belt' && t.kind !== 'pipe') continue
    const key = `${t.kind} ${t.tier}`
    const ratePerMin = t.kind === 'pipe' ? t.capacityPerMinute / 1000 : t.capacityPerMinute
    const found = transports.get(key) ?? { kind: t.kind, mk: t.tier, ratePerMin, unlocks: [] }
    transports.set(key, found)
    found.unlocks.push(...unlocks(t.progressionIds, `${t.kind} Mk.${t.tier}`))
    const m = rawMachines.get(t.id)
    if (!m) continue
    if (t.name.includes('Lift')) found.lift = { name: m.name, cost: costOf(m) }
    else if (!t.name.startsWith('Clean ')) found.built = { name: m.name, cost: costOf(m) }
  }

  // ponytail: the vanilla classes by name; a mod's own splitters or poles are not looked for
  const fittings: DataPack['fittings'] = {}
  for (const m of rawMachines.values()) {
    const fitting = FITTINGS[m.id.slice(m.id.lastIndexOf('/') + 1)]
    if (fitting) fittings[fitting] = { name: m.name, cost: costOf(m) }
  }
  const builtCosts = [
    ...[...transports.values()].flatMap((t) => [t.built, t.lift]),
    ...Object.values(fittings),
  ].flatMap((b) => b?.cost ?? [])

  // equipment, trophies and other parts no production recipe or building cost touches are left out
  const flowing = new Set([
    ...recipes.flatMap((r) => [...r.inputs, ...r.outputs].map((f) => f.itemId)),
    ...machines.flatMap((m) => m.cost.map((c) => c.itemId)),
    ...builtCosts.map((c) => c.itemId),
  ])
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
      fittings,
    },
    icons,
    warnings,
  }
}

/**
 * The somersloop amplifier with every slot filled. Partial picture: the export's
 * `baseMultiplier + slots × multiplierPerSlot` gives 2× for vanilla buildings, as the
 * game does; SF+'s Refinery (base 1/2) comes out at 1.5×, not checked in game. Partly
 * filled slots are not offered, so how they count does not matter yet.
 */
function amplifier(
  boost:
    | { slots: number; baseMultiplier: number; multiplierPerSlot: number; powerExponent: number }
    | null
    | undefined,
): Machine['amplifier'] {
  if (!boost || boost.slots <= 0) return null
  const multiplier = boost.baseMultiplier + boost.slots * boost.multiplierPerSlot
  return multiplier > 1
    ? { slots: boost.slots, multiplier, powerExponent: boost.powerExponent }
    : null
}

/** Footprints and solid boxes of the buildings `ids`, from the export's building records. */
function footprints(bytes: Uint8Array | undefined, ids: Set<string>, warnings: string[]) {
  const out = new Map<string, { footprint: Box; boxes: Box[] }>()
  let json: unknown = null
  try {
    if (bytes) json = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    // reported below, like a missing file
  }
  const all = v.safeParse(v.array(v.looseObject({ classPath: Id })), json)
  if (!all.success) {
    warnings.push(`${BUILDINGS} is missing or unreadable: buildings have no footprints`)
    return out
  }
  for (const raw of all.output) {
    if (!ids.has(raw.classPath)) continue
    const record = v.safeParse(BuildingRecord, raw)
    if (!record.success) {
      warnings.push(
        `${BUILDINGS}, ${raw.classPath}: footprint not read (${v.summarize(record.issues)})`,
      )
      continue
    }
    const boxes = solidBoxes(record.output.classData?.mClearanceData ?? [])
    if (boxes.length)
      out.set(raw.classPath, { footprint: bounds(boxes.flatMap((b) => [b.min, b.max])), boxes })
  }
  return out
}

const bounds = (points: Vec3[]): Box => {
  const along = (k: keyof Vec3) => points.map((p) => p[k])
  const at = (pick: (...n: number[]) => number) =>
    tidy({ x: pick(...along('x')), y: pick(...along('y')), z: pick(...along('z')) })
  return { min: at(Math.min), max: at(Math.max) }
}

/**
 * A building's solid clearance boxes, each as the bounds of its corners put through its
 * transform. Soft boxes (poles and chimneys on top) are left out; a box with `Min`
 * above `Max` on an axis is read either way round.
 */
function solidBoxes(boxes: v.InferOutput<typeof Clearance>[]): Box[] {
  return boxes
    .filter((b) => b.Type !== 'CT_Soft')
    .map((b) => {
      const { Min: a, Max: c } = b.ClearanceBox
      const t = b.RelativeTransform ?? {
        Rotation: { X: 0, Y: 0, Z: 0, W: 1 },
        Translation: { x: 0, y: 0, z: 0 },
        Scale3D: { x: 1, y: 1, z: 1 },
      }
      const q = { x: t.Rotation.X, y: t.Rotation.Y, z: t.Rotation.Z, w: t.Rotation.W }
      const corners = [a.x, c.x].flatMap((x) =>
        [a.y, c.y].flatMap((y) =>
          [a.z, c.z].map((z) => {
            const p = rotate(q, { x: x * t.Scale3D.x, y: y * t.Scale3D.y, z: z * t.Scale3D.z })
            return { x: p.x + t.Translation.x, y: p.y + t.Translation.y, z: p.z + t.Translation.z }
          }),
        ),
      )
      return bounds(corners)
    })
}

function unzip(zip: Uint8Array, want: (name: string) => boolean) {
  try {
    return unzipSync(zip, { filter: (f) => want(f.name) })
  } catch {
    throw new Error('Not a .kdata export: the file is not a zip archive')
  }
}
