<script lang="ts">
  import { buildList, type BuildEntry } from '../core/build-list'
  import { canWriteLayouts, rowFile } from '../core/layout-file'
  import { linesAt, type ChainGraph, type ChainNode } from '../core/graph'
  import { factoryLayout, floorStages, type Floor, type Place } from '../core/factory'
  import { ATTACHMENT, FOUNDATION, LEVEL, rowLayout, type Row, type RowLine } from '../core/layout'
  import type { LoadedPack } from '../state.svelte'
  import { download } from './download'
  import FactoryFloor from './FactoryFloor.svelte'
  import { linesLabel, metres, percent, rate } from './format'
  import Icon from './Icon.svelte'
  import RowShape, { code, drawnY, px, SCALE } from './RowShape.svelte'

  /**
   * `graph`: the chain recipe by recipe, without modules. `floor`: the parts moved by hand,
   * changed through `onmove`; `built`: the build list's entries ticked, through `onbuilt`;
   * `design`: the finished building's seed, through `ondesign`; `oneFloor`: whether it keeps
   * the floor plan's one floor, through `ononefloor`.
   */
  type Props = {
    graph: ChainGraph
    data: LoadedPack
    tier: number
    floor: Floor | null
    onmove: (floor: Floor | null) => void
    built: string[]
    onbuilt: (built: string[]) => void
    design: number | null
    ondesign: (design: number) => void
    oneFloor: boolean
    ononefloor: (oneFloor: boolean) => void
  }
  let {
    graph,
    data,
    tier,
    floor,
    onmove,
    built,
    onbuilt,
    design,
    ondesign,
    oneFloor,
    ononefloor,
  }: Props = $props()

  type RecipeNode = Extract<ChainNode, { kind: 'recipe' }>
  const machineOf = (n: RecipeNode) => data.index.machines.get(n.recipe.machineIds[0] ?? '')
  const building = (n: RecipeNode) => machineOf(n)?.name ?? '?'
  const linesOf = $derived(linesAt(data.pack, tier))
  const rows = $derived(
    graph.nodes
      .filter((n): n is RecipeNode => n.kind === 'recipe')
      .sort(
        (a, b) =>
          building(a).localeCompare(building(b)) || a.recipe.name.localeCompare(b.recipe.name),
      )
      .map((node) => ({
        node,
        machine: machineOf(node),
        row: rowLayout(node, machineOf(node), data.index.items, linesOf),
      })),
  )
  const laidOut = $derived(
    new Map(rows.flatMap(({ node, row }) => ('reason' in row ? [] : [[node.id, row] as const]))),
  )
  const reasons = $derived(
    new Map(
      rows.flatMap(({ node, row }) => ('reason' in row ? [[node.id, row.reason] as const] : [])),
    ),
  )
  // dagre's stages once per chain: a part moved by hand only routes the belts again
  const stages = $derived(floorStages(graph, laidOut))
  const factory = $derived(factoryLayout(graph, laidOut, { lineY: drawnY, floor, stages }))
  // the building has heights, so its belts meet the rows' lines where they are, not where
  // the drawing from above moves them
  const standing = $derived(factoryLayout(graph, laidOut, { floor, stages }))
  const preview = (id: string, place: Place) =>
    factoryLayout(graph, laidOut, {
      lineY: drawnY,
      floor: { ...floor, [id]: place },
      stages,
      quick: true,
    })
  const size = $derived(`${metres(factory.width)} × ${metres(factory.height)}`)
  const foundations = $derived(`${factory.width / FOUNDATION} × ${factory.height / FOUNDATION}`)
  const crossings = $derived(
    {
      0: 'none cross on one level',
      1: 'two cross on one level in one place, marked with a ring',
    }[factory.crossings.length] ??
      `on one level they cross in ${factory.crossings.length} places, each marked with a ring`,
  )
  const clashes = $derived.by(() => {
    const n = new Set(factory.clashes.map((c) => `${c.x},${c.y}`)).size
    return !n
      ? ''
      : n === 1
        ? '; a lift stands in another belt’s way, marked with a dashed ring'
        : `; ${n} lifts stand in another belt’s way, each marked with a dashed ring`
  })
  const stacked = $derived.by(() => {
    const high = Math.max(0, ...factory.belts.flatMap((b) => b.levels)) + 1
    const lifts = factory.lifts.length === 1 ? 'one lift' : `${factory.lifts.length} lifts`
    return high > 1 ? `stacked up to ${high} high, 2 m apart (${lifts})` : 'all on the floor'
  })
  const joints = $derived(
    factory.joints.length === 1
      ? 'with one splitter or merger where a line feeds or takes several'
      : `with ${factory.joints.length || 'no'} splitters and mergers where lines feed or take several`,
  )
  // a hand-drawn chain may hold one plan several times
  const embeds = $derived([
    ...new Set(graph.nodes.flatMap((n) => (n.kind === 'plan' ? [n.run.embed.name] : []))),
  ])
  const alone = $derived(
    [...laidOut.values()].reduce((n, r) => n + r.foundations.x * r.foundations.y, 0),
  )
  const noFootprints = $derived(!data.pack.machines.some((m) => m.footprint))
  const noPorts = $derived(!data.pack.machines.some((m) => m.ports))
  let tab = $state<'factory' | 'building' | 'rows' | 'build'>('factory')
  const build = $derived(buildList(factory, data.pack, data.index.items, linesOf))
  const done = $derived(build.entries.filter((e) => built.includes(e.key)).length)
  const tick = (key: string) =>
    onbuilt(built.includes(key) ? built.filter((k) => k !== key) : [...built, key])
  const amount = (e: BuildEntry) => {
    const length = metres(Math.ceil(e.length / 100) * 100)
    if (e.key.startsWith('lift')) return `${e.count.toLocaleString('en')} · ${length}`
    return e.length ? length : e.count.toLocaleString('en')
  }

  const writable = $derived(canWriteLayouts(data.pack))

  // room for the line letters
  const MARGIN = px(18)
  function view(row: Row) {
    const out = row.lines.map((l) => drawnY(l) + Math.sign(l.y) * ATTACHMENT[l.kind])
    const ys = row.fold ? [...out, ...out.map((y) => (row.fold?.y ?? 0) - y)] : out
    const y0 = Math.min(row.bounds.y0, ...ys) - px(6)
    const y1 = Math.max(row.bounds.y1, ...ys) + px(6)
    const x0 = -MARGIN
    const x1 = row.bounds.x1 + px(6)
    return { x0, y0, width: x1 - x0, height: y1 - y0 }
  }

  const itemName = (id: string) => data.index.items.get(id)?.name ?? id
  function describe(row: Row, line: RowLine) {
    const form = data.index.items.get(line.itemId)?.form
    const halves =
      row.fold && Math.sign(line.y) !== Math.sign(row.fold.y)
        ? ' · one along each half, joined at the row’s end'
        : ''
    const feeder =
      line.feeder && line.lines && line.feeder.mk !== line.lines.mk
        ? `, Mk.${line.feeder.mk} to each`
        : ''
    const up = !line.level
      ? ''
      : line.kind === 'pipe'
        ? ' · stacked above the line below, at its ports’ height'
        : ` · ${metres(line.level * LEVEL)} up, fed down by lifts`
    return `${line.direction === 'in' ? 'in' : 'out'} · ${rate(line.ratePerMin, form)}${linesLabel(line.lines)}${feeder}${up}${halves}`
  }
