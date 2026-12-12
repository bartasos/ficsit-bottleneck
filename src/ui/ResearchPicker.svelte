<script lang="ts">
  import { researchedOf, researchList, withResearch, type Research } from '../core/alternates'
  import type { PlanInput } from '../core/planner'
  import type { LoadedPack } from '../state.svelte'
  import { unlockLabel } from './format'

  type Props = {
    data: LoadedPack
    input: PlanInput
    onchange: (researched: string[] | 'all') => void
  }
  let { data, input, onchange }: Props = $props()

  let open = $state(false)
  let query = $state('')

  const list = $derived(researchList(data.pack))
  const done = $derived(researchedOf(input))
  const isOn = (e: Research) => done === 'all' || done.includes(e.name)
  const on = $derived(list.filter(isOn).length)

  const recipes = (e: Research) => e.recipes.map((r) => r.name).join(', ')
  const name = (id: string) => data.index.items.get(id)?.name ?? id

  // a research matches by its name, the recipes it unlocks or what they make
  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase()
    if (!q) return list
    const hit = (text: string) => text.toLowerCase().includes(q)
    return list.filter(
      (e) =>
        hit(e.name) ||
        e.recipes.some((r) => hit(r.name) || r.outputs.some((f) => hit(name(f.itemId)))),
    )
  })
</script>

<div class="row">
  <button
    class="toggle"
    aria-expanded={open}
    title="Tick the MAM research you have done: the planner uses only the recipes it unlocks"
    onclick={() => (open = !open)}
  >
    {open ? '▾' : '▸'} MAM research
  </button>
  <span class="muted">{on} of {list.length}</span>
</div>

{#if open}
  <div class="picker">
    <div class="row">
      <input type="search" placeholder="Search research or recipes" bind:value={query} />
      <button onclick={() => onchange('all')}>All</button>
      <button onclick={() => onchange([])}>None</button>
    </div>
    <div class="list">
      {#each shown as e (e.name)}
        <label class="entry" title={recipes(e)}>
          <input
            type="checkbox"
            checked={isOn(e)}
            onchange={(ev) =>
              onchange(withResearch(input, data.pack, [e.name], ev.currentTarget.checked))}
          />
          <span class="text">
            <span class="name">
              {e.name}
              {#if e.kind !== 'research'}<span class="kind">
                  {unlockLabel({ kind: e.kind, tier: 0, name: e.name })}
                </span>{/if}
            </span>
            <span class="recipes">{recipes(e)}</span>
          </span>
        </label>
      {:else}
        <p class="muted">{query ? 'No research matches.' : 'This game data has no research.'}</p>
      {/each}
    </div>
  </div>
{/if}

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .toggle {
    padding: 2px 8px;
  }
  .muted {
    font-size: 12px;
    color: var(--muted);
  }
  .picker {
    display: grid;
    gap: 6px;
  }
  .picker input[type='search'] {
    flex: 1;
    min-width: 0;
  }
  .picker button {
    padding: 2px 8px;
  }
  .list {
    max-height: 360px;
    overflow-y: auto;
    display: grid;
    gap: 4px;
    padding-right: 4px;
  }
  .entry {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }
  .text {
    display: grid;
    min-width: 0;
  }
  .name,
  .recipes {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .recipes {
    font-size: 12px;
    color: var(--muted);
  }
  .kind {
    font-size: 11px;
    color: var(--muted);
    margin-left: 4px;
  }
</style>
