<script lang="ts">
  import { heightOf, type Belt, type Part } from '../core/factory'
  import type { Lines } from '../core/graph'
  import type { LoadedPack } from '../state.svelte'
  import BeltLine from './BeltLine.svelte'
  import { itemColour } from './colours.svelte'
  import { metres, rate } from './format'
  import Icon from './Icon.svelte'

  /**
   * What the floor plan's belts and pipes carry, and the tiers they come in. `top`: the
   * last Mk of each kind. Hovering an item lights its lines (`hovered`), a click pins it
   * (`pinned`); `paused` stops the dashes moving; `shown`: the one level shown, null for
   * all. `clashes`: whether a lift stands in a belt's way
   * somewhere; `risers`: whether any lift goes to another storey.
   */
  type Props = {
    belts: Belt[]
    parts: Part[]
    clashes: boolean
    risers: boolean
    data: LoadedPack
    top: { belt: number; pipe: number }
    hovered: string | null
    pinned: string | null
    paused: boolean
    shown: number | null
  }
  let {
    belts,
    parts,
    clashes,
    risers,
    data,
    top,
    hovered = $bindable(),
    pinned = $bindable(),
    paused = $bindable(),
    shown = $bindable(),
  }: Props = $props()

  const kindOf = (itemId: string) =>
    data.index.items.get(itemId)?.form === 'solid' ? ('belt' as const) : ('pipe' as const)
  type Entry = { itemId: string; kind: 'belt' | 'pipe'; ratePerMin: number; lines: Lines | null }
  // a connection's lines are belts of their own; its rate counts once, and so does what runs
  // on from one connection into the next, as between a building's halls
  const counted = $derived.by(() => {
    const first = belts.filter((b) => b.line === 0)
    const made = new Set(parts.map((p) => p.node.id))
    const ends = new Set(first.map((b) => b.edge.target))
    return first.filter(({ edge: { source } }) => made.has(source) || !ends.has(source))
  })
  const entries = $derived.by(() => {
    const by = new Map<string, Entry>()
    for (const { edge } of counted) {
      const got = by.get(edge.itemId)
      const mk = (l: Lines | null) => l?.mk ?? 0
      by.set(edge.itemId, {
        itemId: edge.itemId,
        kind: kindOf(edge.itemId),
        ratePerMin: (got?.ratePerMin ?? 0) + edge.ratePerMin,
        lines: got && mk(got.lines) >= mk(edge.lines) ? got.lines : edge.lines,
      })
    }
    const name = (e: Entry) => data.index.items.get(e.itemId)?.name ?? e.itemId
    return [...by.values()].sort(
      (a, b) => a.kind.localeCompare(b.kind) || name(a).localeCompare(name(b)),
    )
  })
  const tiers = $derived(
    [
      ...new Map(
        belts.flatMap(({ edge: { lines } }) =>
          lines ? [[`${lines.kind}${lines.mk}`, lines] as const] : [],
        ),
      ).values(),
    ].sort((a, b) => a.kind.localeCompare(b.kind) || a.mk - b.mk),
  )
  const levels = $derived([...new Set(belts.flatMap((b) => b.levels))].sort((a, b) => a - b))
  const stacked = $derived(levels.some((l) => l > 0))
  // a level no longer used shows all again
  $effect(() => {
    if (shown !== null && !levels.includes(shown)) shown = null
  })
  let open = $state(true)
  let root: HTMLElement | undefined = $state()
  // folded on a narrow canvas, where it would cover much of the floor
  $effect(() => {
    open = (root?.closest('.svelte-flow')?.clientWidth ?? 0) >= 1000
  })
</script>

