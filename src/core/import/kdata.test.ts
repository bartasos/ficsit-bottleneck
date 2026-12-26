import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { availableAtTier, indexPack, POWER } from '../pack'
import { importKdata, parseNumber } from './kdata'

const ORE = '/Game/Parts/Desc_OreIron'
const INGOT = '/Game/Parts/Desc_IronIngot'
const WATER = '/Game/Parts/Desc_Water'
const ROTOR = '/Game/Parts/Desc_Rotor'
const CONCRETE = '/Game/Parts/Desc_Cement'
const SMELTER = '/Game/Buildable/Build_Smelter'
const TURBINE = '/RefinedPower/Build_TurbineMk1'
const T0 = '/Game/Schematics/Milestones/Schem_Tier0'
const T2 = '/Game/Schematics/Milestones/T2/Schem_Tier2'
const MAM = '/Game/Schematics/MAM/Research_Water'
const ALT = '/Game/Schematics/Alternate/Schem_AltIngot'
const SHOP = '/Game/Schematics/ResourceSink/Schem_CleanPipe'

const part = (id: string, form: string, icon: string | null = `/icons${id}`) => ({
  id,
  name: id.split('_')[1],
  form,
  icon,
  stackSize: 100,
  sinkPoints: 2,
  sourceMod: 'FactoryGame',
})

const recipe = (id: string, ports: object[], extra: object = {}) => ({
  id,
  name: id,
  icon: null,
  alternate: false,
  duration: '6',
  ports,
  producerIds: [SMELTER],
  progressionIds: [T0],
  excludedFromModeler: false,
  assemblyId: null,
  sourceMod: 'FactoryGame',
  ...extra,
})

const port = (partId: string, direction: string, perMinute: string) => ({
  partId,
  direction,
  perMinute,
  amount: '1',
})

const transport = (
  name: string,
  kind: string,
  tier: number,
  capacityPerMinute: string,
  unlock: string,
) => ({
  id: `/Game/Buildable/Build_${name.replaceAll(/\W/g, '')}`,
  name,
  kind,
  tier,
  capacityPerMinute,
  progressionIds: [unlock],
})

const machine = (id: string, extra: object = {}) => ({
  id,
  name: id.split('_')[1],
  icon: null,
  clock: { min: '1', max: '1' },
  power: { consumption: { average: '0' }, exponent: '8/5' },
  productionBoost: null,
  sourceMod: 'FactoryGame',
  ...extra,
})

const xyz = ([x, y, z]: number[]) => ({ x, y, z })
const clearanceBox = (Type: string, min: number[], max: number[], transform?: object) => ({
  Type,
  ClearanceBox: { IsValid: true, Min: xyz(min), Max: xyz(max) },
  ...(transform && { RelativeTransform: transform }),
})

const PNG = new Uint8Array([137, 80, 78, 71])

