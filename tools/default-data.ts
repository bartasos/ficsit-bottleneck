// Makes the default game data (docs/game-data.md#default-game-data) from a Satisfactory
// install: KModelerExporter's export and the buildings' ports, as the app's own import does,
// written as one file for `wrangler kv bulk put`. Run by `pnpm default-data <game folder>`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultParts } from '../src/core/default-data'
import { openFolder } from '../src/core/import/game-files/folder'
import { loadKraken } from '../src/core/import/game-files/kraken'
import { nodeFiles } from '../src/core/import/game-files/node-files'
import { importKdata } from '../src/core/import/kdata'

const OUT = 'local-data/default-data.json'

export async function main(dir: string | undefined) {
  if (!dir) throw new Error('Usage: pnpm default-data "<the folder Satisfactory is installed in>"')
  const kdata = join(dir, 'FactoryGame/KMods/ModelerExport/ProductionModeler.kdata')
  if (!existsSync(kdata)) {
    throw new Error(
      `${kdata} is missing: type /modeler-generate in game chat, then run this again.`,
    )
  }
  const wasm = readFileSync('src/core/import/game-files/kraken.wasm')
  const folder = await openFolder(nodeFiles(dir), await loadKraken(wasm))
  const { pack: exported, icons, warnings } = importKdata(readFileSync(kdata), folder.data)
  const ports = await folder.ports(exported.machines.map((m) => m.id))
  const read = { ports: ports.ports, warnings: [...folder.warnings, ...ports.warnings] }
  const machines = exported.machines.map((m) => ({ ...m, ports: read.ports.get(m.id) }))
  const { meta, parts, art } = defaultParts({ ...exported, machines }, icons)

  const binary = (key: string, value: Uint8Array) => ({
    key,
    value: Buffer.from(value).toString('base64'),
    base64: true,
  })
  const entries = [
    { key: 'meta.json', value: JSON.stringify(meta) },
    ...parts.map((part, i) => binary(`data.${i}`, part)),
    ...art.map((png, i) => binary(`art.${i}`, png)),
  ]
  mkdirSync('local-data', { recursive: true })
  writeFileSync(OUT, JSON.stringify(entries))

  for (const w of [...warnings, ...read.warnings]) console.warn(`Warning: ${w}`)
  const withPorts = machines.filter((m) => m.ports?.length).length
  console.log(
    [
      `${OUT} written: ${exported.items.length} items, ${exported.recipes.length} recipes, ` +
        `${machines.length} buildings (${withPorts} with ports), ${icons.size} icons`,
      `${(meta.bytes / 1024 / 1024).toFixed(1)} MB in ${meta.parts} part(s), ${art.length} icons on their own · ${meta.mods.join(', ')}`,
      'Publish it with: pnpm default-data:publish',
    ].join('\n'),
  )
}
