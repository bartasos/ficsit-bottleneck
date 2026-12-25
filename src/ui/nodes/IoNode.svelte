<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte'
  import type { ChainNode } from '../../core/graph'
  import { app } from '../../state.svelte'
  import { getChain, getTrace } from '../chain-context'
  import { flash } from '../flash'
  import { rate } from '../format'
  import Icon from '../Icon.svelte'

  type Props = {
    id: string
    data: { node: Exclude<ChainNode, { kind: 'recipe' | 'module' | 'plan' }> }
  }
  let { id, data }: Props = $props()

  const chain = getChain()
  const trace = getTrace()

  const LABELS = {
    resource: 'Resource',
    supply: 'To supply',
    product: 'Product',
    byproduct: 'Byproduct',
    in: 'Comes in',
    out: 'Goes out',
    splitter: 'Splitter',
    merger: 'Merger',
    sink: 'Sink',
  } as const

  const node = $derived(data.node)
  const kind = $derived(node.kind)
  const takes = $derived(!['resource', 'supply', 'in'].includes(kind))
  const gives = $derived(['resource', 'supply', 'in', 'splitter', 'merger'].includes(kind))
  const flow = $derived(node.outputs[0] ?? node.inputs[0])
  const item = $derived(app.current?.index.items.get(flow?.itemId ?? ''))
  const peer = $derived(trace.peers.get(id))
  // drawn by hand: a supply's cap and a product's target are set on the card
  const editable = $derived(
    chain.hand && (kind === 'supply' || kind === 'product' || kind === 'byproduct'),
  )
  const short = $derived(node.short?.[0]?.ratePerMin)
  const points = $derived(
    kind === 'sink' && item?.sinkPoints ? item.sinkPoints * (flow?.ratePerMin ?? 0) : 0,
  )
  const unit = $derived(rate(0, item?.form).replace(/^0 ?/, ''))

  function setTarget(value: number) {
    chain.actions.target(id, Number.isFinite(value) && value >= 0 ? value : null)
  }
</script>

<div
  class="card {kind}"
  class:dim={!!trace.related && !trace.related.has(id)}
  class:peer={peer !== undefined}
  class:short={!!short}
  style:--peer={peer === undefined ? undefined : `var(--person-${peer})`}
  title={short ? `${rate(short, item?.form)} short of the target` : undefined}
  {@attach !chain.readonly && flash(`node:${id}`)}
>
  {#if takes}
    <Handle type="target" position={Position.Left} id="in:{flow?.itemId}" />
  {/if}
  {#if gives}
    <Handle type="source" position={Position.Right} id="out:{flow?.itemId}" />
  {/if}
  <span class="icon"><Icon path={item?.icon ?? null} size={26} /></span>
  <div class="text">
    <span class="kind">
      {kind === 'supply' && chain.hand ? 'Supply' : LABELS[kind]}{#if editable || kind === 'sink'}
        · {rate(flow?.ratePerMin ?? 0, item?.form)}{/if}
    </span>
    <strong title={item?.name}>{item?.name ?? flow?.itemId}</strong>
  </div>
  {#if editable}
    <input
      class="nodrag nowheel"
      type="number"
      min="0"
      step="any"
      placeholder="any"
      aria-label={kind === 'supply' ? 'Supply up to' : 'Target rate'}
      title={kind === 'supply'
        ? `Up to this much, ${unit}; empty: as much as needed`
        : `Target, ${unit}; empty: takes whatever reaches it`}
      value={node.limit ?? ''}
      onchange={(e) => setTarget(e.currentTarget.valueAsNumber)}
    />
  {:else if points}
    <span class="rate" title="Sink points per minute">
      {points.toLocaleString('en', { maximumFractionDigits: 0 })} pts
    </span>
  {:else}
    <span class="rate">{rate(flow?.ratePerMin ?? 0, item?.form)}</span>
  {/if}
</div>

<style>
  /* size matches what ChainCanvas gives the layout */
  .card {
    height: 100%;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    font-size: 12px;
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
  .supply {
    border-color: var(--accent);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  strong,
  .kind {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .kind {
    color: var(--muted);
    font-size: 11px;
  }
  .supply .kind {
    color: var(--accent);
  }
  .rate {
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .supply .rate,
  .product .rate {
    color: var(--accent);
  }
  input {
    width: 56px;
    padding: 0 4px;
  }
  .byproduct {
    opacity: 0.8;
  }
  .splitter,
  .merger {
    border-style: dashed;
  }
  .card.short {
    border-color: var(--danger);
    box-shadow: inset 3px 0 0 var(--danger);
  }
  .card.dim {
    opacity: 0.25;
  }
  .card.peer {
    outline: 2px solid var(--peer);
    outline-offset: 3px;
  }
</style>
