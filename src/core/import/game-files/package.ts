import { Bytes, LATIN1, must, UTF16 } from './bytes'
import { CHUNK, chunkType, readChunk, type Mount } from './io-store'
import type { Decompress } from './kraken'

/** `FPackageObjectIndex`: an export of the same package, a native object, an export of another package, or nothing. */
export type ObjectIndex =
  | { kind: 'export'; index: number }
  | { kind: 'script'; id: bigint }
  | { kind: 'import'; pkg: number; hash: number }
  | { kind: 'null' }

export type Export = {
  name: string
  outer: ObjectIndex
  class: ObjectIndex
  super: ObjectIndex
  publicHash: bigint
  /** The export's serialized properties and native data. */
  data: Uint8Array
}

/** A cooked package in Unreal Engine 5.6's Zen format. */
export type Package = {
  name: string
  names: string[]
  imports: ObjectIndex[]
  exports: Export[]
  /** Public export hashes the imports point into, by `hash`. */
  importedHashes: bigint[]
  /** Names of the packages the imports point into, by `pkg`. */
  importedPackages: string[]
}

const UNVERSIONED_PROPERTIES = 0x2000
const PROPERTY_TAG_COMPLETE_TYPE_NAME = 1012
const INDEX_BITS = (1n << 62n) - 1n

function objectIndex(v: bigint): ObjectIndex {
  if (v === 0xffffffffffffffffn) return { kind: 'null' }
  const type = Number(v >> 62n)
  if (type === 0) return { kind: 'export', index: Number(v & INDEX_BITS) }
  if (type === 1) return { kind: 'script', id: v }
  return { kind: 'import', pkg: Number((v & INDEX_BITS) >> 32n), hash: Number(v & 0xffffffffn) }
}

/** An `FNameBatch`: hashes, then a 2-byte length header per name, then the strings. */
function readNameBatch(b: Bytes): string[] {
  const count = b.u32()
  if (count === 0) return []
  b.skip(4 + 8 + count * 8) // string bytes, hash version, hashes
  const headers = b.array((x) => [x.u8(), x.u8()] as const, count)
  return headers.map(([hi, lo]) => {
    const len = ((hi & 0x7f) << 8) | lo
    if (!(hi & 0x80)) return LATIN1.decode(b.bytes(len))
    if (b.pos % 2) b.skip(1)
    return UTF16.decode(b.bytes(len * 2))
  })
}

/** An `FMappedName`: index into a name batch, and the number Unreal appends as `_n-1`. */
function mappedName(b: Bytes, names: string[]): string {
  const index = b.u32() & 0x3fffffff
  const number = b.u32()
  const name = must(names[index], `name ${index}`)
  return number ? `${name}_${number - 1}` : name
}

export function readPackage(data: Uint8Array): Package {
  const b = new Bytes(data)
  const versioned = b.u32() !== 0
  const headerSize = b.u32()
  const nameAt = b.skip(8)
  const flags = b.u32()
  b.skip(4) // cooked header size
  const hashesAt = b.i32()
  const importsAt = b.i32()
  const exportsAt = b.i32()
  b.skip(12) // export bundle entries, dependency bundle headers and entries
  const importedNamesAt = b.i32()
  if (versioned) {
    b.skip(8) // Zen and UE4 versions
    const ue5 = b.i32()
    // older engines write property tags without their full type name
    if (ue5 < PROPERTY_TAG_COMPLETE_TYPE_NAME)
      throw new Error(`package version ${ue5} is not supported`)
    b.skip(4) // licensee version
    b.skip(b.i32() * 20) // custom versions
  }
  // Unreal Engine 5.6 adds the Verse cell import and export maps, both empty here
  const cellImportsAt = b.i32()
  b.skip(4)
  const names = readNameBatch(b)
  const name = mappedName(new Bytes(data, nameAt), names)
  // the game cooks with tagged properties; unversioned ones would need the .usmap to read
  if (flags & UNVERSIONED_PROPERTIES) throw new Error(`${name} has unversioned properties`)

  const importedHashes = new Bytes(data, hashesAt).array((x) => x.u64(), (importsAt - hashesAt) / 8)
  const imports = new Bytes(data, importsAt).array(
    (x) => objectIndex(x.u64()),
    (exportsAt - importsAt) / 8,
  )
  const exports: Export[] = new Bytes(data, exportsAt).array(
    (x) => {
      const at = headerSize + Number(x.u64()) // export data follows the header
      const size = Number(x.u64())
      const exportName = mappedName(x, names)
      const outer = objectIndex(x.u64())
      const cls = objectIndex(x.u64())
      const parent = objectIndex(x.u64())
      x.skip(8) // template
      const publicHash = x.u64()
      x.skip(8) // object and filter flags
      const exportData = data.subarray(at, at + size)
      return { name: exportName, outer, class: cls, super: parent, publicHash, data: exportData }
    },
    (cellImportsAt - exportsAt) / 72,
  )
  const importedPackages = importedNamesAt ? readNameBatch(new Bytes(data, importedNamesAt)) : []
  return { name, names, imports, exports, importedHashes, importedPackages }
}

