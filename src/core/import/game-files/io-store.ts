import { Bytes, LATIN1, must } from './bytes'
import type { Decompress } from './kraken'

/** A file of the picked game folder: its path inside the folder, read in ranges. */
export type GameFile = {
  path: string
  size: number
  read(offset: number, length: number): Promise<Uint8Array>
}

/** Unreal's `EIoChunkType`, the ones read here. */
export const CHUNK = { exportBundle: 1, scriptObjects: 5, containerHeader: 6 } as const

type Block = { offset: number; compressed: number; raw: number; method: number }

/** An IoStore container: a `.utoc` table of contents and the `.ucas` its blocks live in. */
export type Container = {
  name: string
  /** 12 bytes per entry: id (8, little-endian), index (2, big-endian), padding, type. */
  chunkIds: Uint8Array
  offsets: number[]
  lengths: number[]
  blockSize: number
  blocks: Block[]
  methods: string[]
  cas: GameFile
  /** Paths of the directory index, without the `../../../` mount prefix, to entry. */
  files: Map<string, number>
}

const MAGIC = '-==--==--==--==-'
const ENCRYPTED = 2
const SIGNED = 4
const INDEXED = 8
const NONE = 0xffffffff

/** Parses a `.utoc` (TOC version 5 or later, as Unreal Engine 5 writes it). */
export function readToc(name: string, utoc: Uint8Array, cas: GameFile): Container {
  const b = new Bytes(utoc)
  if (LATIN1.decode(b.bytes(16)) !== MAGIC) throw new Error(`${name} is not an IoStore TOC`)
  const version = b.u8()
  if (version < 5) throw new Error(`${name}: TOC version ${version} is not supported`)
  b.skip(3)
  const headerSize = b.u32()
  const entries = b.u32()
  const blockCount = b.u32()
  const blockEntrySize = b.u32()
  const methodCount = b.u32()
  const methodLength = b.u32()
  const blockSize = b.u32()
  const directorySize = b.u32()
  const partitions = b.u32()
  b.skip(8 + 16) // container id, encryption key guid
  const flags = b.u8()
  b.skip(3)
  const seeds = b.u32()
  b.skip(8) // partition size
  const withoutHash = b.u32()
  if (flags & ENCRYPTED) throw new Error(`${name} is encrypted`)
  if (partitions > 1) throw new Error(`${name} is split into ${partitions} files`)
  if (blockEntrySize !== 12) throw new Error(`${name}: blocks of ${blockEntrySize} bytes`)

  b.pos = headerSize
  const chunkIds = b.bytes(entries * 12)
  const offsets: number[] = []
  const lengths: number[] = []
  for (let i = 0; i < entries; i++) {
    offsets.push(bigEndian40(b))
    lengths.push(bigEndian40(b))
  }
  b.skip((seeds + withoutHash) * 4)
  const blocks = b.array(
    (x) => ({
      offset: x.u32() + x.u8() * 2 ** 32,
      compressed: x.u16() + x.u8() * 2 ** 16,
      raw: x.u16() + x.u8() * 2 ** 16,
      method: x.u8(),
    }),
    blockCount,
  )
  const methods = b.array(
    (x) => LATIN1.decode(x.bytes(methodLength)).replace(/\0+$/, ''),
    methodCount,
  )
  if (flags & SIGNED) {
    const hashSize = b.i32()
    b.skip(hashSize * 2 + blockCount * 20)
  }
  const files =
    flags & INDEXED && directorySize
      ? readDirectory(b.bytes(directorySize))
      : new Map<string, number>()
  return { name, chunkIds, offsets, lengths, blockSize, blocks, methods, cas, files }
}

/** Entry offsets and lengths are 40-bit and big-endian, unlike the rest of the TOC. */
function bigEndian40(b: Bytes): number {
  let n = 0
  for (let i = 0; i < 5; i++) n = n * 256 + b.u8()
  return n
}

function readDirectory(data: Uint8Array): Map<string, number> {
  const b = new Bytes(data)
  const mount = b.string().replace(/^(\.\.\/)+/, '')
  const dirs = b.array((x) => ({ name: x.u32(), child: x.u32(), sibling: x.u32(), file: x.u32() }))
  const files = b.array((x) => ({ name: x.u32(), next: x.u32(), entry: x.u32() }))
  const strings = b.array((x) => x.string())
  const out = new Map<string, number>()
  const walk = (index: number, path: string) => {
    const dir = must(dirs[index], `directory ${index}`)
    for (let f = dir.file; f !== NONE;) {
      const file = must(files[f], `file ${f}`)
      out.set(path + must(strings[file.name], `name ${file.name}`), file.entry)
      f = file.next
    }
    for (let c = dir.child; c !== NONE;) {
      const child = must(dirs[c], `directory ${c}`)
      walk(c, `${path}${must(strings[child.name], `name ${child.name}`)}/`)
      c = child.sibling
    }
  }
  if (dirs.length) walk(0, mount)
  return out
}

