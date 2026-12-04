<svelte:options namespace="svg" />

<script module lang="ts">
  import { ATTACHMENT, FOUNDATION, type Row, type RowLine } from '../core/layout'

  /** px per cm in the Rows list: 7 px a metre. The marks below are sized for it. */
  export const SCALE = 0.07
  export const px = (n: number) => n / SCALE
  // a line a level up is drawn this far further out, dashed, so both show from above
  const LIFTED = px(12)
  const side = (line: RowLine) => (line.y > 0 ? 1 : -1)
  /** Where a line is drawn across its row. */
  export const drawnY = (line: RowLine) => line.y + side(line) * line.level * LIFTED
  const CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  /** The letter a line goes by in the drawing and the lines list. */
  export const code = (row: Row, line: RowLine) => CODES[row.lines.indexOf(line)] ?? '?'
</script>

<script lang="ts">
  type Props = { row: Row; letters?: boolean }
  let { row, letters = true }: Props = $props()
</script>

{#snippet strand(origins: number[], length: number)}
  {#each origins as o, i (i)}
    {#each row.outline as b, j (j)}
      <rect
        class="building"
        x={o + b.min.x}
        y={b.min.y}
        width={b.max.x - b.min.x}
        height={b.max.y - b.min.y}
        rx={px(3)}
      />
    {/each}
    {#each row.ports as p (p.name)}
      {@const x = o + p.position.x}
      {#if p.line}
        {@const size = ATTACHMENT[p.line.kind]}
        {@const turn = o + (p.bend ?? p.position.x)}
        <polyline
          class="feeder {p.line.kind}"
          points="{x},{p.position.y} {turn},{p.position.y} {turn},{drawnY(p.line)}"
        />
        <rect
          class="attachment {p.line.kind}"
          class:lifted={p.line.level}
          x={turn - size / 2}
          y={drawnY(p.line) - size / 2}
          width={size}
          height={size}
        />
      {/if}
      <circle class="port" class:used={p.itemId} cx={x} cy={p.position.y} r={px(2.5)} />
    {/each}
  {/each}
  {#each row.lines as l (l)}
    <line
      class="line {l.kind}"
      class:lifted={l.level}
      x1={0}
      y1={drawnY(l)}
      x2={length}
      y2={drawnY(l)}
    />
  {/each}
{/snippet}

{@render strand(row.origins, row.bounds.x1)}
{#if row.fold}
  {@const fold = row.fold}
  <!-- the second half: the first turned 180° about the line fold.y -->
  <g transform="translate(0 {fold.y}) scale(-1 -1)">
    {@render strand(
      fold.origins.map((o) => -o),
      -row.bounds.x1,
    )}
  </g>
  <!-- each half's line out joins the other's at the row's end -->
  {#each row.lines.filter((l) => Math.sign(l.y) !== Math.sign(fold.y)) as l (l)}
    <line
      class="line {l.kind}"
      class:lifted={l.level}
      x1={row.bounds.x1}
      y1={drawnY(l)}
      x2={row.bounds.x1}
      y2={fold.y - drawnY(l)}
    />
  {/each}
{/if}
{#if letters}
  {#each row.lines as l (l)}
    <text x={-px(5)} y={drawnY(l)} font-size={px(11)}>{code(row, l)}</text>
  {/each}
{/if}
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

<style>
  * {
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
    fill: none;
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
  text {
    fill: var(--muted);
    text-anchor: end;
    dominant-baseline: middle;
  }
</style>
