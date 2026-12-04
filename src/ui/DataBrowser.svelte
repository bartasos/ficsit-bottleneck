<script lang="ts">
  import { availableAtTier, type Recipe, type Vec3 } from '../core/pack'
  import type { LoadedPack } from '../state.svelte'
  import { metres as size } from './format'
  import Icon from './Icon.svelte'
  import RecipeCard from './RecipeCard.svelte'

  type Props = { data: LoadedPack }
  let { data }: Props = $props()

  type Selection = { kind: 'item' | 'recipe'; id: string }

  let query = $state('')
  let view = $state<'items' | 'recipes'>('items')
  let tier = $state(-1) // -1 = no tier filter
  let research = $state(true)
  let selected = $state<Selection | null>(null)

  const TIERS = Array.from({ length: 11 }, (_, i) => i)
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

  const available = $derived((r: Recipe) => tier < 0 || availableAtTier(r, tier, research))
  const needle = $derived(query.trim().toLowerCase())
  const matches = (name: string) => name.toLowerCase().includes(needle)

  const items = $derived(
    data.pack.items
      .filter((i) => {
        const madeBy = data.index.madeBy.get(i.id)
        return matches(i.name) && (!madeBy || madeBy.some(available))
      })
      .sort(byName),
  )
  const recipes = $derived(
    data.pack.recipes.filter((r) => matches(r.name) && available(r)).sort(byName),
  )

  const item = $derived(selected?.kind === 'item' ? data.index.items.get(selected.id) : undefined)
  const recipe = $derived(
    selected?.kind === 'recipe' ? data.pack.recipes.find((r) => r.id === selected?.id) : undefined,
  )

  /** Game units are cm; shown in m, as the game's build grid. */
  const metres = (v: Vec3) => [v.x, v.y, v.z].map((n) => +(n / 100).toFixed(2)).join(', ')
  const facing = (v: Vec3) => [v.x, v.y, v.z].map((n) => +n.toFixed(2)).join(', ')

  const selectItem = (id: string) => (selected = { kind: 'item', id })
  const selectRecipe = (id: string) => (selected = { kind: 'recipe', id })
</script>

{#snippet recipeList(title: string, list: Recipe[] | undefined)}
  {@const all = list ?? []}
  {@const shown = all.filter(available)}
  <h3>{title} <span class="count">{shown.length}</span></h3>
  {#each shown as r (r.id)}
    <RecipeCard recipe={r} {data} onItem={selectItem} onRecipe={selectRecipe} />
  {:else}
    <p class="muted">None{all.length ? ' at this tier' : ''}.</p>
  {/each}
  {#if shown.length && all.length > shown.length}
    <p class="muted">{all.length - shown.length} more hidden by the tier filter.</p>
  {/if}
{/snippet}

<div class="browser">
  <aside>
    <div class="filters">
      <input type="search" placeholder="Search" bind:value={query} />
      <div class="row">
        <div class="toggle">
          <button class:on={view === 'items'} onclick={() => (view = 'items')}>
            Items {items.length}
          </button>
          <button class:on={view === 'recipes'} onclick={() => (view = 'recipes')}>
            Recipes {recipes.length}
          </button>
        </div>
      </div>
      <div class="row">
        <select bind:value={tier} aria-label="Tier">
          <option value={-1}>All tiers</option>
          {#each TIERS as t (t)}<option value={t}>Up to tier {t}</option>{/each}
        </select>
        <label class:muted={tier < 0}>
          <input type="checkbox" bind:checked={research} disabled={tier < 0} /> MAM & alternates
        </label>
      </div>
    </div>
    <ul>
      {#if view === 'items'}
        {#each items as i (i.id)}
          <li>
            <button class:on={selected?.id === i.id} onclick={() => selectItem(i.id)}>
              <Icon path={i.icon} />
              <span>{i.name}</span>
              {#if i.form !== 'solid'}<span class="muted">{i.form}</span>{/if}
            </button>
          </li>
        {/each}
      {:else}
        {#each recipes as r (r.id)}
          {@const icon = r.icon ?? data.index.items.get(r.outputs[0]?.itemId ?? '')?.icon ?? null}
          <li>
            <button class:on={selected?.id === r.id} onclick={() => selectRecipe(r.id)}>
              <Icon path={icon} />
              <span>{r.name}</span>
              {#if r.alternate}<span class="muted">alt</span>{/if}
            </button>
          </li>
        {/each}
      {/if}
    </ul>
  </aside>

  <section>
    {#if item}
      <header>
        <Icon path={item.icon} size={64} />
        <div>
          <h2>{item.name}</h2>
          <p class="muted">
            {item.form} · stack {item.stackSize} · {item.sinkPoints} sink points · {item.mod}
          </p>
        </div>
      </header>
      {@render recipeList('Made by', data.index.madeBy.get(item.id))}
      {@render recipeList('Used in', data.index.usedIn.get(item.id))}
    {:else if recipe}
      <RecipeCard {recipe} {data} onItem={selectItem} onRecipe={selectRecipe} />
      {#each recipe.machineIds as id (id)}
        {@const machine = data.index.machines.get(id)}
        {@const box = machine?.footprint}
        {#if box}
          <h3>{machine?.name} footprint</h3>
          <p>
            {size(box.max.x - box.min.x)} × {size(box.max.y - box.min.y)}, {size(
              box.max.z - box.min.z,
            )} high
          </p>
        {/if}
        {#if machine?.ports}
          <h3>{machine.name} ports <span class="count">{machine.ports.length}</span></h3>
          <table>
            <thead>
              <tr><th>Kind</th><th>Way</th><th>Name</th><th>Position (m)</th><th>Facing</th></tr>
            </thead>
            <tbody>
              {#each machine.ports as p (p.name)}
                <tr>
                  <td>{p.kind}</td>
                  <td>{p.direction}</td>
                  <td>{p.name}</td>
                  <td>{metres(p.position)}</td>
                  <td>{facing(p.facing)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      {/each}
    {:else}
      <p class="muted">Pick an item or recipe.</p>
    {/if}
  </section>
</div>

<style>
  .browser {
    display: grid;
    grid-template-columns: 320px 1fr;
    height: 100%;
    min-height: 0;
  }
  aside {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-right: 1px solid var(--border);
    background: var(--panel);
  }
  .filters {
    display: grid;
    gap: 8px;
    padding: 10px;
    border-bottom: 1px solid var(--border);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .toggle {
    display: flex;
    width: 100%;
  }
  .toggle button {
    flex: 1;
    border-radius: 0;
  }
  .toggle button:first-child {
    border-radius: var(--radius) 0 0 var(--radius);
  }
  .toggle button:last-child {
    border-radius: 0 var(--radius) var(--radius) 0;
  }
  .toggle .on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  ul {
    flex: 1;
    overflow-y: auto;
    list-style: none;
    margin: 0;
    padding: 4px;
  }
  li button {
    all: unset;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    border-radius: 4px;
    cursor: pointer;
  }
  li button:hover {
    background: var(--raised);
  }
  li button.on {
    background: var(--raised);
    box-shadow: inset 2px 0 var(--accent);
  }
  table {
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 2px 12px 2px 0;
    text-align: left;
  }
  th {
    color: var(--muted);
    font-weight: normal;
  }
  li button span:first-of-type {
    flex: 1;
  }
  section {
    overflow-y: auto;
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  section header {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  h3 {
    margin-top: 12px;
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .count {
    color: var(--accent);
  }
  .muted {
    color: var(--muted);
  }
</style>
