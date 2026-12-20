<script lang="ts">
  import type { Highs } from 'highs'
  import { compareRecipes, DEFAULT_WEIGHTS, scoreOf, type Weights } from '../core/compare'
  import type { Flow, Recipe } from '../core/pack'
  import { routeWeightsOf, type PlanInput } from '../core/planner'
  import type { LoadedPack } from '../state.svelte'
  import { power, rate } from './format'
  import Icon from './Icon.svelte'

  type Props = {
    highs: Highs
    data: LoadedPack
    input: PlanInput
    itemId: string
    /** Where the rate starts: what the plan makes of the item now. */
    ratePerMin: number
    onuse: (recipe: Recipe) => void
    onclose: () => void
  }
  let { highs, data, input, itemId, ratePerMin, onuse, onclose }: Props = $props()

  // svelte-ignore state_referenced_locally
  let target = $state(ratePerMin)
  const WEIGHTS = 'bottleneck.weights'
  function load(): Weights {
    try {
      const saved = JSON.parse(localStorage.getItem(WEIGHTS) ?? '{}')
      return {
        inputs: { ...DEFAULT_WEIGHTS.inputs, ...saved.inputs },
        outputs: { ...DEFAULT_WEIGHTS.outputs, ...saved.outputs },
      }
    } catch {
      return structuredClone(DEFAULT_WEIGHTS) // corrupt: start over
    }
  }
  const weights = $state(load())
  $effect(() => localStorage.setItem(WEIGHTS, JSON.stringify(weights)))
  let weighing = $state(false)

  const item = (id: string) => data.index.items.get(id)
  const main = $derived(item(itemId))
  const options = $derived(
    target > 0 ? compareRecipes(highs, data.pack, $state.snapshot(input), itemId, target) : [],
  )

  type Key = 'score' | 'buildings' | 'raw' | 'power' | 'cost'
  const rows = $derived(
    options.map((o) => {
      if ('error' in o.result) return { ...o, error: o.result.error, view: null }
      const { plan, totals } = o.result
      const { raw, imports, score } = scoreOf(
        plan,
        data.pack,
        weights,
        routeWeightsOf(input),
        totals.drawMW,
      )
      const sum = (fs: { ratePerMin?: number; amount?: number }[]) =>
        fs.reduce((s, f) => s + (f.ratePerMin ?? f.amount ?? 0), 0)
      const values: Record<Key, number> = {
        score,
        buildings: totals.buildings.reduce((s, b) => s + b.count, 0),
        raw: sum(raw),
        power: totals.drawMW,
        cost: sum(totals.cost),
      }
      return { ...o, error: null, view: { plan, totals, raw, imports, values } }
    }),
  )
  const best = $derived(
    Object.fromEntries(
      (['score', 'buildings', 'raw', 'power', 'cost'] as Key[]).map((k) => [
        k,
        Math.min(...rows.flatMap((r) => (r.view ? [r.view.values[k]] : []))),
      ]),
    ) as Record<Key, number>,
  )
  let sort = $state<Key>('score')
  const sorted = $derived(
    rows.toSorted(
      (a, b) => (a.view?.values[sort] ?? Infinity) - (b.view?.values[sort] ?? Infinity),
    ),
  )
  // the items a weight can be set for: what any chain takes in, and the byproducts
  const weighed = $derived({
    inputs: [
      ...new Set(
        rows.flatMap((r) =>
          [...(r.view?.raw ?? []), ...(r.view?.imports ?? [])].map((f) => f.itemId),
        ),
      ),
    ],
    outputs: [...new Set(rows.flatMap((r) => r.view?.plan.byproducts.map((f) => f.itemId) ?? []))],
  })

  const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
  const list = (fs: Flow[]) =>
    fs
      .map((f) => `${item(f.itemId)?.name ?? f.itemId} ${rate(f.ratePerMin, item(f.itemId)?.form)}`)
      .join('\n')
  // what the recipe's own step takes for each one it makes
  const perOne = (r: Recipe) => {
    const out = r.outputs[0]?.ratePerMin ?? 1
    return r.inputs
      .map((f) => `${number.format(f.ratePerMin / out)} ${item(f.itemId)?.name ?? f.itemId}`)
      .join(', ')
  }
  const machineName = (r: Recipe) => data.index.machines.get(r.machineIds[0] ?? '')?.name ?? '?'

  let dialog = $state<HTMLDialogElement>()
  $effect(() => dialog?.showModal())