/** Native classes and their packages, by id: `/Script/FactoryGame.FGFactoryConnectionComponent`. */
export function readScriptObjects(data: Uint8Array): Map<bigint, string> {
  const b = new Bytes(data)
  const names = readNameBatch(b)
  const entries = b.array((x) => ({
    name: mappedName(x, names),
    id: x.u64(),
    outer: x.u64(),
    cdo: x.u64(),
  }))
  const byId = new Map(entries.map((e) => [e.id, e]))
  const paths = new Map<bigint, string>()
  const path = (id: bigint): string => {
    const known = paths.get(id)
    if (known !== undefined) return known
    const e = must(byId.get(id), `script object ${id}`)
    const outer = objectIndex(e.outer).kind === 'null' ? null : byId.get(e.outer)
    const out = outer ? `${path(e.outer)}${outer.outer === NULL ? '.' : ':'}${e.name}` : e.name
    paths.set(id, out)
    return out
  }
  for (const e of entries) path(e.id)
  return paths
}

const NULL = 0xffffffffffffffffn

/** A reference in export data (`FPackageIndex`): negative is an import, positive an export, 0 none. */
export type Ref = { ref: number }
export type Value = boolean | number | string | Ref | Value[] | { [key: string]: Value }
export type Props = { [name: string]: Value }

/** Opens packages across the mount, caching them, and reads what their exports hold. */
export class Loader {
  private readonly packages = new Map<string, Promise<Package | null>>()
  private readonly mount: Mount
  private readonly decompress: Decompress
  readonly script: Map<bigint, string>

  private constructor(mount: Mount, decompress: Decompress, script: Map<bigint, string>) {
    this.mount = mount
    this.decompress = decompress
    this.script = script
  }

  static async open(mount: Mount, decompress: Decompress): Promise<Loader> {
    const global = mount.containers.find((c) => c.name.endsWith('global.utoc'))
    const entry = global?.offsets.findIndex((_, i) => chunkType(global, i) === CHUNK.scriptObjects)
    if (!global || entry === undefined || entry < 0)
      throw new Error('global.utoc has no script objects')
    const script = readScriptObjects(await readChunk(global, entry, decompress))
    return new Loader(mount, decompress, script)
  }

  /** A package by name (`/Game/…`), or null when no container has it. */
  package(name: string): Promise<Package | null> {
    const key = name.toLowerCase()
    let p = this.packages.get(key)
    if (!p) {
      p = this.load(key)
      this.packages.set(key, p)
    }
    return p
  }

  private async load(key: string): Promise<Package | null> {
    const id = this.mount.paths.get(key)
    const where = id === undefined ? undefined : this.mount.packages.get(id)
    if (!where) return null
    return readPackage(await readChunk(where.container, where.entry, this.decompress))
  }

  /** Where an object index leads: an export of a loaded package, or a native object's path. */
  async resolve(
    pkg: Package,
    index: ObjectIndex,
  ): Promise<{ pkg: Package; index: number } | { script: string } | null> {
    switch (index.kind) {
      case 'null':
        return null
      case 'export':
        return { pkg, index: index.index }
      case 'script': {
        const script = this.script.get(index.id)
        return script === undefined ? null : { script }
      }
      case 'import': {
        const target = await this.package(
          must(pkg.importedPackages[index.pkg], `${pkg.name} import`),
        )
        const hash = must(pkg.importedHashes[index.hash], `${pkg.name} export hash`)
        const found = target?.exports.findIndex((e) => e.publicHash === hash) ?? -1
        return target && found >= 0 ? { pkg: target, index: found } : null
      }
    }
  }

