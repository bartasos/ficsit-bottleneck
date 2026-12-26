<script lang="ts">
  import type { BuildEntry, BuildList } from '../core/build-list'
  import type { LoadedPack } from '../state.svelte'
  import { metres } from './format'
  import Icon from './Icon.svelte'

  /**
   * What there is to build, ticked off, and what it costs. `keys`: the ticks an entry stands
   * for, all set and taken away together; its own key if not given.
   */
  type Props = {
    list: BuildList
    data: LoadedPack
    built: string[]
    onbuilt: (built: string[]) => void
    keys?: (entry: BuildEntry) => string[]
  }
  let { list, data, built, onbuilt, keys = (e) => [e.key] }: Props = $props()

  const ticked = (e: BuildEntry) => keys(e).every((k) => built.includes(k))
  const done = $derived(list.entries.filter(ticked).length)
  function tick(e: BuildEntry) {
    const others = built.filter((k) => !keys(e).includes(k))
    onbuilt(ticked(e) ? others : [...others, ...keys(e)])
  }
  const amount = (e: BuildEntry) => {
    const length = metres(Math.ceil(e.length / 100) * 100)
    if (/^(lift|column|beam)/.test(e.key)) return `${e.count.toLocaleString('en')} · ${length}`
    return e.length ? length : e.count.toLocaleString('en')
  }
</script>

{#if !list.priced}
  <p class="warn">Import the game folder again to read what these cost.</p>
{/if}
<p class="muted">
  Tick what you have built: {done} of {list.entries.length}, kept with the plan.
</p>
<table>
  <tbody>
    {#each list.entries as e (e.key)}
      <tr class:ticked={ticked(e)}>
        <td>
          <label class="name">
            <input type="checkbox" checked={ticked(e)} onchange={() => tick(e)} />
            {e.name}
          </label>
        </td>
        <td class="num">{amount(e)}</td>
      </tr>
    {/each}
  </tbody>
</table>
{#if list.cost.length}
  <h4>Build cost</h4>
  <table>
    <tbody>
      {#each list.cost as c (c.itemId)}
        {@const it = data.index.items.get(c.itemId)}
        <tr>
          <td>
            <span class="name">
              <Icon path={it?.icon ?? null} size={20} />
              {it?.name ?? c.itemId}
            </span>
          </td>
          <td class="num">{c.amount.toLocaleString('en')}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  h4 {
    margin: 0;
    font-size: 14px;
  }
  p {
    margin: 2px 0;
  }
  .muted {
    color: var(--muted);
  }
  .warn {
    color: var(--accent);
  }
  table {
    margin: 10px 0 18px;
    border-collapse: collapse;
    font-size: 13px;
  }
  td {
    padding: 3px 16px 3px 0;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .ticked td {
    color: var(--muted);
    text-decoration: line-through;
  }
  input[type='checkbox'] {
    margin: 0;
    accent-color: var(--accent);
  }
</style>