function kdata(overrides: Record<string, unknown> = {}) {
  const files: Record<string, unknown> = {
    'kdata.json': { kind: 'production-modeler-game-data', schemaVersion: 2 },
    'catalog/parts.json': {
      dataVersion: 'test-1',
      parts: [
        part(ORE, 'solid'),
        part(INGOT, 'solid', '/icons/missing'),
        part(WATER, 'liquid'),
        part(ROTOR, 'solid'),
        part(CONCRETE, 'solid'),
        part('/Game/Buildable/Desc_Smelter', 'unknown'),
        part('/Game/Equipment/Desc_Jetpack', 'solid'),
      ],
    },
    'catalog/recipes.json': {
      recipes: [
        recipe('Recipe_IronIngot', [port(ORE, 'input', '30'), port(INGOT, 'output', '30')]),
        recipe('Recipe_Wet', [port(WATER, 'input', '80000'), port(INGOT, 'output', '5/2')], {
          progressionIds: [T2, MAM],
          duration: '193/146',
        }),
        recipe('Recipe_Alt', [port(INGOT, 'output', '1')], {
          progressionIds: [ALT],
          alternate: true,
        }),
        recipe('Recipe_Crop', [port(ORE, 'output', '1')], {
          progressionIds: [],
          assemblyId: 'Farm',
        }),
        recipe('Recipe_Air', [port(WATER, 'output', '50000')], {
          progressionIds: [],
          assemblyId: 'Air',
        }),
        recipe('Recipe_Turbine', [port(WATER, 'input', '40000'), port(ORE, 'output', '10')], {
          progressionIds: [],
          assemblyId: 'Steam',
          producerIds: [TURBINE],
        }),
        recipe('Recipe_Mono', [
          port(ORE, 'input', '12'),
          port(INGOT, 'output', '15'),
          port(INGOT, 'output', '15'),
        ]),
        recipe('Recipe_Building', [port(INGOT, 'input', '1')], { excludedFromModeler: true }),
        recipe('Recipe_Ghost', [port('/Game/Parts/Desc_Nope', 'input', '1')]),
      ],
    },
    'catalog/machines.json': {
      machines: [
        {
          id: SMELTER,
          name: 'Smelter',
          icon: '/icons/smelter',
          clock: { canChange: true, min: '1/100', max: '5/2' },
          power: { consumption: { average: '4' }, exponent: '193/146' },
          cost: [{ partId: ROTOR, amount: '5' }],
          productionBoost: {
            slots: 1,
            baseMultiplier: '1',
            multiplierPerSlot: '1',
            powerExponent: '2',
          },
          sourceMod: 'FactoryGame',
        },
        machine(TURBINE, { progressionIds: [T2] }),
        machine('/RefinedPower/Build_GenA', {
          rpmGeneratorProfile: {
            curve: [
              { rpm: '10000', power: '0' },
              { rpm: '20000', power: '400' },
            ],
          },
        }),
        machine('/RefinedPower/Build_GenB', {
          rpmGeneratorProfile: { curve: [{ rpm: '15000', power: '150' }] },
        }),
        machine('/Game/Buildable/Build_ConveyorBeltMk1', {
          name: 'Conveyor Belt Mk.1',
          cost: [{ partId: ROTOR, amount: '1' }],
        }),
        machine('/Game/Buildable/Build_ConveyorLiftMk1', {
          name: 'Conveyor Lift Mk.1',
          cost: [{ partId: ROTOR, amount: '2' }],
        }),
        machine('/Game/Buildable/Build_CleanPipelineMk1', { name: 'Clean Pipeline Mk.1' }),
        machine('/Game/Buildable/Build_PipelineMk1', { name: 'Pipeline Mk.1' }),
        machine('/Game/Buildable/Pole/Build_ConveyorPoleStackable', {
          name: 'Stackable Conveyor Pole',
          cost: [{ partId: CONCRETE, amount: '2' }],
        }),
        {
          id: '/Game/Buildable/Build_Unused',
          name: 'Unused',
          className: 'KLBuildableCleaner',
          progressionIds: [T2],
          icon: null,
          clock: { min: '1', max: '1' },
          power: { consumption: { average: '0' }, exponent: '1' },
          productionBoost: { slots: 0 },
          sourceMod: 'FactoryGame',
        },
      ],
    },
    'catalog/progression.json': {
      progression: [
        { id: T0, name: 'Onboarding', tier: 0 },
        { id: T2, name: 'Part Assembly', tier: 2 },
        { id: MAM, name: 'Water Research', tier: 0 },
        { id: ALT, name: 'Alternate: Ingot', tier: 0 },
        { id: SHOP, name: 'Clean Pipeline', tier: 1 },
      ],
    },
    'catalog/special.json': {
      assemblies: [
        { id: 'Farm', roles: [], unsupportedReason: 'Ideal plot rates only.' },
        {
          id: 'Air',
          roles: [],
          unsupportedReason: null,
          airCollectorProfile: {
            partId: WATER,
            minimumAmount: 3000,
            maximumAmount: 18000,
            productionTime: '6',
          },
        },
        {
          id: 'Steam',
          roles: [
            { id: 'turbine', machineIds: [TURBINE] },
            {
              id: 'generator',
              machineIds: ['/RefinedPower/Build_GenA', '/RefinedPower/Build_GenB'],
            },
          ],
          turbineRpm: '15000',
          unsupportedReason: 'Platform not verified.',
        },
      ],
      resourceSources: [
        { resourceIds: [ORE] },
        { resourceIds: [WATER, '/Game/Parts/Desc_Unused'] },
      ],
      transports: [
        transport('Conveyor Lift Mk.1', 'belt', 1, '60', T0),
        transport('Conveyor Belt Mk.1', 'belt', 1, '60', T0),
        transport('Clean Pipeline Mk.1', 'pipe', 1, '150000', SHOP),
        transport('Pipeline Mk.1', 'pipe', 1, '150000', T2),
        transport('Hypertube', 'hypertube', 1, '0', T2),
      ],
    },
    'wiki/records/building.json': [
      { classPath: '/Game/Buildable/Build_Other', classData: { mClearanceData: 'not boxes' } },
      { classPath: TURBINE, classData: { mHeight: 900 } },
      {
        classPath: SMELTER,
        classData: {
          mClearanceData: [
            clearanceBox('CT_Default', [-250, -500, 0], [250, 500, 800]),
            // turned 90° about Z, then moved: x -50..50, y 500..700
            clearanceBox('CT_Default', [-100, -50, 0], [100, 50, 100], {
              Rotation: { X: 0, Y: 0, Z: Math.SQRT1_2, W: Math.SQRT1_2 },
              Translation: { x: 0, y: 600, z: 0 },
              Scale3D: { x: 1, y: 1, z: 1 },
            }),
            clearanceBox('CT_Default', [300, 0, 0], [200, 10, 10]), // Min above Max on x
            clearanceBox('CT_Soft', [-20, -20, 0], [20, 20, 250], {
              Rotation: { X: 0, Y: 0, Z: 0, W: 1 },
              Translation: { x: 0, y: 0, z: 800 },
              Scale3D: { x: 1, y: 1, z: 1 },
            }),
          ],
        },
      },
    ],
    ...overrides,
  }
  const entries: Record<string, Uint8Array> = {
    [`assets/static/wiki/icons${ORE}.png`]: PNG,
    [`assets/static/wiki/icons${WATER}.png`]: PNG,
    'assets/static/wiki/icons/smelter.png': PNG,
  }
  for (const [name, value] of Object.entries(files)) {
    if (value !== undefined) entries[name] = strToU8(JSON.stringify(value))
  }
  return zipSync(entries)
}

