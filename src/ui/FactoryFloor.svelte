<script lang="ts">
  import type { ChainEdge } from '../core/graph'
  import { nudge, placeAt, type Factory, type Joint, type Part, type Place } from '../core/factory'
  import { FOUNDATION } from '../core/layout'
  import type { LoadedPack } from '../state.svelte'
  import { linesLabel, rate } from './format'
  import RowShape from './RowShape.svelte'

  /**
   * `reasons`: why a recipe drawn as a marker has no row. `moved`: whether any part was
   * moved by hand; `onmove` moves one, `onreset` puts all back.
   */
  type Props = {
    factory: Factory
    reasons: Map<string, string>
    data: LoadedPack
    moved: boolean
    onmove: (id: string, place: Place) => void
    onreset: () => void
  }
  let { factory, reasons, data, moved, onmove, onreset }: Props = $props()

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
  const kind = (j: Joint) =>
    form(j.itemId) !== 'solid' ? 'Pipe junction' : j.split ? 'Splitter' : 'Merger'
  // a splitter's or merger's box
  const JOINT = 400
  // a crossing ring 3 m across, at least 6 px on screen
  const ring = $derived(Math.max(150, 3 / scale))

  // a part being dragged: its outline follows the pointer, cm, from where it was grabbed
  type Drag = { part: Part; start: { x: number; y: number }; dx: number; dy: number }
  let drag = $state.raw<(Drag & { x: number; y: number; moved: boolean }) | null>(null)
  let svg = $state<SVGSVGElement>()
  function cm(e: PointerEvent) {
    const box = svg?.getBoundingClientRect()
    return {
      x: (e.clientX - (box?.left ?? 0)) / scale - MARGIN,
      y: (e.clientY - (box?.top ?? 0)) / scale - MARGIN,
    }
  }
  function grab(e: PointerEvent, part: Part) {
    if (e.button !== 0) return
    const at = cm(e)
    const start = { x: e.clientX, y: e.clientY }
    drag = { part, start, dx: at.x - part.x, dy: at.y - part.y, x: part.x, y: part.y, moved: false }
    svg?.setPointerCapture(e.pointerId)
  }
  function pull(e: PointerEvent) {
    if (!drag) return
    const at = cm(e)
    const far = Math.hypot(e.clientX - drag.start.x, e.clientY - drag.start.y) > 4
    drag = { ...drag, x: at.x - drag.dx, y: at.y - drag.dy, moved: drag.moved || far }
  }
  function drop() {
    const d = drag
    drag = null
    if (!d?.moved) return
    const { part } = d
    const centre = { x: d.x + part.width / 2, y: d.y + part.height / 2 }
    const place = placeAt(factory, part.node.id, centre)
    if (place) onmove(part.node.id, place)
  }
  const ways = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const
  function key(e: KeyboardEvent, part: Part) {
    const way = ways[e.key as keyof typeof ways]
    if (!way) return
    e.preventDefault()
    const place = nudge(factory, part.node.id, way)
    if (place) onmove(part.node.id, place)
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (drag = null)} />

<div class="tools">
  <button onclick={() => (zoom = scale / 1.25)} aria-label="Zoom out">−</button>
  <button onclick={() => (zoom = scale * 1.25)} aria-label="Zoom in">+</button>
  <button class:active={zoom === null} onclick={() => (zoom = null)}>Fit</button>
  {#if moved}<button onclick={onreset}>Reset layout</button>{/if}
</div>
<div class="scroll" bind:clientWidth={width}>
  <svg
    bind:this={svg}
    class:dragging={drag?.moved}
    role="application"
    aria-label="Floor plan of the whole chain: drag a row or press the arrow keys to move it"
    width={full.width * scale}
    height={full.height * scale}
    viewBox="{-MARGIN} {-MARGIN} {full.width} {full.height}"
    onpointermove={pull}
    onpointerup={drop}
    onpointercancel={() => (drag = null)}
  >
    {#each factory.parts as p (p.node.id)}
      <g
        class="part"
        role="button"
        tabindex="0"
        aria-label="Move {name(p)}"
        onpointerdown={(e) => grab(e, p)}
        onkeydown={(e) => key(e, p)}
      >
        <title>{title(p)}</title>
        <rect class="hit" x={p.x} y={p.y} width={p.width} height={p.height} />
        {#if p.row}
          <g transform="translate({p.x} {p.y - p.row.bounds.y0})">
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
          />
        {/if}
      </g>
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
    {#each factory.joints as j, i (i)}
      <rect
        class="joint {form(j.itemId) === 'solid' ? 'solid' : 'fluid'}"
        x={j.x - JOINT / 2}
        y={j.y - JOINT / 2}
        width={JOINT}
        height={JOINT}
      >
        <title>{kind(j)} · {item(j.itemId)?.name ?? j.itemId}</title>
      </rect>
    {/each}
    {#each factory.crossings as c, i (i)}
      <circle class="crossing" cx={c.x} cy={c.y} r={ring}>
        <title>{named(c.over)} over {named(c.under)}</title>
      </circle>
    {/each}
    {#if drag?.moved}
      <rect class="ghost" x={drag.x} y={drag.y} width={drag.part.width} height={drag.part.height} />
    {/if}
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
  .part {
    cursor: grab;
    outline: none;
  }
  .dragging,
  .dragging .part {
    cursor: grabbing;
  }
  /* catches the pointer over the whole part, and shows keyboard focus */
  .hit {
    fill: transparent;
    stroke: none;
  }
  .part:focus-visible .hit {
    stroke: var(--accent);
    stroke-width: 2;
  }
  .ghost {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
    pointer-events: none;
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
  .joint {
    fill: var(--panel);
    stroke-width: 1;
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
