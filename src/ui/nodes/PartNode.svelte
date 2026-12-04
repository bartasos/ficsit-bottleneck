<script module lang="ts">
  /** Flow px per cm on the floor plan's canvas at zoom 1: a metre is 10 px. */
  export const CM = 0.1
</script>

<script lang="ts">
  import { useViewport } from '@xyflow/svelte'
  import type { Part } from '../../core/factory'
  import { FOUNDATION } from '../../core/layout'
  import RowShape from '../RowShape.svelte'

  /** A part of the floor plan: a row of buildings, or a marker for anything else. */
  type Props = { data: { part: Part; name: string; title: string } }
  let { data }: Props = $props()

  const viewport = useViewport()
  const part = $derived(data.part)
  // a label over a part wide enough on screen for it
  const labelled = $derived(part.width * CM * viewport.current.zoom >= 60)
  const y0 = $derived(part.row?.bounds.y0 ?? 0)
</script>

<div class="part" title={data.title}>
  {#if labelled}<span class="label">{data.name}</span>{/if}
  <svg
    width="100%"
    height="100%"
    viewBox="0 {y0} {part.width} {part.height}"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {#if part.row}
      <RowShape row={part.row} letters={false} />
    {:else}
      <rect
        class="marker {part.node.kind}"
        x={FOUNDATION / 8}
        y={FOUNDATION / 8}
        width={part.width - FOUNDATION / 4}
        height={part.height - FOUNDATION / 4}
        rx={FOUNDATION / 8}
      />
    {/if}
  </svg>
</div>

<style>
  .part {
    position: relative;
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    overflow: visible;
  }
  /* a constant 11 px on screen, whatever the zoom */
  .label {
    position: absolute;
    bottom: 100%;
    left: 0;
    margin-bottom: calc(3px / var(--zoom, 1));
    font-size: calc(11px / var(--zoom, 1));
    white-space: nowrap;
    color: var(--text);
    pointer-events: none;
  }
  .marker {
    fill: var(--raised);
    stroke: var(--muted);
    stroke-width: calc(1px / var(--zoom, 1));
    vector-effect: non-scaling-stroke;
  }
  .marker.supply {
    stroke: var(--accent);
  }
  /* a recipe that could not be laid out */
  .marker.recipe {
    fill: none;
    stroke: var(--accent);
    stroke-dasharray: calc(4px / var(--zoom, 1)) calc(3px / var(--zoom, 1));
  }
</style>
