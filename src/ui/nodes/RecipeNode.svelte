<script lang="ts">
  import type { ChainNode } from '../../core/graph'
  import { boost } from '../../core/machines'
  import { app } from '../../state.svelte'
  import { getChain } from '../chain-context'
  import { percent, rate } from '../format'
  import Icon from '../Icon.svelte'
  import Card from './Card.svelte'
  import PowerChip from './PowerChip.svelte'

  type Props = { id: string; data: { node: Extract<ChainNode, { kind: 'recipe' }> } }
  let { id, data }: Props = $props()

  const chain = getChain()
  const node = $derived(data.node)
  const index = $derived(app.current?.index)
  const machine = $derived(index?.machines.get(node.recipe.machineIds[0] ?? ''))
  // the recipe's own main output, which is power for a generator (power has no port)
  const main = $derived(node.recipe.outputs[0])
  const icon = $derived(
    node.recipe.icon ?? index?.items.get(main?.itemId ?? '')?.icon ?? machine?.icon ?? null,
  )
  const build = $derived(node.build)
  const amplifier = $derived(machine?.amplifier)
  // a hand-drawn chain's recipes are fixed: nothing to lock
  const locked = $derived(!chain.hand && (chain.input.locked?.includes(node.recipe.id) ?? false))
  // what of "count × clock" the card sets itself
  const own = $derived(
    [
      chain.input.counts?.[node.key] !== undefined && 'building count',
      chain.input.clocks?.[node.key] !== undefined && 'clock',
    ].filter(Boolean),
  )
  const limit = $derived(chain.input.limits?.[node.key])
  const limited = $derived(limit && index?.items.get(limit.itemId))
  const SIGN = { max: '≤', exactly: '=', min: '≥' } as const
  const range = $derived(node.recipe.rateRange)
  const unit = $derived(index?.items.get(main?.itemId ?? '')?.form === 'solid' ? '/min' : 'm³/min')

  function setRate(value: number) {
    if (range && Number.isFinite(value))
      chain.actions.rate(node.key, Math.min(range.max, Math.max(range.min, value)))
  }
</script>

<Card {id} inputs={node.inputs} outputs={node.outputs} short={node.short}>
  {#snippet header()}
    <span class="head-icon"><Icon path={icon} size={32} /></span>
    <div class="title">
      <strong>{node.recipe.name}</strong>
      <span>
        {machine?.name ?? '?'}{#if locked}<span
            class="set"
            title="Locked: only this recipe makes its main output"
          >
            &nbsp;· Locked
          </span>{/if}
      </span>
    </div>
    {#if main}
      <span class="pill">
        {rate(main.ratePerMin * node.machines, index?.items.get(main.itemId)?.form)}
      </span>
    {/if}
  {/snippet}
  {#snippet footer()}
    <PowerChip mw={node.powerMW} />
    <span
      class="chip"
      class:set={own.length > 0}
      title={own.length ? `This card has its own ${own.join(' and ')}` : undefined}
    >
      <Icon path={machine?.icon ?? null} size={16} />
      {build.count} × {percent(build.clock)}
    </span>
    {#if build.shards}
      <span class="chip" title="Power shards in these buildings: one per 50 % above 100 %">
        {build.shards} shards
      </span>
    {/if}
    {#if amplifier && (build.sloops || !chain.readonly)}
      <!-- toggling is not selecting: the card would light up its trace -->
      <button
        class="chip nodrag"
        class:on={build.sloops > 0}
        disabled={chain.readonly}
        title={build.sloops
          ? 'Empty the somersloop slots'
          : `Fill every somersloop slot: ${amplifier.multiplier}× output from the same input, ${amplifier.multiplier ** amplifier.powerExponent}× power. Fewer in the card's settings`}
        onclick={(e) => {
          e.stopPropagation()
          chain.actions.sloops(node.key, build.sloops ? 0 : amplifier.slots)
        }}
      >
        {build.sloops
          ? `${boost(machine, build.sloops / build.count)}× · ${build.sloops} sloops`
          : 'Amplify'}
      </button>
    {/if}
    {#if limit}
      <span
        class="chip set"
        title="Limited: {limited?.name ?? limit.itemId} {limit.kind === 'max'
          ? 'at most'
          : limit.kind === 'min'
            ? 'at least'
            : 'exactly'} {rate(limit.ratePerMin, limited?.form)}"
      >
        {SIGN[limit.kind]}
        {rate(limit.ratePerMin, limited?.form)}
      </span>
    {/if}
    {#if range && main}
      <label
        class="chip"
        title="What one building makes where it stands: {range.min}–{range.max} {unit}"
      >
        <input
          class="nodrag nowheel"
          type="number"
          min={range.min}
          max={range.max}
          step="any"
          disabled={chain.readonly}
          value={node.recipe.outputs[0]?.ratePerMin}
          onchange={(e) => setRate(e.currentTarget.valueAsNumber)}
        />
        {unit} each
      </label>
    {/if}
    {#if node.recipe.note}
      <span class="chip end ideal" title={node.recipe.note}>Ideal rate</span>
    {/if}
    {#if chain.changed.has(node.recipe.id)}
      <span class="chip end changed" title="New game data changed this recipe">Changed</span>
    {/if}
  {/snippet}
</Card>

<style>
  input {
    width: 56px;
    padding: 0 4px;
  }
  .ideal {
    color: var(--muted);
    cursor: help;
  }
  button.chip {
    background: none;
    color: var(--muted);
    font: inherit;
  }
  button.chip.on,
  .chip.set {
    border-color: var(--accent);
    color: var(--accent);
  }
  .title .set {
    color: var(--accent);
  }
  .changed {
    border-color: var(--accent);
    color: var(--accent);
  }
  .ideal + .changed {
    margin-left: 0;
  }
</style>