describe('parseNumber', () => {
  it('reads integers, decimals and fractions', () => {
    expect(parseNumber('6')).toBe(6)
    expect(parseNumber('0.5')).toBe(0.5)
    expect(parseNumber('5/2')).toBe(2.5)
    expect(parseNumber(3)).toBe(3)
  })
})

describe('importKdata', () => {
  const { pack, icons, warnings } = importKdata(kdata())
  const byId = new Map(pack.recipes.map((r) => [r.id, r]))

  it('keeps items that recipes use or make, or buildings cost', () => {
    expect(pack.items.map((i) => i.id)).toEqual([ORE, INGOT, WATER, ROTOR, CONCRETE, POWER])
  })

  it('marks what extractors take from the map as raw', () => {
    expect(pack.raw).toEqual([ORE, WATER])
  })

  it('converts rates, fractions and fluids', () => {
    const ingot = byId.get('Recipe_IronIngot')
    expect(ingot?.inputs).toEqual([{ itemId: ORE, ratePerMin: 30 }])
    expect(ingot?.outputs).toEqual([{ itemId: INGOT, ratePerMin: 30 }])
    expect(ingot?.durationSec).toBe(6)
    const wet = byId.get('Recipe_Wet')
    expect(wet?.inputs).toEqual([{ itemId: WATER, ratePerMin: 80 }])
    expect(wet?.outputs[0]?.ratePerMin).toBe(2.5)
    expect(wet?.durationSec).toBeCloseTo(193 / 146)
  })

  it('merges ports of the same item into one flow', () => {
    expect(byId.get('Recipe_Mono')?.outputs).toEqual([{ itemId: INGOT, ratePerMin: 30 }])
  })

  it('drops excluded recipes and warns about unknown items', () => {
    expect(byId.has('Recipe_Building')).toBe(false)
    expect(byId.has('Recipe_Ghost')).toBe(false)
    expect(warnings).toEqual([expect.stringContaining('Desc_Nope')])
  })

  it('adds the Filtrator’s fluids read from the game folder as its recipes', () => {
    const slot = (itemId: string, amount: number, seconds: number) => ({ itemId, amount, seconds })
    const filtrations = [
      {
        id: '/Mod/AssetDatas/Cleaner/PDA_Water',
        fluidIn: slot(WATER.toLowerCase(), 4, 6),
        fluidOut: null,
        solids: [slot(ORE, 2, 3), slot(ORE, 2, 3), slot(INGOT, 2, 6)],
        filter: slot(ROTOR, 1, 2),
      },
      {
        id: '/Mod/AssetDatas/Cleaner/PDA_Nope',
        fluidIn: slot(WATER, 4, 6),
        fluidOut: slot('/Game/Parts/Desc_Nope', 1, 6),
        solids: [],
        filter: null,
      },
    ]
    const read = importKdata(kdata(), { filtrations })
    const made = read.pack.recipes.find((r) => r.id === '/Mod/AssetDatas/Cleaner/PDA_Water')
    expect(made).toMatchObject({
      name: 'Water (Unused)',
      inputs: [
        { itemId: WATER, ratePerMin: 40 },
        { itemId: ROTOR, ratePerMin: 30 },
      ],
      outputs: [
        { itemId: ORE, ratePerMin: 80 },
        { itemId: INGOT, ratePerMin: 20 },
      ],
      machineIds: ['/Game/Buildable/Build_Unused'],
      mod: 'Mod',
    })
    expect(made?.unlocks.map((u) => [u.kind, u.tier])).toEqual([['milestone', 2]])
    expect(read.pack.machines.some((m) => m.name === 'Unused')).toBe(true)
    expect(read.warnings).toContainEqual(expect.stringContaining('PDA_Nope skipped'))
    // without the folder the building has nothing to run and stays out
    expect(pack.machines.some((m) => m.name === 'Unused')).toBe(false)
  })

  it('pairs each boiler with each heater fuel read from the game folder', () => {
    const file = kdata({
      'catalog/machines.json': {
        machines: [
          machine('/RP/Build_BoilerMk1', { className: 'RPMPBoilerBuilding', progressionIds: [T0] }),
          machine('/RP/Build_CoalHeater', {
            className: 'RPMPHeaterBuilding',
            progressionIds: [T2],
          }),
        ],
      },
    })
    const burn = { heater: 'Coal', fuel: { itemId: ORE, amount: 1 }, seconds: 4 }
    const read = importKdata(file, {
      boilings: [
        {
          id: '/Mod/Boiler/Water',
          tier: 1,
          input: { itemId: WATER, amount: 1500 },
          output: { itemId: INGOT, amount: 3 },
          seconds: 6,
          curve: [
            { heat: 75, value: 0 },
            { heat: 500, value: 2 },
            { heat: 1000, value: 4 },
          ],
        },
      ],
      burns: [
        { ...burn, id: '/Mod/Heater/Ore', waste: { itemId: WATER, amount: 500 }, heat: 500 },
        { ...burn, id: '/Mod/Heater/Cold', waste: null, heat: 75 },
        { ...burn, id: '/Mod/Heater/Nope', waste: { itemId: '/Game/Nope', amount: 1 }, heat: 500 },
      ],
    })
    const made = read.pack.recipes.filter((r) => r.id.startsWith('/Mod/Boiler/Water:'))
    expect(made).toHaveLength(1) // too cold boils nothing, an unknown item is skipped
    // twice the speed at 500 °C: a cycle of 3 s; the heater's own water comes off the boiler's
    expect(made[0]).toMatchObject({
      name: 'IronIngot (OreIron, BoilerMk1)',
      durationSec: 3,
      inputs: [
        { itemId: ORE, ratePerMin: 15 },
        { itemId: WATER, ratePerMin: 22.5 },
      ],
      outputs: [{ itemId: INGOT, ratePerMin: 60 }],
      machineIds: ['/RP/Build_BoilerMk1'],
    })
    expect(made[0]?.unlocks.map((u) => u.tier)).toEqual([2]) // the heater comes later
    expect(read.warnings.filter((w) => w.includes('/Mod/Heater/Nope'))).toHaveLength(1)
  })

  it('makes a recipe of each fuel a generator burns', () => {
    const burner = '/Game/Buildable/Build_Burner'
    const file = kdata({
      'catalog/parts.json': {
        dataVersion: 'test-1',
        parts: [
          { ...part(ORE, 'solid'), energyMJ: '600' },
          { ...part(WATER, 'liquid'), energyMJ: '2' },
          part(INGOT, 'solid'),
          part(ROTOR, 'liquid'),
        ],
      },
      'catalog/machines.json': {
        machines: [
          machine(burner, {
            generatorProfile: {
              powerProduction: '200',
              supplementalPartId: ROTOR,
              fuelProfiles: [
                { fuelPartId: ORE, wastePartId: INGOT, wastePerMinute: '24' },
                { fuelPartId: WATER, wastePartId: null, wastePerMinute: null },
                { fuelPartId: INGOT, wastePartId: null, wastePerMinute: null },
              ],
            },
          }),
        ],
      },
      'wiki/records/building.json': [
        { classPath: burner, fuel: { supplementalToPowerRatio: 2.5 } },
      ],
    })
    const read = importKdata(file)
    const made = read.pack.recipes.filter((r) => r.machineIds.includes(burner))
    // 200 MW is 12000 MJ a minute: 20 items of 600 MJ, 6 m³ at 2 MJ a litre; 500 l/s of coolant
    expect(made.map((r) => [r.name, r.inputs, r.outputs])).toEqual([
      [
        'OreIron (Burner)',
        [
          { itemId: ORE, ratePerMin: 20 },
          { itemId: ROTOR, ratePerMin: 30 },
        ],
        [
          { itemId: POWER, ratePerMin: 200 },
          { itemId: INGOT, ratePerMin: 24 },
        ],
      ],
      [
        'Water (Burner)',
        [
          { itemId: WATER, ratePerMin: 6 },
          { itemId: ROTOR, ratePerMin: 30 },
        ],
        [{ itemId: POWER, ratePerMin: 200 }],
      ],
    ])
    expect(read.warnings).toContainEqual(expect.stringContaining('IronIngot skipped'))
  })

  it('makes a terrarium’s and a hatchery’s recipe of each slug’s egg in the export', () => {
    const terrarium = '/Game/Buildable/Build_Breeder'
    const hatchery = '/Game/Buildable/Build_Hatchery'
    const EGG = '/Mod/Eggs/EggDesc_Blue'
    const egg = (classPath: string, slug: string, isEgg = true) => ({
      classPath,
      name: 'Blue Slug Egg',
      image: '/icons/egg',
      stackSize: 50,
      slugData: {
        isEgg,
        slug,
        // a slug lives 50 s on 1 CONCRETE every 10 s and lays 2 eggs in 20 s
        breeding: {
          breedingTime: 20,
          dieTime: 50,
          food: CONCRETE,
          foodConsumePerCycle: 1,
          foodDuration: 10,
          productionCountEggs: 2,
        },
        // an egg hatches in 2 s, on 500 l of WATER a second
        incubation: { duration: 2, fluid: WATER, fluidConsume: 500, fluidConsumeTime: 1 },
      },
    })
    const read = importKdata(
      kdata({
        'catalog/machines.json': { machines: [machine(terrarium), machine(hatchery)] },
        'wiki/records/item.json': [
          egg(EGG, ORE),
          egg(ORE, ORE, false), // the slug carries the same data: read once, from the egg
          egg('/Mod/Eggs/EggDesc_Nope', '/Game/Parts/Nope'),
          { classPath: INGOT, name: 'IronIngot' },
        ],
      }),
    )
    const made = (building: string) =>
      read.pack.recipes
        .filter((r) => r.machineIds.includes(building))
        .map((r) => [r.name, r.inputs, r.outputs])

    // the egg is not in the catalog: the item comes from its record
    expect(read.pack.items.find((i) => i.id === EGG)).toMatchObject({
      name: 'Blue Slug Egg',
      form: 'solid',
      stackSize: 50,
    })
    // a pair in the terrarium
    expect(made(terrarium)).toEqual([
      [
        'Blue Slug Egg (Breeder)',
        [
          { itemId: ORE, ratePerMin: 2.4 },
          { itemId: CONCRETE, ratePerMin: 12 },
        ],
        [{ itemId: EGG, ratePerMin: 12 }],
      ],
    ])
    expect(made(hatchery)).toEqual([
      [
        'OreIron (Hatchery)',
        [
          { itemId: EGG, ratePerMin: 30 },
          { itemId: WATER, ratePerMin: 30 },
        ],
        [{ itemId: ORE, ratePerMin: 30 }],
      ],
    ])
    expect(read.warnings.filter((w) => w.startsWith('Slugs:'))).toHaveLength(1)
  })

  it('classifies unlocks and flags special recipes', () => {
    expect(byId.get('Recipe_Wet')?.unlocks.map((u) => [u.kind, u.tier])).toEqual([
      ['milestone', 2],
      ['research', 0],
    ])
    expect(byId.get('Recipe_Alt')?.unlocks[0]?.kind).toBe('alternate')
    expect(byId.get('Recipe_Crop')?.special).toBe(true)
    expect(byId.get('Recipe_IronIngot')?.special).toBe(false)
  })

  it('reads special buildings: plot notes, Air Collector range, turbine power', () => {
    expect(byId.get('Recipe_Crop')?.note).toBe('Ideal plot rates only.')
    expect(byId.get('Recipe_Air')?.rateRange).toEqual({ min: 30, max: 180 })
    expect(byId.get('Recipe_Air')?.note).toBeNull()
    const turbine = byId.get('Recipe_Turbine')
    // the better generator at 15000 RPM: GenA's line gives 200 MW, GenB 150 MW
    expect(turbine?.outputs).toEqual([
      { itemId: POWER, ratePerMin: 200 },
      { itemId: ORE, ratePerMin: 10 },
    ])
    expect(turbine?.note).toContain('full RPM')
    expect(pack.items.find((i) => i.id === POWER)?.form).toBe('power')
    expect(byId.get('Recipe_IronIngot')?.note).toBeNull()
  })

  it('gives recipes without unlocks their building’s unlocks', () => {
    expect(byId.get('Recipe_Turbine')?.unlocks).toEqual([
      { kind: 'milestone', tier: 2, name: 'Part Assembly', id: T2 },
    ])
    expect(byId.get('Recipe_Crop')?.unlocks).toEqual([])
  })

  it('keeps only machines that recipes use', () => {
    expect(pack.machines.map((m) => m.id)).toEqual([SMELTER, TURBINE])
    expect(pack.machines.slice(0, 1)).toEqual([
      {
        id: SMELTER,
        name: 'Smelter',
        icon: '/icons/smelter',
        clockMin: 0.01,
        clockMax: 2.5,
        powerMW: 4,
        powerExponent: 193 / 146,
        cost: [{ itemId: ROTOR, amount: 5 }],
        amplifier: { slots: 1, multiplier: 2, powerExponent: 2 },
        unlocks: [],
        mod: 'FactoryGame',
        footprint: { min: { x: -250, y: -500, z: 0 }, max: { x: 300, y: 700, z: 800 } },
        boxes: [
          { min: { x: -250, y: -500, z: 0 }, max: { x: 250, y: 500, z: 800 } },
          { min: { x: -50, y: 500, z: 0 }, max: { x: 50, y: 700, z: 100 } },
          { min: { x: 200, y: 0, z: 0 }, max: { x: 300, y: 10, z: 10 } },
        ],
      },
    ])
    expect(pack.machines.find((m) => m.id === TURBINE)?.unlocks).toEqual([
      { kind: 'milestone', tier: 2, name: 'Part Assembly', id: T2 },
    ])
  })

  it('reads footprints from the solid clearance boxes, each through its transform', () => {
    expect(pack.machines.find((m) => m.id === TURBINE)?.footprint).toBeUndefined()
    const bare = importKdata(kdata({ 'wiki/records/building.json': undefined }))
    expect(bare.pack.machines.some((m) => m.footprint)).toBe(false)
    expect(bare.warnings).toContainEqual(expect.stringContaining('no footprints'))
  })

  it('keeps one entry per belt and pipe tier, with what the belt, pipe and lift cost', () => {
    expect(pack.transports).toEqual([
      {
        kind: 'belt',
        mk: 1,
        ratePerMin: 60,
        unlocks: [
          { kind: 'milestone', tier: 0, name: 'Onboarding', id: T0 },
          { kind: 'milestone', tier: 0, name: 'Onboarding', id: T0 },
        ],
        lift: {
          id: '/Game/Buildable/Build_ConveyorLiftMk1',
          name: 'Conveyor Lift Mk.1',
          cost: [{ itemId: ROTOR, amount: 2 }],
        },
        built: {
          id: '/Game/Buildable/Build_ConveyorBeltMk1',
          name: 'Conveyor Belt Mk.1',
          cost: [{ itemId: ROTOR, amount: 1 }],
        },
      },
      {
        kind: 'pipe',
        mk: 1,
        ratePerMin: 150,
        unlocks: [
          {
            kind: 'shop',
            tier: 1,
            name: 'Clean Pipeline',
            id: SHOP,
          },
          { kind: 'milestone', tier: 2, name: 'Part Assembly', id: T2 },
        ],
        built: { id: '/Game/Buildable/Build_PipelineMk1', name: 'Pipeline Mk.1', cost: [] },
      },
    ])
    const pipe = pack.transports[1]
    if (!pipe) throw new Error('fixture pipe missing')
    expect(availableAtTier(pipe, 1)).toBe(false)
  })

  it('reads the fittings a floor plan places, the items they cost kept', () => {
    expect(pack.fittings).toEqual({
      pole: {
        id: '/Game/Buildable/Pole/Build_ConveyorPoleStackable',
        name: 'Stackable Conveyor Pole',
        cost: [{ itemId: CONCRETE, amount: 2 }],
      },
    })
  })

  it('extracts icons and clears missing ones', () => {
    expect(icons.get(`/icons${ORE}`)).toEqual(PNG)
    expect(pack.items.find((i) => i.id === INGOT)?.icon).toBeNull()
    expect(icons.size).toBe(3)
  })

  it('stamps the source', () => {
    expect(pack.source).toEqual({ format: 'kdata', formatVersion: 2, dataVersion: 'test-1' })
    expect(pack.mods).toEqual(['FactoryGame'])
  })

  it('rejects unsupported schema versions', () => {
    const file = kdata({ 'kdata.json': { kind: 'production-modeler-game-data', schemaVersion: 3 } })
    expect(() => importKdata(file)).toThrow('Unsupported .kdata schema version 3')
  })

  it('rejects files that are not zips or not exports', () => {
    expect(() => importKdata(new Uint8Array([1, 2, 3]))).toThrow('not a zip')
    expect(() => importKdata(kdata({ 'catalog/recipes.json': undefined }))).toThrow(
      'catalog/recipes.json is missing',
    )
  })

  it('names the file and path of invalid data', () => {
    const file = kdata({
      'catalog/progression.json': { progression: [{ id: T0, name: 'x', tier: 'one' }] },
    })
    expect(() => importKdata(file)).toThrow(/catalog\/progression\.json[\s\S]*progression\.0\.tier/)
  })
})

describe('pack helpers', () => {
  const { pack } = importKdata(kdata())
  const byId = new Map(pack.recipes.map((r) => [r.id, r]))

  it('indexes made by and used in', () => {
    const index = indexPack(pack)
    expect(index.madeBy.get(INGOT)?.map((r) => r.id)).toEqual([
      'Recipe_IronIngot',
      'Recipe_Wet',
      'Recipe_Alt',
      'Recipe_Mono',
    ])
    expect(index.usedIn.get(WATER)?.map((r) => r.id)).toEqual(['Recipe_Wet', 'Recipe_Turbine'])
  })

  it('filters by tier and research', () => {
    const wet = byId.get('Recipe_Wet')
    const alt = byId.get('Recipe_Alt')
    const crop = byId.get('Recipe_Crop')
    if (!wet || !alt || !crop) throw new Error('fixture recipes missing')
    expect(availableAtTier(wet, 1)).toBe(false)
    expect(availableAtTier(wet, 2)).toBe(true)
    expect(availableAtTier(wet, 1, true)).toBe(true)
    expect(availableAtTier(alt, 9)).toBe(false)
    expect(availableAtTier(alt, 0, true)).toBe(true)
    expect(availableAtTier(crop, 0)).toBe(true)
  })
})
