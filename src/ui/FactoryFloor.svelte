<script lang="ts">
  import type { ChainEdge } from '../core/graph'
  import type { Factory, Part } from '../core/factory'
  import { FOUNDATION } from '../core/layout'
  import type { LoadedPack } from '../state.svelte'
  import { linesLabel, rate } from './format'
  import RowShape from './RowShape.svelte'

  /** `reasons`: why a recipe drawn as a marker has no row. */
  type Props = { factory: Factory; reasons: Map<string, string>; data: LoadedPack }
  let { factory, reasons, data }: Props = $props()

  const MARGIN = FOUNDATION
  const full = $derived({ width: factory.width + 2 * MARGIN, height: factory.height + 2 * MARGIN })
  // px per cm; null fits the width
  let zoom = $state<number | null>(null)
  let width = $state(0)
  const scale = $derived(zoom ?? (width ? width / full.width : 0.02))
  // a label at a constant size on screen, over a part wide enough for it
  const FONT = 11
  const labelled = (p: Part) => p.width * scale >= 60

  const item = (id: string) => data.index.items.get(id)
  const flows = (p: Part) =>
    [...p.node.inputs, ...p.node.outputs]
      .map((f) => `${item(f.itemId)?.name ?? f.itemId} ${rate(f.ratePerMin, item(f.itemId)?.form)}`)
      .join(', ')
  function name(p: Part) {
    const n = p.node
    if (n.kind === 'recipe') return n.recipe.name
    if (n.kind === 'plan') return n.run.embed.name
    const f = n.outputs[0] ?? n.inputs[0]
    return f ? (item(f.itemId)?.name ?? f.itemId) : n.kind
  }
  function title(p: Part) {
    const n = p.node
    if (n.kind === 'recipe') {
      const building = data.index.machines.get(n.recipe.machineIds[0] ?? '')?.name ?? '?'
      const why = reasons.get(n.id)
      return `${n.recipe.name}: ${n.build.count} × ${building}${why ? `. ${why}` : ''}`
    }
    if (n.kind === 'plan') return `${n.run.embed.name}: a plan used as a building`
    return `${n.kind}: ${flows(p)}`
  }
  const form = (itemId: string) => item(itemId)?.form
  const carries = (e: ChainEdge) =>
    `${item(e.itemId)?.name ?? e.itemId} · ${rate(e.ratePerMin, form(e.itemId))}${linesLabel(e.lines)}`
  const named = (e: ChainEdge) => item(e.itemId)?.name ?? e.itemId
  // a crossing ring 3 m across, at least 6 px on screen
  const ring = $derived(Math.max(150, 3 / scale))
</script>

<div class="tools">
  <button onclick={() => (zoom = scale / 1.25)} aria-label="Zoom out">−</button>
  <button onclick={() => (zoom = scale * 1.25)} aria-label="Zoom in">+</button>
  <button class:active={zoom === null} onclick={() => (zoom = null)}>Fit</button>
</div>
<div class="scroll" bind:clientWidth={width}>
  <svg
    role="img"
    aria-label="Floor plan of the whole chain"
    width={full.width * scale}
    height={full.height * scale}
    viewBox="{-MARGIN} {-MARGIN} {full.width} {full.height}"
  >
    {#each factory.parts as p (p.node.id)}
      {#if p.row}
        <g transform="translate({p.x} {p.y - p.row.bounds.y0})">
          <title>{title(p)}</title>
          <RowShape row={p.row} letters={false} />
        </g>
      {:else}
        <rect
          class="marker {p.node.kind}"
          x={p.x + FOUNDATION / 8}
          y={p.y + FOUNDATION / 8}
          width={p.width - FOUNDATION / 4}
          height={p.height - FOUNDATION / 4}
          rx={FOUNDATION / 8}
        >
          <title>{title(p)}</title>
        </rect>
      {/if}
      {#if labelled(p)}
        <text x={p.x} y={p.y - 4 / scale} font-size={FONT / scale}>{name(p)}</text>
      {/if}
    {/each}
    {#each factory.belts as b (b.edge.id)}
      <polyline
        class="belt {form(b.edge.itemId) === 'solid' ? 'solid' : 'fluid'}"
        points={b.points.map((q) => `${q.x},${q.y}`).join(' ')}
      >
        <title>{carries(b.edge)}</title>
      </polyline>
    {/each}
    {#each factory.crossings as c, i (i)}
      <circle class="crossing" cx={c.x} cy={c.y} r={ring}>
        <title>{named(c.over)} over {named(c.under)}</title>
      </circle>
    {/each}
  </svg>
</div>

<style>
  .tools {
    display: flex;
    gap: 4px;
    margin: 8px 0;
  }
  .tools .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  svg {
    display: block;
  }
  svg * {
    vector-effect: non-scaling-stroke;
  }
  .marker {
    fill: var(--raised);
    stroke: var(--muted);
    stroke-width: 1;
  }
  .marker.supply {
    stroke: var(--accent);
  }
  /* a recipe that could not be laid out */
  .marker.recipe {
    fill: none;
    stroke: var(--accent);
    stroke-dasharray: 4 3;
  }
  .belt {
    fill: none;
    stroke-width: 1.5;
    stroke-opacity: 0.8;
  }
  .solid {
    stroke: var(--belt);
  }
  .fluid {
    stroke: var(--pipe);
  }
  .crossing {
    fill: none;
    stroke: var(--text);
    stroke-width: 1;
  }
  text {
    fill: var(--text);
  }
</style>
