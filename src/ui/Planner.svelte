<script lang="ts">
  import type { Highs } from 'highs'
  import { chainGraph, moduleGraph } from '../core/graph'
  import { planMachines } from '../core/machines'
  import { assign, autoModules, inGraph, type Module } from '../core/modules'
  import type { Flow } from '../core/pack'
  import { planChain, type PlanInput, type RecipeRun, type Target } from '../core/planner'
  import { loadSolver } from '../solver'
  import type { LoadedPack } from '../state.svelte'
  import type { ChainActions, Win } from './chain-context'
  import ChainCanvas from './ChainCanvas.svelte'
  import { percent, rate } from './format'
  import Icon from './Icon.svelte'
  import ItemPicker from './ItemPicker.svelte'
  import Splitter from './Splitter.svelte'

  type Props = { data: LoadedPack }
  let { data }: Props = $props()

  function stored<T>(key: string, fallback: T): T {
    try {
      return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') }
    } catch {
      return fallback // corrupt: start over
    }
  }

  // ponytail: one plan kept in localStorage until plans persist properly (roadmap M5)
  const blank: PlanInput = { resources: [], targets: [], tier: 4, research: false, rates: {} }
  let input = $state<PlanInput>(stored('bottleneck.planner', blank))
  $effect(() => localStorage.setItem('bottleneck.planner', JSON.stringify(input)))

  const panels = $state(
    stored('bottleneck.panels', { left: 350, right: 280, leftHidden: false, rightHidden: false }),
  )
  $effect(() => localStorage.setItem('bottleneck.panels', JSON.stringify(panels)))
  const columns = $derived(
    `${panels.leftHidden ? 0 : panels.left}px 1px minmax(0, 1fr) 1px ${panels.rightHidden ? 0 : panels.right}px`,
  )

  let highs = $state.raw<Highs | null>(null)
  let solverError = $state<string | null>(null)
  loadSolver().then(
    (h) => (highs = h),
    (e: unknown) => (solverError = `The solver failed to load: ${e}`),
  )

  const items = $derived([...data.pack.items].sort((a, b) => a.name.localeCompare(b.name)))
  const item = (id: string) => data.index.items.get(id)
  const known = (f: { itemId: string }) => data.index.items.has(f.itemId)

  const result = $derived.by(() => {
    const plain = $state.snapshot(input)
    const targets = plain.targets.filter(known)
    if (!highs || targets.length === 0) return null
    try {
      const resources = plain.resources.filter(known)
      return { plan: planChain(highs, data.pack, { ...plain, resources, targets }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  })

  // ponytail: one grouping kept beside the one plan, until plans persist properly (roadmap M5)
  const saved = stored('bottleneck.modules', {
    custom: null as Module[] | null,
    windows: [] as Win[],
  })
  const grouping = $state({ custom: saved.custom, windows: saved.windows })
  $effect(() => localStorage.setItem('bottleneck.modules', JSON.stringify(grouping)))

  const full = $derived(result?.plan ? chainGraph(result.plan, data.pack, input.tier) : null)
  const modules = $derived.by(() => {
    if (!full) return []
    if (grouping.custom) return inGraph(grouping.custom, full)
    return autoModules(full, (id) => item(id)?.name ?? id)
  })
  const graph = $derived(
    result?.plan ? chainGraph(result.plan, data.pack, input.tier, modules) : null,
  )
  const inner = (id: string) => {
    const module = modules.find((m) => m.id === id)
    return module && result?.plan ? moduleGraph(result.plan, data.pack, input.tier, module) : null
  }
  // a new set of recipes gets a fresh canvas, fitted to view; rates and grouping keep the viewport
  const structure = $derived(full?.nodes.map((n) => n.id).join('|'))

  // any change to the modules makes the grouping hand-made from then on
  const edit = (change: (ms: Module[]) => Module[]) =>
    (grouping.custom = change($state.snapshot(modules)))
  const win = (id: string) => grouping.windows.find((w) => w.id === id)
  const top = () => Math.max(0, ...grouping.windows.map((w) => w.z))
  const close = (id: string) => (grouping.windows = grouping.windows.filter((w) => w.id !== id))
  const actions: ChainActions = {
    rate: (id, rate) => (input.rates = { ...input.rates, [id]: rate }),
    toggle: (id) => {
      if (win(id)) return close(id)
      const n = grouping.windows.length % 8 // a new window cascades from the top left
      grouping.windows.push({
        id,
        x: 24 + 28 * n,
        y: 56 + 28 * n,
        width: 760,
        height: 480,
        z: top() + 1,
      })
    },
    rename: (id, name) => edit((ms) => ms.map((m) => (m.id === id ? { ...m, name } : m))),
    dissolve: (id) => {
      close(id)
      edit((ms) => ms.filter((m) => m.id !== id))
    },
    assign: (nodeIds, target) =>
      edit((ms) => {
        const into =
          target === 'new'
            ? { id: `group:${Date.now()}`, name: `Group ${ms.length + 1}`, nodeIds: [] }
            : (ms.find((m) => m.id === target) ?? null)
        return assign(ms, nodeIds, into)
      }),
    place: (id, box) => {
      const w = win(id)
      if (w) Object.assign(w, box)
    },
    raise: (id) => {
      const w = win(id)
      if (w && w.z < top()) w.z = top() + 1
    },
    closeAll: () => (grouping.windows = []),
    reset: () => (grouping.custom = null),
  }
  let view = $state<'graph' | 'table'>('graph')

  const building = (run: RecipeRun) =>
    data.index.machines.get(run.recipe.machineIds[0] ?? '')?.name ?? '?'
  const runs = $derived(
    [...(result?.plan?.runs ?? [])].sort(
      (a, b) =>
        building(a).localeCompare(building(b)) || a.recipe.name.localeCompare(b.recipe.name),
    ),
  )
  const machineCount = $derived(
    runs.reduce((sum, r) => sum + (planMachines(r.machines, 1)[0]?.count ?? 0), 0),
  )
  const available = $derived(new Map(input.resources.map((r) => [r.itemId, r.ratePerMin] as const)))

  function setKind(i: number, kind: string) {
    const itemId = input.targets[i]?.itemId ?? ''
    input.targets[i] =
      kind === 'fixed'
        ? { itemId, kind: 'fixed', ratePerMin: 10 }
        : { itemId, kind: 'share', share: 1, priority: 1 }
  }
  const addTarget = () =>
    input.targets.push({ itemId: '', kind: 'share', share: 1, priority: 1 } satisfies Target)
</script>

{#snippet number(value: number, set: (v: number) => void, label: string)}
  <input
    class="number"
    type="number"
    min="0"
    step="any"
    aria-label={label}
    {value}
    onchange={(e) => set(e.currentTarget.valueAsNumber)}
  />
{/snippet}

{#snippet flowTable(title: string, flows: Flow[], accent = false)}
  {#if flows.length}
    <h3>{title}</h3>
    <table>
      <tbody>
        {#each flows as f (f.itemId)}
          {@const it = item(f.itemId)}
          <tr>
            <td class="name"><Icon path={it?.icon ?? null} size={20} /> {it?.name ?? f.itemId}</td>
            <td class="num" class:accent>
              {rate(f.ratePerMin, it?.form)}
              {#if available.has(f.itemId) && title === 'Resources used'}
                <span class="muted">of {rate(available.get(f.itemId) ?? 0, it?.form)}</span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/snippet}

{#snippet flowList(flows: Flow[], machines: number)}
  {#each flows as f (f.itemId)}
    {@const it = item(f.itemId)}
    <div class="flow">
      <Icon path={it?.icon ?? null} size={16} />
      {it?.name ?? f.itemId}
      <span class="accent">{rate(f.ratePerMin * machines, it?.form)}</span>
    </div>
  {/each}
{/snippet}

<div class="planner" style:grid-template-columns={columns}>
  <aside inert={panels.leftHidden}>
    <section>
      <h3>Progress</h3>
      <div class="row">
        <select bind:value={input.tier} aria-label="Unlocked tier">
          {#each Array.from({ length: 11 }, (_, t) => t) as t (t)}
            <option value={t}>Tier {t}</option>
          {/each}
        </select>
        <label><input type="checkbox" bind:checked={input.research} /> MAM & alternates</label>
      </div>
    </section>

    <section>
      <h3>Resources you have</h3>
      {#each input.resources as r, i (i)}
        <div class="row">
          <ItemPicker {items} value={r.itemId} onpick={(id) => (r.itemId = id)} />
          {@render number(r.ratePerMin, (v) => (r.ratePerMin = v), 'Rate per minute')}
          <span class="muted">/min</span>
          <button class="remove" aria-label="Remove" onclick={() => input.resources.splice(i, 1)}>
            ×
          </button>
        </div>
      {/each}
      <button onclick={() => input.resources.push({ itemId: '', ratePerMin: 60 })}>
        Add resource
      </button>
    </section>

    <section>
      <h3>Products you want</h3>
      {#each input.targets as t, i (i)}
        <div class="target">
          <div class="row">
            <ItemPicker {items} value={t.itemId} onpick={(id) => (t.itemId = id)} />
            <button class="remove" aria-label="Remove" onclick={() => input.targets.splice(i, 1)}>
              ×
            </button>
          </div>
          <div class="row">
            <select
              aria-label="Amount"
              value={t.kind}
              onchange={(e) => setKind(i, e.currentTarget.value)}
            >
              <option value="share">Share</option>
              <option value="fixed">Fixed rate</option>
            </select>
            {#if t.kind === 'fixed'}
              {@render number(t.ratePerMin, (v) => (t.ratePerMin = v), 'Rate per minute')}
              <span class="muted">/min</span>
            {:else}
              {@render number(t.share, (v) => (t.share = v), 'Share')}
              <span class="muted">priority</span>
              {@render number(t.priority, (v) => (t.priority = v), 'Priority')}
            {/if}
          </div>
        </div>
      {/each}
      <button onclick={addTarget}>Add product</button>
      <p class="hint">
        Fixed rates are met exactly. Shares split what your resources allow; priority 1 is served
        first.
      </p>
    </section>
  </aside>
  <Splitter
    side="left"
    bind:width={panels.left}
    bind:collapsed={panels.leftHidden}
    min={300}
    max={640}
  />

  <section class="results">
    {#if solverError}
      <p class="message error">{solverError}</p>
    {:else if !highs}
      <p class="message muted">Loading the solver…</p>
    {:else if !result}
      <p class="message muted">Add a product to make.</p>
    {:else if result.error}
      <p class="message error">{result.error}</p>
    {:else if graph}
      <div class="view">
        <button class:active={view === 'graph'} onclick={() => (view = 'graph')}>Graph</button>
        <button class:active={view === 'table'} onclick={() => (view = 'table')}>Table</button>
      </div>
      {#if view === 'graph'}
        {#key structure}
          <ChainCanvas
            {graph}
            index={data.index}
            {modules}
            windows={grouping.windows}
            {inner}
            custom={!!grouping.custom}
            {actions}
          />
        {/key}
      {:else}
        <div class="table">
          <table>
            <thead>
              <tr>
                <th>Recipe</th><th>Building</th><th class="num">Machines</th><th>In</th><th>Out</th>
              </tr>
            </thead>
            <tbody>
              {#each runs as run (run.recipe.id)}
                {@const m = planMachines(run.machines, 1)[0]}
                <tr>
                  <td>{run.recipe.name}</td>
                  <td class="muted">{building(run)}</td>
                  <td class="num">{m?.count ?? 0} × {percent(m?.clock ?? 0)}</td>
                  <td>{@render flowList(run.recipe.inputs, run.machines)}</td>
                  <td>{@render flowList(run.recipe.outputs, run.machines)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  </section>

  <Splitter
    side="right"
    bind:width={panels.right}
    bind:collapsed={panels.rightHidden}
    min={220}
    max={560}
  />
  <aside inert={panels.rightHidden}>
    {#if result?.plan}
      {@const plan = result.plan}
      <section>
        <h3>Machines <span class="accent">{machineCount}</span></h3>
        {@render flowTable('Products', plan.products, true)}
        {@render flowTable('To supply', plan.supply, true)}
        {@render flowTable('Resources used', plan.used)}
        {@render flowTable('Byproducts', plan.byproducts)}
      </section>
    {/if}
  </aside>
</div>

<style>
  .planner {
    display: grid;
    height: 100%;
    min-height: 0;
  }
  aside {
    overflow-y: auto;
    background: var(--panel);
  }
  aside section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border);
  }
  aside > section > button {
    justify-self: start;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .target {
    display: grid;
    gap: 4px;
    padding-bottom: 6px;
  }
  .number {
    width: 48px;
  }
  .remove {
    padding: 2px 8px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .results {
    position: relative;
    min-width: 0;
  }
  .message {
    padding: 12px 20px;
  }
  .view {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 5;
    display: flex;
    gap: 4px;
  }
  .view .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .table {
    height: 100%;
    box-sizing: border-box;
    overflow: auto;
    padding: 48px 20px 24px;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  td,
  th {
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
    text-align: left;
  }
  th {
    font-weight: 600;
    color: var(--muted);
    font-size: 12px;
  }
  td.name {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .flow {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  .accent {
    color: var(--accent);
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
