import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { loadKraken } from './kraken'
import { nodeFiles } from './node-files'
import { readPorts } from './ports'

// Reads the real install and compares with what a CUE4Parse prototype read from it
// (local-data/ports.json, never committed). Skipped unless SATISFACTORY_DIR is set.
const dir = process.env.SATISFACTORY_DIR
const ORACLE = 'local-data/ports.json'
type Old = { kind: string; name: string; dir: string; pos: number[]; yaw: number }

test.skipIf(!dir || !existsSync(ORACLE))(
  'ports match the prototype on the local install',
  { timeout: 600_000 },
  async () => {
    const oracle: Record<string, { ports: Old[] }> = JSON.parse(readFileSync(ORACLE, 'utf8'))
    const decompress = await loadKraken(readFileSync(new URL('./kraken.wasm', import.meta.url)))
    const t0 = performance.now()
    const { ports, mods, warnings } = await readPorts(
      nodeFiles(dir ?? ''),
      decompress,
      Object.keys(oracle),
    )
    console.log(
      `read ${ports.size} buildings in ${Math.round(performance.now() - t0)} ms; ${mods.length} mods`,
    )
    const diffs: string[] = [...warnings]
    for (const [id, { ports: old }] of Object.entries(oracle)) {
      const ours = ports.get(id)
      if (!ours) continue
      const want = old.filter((p) => p.kind !== 'power')
      if (want.length !== ours.length)
        diffs.push(`${id}: ${ours.length} ports, prototype ${want.length}`)
      for (const w of want) {
        const p = ours.find((o) => o.name === w.name)
        const dir =
          { FCD_INPUT: 'in', FCD_OUTPUT: 'out', PCT_CONSUMER: 'in', PCT_PRODUCER: 'out' }[w.dir] ??
          'any'
        const yaw =
          p && (Math.round((Math.atan2(p.facing.y, p.facing.x) * 180) / Math.PI) + 360) % 360
        const far =
          p &&
          [p.position.x, p.position.y, p.position.z].some(
            (v, i) => Math.abs(v - (w.pos[i] ?? 0)) > 0.051,
          )
        // the prototype turned ports by yaw alone: its yaw means nothing for a port facing up or down
        const level = p && Math.abs(p.facing.z) < 1e-6
        if (!p || p.kind !== w.kind || p.direction !== dir || far || (level && yaw !== w.yaw)) {
          diffs.push(`${id} ${w.name}: ${JSON.stringify(p)} vs ${JSON.stringify(w)}`)
        }
      }
    }
    console.log(diffs.join('\n'))
    expect(diffs).toEqual([])
  },
)