{#snippet sample(kind: 'belt' | 'pipe', lines: Lines | null, colour: string | null)}
  <svg width="30" height="12" aria-hidden="true">
    <BeltLine points="2,6 28,6" {kind} {lines} top={top[kind]} {colour} />
  </svg>
{/snippet}

<div bind:this={root} class="legend nowheel nopan nodrag">
  <div class="head">
    <button class="title" aria-expanded={open} onclick={() => (open = !open)}>
      {open ? '▾' : '▸'} Legend
    </button>
    <button
      aria-pressed={paused}
      title={paused ? 'Move the dashes along the lines again' : 'Stop the dashes moving'}
      onclick={() => (paused = !paused)}
    >
      {paused ? 'Play' : 'Pause'}
    </button>
  </div>
  {#if stacked}
    <div class="show" role="group" aria-label="Level shown">
      Level
      <button aria-pressed={shown === null} title="Show every level" onclick={() => (shown = null)}>
        All
      </button>
      {#each levels as l (l)}
        <button
          aria-pressed={shown === l}
          title="Show only what runs {l
            ? `on level ${l}, ${metres(heightOf(l))} up`
            : 'on the floor'}"
          onclick={() => (shown = shown === l ? null : l)}
        >
          {l || 'Floor'}
        </button>
      {/each}
    </div>
  {/if}
  {#if open}
    <ul class="items">
      {#each entries as e (e.itemId)}
        {@const item = data.index.items.get(e.itemId)}
        <li>
          <button
            class:lit={(pinned ?? hovered) === e.itemId}
            aria-pressed={pinned === e.itemId}
            title="{pinned === e.itemId
              ? 'Unpin'
              : 'Pin'}: light up only the lines carrying {item?.name ?? e.itemId}"
            onpointerenter={() => (hovered = e.itemId)}
            onpointerleave={() => (hovered = null)}
            onclick={() => (pinned = pinned === e.itemId ? null : e.itemId)}
          >
            <Icon path={item?.icon ?? null} size={16} />
            {@render sample(e.kind, e.lines, itemColour(e.itemId))}
            <span class="name">{item?.name ?? e.itemId}</span>
            <span class="rate">{rate(e.ratePerMin, item?.form)}</span>
          </button>
        </li>
      {/each}
    </ul>
    <ul class="tiers">
      {#each tiers as t (`${t.kind}${t.mk}`)}
        <li>
          {@render sample(t.kind, t, 'var(--text)')}
          {t.kind === 'belt' ? 'Belt' : 'Pipe'} Mk.{t.mk}
        </li>
      {/each}
    </ul>
    {#if stacked}
      <ul class="tiers levels">
        <li>
          <svg width="30" height="16" aria-hidden="true">
            <BeltLine points="2,10 28,10" kind="belt" lines={null} top={1} colour="var(--muted)" />
            <g transform="translate(3 -3)">
              <BeltLine
                points="12,2 12,18"
                kind="belt"
                lines={null}
                top={1}
                colour="var(--text)"
                cased
              />
            </g>
          </svg>
          A level up, 4 m, then 2 m each: drawn up and right, over the lower
        </li>
        <li>
          <svg width="30" height="16" aria-hidden="true">
            <rect class="lift" x="10" y="3" width="10" height="10" />
          </svg>
          Lift, where a belt changes level
        </li>
        <li>
          <svg width="30" height="16" aria-hidden="true">
            <rect class="badge" x="3" y="1" width="24" height="14" rx="3" />
            <text x="15" y="12">×3</text>
          </svg>
          One item's belts stacked at a row edge, how many
        </li>
        {#if risers}
          <li>
            <svg width="30" height="16" aria-hidden="true">
              <rect class="badge" x="8" y="1" width="14" height="14" rx="3" />
              <text x="15" y="12">▲</text>
            </svg>
            Lift to or from a storey above; ▼ one below; hollow: it passes
          </li>
        {/if}
        {#if clashes}
          <li>
            <svg width="30" height="16" aria-hidden="true">
              <circle class="clash" cx="15" cy="8" r="6" />
            </svg>
            A lift another belt runs through
          </li>
        {/if}
      </ul>
    {/if}
  {/if}
</div>

<style>
  /* samples drawn at 1:1, whatever the canvas's zoom */
  .legend {
    --zoom: 1;
    --w: 1px;
    width: 250px;
    padding: 6px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }
  .head button {
    padding: 2px 8px;
  }
  .title {
    border: none;
    background: none;
    font-weight: 600;
  }
  ul {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }
  .items {
    max-height: 45vh;
    overflow-y: auto;
  }
  .items button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 4px;
    border-color: transparent;
    background: none;
    text-align: left;
  }
  .items button.lit {
    background: var(--raised);
  }
  .items button[aria-pressed='true'] {
    border-color: var(--accent);
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .rate {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .tiers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 8px;
    padding-top: 6px;
    border-top: 1px solid var(--border);
    color: var(--muted);
  }
  .tiers li {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .levels {
    grid-template-columns: 1fr;
  }
  .lift {
    fill: var(--text);
    stroke: var(--bg);
  }
  .badge {
    fill: var(--text);
  }
  text {
    fill: var(--bg);
    font-size: 10px;
    font-weight: 700;
    text-anchor: middle;
  }
  .clash {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
  }
  .show {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
    margin-top: 6px;
    color: var(--muted);
  }
  .show button {
    padding: 1px 6px;
  }
  .show button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
  svg {
    flex: none;
    overflow: visible;
  }
</style>
