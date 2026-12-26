<svelte:options namespace="svg" />

<script module lang="ts">
  import {
    ATTACHMENT,
    FOUNDATION,
    tapX,
    type Row,
    type RowLine,
    type RowPort,
  } from '../core/layout'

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
  import { itemColour } from './colours.svelte'

  /** `joined`: belts meet the lines where they are; those drawn further out are led there. */
  type Props = { row: Row; letters?: boolean; joined?: boolean }
  let { row, letters = true, joined = false }: Props = $props()
</script>

{#snippet strand(origins: number[], ports: RowPort[], length: number)}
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
    {#each ports as p (p.name)}
      {@const x = o + p.position.x}
      {#if p.line}
        {@const size = ATTACHMENT[p.line.kind]}
        {@const turn = o + tapX(p)}
        <polyline
          class="feeder {p.line.kind}"
          style:--c={itemColour(p.line.itemId)}
          points="{x},{p.position.y} {turn},{p.position.y} {turn},{drawnY(p.line)}"
        />
        <rect
          class="attachment {p.line.kind}"
          class:lifted={p.line.level}
          style:--c={itemColour(p.line.itemId)}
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
      style:--c={itemColour(l.itemId)}
      x1={0}
      y1={drawnY(l)}
      x2={length}
      y2={drawnY(l)}
    />
  {/each}
{/snippet}

{@render strand(row.origins, row.ports, row.bounds.x1)}
{#if row.fold}
  {@const fold = row.fold}
  <!-- the second half: the first turned 180° about the line fold.y -->
  <g transform="translate(0 {fold.y}) scale(-1 -1)">
    {@render strand(
      fold.origins.map((o) => -o),
      fold.ports,
      -row.bounds.x1,
    )}
  </g>
  <!-- each half's line out joins the other's at the row's end -->
  {#each row.lines.filter((l) => Math.sign(l.y) !== Math.sign(fold.y)) as l (l)}
    <line
      class="line {l.kind}"
      class:lifted={l.level}
      style:--c={itemColour(l.itemId)}
      x1={row.bounds.x1}
      y1={drawnY(l)}
      x2={row.bounds.x1}
      y2={fold.y - drawnY(l)}
    />
  {/each}
{/if}
{#if joined}
  {#each row.lines.filter((l) => l.level) as l (l)}
    {@const x = l.direction === 'in' ? 0 : row.bounds.x1}
    <line
      class="line lifted {l.kind}"
      style:--c={itemColour(l.itemId)}
      x1={x}
      y1={l.y}
      x2={x}
      y2={drawnY(l)}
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
  /* strokes a constant width on screen; --zoom: the canvas's, when drawn on one */
  * {
    vector-effect: non-scaling-stroke;
    --w: calc(1px / var(--zoom, 1));
  }
  .grid rect {
    fill: none;
    stroke: var(--muted);
    stroke-opacity: 0.4;
    stroke-width: var(--w);
    stroke-dasharray: calc(2 * var(--w)) calc(3 * var(--w));
  }
  .building {
    fill: var(--raised);
    stroke: var(--muted);
    stroke-width: var(--w);
  }
  .line {
    stroke-width: calc(3 * var(--w));
  }
  .feeder {
    fill: none;
    stroke-width: calc(1.5 * var(--w));
  }
  /* --c: the item's colour, once its icon is read */
  .belt {
    stroke: var(--c, var(--belt));
  }
  .pipe {
    stroke: var(--c, var(--pipe));
  }
  .lifted {
    stroke-dasharray: calc(6 * var(--w)) calc(4 * var(--w));
  }
  .attachment {
    fill: var(--panel);
    stroke-width: var(--w);
  }
  .port {
    fill: none;
    stroke: var(--muted);
    stroke-width: var(--w);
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
