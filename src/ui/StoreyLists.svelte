<script lang="ts">
  import { buildList, joinLists, shellLists, type BuildEntry } from '../core/build-list'
  import { designBuilding } from '../core/building'
  import type { Part } from '../core/factory'
  import type { ChainGraph, Lines } from '../core/graph'
  import type { Row } from '../core/layout'
  import type { Box } from '../core/pack'
  import { splitFactory } from '../core/split'
  import type { LoadedPack } from '../state.svelte'
  import BuildList from './BuildList.svelte'

  /** The build list of the finished building drawn from `seed`: each storey's, or all. */
  type Props = {
    graph: ChainGraph
    rows: Map<string, Row>
    linesOf: (itemId: string, ratePerMin: number) => Lines | null
    boxesOf: (part: Part) => Box[] | undefined
    data: LoadedPack
    seed: number
    built: string[]
    onbuilt: (built: string[]) => void
  }
  let { graph, rows, linesOf, boxesOf, data, seed, built, onbuilt }: Props = $props()

  const split = $derived(splitFactory(graph, rows, seed, linesOf, boxesOf))
  const storeys = $derived(split?.storeys ?? [])
  const shells = $derived.by(() => {
    const building = split && designBuilding(split, seed, boxesOf)
    const floors = storeys.map((s) => s.foundations)
    return building ? shellLists(building, floors, data.pack) : []
  })
  // a lift between storeys counts where it starts from below
  const lists = $derived(
    storeys.map((s, i) => {
      const floor = { ...s, risers: s.risers.filter((r) => r.from === i) }
      const shell = shells[i]
      const list = buildList(floor, data.pack, data.index.items, linesOf)
      return shell ? joinLists([list, shell]) : list
    }),
  )
  let picked = $state<number | null>(null)
  const storey = $derived(picked !== null && picked < lists.length ? picked : null)
  const list = $derived((storey === null ? undefined : lists[storey]) ?? joinLists(lists))
  // ticks belong to this design: another has other storeys
  const keys = (e: BuildEntry) =>
    lists.flatMap((l, i) =>
      (storey === null || storey === i) && l.entries.some((o) => o.key === e.key)
        ? [`${seed}/${i + 1}/${e.key}`]
        : [],
    )
</script>

{#if split}
  <div class="storeys" role="group" aria-label="Storey">
    Storey
    <button aria-pressed={storey === null} onclick={() => (picked = null)}>All</button>
    {#each lists as _, i (i)}
      <button aria-pressed={storey === i} onclick={() => (picked = i)}>{i + 1}</button>
    {/each}
  </div>
  <p class="muted">
    What design {seed} in the Building tab takes besides its buildings: the rows' lines, feeders and splitters,
    the belts in the halls and along the spine, and the floors. Lifts between storeys count on the lower
    one, 48 m each at most. Then the building itself: columns, walls, windows, roofs and trim, by size
    and not in the build cost, as which of the game's sets to use is up to you. A hall's roof counts on
    its top storey; trees are left out.
  </p>
  <BuildList {list} {data} {built} {onbuilt} {keys} />
{:else}
  <p class="muted">One recipe alone is not split: its building takes what the floor plan does.</p>
{/if}

<style>
  .storeys {
    display: flex;
    align-items: center;
    gap: 3px;
    margin-bottom: 6px;
  }
  .storeys button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
  p {
    margin: 2px 0;
  }
  .muted {
    color: var(--muted);
  }
</style>
