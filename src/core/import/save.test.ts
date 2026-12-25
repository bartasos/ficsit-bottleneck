import { zlibSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { DataPack, Recipe, Unlock, UnlockKind } from '../pack'
import { progressFromSave, readSave } from './save'

const text = new TextEncoder()
const i32 = (n: number) => new Uint8Array(new Int32Array([n]).buffer)
const i64 = (n: number) => new Uint8Array(new BigInt64Array([BigInt(n)]).buffer)
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((p) => [...p]))
const str = (s: string) => (s ? join(i32(s.length + 1), text.encode(`${s}\0`)) : i32(0))

/** A list of class references as game 1.2 saves it: `/Mod/Recipe_X` as `/Mod/Recipe_X.Recipe_X_C`. */
const list = (property: string, ids: string[], type = 'ObjectProperty') => {
  const refs = ids.map((id) => join(str(''), str(`${id}.${id.split('/').at(-1)}_C`)))
  const value = join(i32(ids.length), ...refs)
  const tag = join(str('ArrayProperty'), i32(1), str(type), i32(0))
  return join(str(property), tag, i32(value.length), new Uint8Array([0]), value)
}

/** A save: header, then the body in chunks of `size` bytes. */
function save(body: Uint8Array, { size = 100, version = 60 } = {}) {
  const chunks: Uint8Array[] = []
  for (let at = 0; at < body.length; at += size) {
    const piece = body.slice(at, at + size)
    const packed = zlibSync(piece)
    const sizes = join(i64(packed.length), i64(piece.length))
    const tag = new Uint8Array([0xc1, 0x83, 0x2a, 0x9e, 0x22, 0x22, 0x22, 0x22])
    chunks.push(join(tag, i64(size), new Uint8Array([3]), sizes, sizes, packed))
  }
  return join(i32(14), i32(version), i32(500000), str('My factory'), ...chunks)
}

const noise = new Uint8Array(700).fill(7)
const body = (schematics: string[], recipes: string[]) =>
  join(
    noise,
    str('mPurchasedSchematics'), // the bare name, not the list
    noise,
    list('mAvailableRecipes', recipes),
    noise,
    list('mPurchasedSchematics', schematics),
  )

describe('readSave', () => {
  const schematics = Array.from({ length: 20 }, (_, i) => `/Mod/Schematic_${i}`)

  it.each([1, 100, 131072])('finds both lists in chunks of %i bytes', (size) => {
    const read = readSave(save(body(schematics, ['/Game/Recipe_Iron']), { size }))
    expect([...read.schematics]).toEqual(schematics.map((id) => id.toLowerCase()))
    expect([...read.recipes]).toEqual(['/game/recipe_iron'])
  })

  it('says what is wrong with a file it cannot read', () => {
    expect(() => readSave(text.encode('not a save at all'))).toThrow(/not a Satisfactory save/)
    expect(() => readSave(save(body([], []), { version: 46 }))).toThrow(/older game version/)
    expect(() => readSave(save(noise))).toThrow(/mPurchasedSchematics/)
    expect(() => readSave(save(list('mPurchasedSchematics', ['/A/B'], 'NameProperty')))).toThrow(
      /mPurchasedSchematics/,
    )
    const cut = save(body(schematics, []))
    expect(() => readSave(cut.slice(0, -10))).toThrow()
  })
})

const unlock = (kind: UnlockKind, tier: number, name: string): Unlock => ({
  kind,
  tier,
  name,
  id: `/Mod/${name}`,
})
const recipe = (id: string, unlocks: Unlock[], alternate = false): Recipe => ({
  id: `/Game/${id}`,
  name: id,
  icon: null,
  alternate,
  durationSec: 1,
  inputs: [],
  outputs: [{ itemId: id, ratePerMin: 1 }],
  machineIds: ['machine'],
  unlocks,
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
})
const packOf = (recipes: Recipe[]): DataPack => ({
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: [],
  items: [],
  raw: [],
  recipes,
  machines: [],
  transports: [],
})
const start = unlock('milestone', 0, 'Start')
const pack = packOf([
  recipe('Ingot', [start]),
  recipe('Steel', [unlock('milestone', 3, 'Steel')]),
  recipe('Brass', [unlock('milestone', 3, 'Brass')]),
  recipe('Oil', [unlock('milestone', 5, 'Oil')]),
  recipe('Quickwire', [unlock('research', 0, 'Caterium')]),
  recipe('Silica', [unlock('research', 0, 'Quartz')]),
  recipe('Pure Ingot', [unlock('alternate', 2, 'Pure')], true),
  recipe('Cast Ingot', [unlock('alternate', 2, 'Cast')], true),
])
const unlocks = (schematics: string[], recipes: string[]) =>
  readSave(
    save(
      body(
        schematics.map((n) => `/Mod/${n}`),
        recipes.map((n) => `/Game/${n}`),
      ),
    ),
  )

describe('progressFromSave', () => {
  it('sets the tier, research and alternates the save has, and names what it lacks', () => {
    const read = unlocks(
      ['Start', 'Steel', 'Caterium', 'Pure'],
      ['Ingot', 'Steel', 'Quickwire', 'Pure Ingot'],
    )
    const { progress, notYet } = progressFromSave(read, pack)
    expect(progress).toEqual({
      tier: 3,
      research: true,
      researched: ['Caterium'],
      alternates: ['/Game/Pure Ingot'],
    })
    expect(notYet.map((r) => r.name)).toEqual(['Brass'])
  })

  it('reads a game just started as nothing researched', () => {
    const { progress } = progressFromSave(unlocks(['Start'], ['Ingot']), pack)
    expect(progress).toEqual({ tier: 0, research: false, researched: [], alternates: [] })
  })

  it('refuses a save of other mods, and game data without schematic ids', () => {
    expect(() => progressFromSave(unlocks(['Other'], ['Ingot']), pack)).toThrow(/does not fit/)
    const old = packOf([recipe('Ingot', [{ kind: 'milestone', tier: 0, name: 'Start' }])])
    expect(() => progressFromSave(unlocks(['Start'], ['Ingot']), old)).toThrow(/import your game/)
  })
})
