import { unzlibSync } from 'fflate'
import { allowedIn, researchList, withAlternates, withResearch } from '../alternates'
import type { DataPack, Recipe } from '../pack'
import type { Progress } from '../plans'
import { Bytes } from './game-files/bytes'

/** What a save says is unlocked: asset paths as the data pack has them, in lower case. */
export type SaveUnlocks = {
  /** Schematics bought or researched: milestones, MAM research, alternates, shop. */
  schematics: Set<string>
  /** Recipes the player can use. */
  recipes: Set<string>
}

/** Starts every compressed chunk (Unreal's package tag). */
const CHUNK_TAG = [0xc1, 0x83, 0x2a, 0x9e]
/** Tag, version, chunk size, algorithm, then the two sizes, twice. */
const CHUNK_HEADER = 49
const CHUNK_VERSION = 0x22222222
/** The save version since which properties carry their full type (game 1.2). */
const MIN_SAVE_VERSION = 53
/** More than a property's name and tag take, so a list's size can be read. */
const TAG_ROOM = 512

/**
 * Reads the unlocks from a save (`.sav`). Of the save's body, which inflates to hundreds of
 * MB, only the two lists are looked for by their property names: nothing else is parsed, so
 * neither other mods' objects nor most changes of the format matter. Throws when the file is
 * no save, too old, or lacks the lists.
 */
export function readSave(file: Uint8Array): SaveUnlocks {
  const start = file.findIndex((_, i) => CHUNK_TAG.every((b, k) => file[i + k] === b))
  if (start < 12) throw new Error('This is not a Satisfactory save: no compressed data in it')
  const version = new Bytes(file, 4).i32()
  if (version < MIN_SAVE_VERSION) {
    throw new Error(
      `This save is from an older game version (save version ${version}, needs ${MIN_SAVE_VERSION}): load it in the game, save it again and pick the new file`,
    )
  }
  const recipes = new ListFinder('mAvailableRecipes')
  const schematics = new ListFinder('mPurchasedSchematics')
  const at = new Bytes(file, start)
  while (at.pos < file.length && !(recipes.found && schematics.found)) {
    const chunk = inflateNext(at)
    recipes.add(chunk)
    schematics.add(chunk)
  }
  return { schematics: schematics.result(), recipes: recipes.result() }
}

/** The chunk at `at`, inflated; moves past it. */
function inflateNext(at: Bytes): Uint8Array {
  const where = at.pos
  const header = new Bytes(at.bytes(CHUNK_HEADER))
  const tagged = CHUNK_TAG.every((b) => header.u8() === b)
  if (!tagged || header.u32() !== CHUNK_VERSION) {
    throw new Error(`This save is damaged or of an unknown format: no chunk at byte ${where}`)
  }
  header.skip(9)
  const packed = Number(header.u64())
  const size = Number(header.u64())
  return unzlibSync(at.bytes(packed), { out: new Uint8Array(size) })
}

/** Finds one list of object references in the body, given piece by piece. */
class ListFinder {
  found: Set<string> | null = null
  private readonly property: string
  private readonly name: Uint8Array
  /** The body's end so far: the start of a name, or a list still growing. */
  private rest: Uint8Array = new Uint8Array()

  constructor(property: string) {
    this.property = property
    this.name = new TextEncoder().encode(`${property}\0`)
  }

  add(piece: Uint8Array) {
    if (this.found) return
    const data = new Uint8Array(this.rest.length + piece.length)
    data.set(this.rest)
    data.set(piece, this.rest.length)
    for (let i = indexOf(data, this.name, 0); i >= 0; i = indexOf(data, this.name, i + 1)) {
      const list = readList(data, i + this.name.length)
      if (list === 'cut') {
        this.rest = data.slice(i)
        return
      }
      if (list) {
        this.found = list
        this.rest = new Uint8Array()
        return
      }
    }
    this.rest = data.slice(-this.name.length)
  }