  /** What a reference in export data points to, as an object index of the package. */
  static refIndex(pkg: Package, ref: number): ObjectIndex {
    if (ref === 0) return { kind: 'null' }
    if (ref > 0) return { kind: 'export', index: ref - 1 }
    return must(pkg.imports[-ref - 1], `${pkg.name} import ${-ref - 1}`)
  }
}

/** A property's type as its tag spells it: `ArrayProperty(StructProperty(Vector(/Script/CoreUObject)))`. */
type TypeName = { name: string; inner: TypeName[] }

const ARRAY_INDEX = 0x01
const GUID = 0x02
const EXTENSIONS = 0x04
const NATIVE = 0x08
const BOOL_TRUE = 0x10
const OVERRIDABLE = 0x02

/**
 * The tagged properties an export's data starts with, as Unreal Engine 5.4 and later write
 * them. Each tag gives its size, so a property of a type not read here is skipped, not fatal.
 */
export function readProperties(names: string[], data: Uint8Array): Props {
  const b = new Bytes(data)
  if (b.u8() & OVERRIDABLE) b.skip(1) // serialization control, override operation
  return new PropertyReader(names, b).tagged()
}

class PropertyReader {
  private readonly names: string[]
  private readonly b: Bytes

  constructor(names: string[], b: Bytes) {
    this.names = names
    this.b = b
  }

  private name = () => mappedName(this.b, this.names)

  private typeName(): TypeName {
    const name = this.name()
    const inner: TypeName[] = []
    for (let n = this.b.i32(); n > 0; n--) inner.push(this.typeName())
    return { name, inner }
  }

  tagged(): Props {
    const b = this.b
    const out: Props = {}
    for (;;) {
      const name = this.name()
      if (name === 'None') return out
      const type = this.typeName()
      const size = b.i32()
      const flags = b.u8()
      const index = flags & ARRAY_INDEX ? b.i32() : 0
      if (flags & GUID) b.skip(16)
      if (flags & EXTENSIONS && b.u8() & OVERRIDABLE) b.skip(2) // operation, experimental logic
      const end = b.pos + size
      let value: Value | undefined
      try {
        value =
          type.name === 'BoolProperty'
            ? (flags & BOOL_TRUE) !== 0
            : this.value(type, (flags & NATIVE) !== 0)
      } catch {
        value = undefined // a struct in an array that turned out native: skipped like any unread type
      }
      b.pos = end
      if (value !== undefined) out[index ? `${name}[${index}]` : name] = value
    }
  }

  /**
   * A value, or undefined for a type not read here (the caller skips it by the tag's size).
   * `native` is the tag's word on a struct; inside an array there is no tag to say it.
   */
  private value(t: TypeName, native?: boolean): Value | undefined {
    const b = this.b
    switch (t.name) {
      case 'BoolProperty':
        return b.u8() !== 0
      case 'ByteProperty':
        // with an enum, the enumerator's name
        return t.inner.length ? this.name() : b.u8()
      case 'EnumProperty':
      case 'NameProperty':
        return this.name()
      case 'IntProperty':
        return b.i32()
      case 'FloatProperty':
        return b.f32()
      case 'ObjectProperty':
      case 'ClassProperty':
        return { ref: b.i32() }
      case 'StructProperty':
        return this.struct(must(t.inner[0], 'struct type').name, native)
      case 'ArrayProperty': {
        const inner = must(t.inner[0], 'array type')
        const out: Value[] = []
        for (let n = b.i32(); n > 0; n--) {
          const v = this.value(inner)
          if (v === undefined) return undefined
          out.push(v)
        }
        return out
      }
      default:
        return undefined
    }
  }

  // ponytail: only the types ports need; add one here when a reader needs more
  private struct(name: string, native?: boolean): Value | undefined {
    const b = this.b
    if (name === 'Vector') return { X: b.f64(), Y: b.f64(), Z: b.f64() }
    if (name === 'Rotator') return { Pitch: b.f64(), Yaw: b.f64(), Roll: b.f64() }
    if (name === 'RichCurveKey') {
      b.skip(3) // interpolation, tangent and tangent weight modes
      const key = { Time: b.f32(), Value: b.f32() }
      b.skip(16) // arrive and leave tangents with their weights
      return key
    }
    return native ? undefined : this.tagged()
  }
}
