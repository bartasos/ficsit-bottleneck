<script module lang="ts">
  /** Flow px per cm on the floor plan's canvas at zoom 1: a metre is 10 px. */
  export const CM = 0.1
</script>

<script lang="ts">
  import { useViewport } from '@xyflow/svelte'
  import type { Part } from '../../core/factory'
  import { FOUNDATION } from '../../core/layout'
  import RowShape from '../RowShape.svelte'

  /**
   * A part of the floor plan: a row of buildings, or a marker for anything else. `note`
   * follows the name on its label: how many buildings, or a marker's rate. `joined`: as
   * RowShape's.
   */
  type Props = {
    data: { part: Part; name: string; note: string; title: string; joined: boolean }
  }
  let { data }: Props = $props()

  const viewport = useViewport()
  const part = $derived(data.part)
  // a label over a row wide enough on screen for a few letters, or a marker that shows
  const labelled = $derived(part.width * CM * viewport.current.zoom >= (part.row ? 40 : 24))
  const y0 = $derived(part.row?.bounds.y0 ?? 0)
</script>

<div class="part" title={data.title}>
  {#if labelled}
    <span class="label" class:wide={!part.row}>
      <span class="name">{data.name}</span><span class="note">{data.note}</span>
    </span>
  {/if}
  <svg
    width="100%"
    height="100%"
    class:turned={part.turned}
    viewBox="0 {y0} {part.width} {part.height}"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {#if part.row}
      <RowShape row={part.row} letters={false} joined={data.joined} />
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
  .turned {
    transform: rotate(180deg);
  }
  /* a constant 11 px on screen, whatever the zoom; as wide as the row (a marker: 140 px on
     screen), cut short with an ellipsis; edged dark to read over belts */
  .label {
    position: absolute;
    bottom: 100%;
    left: 0;
    display: flex;
    gap: 0.4em;
    max-width: 100%;
    margin-bottom: calc(3px / var(--zoom, 1));
    font-size: calc(11px / var(--zoom, 1));
    white-space: nowrap;
    color: var(--text);
    text-shadow:
      0 0 calc(2px / var(--zoom, 1)) var(--bg),
      0 0 calc(3px / var(--zoom, 1)) var(--bg);
    pointer-events: none;
  }
  .label.wide {
    max-width: calc(140px / var(--zoom, 1));
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .note {
    flex: none;
    color: var(--muted);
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
