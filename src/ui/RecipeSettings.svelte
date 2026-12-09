<script lang="ts">
  import { boost } from '../core/machines'
  import type { Limit, PlanInput, RecipeRun } from '../core/planner'
  import type { LoadedPack } from '../state.svelte'
  import type { ChainActions } from './chain-context'
  import { flash } from './flash'
  import { percent, rate } from './format'
  import Icon from './Icon.svelte'

  type Props = {
    run: RecipeRun
    input: PlanInput
    data: LoadedPack
    actions: ChainActions
    /** The chain is drawn by hand: its recipes are fixed, so there is nothing to lock. */
    hand: boolean
    onclose: () => void
  }
  let { run, input, data, actions, hand, onclose }: Props = $props()

  // settings go by the run's key: the recipe, or the node of a hand-drawn chain
  const id = $derived(run.key)
  const machine = $derived(data.index.machines.get(run.recipe.machineIds[0] ?? ''))
  const amplifier = $derived(machine?.amplifier)
  const item = (itemId: string) => data.index.items.get(itemId)
  const main = $derived(item(run.recipe.outputs[0]?.itemId ?? ''))
  // as on the card: the recipe's own icon, else its main output's, else the building's
  const icon = $derived(run.recipe.icon ?? main?.icon ?? machine?.icon ?? null)
  const clock = $derived(input.clocks?.[id])
  const limit = $derived(input.limits?.[id])
  // what each port carries now, so a new limit starts from the chain as it is
  const ports = $derived(
    [...run.recipe.outputs, ...run.recipe.inputs].map((f) => ({
      itemId: f.itemId,
      ratePerMin: Math.round(f.ratePerMin * run.machines * 1000) / 1000,
    })),
  )
  const unit = (itemId: string) => rate(0, item(itemId)?.form).replace(/^0 ?/, '')
  const clockRange = $derived({
    min: Math.max(1, (machine?.clockMin ?? 0.01) * 100),
    max: Math.min(250, (machine?.clockMax ?? 1) * 100),
  })

  function setClock(value: number) {
    if (!Number.isFinite(value)) return actions.clock(id, null)
    actions.clock(id, Math.min(clockRange.max, Math.max(clockRange.min, value)) / 100)
  }
  function setPort(itemId: string) {
    const port = ports.find((p) => p.itemId === itemId)
    actions.limit(
      id,
      port ? { itemId, kind: limit?.kind ?? 'max', ratePerMin: port.ratePerMin } : null,
    )
  }
  const change = (part: Partial<Limit>) => limit && actions.limit(id, { ...limit, ...part })
</script>

<section {@attach flash(`node:recipe:${id}`)}>
  <div class="head">
    <span class="icon"><Icon path={icon} size={32} /></span>
    <div class="title">
      <h3>{run.recipe.name}</h3>
      <span class="muted">
        <Icon path={machine?.icon ?? null} size={16} />
        {machine?.name ?? '?'} · {run.build.count} × {percent(run.build.clock)}
      </span>
    </div>
    <button class="close" aria-label="Close settings" onclick={onclose}>×</button>
  </div>
  {#if !hand}
    <label title="Only this recipe makes {main?.name ?? 'its main output'}, whatever else would do">
      <input
        type="checkbox"
        checked={input.locked?.includes(id) ?? false}
        onchange={(e) => actions.lock(id, e.currentTarget.checked)}
      />
      Lock recipe
    </label>
    <button
      class="compare"
      title="Every recipe for {main?.name ?? 'its main output'} side by side, each as a whole chain"
      onclick={() => actions.compare(run.recipe.outputs[0]?.itemId ?? '')}
    >
      Compare recipes
    </button>
  {/if}
  <label class="row" title="These buildings run up to this clock; empty: the plan's">
    Clock up to
    <input
      class="number"
      type="number"
      min={clockRange.min}
      max={clockRange.max}
      step="any"
      placeholder={String((input.clock ?? 1) * 100)}
      value={clock === undefined ? '' : Math.round(clock * 10000) / 100}
      onchange={(e) => setClock(e.currentTarget.valueAsNumber)}
    />
    %
  </label>
  <label
    class="row"
    title="Buildings you have or will build: the solver keeps within them, clocked down as needed; empty: as many as needed"
  >
    Buildings
    <input
      class="number"
      type="number"
      min="1"
      step="1"
      placeholder={String(run.build.count)}
      value={input.counts?.[id] ?? ''}
      onchange={(e) => {
        const n = Math.round(e.currentTarget.valueAsNumber)
        actions.count(id, Number.isFinite(n) ? Math.max(1, n) : null)
      }}
    />
  </label>
  {#if amplifier}
    <label class="row">
      Somersloops
      <select
        value={Math.min(input.sloops?.[id] ?? 0, amplifier.slots)}
        onchange={(e) => actions.sloops(id, Number(e.currentTarget.value))}
      >
        {#each Array.from({ length: amplifier.slots + 1 }, (_, n) => n) as n (n)}
          <option value={n}>
            {n ? `${n} of ${amplifier.slots} · ${boost(machine, n)}× output` : 'None'}
          </option>
        {/each}
      </select>
    </label>
  {/if}
  <label class="row" title="Keep what one port carries within a rate: the solver plans around it">
    Limit
    {#if limit}<Icon path={item(limit.itemId)?.icon ?? null} size={20} />{/if}
    <select value={limit?.itemId ?? ''} onchange={(e) => setPort(e.currentTarget.value)}>
      <option value="">None</option>
      {#each ports as p (p.itemId)}
        <option value={p.itemId}>{item(p.itemId)?.name ?? p.itemId}</option>
      {/each}
    </select>
  </label>
  {#if limit}
    <div class="row">
      <select
        class="kind"
        aria-label="Limit kind"
        value={limit.kind}
        onchange={(e) => change({ kind: e.currentTarget.value as Limit['kind'] })}
      >
        <option value="max">at most</option>
        <option value="exactly">exactly</option>
        <option value="min">at least</option>
      </select>
      <input
        class="number"
        type="number"
        min="0"
        step="any"
        aria-label="Limit rate"
        value={limit.ratePerMin}
        onchange={(e) => {
          const v = e.currentTarget.valueAsNumber
          if (v >= 0) change({ ratePerMin: v })
        }}
      />
      <span class="muted">{unit(limit.itemId)}</span>
    </div>
  {/if}
</section>

<style>
  /* floats a gap above the panel, with a faint glow: it is what you are working on */
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin-top: 8px;
    padding: 14px;
    /* runs to the window's edge, like the panel below it */
    border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
    border-right: none;
    border-radius: 10px 0 0 10px;
    background: var(--raised);
    box-shadow:
      0 0 18px -4px color-mix(in srgb, var(--accent) 22%, transparent),
      0 10px 24px -12px rgb(0 0 0 / 0.6);
    animation: rise 0.18s ease-out;
  }
  @keyframes rise {
    from {
      opacity: 0;
      translate: 0 6px;
    }
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 6px;
    background: var(--panel);
  }
  .title {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  /* a narrow panel wraps the name and building line rather than cut them */
  .title span :global(img) {
    vertical-align: middle;
  }
  h3 {
    margin: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .row select {
    min-width: 0;
    flex: 1;
  }
  .number {
    width: 80px;
  }
  .row .kind {
    flex: none;
  }
  .kind ~ .number {
    flex: 1;
    min-width: 0;
  }
  .close {
    align-self: start;
    border: none;
    background: none;
    color: var(--muted);
  }
  .muted {
    color: var(--muted);
  }
</style>
