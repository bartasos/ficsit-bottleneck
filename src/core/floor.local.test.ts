import loadHighs from 'highs'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { buildList } from './build-list'
import { factoryLayout, floorStages, type Factory } from './factory'
import { chainGraph, linesAt } from './graph'
import { loadKraken } from './import/game-files/kraken'
import { nodeFiles } from './import/game-files/node-files'
import { readPorts } from './import/game-files/ports'
import { importKdata } from './import/kdata'
import { rowLayout, type Row, type RowLine } from './layout'
import type { Port } from './pack'
import { planChain } from './planner'

// Lays out the Modular Engine plan (5/min, tier 6, no research) from the real export and
// install, and prints what docs/floor-plan.md measures. Skipped unless SATISFACTORY_DIR is
// set and local-data/ holds the export; the ports read are kept in local-data/ to save time.
const dir = process.env.SATISFACTORY_DIR
const KDATA = 'local-data/ProductionModeler.kdata'
const PORTS = 'local-data/ports-read.json'

// where the UI draws a line a level up (RowShape's drawnY), so belts meet it there
const lineY = (l: RowLine) => l.y + Math.sign(l.y || 1) * l.level * (12 / 0.07)

/** Lifts where a connection changes level between row edges, and at row edges. */
function lifts(f: Factory) {
  let inner = 0
  let edges = 0
  for (const b of f.belts.filter((b) => b.line === 0)) {
    b.levels.forEach((l, i) => i && l !== b.levels[i - 1] && inner++)
    if (b.levels[0]) edges++
    if (b.levels.at(-1)) edges++
  }
  return { inner, edges }
}

test.skipIf(!dir || !existsSync(KDATA))(
  'the Modular Engine floor',
  { timeout: 600_000 },
  async () => {
    const { pack: exported } = importKdata(readFileSync(KDATA))
    const ids = exported.machines.map((m) => m.id)
    if (!existsSync(PORTS)) {
      const wasm = readFileSync(new URL('./import/game-files/kraken.wasm', import.meta.url))
      const { ports } = await readPorts(nodeFiles(dir ?? ''), await loadKraken(wasm), ids)
      writeFileSync(PORTS, JSON.stringify(Object.fromEntries(ports)))
    }
    const ports: Record<string, Port[]> = JSON.parse(readFileSync(PORTS, 'utf8'))
    const pack = {
      ...exported,
      machines: exported.machines.map((m) => ({ ...m, ports: ports[m.id] })),
    }
    const engine = pack.items.find((i) => i.name === 'Modular Engine')
    if (!engine) throw new Error('no Modular Engine in the export')
    const tier = 6
    const plan = planChain(await loadHighs(), pack, {
      resources: [],
      targets: [{ itemId: engine.id, kind: 'fixed', ratePerMin: 5 }],
      tier,
      research: false,
    })
    const graph = chainGraph(plan, pack, tier)
    const items = new Map(pack.items.map((i) => [i.id, i]))
    const machines = new Map(pack.machines.map((m) => [m.id, m]))
    const linesOf = linesAt(pack, tier)
    const rows = new Map<string, Row>()
    for (const n of graph.nodes) {
      if (n.kind !== 'recipe') continue
      const row = rowLayout(n, machines.get(n.recipe.machineIds[0] ?? ''), items, linesOf)
      if (!('reason' in row)) rows.set(n.id, row)
    }
    const stages = floorStages(graph, rows)
    const t0 = performance.now()
    const f = factoryLayout(graph, rows, { lineY, stages })
    const ms = Math.round(performance.now() - t0)
    const high = (b: Factory['belts'][number]) => Math.max(...b.levels)
    const firsts = f.belts.filter((b) => b.line === 0)
    console.log({
      rows: rows.size,
      connections: graph.edges.length,
      size: `${f.width / 100} × ${f.height / 100} m`,
      crossings: f.crossings.length,
      clashes: new Set(f.clashes.map((c) => `${c.x},${c.y}`)).size,
      lifts: f.lifts.length,
      ...lifts(f),
      floor: firsts.filter((b) => high(b) === 0).length,
      level3: firsts.filter((b) => high(b) === 3).length,
      level4: firsts.filter((b) => high(b) === 4).length,
      joints: f.joints.length,
      stacks: f.stacks.map((s) => s.levels.length).join(' '),
      ms,
    })
    const build = buildList(f, pack, items, linesOf)
    const name = (id: string) => items.get(id)?.name ?? id
    console.log(build.entries.map((e) => `${e.name}: ${e.count} · ${Math.ceil(e.length / 100)} m`))
    console.log(build.cost.map((c) => `${name(c.itemId)} ${c.amount}`).join(', '))
    expect(f.belts.length).toBeGreaterThan(0)
  },
)
