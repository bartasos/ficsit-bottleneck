<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte'
  import type { ChainNode } from '../../core/graph'
  import { groupPowerMW, planMachines } from '../../core/machines'
  import type { Flow } from '../../core/pack'
  import { app } from '../../state.svelte'
  import { percent, power, rate } from '../format'
  import Icon from '../Icon.svelte'

  type Props = {
    data: {
      node: Extract<ChainNode, { kind: 'recipe' }>
      /** Sets what one building makes of the first output (Air Collector). */
      onrate: (recipeId: string, rate: number) => void
    }
  }
  let { data }: Props = $props()

  const node = $derived(data.node)
  const index = $derived(app.current?.index)
  const machine = $derived(index?.machines.get(node.recipe.machineIds[0] ?? ''))
  const main = $derived(node.outputs[0])
  const icon = $derived(node.recipe.icon ?? index?.items.get(main?.itemId ?? '')?.icon ?? null)
  const group = $derived(planMachines(node.machines, 1)[0])
  const range = $derived(node.recipe.rateRange)
  const unit = $derived(index?.items.get(main?.itemId ?? '')?.form === 'solid' ? '/min' : 'm³/min')

  function setRate(value: number) {
    if (range && Number.isFinite(value))
      data.onrate(node.recipe.id, Math.min(range.max, Math.max(range.min, value)))
  }
</script>

{#snippet port(f: Flow, side: 'in' | 'out')}
  {@const item = index?.items.get(f.itemId)}
  <div class="port {side}" title={item?.name}>
    <Handle
      type={side === 'in' ? 'target' : 'source'}
      position={side === 'in' ? Position.Left : Position.Right}
      id="{side}:{f.itemId}"
    />
    <span class="icon"><Icon path={item?.icon ?? null} size={26} /></span>
    <span class="text">
      <span class="name">{item?.name ?? f.itemId}</span>
      <strong>{rate(f.ratePerMin, item?.form)}</strong>
    </span>
  </div>
{/snippet}

<div class="card">
  <header>
    <span class="icon big"><Icon path={icon} size={32} /></span>
    <div class="title">
      <strong>{node.recipe.name}</strong>
      <span>{machine?.name ?? '?'}</span>
    </div>
    {#if main}
      <span class="pill">{rate(main.ratePerMin, index?.items.get(main.itemId)?.form)}</span>
    {/if}
  </header>
  <div class="labels">
    <span>→ Inputs <b>{node.inputs.length}</b></span>
    <span><b>{node.outputs.length}</b> Outputs →</span>
  </div>
  <div class="ports">
    <div>
      {#each node.inputs as f (f.itemId)}{@render port(f, 'in')}{/each}
    </div>
    <div>
      {#each node.outputs as f (f.itemId)}{@render port(f, 'out')}{/each}
    </div>
  </div>
  <footer>
    {#if machine && group && machine.powerMW > 0}
      <span class="chip power">ϟ {power(groupPowerMW(group, machine))}</span>
    {/if}
    <span class="chip">
      <Icon path={machine?.icon ?? null} size={16} />
      {group?.count ?? 0} × {percent(group?.clock ?? 0)}
    </span>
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
          value={node.recipe.outputs[0]?.ratePerMin}
          onchange={(e) => setRate(e.currentTarget.valueAsNumber)}
        />
        {unit} each
      </label>
    {/if}
    {#if node.recipe.note}
      <span class="chip ideal" title={node.recipe.note}>Ideal rate</span>
    {/if}
  </footer>
</div>

<style>
  /* heights add up to the size ChainCanvas gives the layout */
  .card {
    height: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    font-size: 12px;
  }
  header {
    height: 60px;
    flex: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border);
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 6px;
    background: var(--raised);
  }
  .icon.big {
    width: 42px;
    height: 42px;
  }
  .title {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .title strong {
    font-size: 14px;
  }
  .title strong,
  .title span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .title span {
    color: var(--muted);
  }
  .pill {
    flex: none;
    padding: 2px 10px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    color: var(--accent);
    font-weight: 600;
  }
  .labels {
    height: 26px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 12px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .labels b {
    margin: 0 4px;
    color: var(--text);
  }
  .ports {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
    padding: 0 8px 6px;
  }
  .ports > div {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .port {
    position: relative;
    height: 48px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--raised) 60%, transparent);
  }
  .port.out {
    flex-direction: row-reverse;
  }
  /* connectors sit on the card edge, level with their port */
  .port.in :global(.svelte-flow__handle) {
    left: -9px;
  }
  .port.out :global(.svelte-flow__handle) {
    right: -9px;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .out .text {
    text-align: right;
  }
  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--muted);
  }
  .text strong {
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  footer {
    height: 40px;
    flex: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    border-top: 1px solid var(--border);
    background: color-mix(in srgb, var(--bg) 50%, transparent);
    border-radius: 0 0 10px 10px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    font-variant-numeric: tabular-nums;
  }
  .chip.power {
    border-color: color-mix(in srgb, var(--accent) 50%, transparent);
    color: var(--accent);
  }
  .chip input {
    width: 56px;
    padding: 0 4px;
  }
  .chip.ideal {
    margin-left: auto;
    color: var(--muted);
    cursor: help;
  }
</style>