export const chunkType = (c: Container, entry: number) =>
  must(c.chunkIds[entry * 12 + 11], `${c.name} chunk ${entry}`)

/** The 64-bit id of an entry's chunk: for a package's chunks, the package id. */
export function chunkId(c: Container, entry: number): bigint {
  const at = c.chunkIds.byteOffset + entry * 12
  return new DataView(c.chunkIds.buffer).getBigUint64(at, true)
}

/** Reads one chunk, expanding the blocks it spans. */
export async function readChunk(
  c: Container,
  entry: number,
  decompress: Decompress,
): Promise<Uint8Array> {
  const offset = must(c.offsets[entry], `${c.name} entry ${entry}`)
  const length = must(c.lengths[entry], `${c.name} entry ${entry}`)
  const first = Math.floor(offset / c.blockSize)
  const last = Math.floor((offset + length - 1) / c.blockSize)
  const firstBlock = must(c.blocks[first], `${c.name} block ${first}`)
  const lastBlock = must(c.blocks[last], `${c.name} block ${last}`)
  // a chunk's blocks lie one after another in the .ucas: one read for all of them
  const span = await c.cas.read(
    firstBlock.offset,
    lastBlock.offset + lastBlock.compressed - firstBlock.offset,
  )
  const out = new Uint8Array((last - first + 1) * c.blockSize)
  let pos = 0
  for (let i = first; i <= last; i++) {
    const block = must(c.blocks[i], `${c.name} block ${i}`)
    const at = block.offset - firstBlock.offset
    const src = span.subarray(at, at + block.compressed)
    if (block.method === 0) out.set(src.subarray(0, block.raw), pos)
    else if (c.methods[block.method - 1] === 'Oodle') out.set(decompress(src, block.raw), pos)
    else throw new Error(`${c.name}: compression ${c.methods[block.method - 1]} is not supported`)
    pos += block.raw
  }
  const start = offset - first * c.blockSize
  return out.subarray(start, start + length)
}

/** Every container of the game and its mods, with lookups across them. */
export type Mount = {
  containers: Container[]
  /** Package id to the container entry of its export bundle. */
  packages: Map<bigint, { container: Container; entry: number }>
  /** Package name (`/game/…`, `/klib/…`) to package id, lower case: Unreal's names ignore case. */
  paths: Map<string, bigint>
  /** Mods installed in the folder, by their `.uplugin` name. */
  mods: string[]
}

const GLOBAL = 'FactoryGame/Content/Paks/global.utoc'

/** Opens the containers in a picked folder: the game's root or any folder above it. */
export async function mount(files: GameFile[]): Promise<Mount> {
  const global = files.find((f) => f.path.endsWith(GLOBAL))
  if (!global) {
    const picked = files[0]?.path.split('/')[0] ?? ''
    throw new Error(
      `No Satisfactory install in the folder you picked (“${picked}”, ${files.length} files): ${GLOBAL} is missing. Pick the folder Steam or Epic installed the game to.`,
    )
  }
  const root = global.path.slice(0, -GLOBAL.length)
  const inGame = files.filter((f) => f.path.startsWith(root))
  const byPath = new Map(inGame.map((f) => [f.path.slice(root.length), f]))
  const containers: Container[] = []
  for (const [path, utoc] of byPath) {
    if (!path.endsWith('.utoc') || !/^FactoryGame\/(Content|Mods)\//.test(path)) continue
    const cas = byPath.get(path.replace(/\.utoc$/, '.ucas'))
    if (!cas) throw new Error(`${path} has no .ucas beside it`)
    containers.push(readToc(path, await utoc.read(0, utoc.size), cas))
  }

  const packages = new Map<bigint, { container: Container; entry: number }>()
  const paths = new Map<string, bigint>()
  for (const container of containers) {
    for (let entry = 0; entry < container.offsets.length; entry++) {
      if (chunkType(container, entry) === CHUNK.exportBundle) {
        packages.set(chunkId(container, entry), { container, entry })
      }
    }
    for (const [path, entry] of container.files) {
      const name = packageName(path)
      if (name && chunkType(container, entry) === CHUNK.exportBundle) {
        paths.set(name.toLowerCase(), chunkId(container, entry))
      }
    }
  }
  const mods = [...byPath.keys()]
    .map((p) => /^FactoryGame\/Mods\/(?:GameFeatures\/)?([^/]+)\/\1\.uplugin$/.exec(p)?.[1])
    .filter((m) => m !== undefined)
    .sort()
  return { containers, packages, paths, mods }
}

/** The package name a container file path stands for, or null for other files. */
export function packageName(path: string): string | null {
  const m =
    /^FactoryGame\/Content\/(.+)\.(?:uasset|umap)$/.exec(path) ??
    /^FactoryGame\/Mods\/(?:GameFeatures\/)?([^/]+)\/Content\/(.+)\.(?:uasset|umap)$/.exec(path)
  if (!m) return null
  return m.length === 2 ? `/Game/${m[1]}` : `/${m[1]}/${m[2]}`
}
