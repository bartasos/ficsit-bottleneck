<script lang="ts">
  import type { Flow, Recipe } from '../core/pack'
  import type { LoadedPack } from '../state.svelte'
  import { rate, seconds, unlockLabel } from './format'
  import Icon from './Icon.svelte'

  type Props = {
    recipe: Recipe
    data: LoadedPack
    onItem: (id: string) => void
    onRecipe: (id: string) => void
  }
  let { recipe, data, onItem, onRecipe }: Props = $props()

  const machines = $derived(
    recipe.machineIds.map((id) => data.index.machines.get(id)?.name ?? id).join(', '),
  )
</script>

{#snippet flows(list: Flow[])}
  <ul>
    {#each list as flow}
      {@const item = data.index.items.get(flow.itemId)}
      <li>
        <button class="flow" onclick={() => onItem(flow.itemId)}>
          <Icon path={item?.icon ?? null} size={20} />
          <span class="name">{item?.name ?? flow.itemId}</span>
          <span class="rate">{rate(flow.ratePerMin, item?.form)}</span>
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

<article>
  <header>
    <button class="title" onclick={() => onRecipe(recipe.id)}>{recipe.name}</button>
    {#if recipe.note}<span class="badge" title={recipe.note}>Ideal rate</span>{/if}
    {#if recipe.rateRange}
      <span class="badge" title="Depends on where the building stands">
        {recipe.rateRange.min}–{recipe.rateRange.max} each
      </span>
    {/if}
    {#each recipe.unlocks as unlock}
      <span class="badge" title={unlock.name}>{unlockLabel(unlock)}</span>
    {/each}
    <span class="machine">{machines} · {seconds(recipe.durationSec)}</span>
  </header>
  <div class="body">
    {@render flows(recipe.inputs)}
    <span class="arrow">→</span>
    {@render flows(recipe.outputs)}
  </div>
</article>

<style>
  article {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 8px 10px;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
  }
  .title {
    all: unset;
    cursor: pointer;
    font-weight: 600;
  }
  .title:hover {
    color: var(--accent);
  }
  .badge {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--raised);
    color: var(--muted);
  }
  .machine {
    margin-left: auto;
    color: var(--muted);
    font-size: 12px;
  }
  .body {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 8px;
  }
  .arrow {
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .flow {
    all: unset;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 4px;
    border-radius: 4px;
    cursor: pointer;
  }
  .flow:hover {
    background: var(--raised);
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rate {
    color: var(--accent);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