</script>

<div class="floor">
  {#if noFootprints}
    <p class="warn">
      This game data was imported before footprints were read: import the game folder again.
    </p>
  {:else if noPorts}
    <p class="warn">Import the game folder to read the buildings' belt and pipe ports.</p>
  {:else}
    <div class="tabs">
      <button class:active={tab === 'factory'} onclick={() => (tab = 'factory')}>Factory</button>
      <button class:active={tab === 'building'} onclick={() => (tab = 'building')}>Building</button>
      <button class:active={tab === 'rows'} onclick={() => (tab = 'rows')}>Rows</button>
      <button class:active={tab === 'build'} onclick={() => (tab = 'build')}>Build list</button>
    </div>
    {#if tab === 'factory'}
      <p class="muted">
        The whole chain on one floor, stages left to right: {size}, {foundations} foundations ({alone}
        if every row stood on its own). {factory.belts.length} belts and pipes run in lanes around the
        rows, {stacked}, {joints}; {crossings}{clashes}.
      </p>
      <FactoryFloor
        {factory}
        {preview}
        {reasons}
        {data}
        {linesOf}
        moved={Object.keys(floor ?? {}).length > 0}
        onmove={(id, place) => onmove({ ...$state.snapshot(floor), [id]: place })}
        onreset={() => onmove(null)}
      />
    {:else if tab === 'building'}
      {#await import('./BuildingView.svelte') then { default: BuildingView }}
        <BuildingView
          factory={standing}
          {graph}
          rows={laidOut}
          {linesOf}
          {data}
          seed={design ?? 1}
          onseed={ondesign}
          {oneFloor}
          {ononefloor}
        />
      {:catch}
        <p class="warn">The 3D view did not load: check the connection and open the tab again.</p>
      {/await}
    {:else if tab === 'build'}
      <div class="rows">
        <p class="muted">
          What the floor plan takes besides its buildings (those, and what they cost, are in the
          Summary): the rows' lines, feeders and splitters, the belts between rows and the floor
          under them. Belts, pipes and lifts cost their price per 2 m, rounded up; poles stand in
          stacks where a belt turns and every 48 m along it, as high as the top belt there.
          {#if reasons.size}Rows that can't be laid out are left out.{/if}
        </p>
        {#if !build.priced}
          <p class="warn">Import the game folder again to read what these cost.</p>
        {/if}
        <p class="muted">
          Tick what you have built: {done} of {build.entries.length}, kept with the plan.
        </p>
        <table>
          <tbody>
            {#each build.entries as e (e.key)}
              {@const ticked = built.includes(e.key)}
              <tr class:ticked>
                <td>
                  <label class="name">
                    <input type="checkbox" checked={ticked} onchange={() => tick(e.key)} />
                    {e.name}
                  </label>
                </td>
                <td class="num">{amount(e)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if build.cost.length}
          <h4>Build cost</h4>
          <table>
            <tbody>
              {#each build.cost as c (c.itemId)}
                {@const it = data.index.items.get(c.itemId)}
                <tr>
                  <td>
                    <span class="name">
                      <Icon path={it?.icon ?? null} size={20} />
                      {it?.name ?? c.itemId}
                    </span>
                  </td>
                  <td class="num">{c.amount.toLocaleString('en')}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    {:else}
      <div class="rows">
        <p class="muted">
          Each card as a row of its buildings, with a line per item along it. {alone} foundations in all,
          if every row stood on its own. A layout file holds one row with every building, belt and port
          in 3D, for the game mod that is to build it.
          {#if !writable}
            To save layout files, import the game folder again: this game data lacks the classes of
            belts and splitters.
          {/if}
        </p>
        {#each rows as { node, machine, row } (node.id)}
          <section>
            <h4>{node.recipe.name}</h4>
            <p class="muted">
              {node.build.count} × {machine?.name ?? '?'} at {percent(node.build.clock)}
              {#if !('reason' in row)}
                · {metres(row.bounds.x1 - row.bounds.x0)} × {metres(row.bounds.y1 - row.bounds.y0)}
                · {row.foundations.x} × {row.foundations.y} foundations
                {#if row.fold}· folded in two, the halves facing across their lines in{/if}
              {/if}
            </p>
            {#if 'reason' in row}
              <p class="warn">{row.reason}</p>
            {:else}
              {@const v = view(row)}
              {@const file = writable && machine && rowFile(node, machine, row, data.pack)}
              <div class="drawing">
                <svg
                  role="img"
                  aria-label="Floor plan of {node.recipe.name}"
                  width={v.width * SCALE}
                  height={v.height * SCALE}
                  viewBox="{v.x0} {v.y0} {v.width} {v.height}"
                >
                  <RowShape {row} />
                </svg>
              </div>
              <ul class="lines">
                {#each row.lines as l (l)}
                  <li><b>{code(row, l)}</b> {itemName(l.itemId)} · {describe(row, l)}</li>
                {/each}
              </ul>
              {#if file && 'reason' in file}
                <p class="muted">No layout file: {file.reason}</p>
              {:else if file}
                <button
                  onclick={() =>
                    download(JSON.stringify(file, null, 2), `${node.recipe.name}.layout.json`)}
                >
                  Save layout file
                </button>
              {/if}
            {/if}
          </section>
        {/each}
        {#each embeds as name (name)}
          <section>
            <h4>{name}</h4>
            <p class="muted">A plan used as a building: open it to see its floor plan.</p>
          </section>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .floor {
    height: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: 48px 20px 16px;
  }
  .tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 6px;
  }
  .tabs .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .rows {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  section {
    margin-top: 18px;
  }
  h4 {
    margin: 0;
    font-size: 14px;
  }
  p {
    margin: 2px 0;
  }
  .muted {
    color: var(--muted);
  }
  .warn {
    color: var(--accent);
  }
  .drawing {
    overflow-x: auto;
    margin: 8px 0 4px;
  }
  svg {
    display: block;
  }
  .lines {
    margin: 0;
    padding-left: 0;
    list-style: none;
    font-size: 13px;
  }
  .lines b {
    display: inline-block;
    width: 14px;
    color: var(--muted);
  }
  table {
    margin: 10px 0 18px;
    border-collapse: collapse;
    font-size: 13px;
  }
  td {
    padding: 3px 16px 3px 0;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .ticked td {
    color: var(--muted);
    text-decoration: line-through;
  }
  input[type='checkbox'] {
    margin: 0;
    accent-color: var(--accent);
  }
</style>
