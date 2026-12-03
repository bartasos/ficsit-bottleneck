<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte'
  import type { ChainNode } from '../../core/graph'
  import { planMachines } from '../../core/machines'
  import type { Flow } from '../../core/pack'
  import { app } from '../../state.svelte'
  import { percent, rate } from '../format'
  import Icon from '../Icon.svelte'

  type Props = { data: { node: Extract<ChainNode, { kind: 'recipe' }> } }
  let { data }: Props = $props()

  const node = $derived(data.node)
  const index = $derived(app.current?.index)
  const building = $derived(index?.machines.get(node.recipe.machineIds[0] ?? '')?.name ?? '?')
  const icon = $derived(
    node.recipe.icon ?? index?.items.get(node.outputs[0]?.itemId ?? '')?.icon ?? null,
  )
  const machines = $derived(planMachines(node.machines, 1)[0])
</script>

{#snippet port(f: Flow, side: 'in' | 'out')}
  {@const item = index?.items.get(f.itemId)}
  <div class="port {side}" title={item?.name}>
    <Handle
      type={side === 'in' ? 'target' : 'source'}
      position={side === 'in' ? Position.Left : Position.Right}
      id="{side}:{f.itemId}"
    />
    <Icon path={item?.icon ?? null} size={18} />
    <span class="name">{item?.name ?? f.itemId}</span>
    <span class="rate">{rate(f.ratePerMin, item?.form)}</span>
  </div>
{/snippet}

<div class="card">
  <header>
    <Icon path={icon} size={28} />
    <div class="title">
      <strong>{node.recipe.name}</strong>
      <span>{building}</span>
    </div>
    <span class="pill">{machines?.count ?? 0} × {percent(machines?.clock ?? 0)}</span>
  </header>
  <div class="ports">
    <div>
      {#each node.inputs as f (f.itemId)}{@render port(f, 'in')}{/each}
    </div>
    <div>
      {#each node.outputs as f (f.itemId)}{@render port(f, 'out')}{/each}
    </div>
  </div>
</div>

<style>
  /* heights match the size ChainCanvas gives the layout */
  .card {
    height: 100%;
    box-sizing: border-box;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-size: 12px;
  }
  header {
    height: 46px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border-bottom: 1px solid var(--border);
  }
  .title {
    flex: 1;
    min-width: 0;
    display: grid;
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
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }
  .ports {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 4px 0;
  }
  .port {
    position: relative;
    height: 24px;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 0 10px;
  }
  .port.out {
    flex-direction: row-reverse;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .out .name {
    text-align: right;
  }
  .rate {
    color: var(--accent);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
</style>