  result(): Set<string> {
    // a list right at the body's end has no room for a tag after it
    if (!this.found && this.rest.length > this.name.length) this.add(new Uint8Array(TAG_ROOM))
    if (!this.found) {
      throw new Error(`This save has no list of unlocks (${this.property}) the app can read`)
    }
    return this.found
  }
}

function indexOf(data: Uint8Array, what: Uint8Array, from: number): number {
  for (let i = data.indexOf(what[0] ?? 0, from); i >= 0; i = data.indexOf(what[0] ?? 0, i + 1)) {
    if (i + what.length > data.length) return -1
    if (what.every((b, k) => data[i + k] === b)) return i
  }
  return -1
}

/** The paths of the array of object references tagged at `pos`; `'cut'` when more data is needed, null when it is something else. */
function readList(data: Uint8Array, pos: number): Set<string> | 'cut' | null {
  if (data.length - pos < TAG_ROOM) return 'cut'
  const b = new Bytes(data, pos)
  // the type as a tree: ArrayProperty with one parameter, ObjectProperty, without any
  for (const [type, params] of [
    ['ArrayProperty\0', 1],
    ['ObjectProperty\0', 0],
  ] as const) {
    if (b.i32() !== type.length) return null
    if (String.fromCharCode(...b.bytes(type.length)) !== type || b.i32() !== params) return null
  }
  const size = b.i32()
  const flags = b.u8()
  if (flags & 1) b.skip(4) // array index
  if (flags & 2) b.skip(16) // property GUID
  if (b.pos + size > data.length) return 'cut'
  // each reference: the level (empty for classes), then `<package>.<class>_C`
  const paths = b.array(() => {
    b.string()
    return b.string()
  })
  return new Set(paths.map((p) => p.replace(/\.[^./]*$/, '').toLowerCase()))
}

/**
 * The progress a save stands for in `pack`: the highest tier with a milestone done, the
 * research done, and the alternates it can use. A plan knows only whole tiers, so `notYet`
 * lists the recipes that progress allows but the save hasn't unlocked. Throws when the save
 * and the game data don't belong together.
 */
export function progressFromSave(
  save: SaveUnlocks,
  pack: DataPack,
): { progress: Progress; notYet: Recipe[] } {
  const unlocks = pack.recipes.flatMap((r) => r.unlocks)
  if (!unlocks.some((u) => u.id)) {
    throw new Error(
      'This game data is from before the app could read saves: import your game folder again, or take a newer default',
    )
  }
  const has = (u: { id?: string }) => !!u.id && save.schematics.has(u.id.toLowerCase())
  const milestones = unlocks.filter((u) => u.kind === 'milestone' && has(u))
  if (!milestones.some((u) => u.tier === 0)) {
    throw new Error(
      'This save does not fit the game data: none of its starting milestones are in the save. Is it from a game with other mods?',
    )
  }
  const done = new Set(unlocks.filter(has).map((u) => u.name))
  const none: Progress = { tier: 0, research: false, researched: [], alternates: [] }
  const researched = withResearch(
    none,
    pack,
    researchList(pack)
      .map((e) => e.name)
      .filter((n) => done.has(n)),
    true,
  )
  const usable = (r: Recipe) =>
    save.recipes.has(r.id.toLowerCase()) || (!r.alternate && r.unlocks.some(has))
  const progress: Progress = {
    tier: Math.max(...milestones.map((u) => u.tier)),
    research: researched.length > 0,
    researched,
    alternates: withAlternates(
      none,
      pack,
      pack.recipes
        .filter((r) => r.alternate && r.machineIds.length > 0 && usable(r))
        .map((r) => r.id),
      true,
    ),
  }
  const notYet = pack.recipes.filter(
    (r) =>
      r.machineIds.length > 0 && r.unlocks.length > 0 && !usable(r) && allowedIn(r, progress, pack),
  )
  return { progress, notYet }
}