</script>

{#snippet head(key: Key, label: string, title: string)}
  <th class="num">
    <button class:active={sort === key} {title} onclick={() => (sort = key)}>{label}</button>
  </th>
{/snippet}

{#snippet cell(key: Key, value: number, text: string, title = '')}
  <td class="num" class:best={value <= best[key] + 1e-9} {title}>{text}</td>
{/snippet}

<dialog bind:this={dialog} {onclose} aria-label="Compare recipes">
  <header>
    <Icon path={main?.icon ?? null} size={28} />
    <h2>Recipes for {main?.name ?? itemId}</h2>
    <label class="rate">
      making
      <input
        type="number"
        min="0"
        step="any"
        value={target}
        onchange={(e) => (target = Number(e.currentTarget.value) || 0)}
      />
      /min
    </label>
    <button class:active={weighing} onclick={() => (weighing = !weighing)}>Weights</button>
    <button class="close" aria-label="Close" onclick={() => dialog?.close()}>×</button>
  </header>
  <p class="hint">
    Each row is the whole chain from raw materials with that recipe making the item, the rest as the
    plan has it (tier, research, alternates, clocks). Best in each column is green; click a heading
    to sort. Score: what goes in, each item times its weight, less what byproducts are worth, plus
    buildings, power and byproducts by the plan's weights.
  </p>

  {#if weighing}
    <div class="weights">
      <div>
        <h4>Inputs: weight per unit (1 = an ore)</h4>
        {#each weighed.inputs as id (id)}
          <label>
            <Icon path={item(id)?.icon ?? null} size={16} />
            <span class="name">{item(id)?.name ?? id}</span>
            <input
              type="number"
              step="0.1"
              value={weights.inputs[id] ?? 1}
              onchange={(e) => (weights.inputs[id] = Number(e.currentTarget.value) || 0)}
            />
          </label>
        {/each}
      </div>
      <div>
        <h4>Byproducts: worth per unit (0 = nothing)</h4>
        {#each weighed.outputs as id (id)}
          <label>
            <Icon path={item(id)?.icon ?? null} size={16} />
            <span class="name">{item(id)?.name ?? id}</span>
            <input
              type="number"
              step="0.1"
              value={weights.outputs[id] ?? 0}
              onchange={(e) => (weights.outputs[id] = Number(e.currentTarget.value) || 0)}
            />
          </label>
        {:else}
          <p class="muted">None.</p>
        {/each}
      </div>
      <button
        onclick={() => {
          weights.inputs = { ...DEFAULT_WEIGHTS.inputs }
          weights.outputs = { ...DEFAULT_WEIGHTS.outputs }
        }}
      >
        Reset weights
      </button>
    </div>
  {/if}

  <div class="table">
    <table>
      <thead>
        <tr>
          <th>Recipe</th>
          {@render head(
            'score',
            'Score /min',
            'Inputs weighed, less byproducts weighed: lower is better',
          )}
          {@render head(
            'buildings',
            'Buildings',
            'Every building of the chain; in brackets, this recipe’s own',
          )}
          {@render head('raw', 'Raw /min', 'Raw materials the chain takes, summed in plain units')}
          {@render head('power', 'Power', 'What the chain’s buildings draw')}
          {@render head('cost', 'Build cost', 'Items to build the chain, summed')}
          <th>Byproducts</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {#each sorted as r (r.recipe.id)}
          <tr>
            <td class="recipe">
              <div class="name">
                {r.recipe.name}
                {#if !r.chosen}<span class="tag" title="An alternate the plan has not ticked">
                    not ticked
                  </span>{/if}
              </div>
              <div class="muted" title="What this step takes for each one it makes">
                {machineName(r.recipe)} · {perOne(r.recipe)} → 1
              </div>
            </td>
            {#if r.view}
              {@const v = r.view}
              {@render cell('score', v.values.score, number.format(v.values.score))}
              {@render cell(
                'buildings',
                v.values.buildings,
                `${v.values.buildings} (${r.own})`,
                v.totals.buildings
                  .map(
                    (b) =>
                      `${b.count}× ${data.index.machines.get(b.machineId)?.name ?? b.machineId}`,
                  )
                  .join('\n'),
              )}
              {@render cell(
                'raw',
                v.values.raw,
                number.format(v.values.raw),
                list(v.raw) + (v.imports.length ? `\nTo bring in:\n${list(v.imports)}` : ''),
              )}
              {@render cell('power', v.values.power, power(v.values.power))}
              {@render cell(
                'cost',
                v.values.cost,
                number.format(v.values.cost),
                v.totals.cost
                  .map((c) => `${c.amount}× ${item(c.itemId)?.name ?? c.itemId}`)
                  .join('\n'),
              )}
              <td class="by" title={list(v.plan.byproducts)}>
                {#each v.plan.byproducts as f (f.itemId)}
                  <Icon path={item(f.itemId)?.icon ?? null} size={16} />
                {:else}
                  <span class="muted">none</span>
                {/each}
                {#if v.imports.length}
                  <div class="warn" title={list(v.imports)}>{v.imports.length} to bring in</div>
                {/if}
              </td>
            {:else}
              <td colspan="6" class="warn">{r.error}</td>
            {/if}
            <td>
              <button
                title="Lock this recipe for {main?.name ??
                  'the item'} in the plan, ticking it if an alternate"
                onclick={() => {
                  onuse(r.recipe)
                  dialog?.close()
                }}
              >
                Use this
              </button>
            </td>
          </tr>
        {:else}
          <tr><td colspan="8" class="muted">No recipe makes this at the plan's tier.</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</dialog>

<style>
  dialog {
    width: min(1100px, 94vw);
    max-height: 88vh;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    color: var(--text);
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.5);
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .rate {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    color: var(--muted);
  }
  .rate input {
    width: 70px;
  }
  .close {
    padding: 2px 8px;
  }
  .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .hint {
    margin: 8px 16px 0;
    font-size: 12px;
    color: var(--muted);
  }
  .weights {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px 24px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--border);
  }
  .weights > div {
    display: grid;
    gap: 4px;
    align-content: start;
  }
  .weights > button {
    justify-self: start;
  }
  h4 {
    margin: 4px 0;
    font-size: 12px;
    color: var(--muted);
  }
  .weights label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .weights .name {
    flex: 1;
  }
  .weights input {
    width: 64px;
  }
  .table {
    overflow: auto;
    padding: 8px 16px 16px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 6px 8px;
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
  }
  th button {
    padding: 2px 6px;
    font-size: 12px;
  }
  .num {
    text-align: right;
    white-space: nowrap;
  }
  .best {
    color: var(--good);
    font-weight: 600;
  }
  .recipe .name {
    font-weight: 600;
  }
  .tag {
    margin-left: 6px;
    padding: 0 6px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-size: 11px;
    font-weight: normal;
    color: var(--muted);
  }
  .muted {
    font-size: 12px;
    color: var(--muted);
  }
  .warn {
    font-size: 12px;
    color: var(--danger);
  }
  .by {
    max-width: 140px;
  }
  td > button {
    white-space: nowrap;
  }
</style>
