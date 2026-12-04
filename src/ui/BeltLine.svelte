<svelte:options namespace="svg" />

<script module lang="ts">
  import type { Lines } from '../core/graph'

  /**
   * How a belt or pipe of `lines` is drawn, by its Mk among its kind's (`top`, the last Mk):
   * its width on screen, px, and the seconds its dashes take to move one step along it.
   */
  export function look(kind: 'belt' | 'pipe', lines: Lines | null, top: number) {
    const f = top > 1 ? Math.min(1, Math.max(0, ((lines?.mk ?? 1) - 1) / (top - 1))) : 0
    return { width: kind === 'belt' ? 1.5 + 3 * f : 4 + 2 * f, period: 1.2 / (1 + 4 * f) }
  }
</script>

<script lang="ts">
  /**
   * A belt or pipe along `points`, in its item's `colour` (null: the plain one), as thick as
   * its Mk and with dashes moving along it as fast. A pipe is a tube with drops in it; two
   * or more lines show as a belt split down the middle. `cased`: over a dark edge, so it
   * shows as a bridge over what it crosses.
   */
  type Props = {
    points: string
    kind: 'belt' | 'pipe'
    lines: Lines | null
    top: number
    colour: string | null
    cased?: boolean
  }
  let { points, kind, lines, top, colour, cased = false }: Props = $props()

  const drawn = $derived(look(kind, lines, top))
</script>

<g class={kind} style:--c={colour} style:--lw={drawn.width} style:--period="{drawn.period}s">
  {#if cased}<polyline class="casing" {points} />{/if}
  <polyline class="body" {points} />
  {#if kind === 'pipe'}<polyline class="core" {points} />{/if}
  <polyline class="run" {points} />
  {#if kind === 'belt' && (lines?.count ?? 1) > 1}<polyline class="split" {points} />{/if}
</g>

<style>
  /* --w: 1 px on screen, set by the canvas */
  polyline {
    fill: none;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }
  .casing {
    stroke: var(--bg);
    stroke-width: calc((var(--lw) + 4) * var(--w, 1px));
  }
  .body {
    stroke: var(--c, var(--belt));
    stroke-width: calc(var(--lw) * var(--w, 1px));
  }
  .pipe .body {
    stroke: var(--c, var(--pipe));
  }
  .core {
    stroke: var(--bg);
    stroke-width: calc((var(--lw) - 2) * var(--w, 1px));
  }
  /* slats on a belt, drops in a pipe, moving the way it carries */
  .run {
    animation: run var(--period) linear infinite;
  }
  .belt .run {
    stroke: var(--bg);
    stroke-opacity: 0.55;
    stroke-width: calc(var(--lw) * var(--w, 1px));
    stroke-dasharray: calc(2 * var(--w, 1px)) calc(6 * var(--w, 1px));
  }
  .pipe .run {
    stroke: var(--c, var(--pipe));
    stroke-width: calc((var(--lw) - 2) * var(--w, 1px));
    stroke-linecap: round;
    stroke-dasharray: 0 calc(8 * var(--w, 1px));
  }
  .split {
    stroke: var(--bg);
    stroke-width: var(--w, 1px);
  }
  @keyframes run {
    to {
      stroke-dashoffset: calc(-8 * var(--w, 1px));
    }
  }
  :global(.paused) .run {
    animation-play-state: paused;
  }
  @media (prefers-reduced-motion: reduce) {
    .run {
      animation: none;
    }
  }
</style>
