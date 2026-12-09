import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { PACK_SCHEMA_VERSION, type DataPack } from './pack'

/** The hosted default game data, as `meta.json` describes it before anything is downloaded. */
export type DefaultMeta = {
  /** The pack's id: its export's `dataVersion`. */
  id: string
  publishedAt: number
  mods: string[]
  /** How many `data.<n>` parts hold it, and their size together. */
  parts: number
  bytes: number
  /** How many icons stand alone as `art.<n>`, for the welcome screen's backdrop. */
  art?: number
}

/** Cloudflare KV takes values up to 25 MiB. */
const PART_BYTES = 20 * 1024 * 1024
const PACK = 'pack.json'
const ICONS = 'icons'

/** A data pack and its icons as one zip, cut into parts small enough to store (docs/game-data.md). */
export function defaultParts(pack: DataPack, icons: ReadonlyMap<string, Uint8Array>) {
  const files: Record<string, Uint8Array> = { [PACK]: strToU8(JSON.stringify(pack)) }
  for (const [path, png] of icons) files[ICONS + path] = png
  const zip = zipSync(files, { level: 0 }) // PNGs don't shrink
  const parts: Uint8Array[] = []
  for (let at = 0; at < zip.length; at += PART_BYTES) parts.push(zip.subarray(at, at + PART_BYTES))
  // each building's and item's icon once more on its own: the welcome screen shows a few
  // before anything is downloaded
  const paths = new Set([...pack.machines, ...pack.items].map((x) => x.icon))
  const art = [...paths].flatMap((path) => icons.get(path ?? '') ?? [])
  const meta: DefaultMeta = {
    id: pack.source.dataVersion,
    publishedAt: Date.now(),
    mods: pack.mods,
    parts: parts.length,
    bytes: zip.length,
    art: art.length,
  }
  return { meta, parts, art }
}

/** The pack and icons back from their parts, in order. Throws when this app can't use them. */
export function readDefaultParts(parts: Uint8Array[]) {
  const zip = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    zip.set(p, at)
    at += p.length
  }
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(zip)
  } catch {
    throw new Error('The default game data did not arrive whole: try again.')
  }
  const json = files[PACK]
  if (!json) throw new Error(`The default game data has no ${PACK}`)
  // written by `pnpm default-data` from a DataPack, so only its version is checked
  const pack = JSON.parse(strFromU8(json)) as DataPack
  if (pack.schemaVersion !== PACK_SCHEMA_VERSION) {
    throw new Error(
      `The default game data is for another version of the app (schema ${pack.schemaVersion}, this app reads ${PACK_SCHEMA_VERSION}).`,
    )
  }
  const icons = new Map<string, Uint8Array>()
  for (const [name, png] of Object.entries(files)) {
    if (name.startsWith(ICONS + '/')) icons.set(name.slice(ICONS.length), png)
  }
  return { pack, icons }
}
