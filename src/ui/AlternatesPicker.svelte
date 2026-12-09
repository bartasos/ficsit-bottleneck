<script lang="ts">
  import { alternateGroups, chosenOf, withAlternates } from '../core/alternates'
  import type { Recipe } from '../core/pack'
  import type { PlanInput } from '../core/planner'
  import type { LoadedPack } from '../state.svelte'
  import Icon from './Icon.svelte'

  type Props = {
    data: LoadedPack
    input: PlanInput
    onchange: (alternates: string[] | 'all') => void
  }
  let { data, input, onchange }: Props = $props()

  let open = $state(false)
  let query = $state('')

  const groups = $derived(alternateGroups(data.pack, input.tier))
  const chosen = $derived(chosenOf(input))
  const isOn = (r: Recipe) => chosen === 'all' || chosen.includes(r.id)
  const total = $derived(groups.reduce((n, g) => n + g.recipes.length, 0))
  const on = $derived(groups.reduce((n, g) => n + g.recipes.filter(isOn).length, 0))

  const name = (id: string) => data.index.items.get(id)?.name ?? id
  const flows = (r: Recipe) =>
    `${r.inputs.map((f) => name(f.itemId)).join(', ')} → ${r.outputs.map((f) => name(f.itemId)).join(', ')}`
  const iconOf = (r: Recipe) =>
    r.icon ?? data.index.items.get(r.outputs[0]?.itemId ?? '')?.icon ?? null

  // a group stays whole when its name matches; else only its recipes that do
  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    const hit = (text: string) => text.toLowerCase().includes(q)
    return groups
      .map((g) =>
        hit(g.name) ? g : { ...g, recipes: g.recipes.filter((r) => hit(r.name) || hit(flows(r))) },
      )
      .filter((g) => g.recipes.length > 0)
  })

  const set = (recipes: Recipe[], value: boolean) =>
    onchange(
      withAlternates(
        input,
        data.pack,
        recipes.map((r) => r.id),
        value,
      ),
    )
</script>

{#snippet recipe(r: Recipe)}
  <label class="recipe" title={flows(r)}>
    <input type="checkbox" checked={isOn(r)} onchange={(e) => set([r], e.currentTarget.checked)} />
    <Icon path={iconOf(r)} size={18} />
    <span class="name">{r.name}</span>
  </label>
{/snippet}

<div class="row">
  <button
    class="toggle"
    aria-expanded={open}
    title="Choose the alternate recipes you have unlocked: the planner uses only these"
    onclick={() => (open = !open)}
  >
    {open ? '▾' : '▸'} Alternate recipes
  </button>
  <span class="muted">{on} of {total}</span>
</div>

{#if open}
  <div class="picker">
    <div class="row">
      <input type="search" placeholder="Search alternates" bind:value={query} />
      <button onclick={() => onchange('all')}>All</button>
      <button onclick={() => onchange([])}>None</button>
    </div>
    <div class="list">
      {#each shown as g (g.name)}
        {#if g.recipes.length === 1 && g.recipes[0]}
          {@render recipe(g.recipes[0])}
        {:else}
          {@const count = g.recipes.filter(isOn).length}
          <div class="group">
            <label class="head">
              <input
                type="checkbox"
                checked={count === g.recipes.length}
                indeterminate={count > 0 && count < g.recipes.length}
                onchange={(e) => set(g.recipes, e.currentTarget.checked)}
              />
              <span class="name">{g.name}</span>
              <span class="muted">{count}/{g.recipes.length}</span>
            </label>
            {#each g.recipes as r (r.id)}
              {@render recipe(r)}
            {/each}
          </div>
        {/if}
      {:else}
        <p class="muted">No alternate recipes{query ? ' match' : ' at this tier'}.</p>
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
    gap: 2px;
    padding-right: 4px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .group {
    display: grid;
    gap: 2px;
    margin: 4px 0;
  }
  .head {
    font-weight: 600;
  }
  .group .recipe {
    padding-left: 22px;
  }
  .head .muted {
    margin-left: auto;
  }
</style>
