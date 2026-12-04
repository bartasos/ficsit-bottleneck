<script lang="ts">
  import { linesAt } from '../core/graph'
  import { ATTACHMENT, FOUNDATION, LEVEL, rowLayout, type Row, type RowLine } from '../core/layout'
  import type { RecipeRun } from '../core/planner'
  import type { LoadedPack } from '../state.svelte'
  import { linesLabel, metres, percent, rate } from './format'

  type Props = { runs: RecipeRun[]; embeds: string[]; data: LoadedPack; tier: number }
  let { runs, embeds, data, tier }: Props = $props()

  /** px per cm: 7 px a metre, the same for every row so sizes compare. */
  const SCALE = 0.07
  const px = (n: number) => n / SCALE
  // a line a level up is drawn this far further out, dashed, so both show from above
  const LIFTED = px(12)
  const MARGIN = px(18)

  const machineOf = (run: RecipeRun) => data.index.machines.get(run.recipe.machineIds[0] ?? '')
  const rows = $derived.by(() => {
    const linesOf = linesAt(data.pack, tier)
    return runs.map((run) => ({
      run,
      machine: machineOf(run),
      row: rowLayout(run, machineOf(run), data.index.items, linesOf),
    }))
  })
  const total = $derived(
    rows.reduce(
      (n, { row }) => ('reason' in row ? n : n + row.foundations.x * row.foundations.y),
      0,
    ),
  )
  const noFootprints = $derived(!data.pack.machines.some((m) => m.footprint))
  const noPorts = $derived(!data.pack.machines.some((m) => m.ports))

  const CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const code = (row: Row, line: RowLine) => CODES[row.lines.indexOf(line)] ?? '?'
  const side = (line: RowLine) => (line.y > 0 ? 1 : -1)
  const drawnY = (line: RowLine) => line.y + side(line) * line.level * LIFTED

  function view(row: Row) {
    const ys = row.lines.map((l) => drawnY(l) + side(l) * ATTACHMENT[l.kind])
    const y0 = Math.min(row.bounds.y0, ...ys) - px(6)
    const y1 = Math.max(row.bounds.y1, ...ys) + px(6)
    const x0 = -MARGIN
    const x1 = row.bounds.x1 + px(6)
    return { x0, y0, width: x1 - x0, height: y1 - y0 }
  }

  const itemName = (id: string) => data.index.items.get(id)?.name ?? id
  function describe(line: RowLine) {
    const form = data.index.items.get(line.itemId)?.form
    const feeder =
      line.feeder && line.lines && line.feeder.mk !== line.lines.mk
        ? `, Mk.${line.feeder.mk} to each`
        : ''
    const lifted = line.level ? ` · ${metres(line.level * LEVEL)} up, fed down by lifts` : ''
    return `${line.direction === 'in' ? 'in' : 'out'} · ${rate(line.ratePerMin, form)}${linesLabel(line.lines)}${feeder}${lifted}`
  }
</script>

<div class="floor">
  <p class="muted">
    Each card as a row of its buildings, with a line per item along it.
    {#if total}{total} foundations in all, if every row stood on its own.{/if}
  </p>
  {#if noFootprints}
    <p class="warn">
      This game data was imported before footprints were read: import the game folder again.
    </p>
  {:else if noPorts}
    <p class="warn">Import the game folder to read the buildings' belt and pipe ports.</p>
  {/if}

  {#each noFootprints || noPorts ? [] : rows as { run, machine, row } (run.key)}
    <section>
      <h4>{run.recipe.name}</h4>
      <p class="muted">
        {run.build.count} × {machine?.name ?? '?'} at {percent(run.build.clock)}
        {#if !('reason' in row)}
          · {metres(row.bounds.x1 - row.bounds.x0)} × {metres(row.bounds.y1 - row.bounds.y0)} ·
          {row.foundations.x} × {row.foundations.y} foundations
        {/if}
      </p>
      {#if 'reason' in row}
        <p class="warn">{row.reason}</p>
      {:else}
        {@const v = view(row)}
        <div class="drawing">
          <svg
            role="img"
            aria-label="Floor plan of {run.recipe.name}"
            width={v.width * SCALE}
            height={v.height * SCALE}
            viewBox="{v.x0} {v.y0} {v.width} {v.height}"
          >
            {#each row.origins as o, i (i)}
              <rect
                class="building"
                x={o + row.footprint.min.x}
                y={row.footprint.min.y}
                width={row.footprint.max.x - row.footprint.min.x}
                height={row.footprint.max.y - row.footprint.min.y}
                rx={px(3)}
              />
              {#each row.ports as p (p.name)}
                {@const x = o + p.position.x}
                {#if p.line}
                  {@const size = ATTACHMENT[p.line.kind]}
                  <line
                    class="feeder {p.line.kind}"
                    x1={x}
                    y1={p.position.y}
                    x2={x}
                    y2={drawnY(p.line)}
                  />
                  <rect
                    class="attachment {p.line.kind}"
                    class:lifted={p.line.level}
                    x={x - size / 2}
                    y={drawnY(p.line) - size / 2}
                    width={size}
                    height={size}
                  />
                {/if}
                <circle
                  class="port"
                  class:used={p.itemId}
                  class:alone={p.itemId && !p.line}
                  cx={x}
                  cy={p.position.y}
                  r={px(2.5)}
                />
              {/each}
            {/each}
            {#each row.lines as l (l)}
              <line
                class="line {l.kind}"
                class:lifted={l.level}
                x1={0}
                y1={drawnY(l)}
                x2={row.bounds.x1}
                y2={drawnY(l)}
              />
              <text x={-px(5)} y={drawnY(l)} font-size={px(11)}>{code(row, l)}</text>
            {/each}
            <!-- on top, faint, so foundation edges show across the buildings -->
            <g class="grid">
              {#each { length: row.foundations.x } as _, i (i)}
                {#each { length: row.foundations.y } as _, j (j)}
                  <rect
                    x={i * FOUNDATION}
                    y={row.bounds.y0 + j * FOUNDATION}
                    width={FOUNDATION}
                    height={FOUNDATION}
                  />
                {/each}
              {/each}
            </g>
          </svg>
        </div>
        <ul class="lines">
          {#each row.lines as l (l)}
            <li><b>{code(row, l)}</b> {itemName(l.itemId)} · {describe(l)}</li>
          {/each}
        </ul>
        {#each row.notes as note (note)}<p class="warn">{note}</p>{/each}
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

<style>
  .floor {
    height: 100%;
    box-sizing: border-box;
    overflow: auto;
    padding: 48px 20px 24px;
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
  svg * {
    vector-effect: non-scaling-stroke;
  }
  .grid rect {
    fill: none;
    stroke: var(--muted);
    stroke-opacity: 0.4;
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .building {
    fill: var(--raised);
    stroke: var(--muted);
    stroke-width: 1;
  }
  .line {
    stroke-width: 3;
  }
  .feeder {
    stroke-width: 1.5;
  }
  .belt {
    stroke: var(--belt);
  }
  .pipe {
    stroke: var(--pipe);
  }
  .lifted {
    stroke-dasharray: 6 4;
  }
  .attachment {
    fill: var(--panel);
    stroke-width: 1;
  }
  .port {
    fill: none;
    stroke: var(--muted);
    stroke-width: 1;
  }
  .port.used {
    fill: var(--text);
    stroke: none;
  }
  .port.alone {
    fill: var(--accent);
  }
  text {
    fill: var(--muted);
    text-anchor: end;
    dominant-baseline: middle;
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
</style>
