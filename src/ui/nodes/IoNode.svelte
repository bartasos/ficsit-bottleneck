<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte'
  import type { ChainNode } from '../../core/graph'
  import { app } from '../../state.svelte'
  import { getTrace } from '../chain-context'
  import { rate } from '../format'
  import Icon from '../Icon.svelte'

  type Props = {
    id: string
    data: { node: Exclude<ChainNode, { kind: 'recipe' | 'module' | 'plan' }> }
  }
  let { id, data }: Props = $props()

  const trace = getTrace()

  const LABELS = {
    resource: 'Resource',
    supply: 'To supply',
    product: 'Product',
    byproduct: 'Byproduct',
    in: 'Comes in',
    out: 'Goes out',
  } as const

  const node = $derived(data.node)
  const out = $derived(node.kind === 'resource' || node.kind === 'supply' || node.kind === 'in')
  const flow = $derived(node.outputs[0] ?? node.inputs[0])
  const item = $derived(app.current?.index.items.get(flow?.itemId ?? ''))
  const peer = $derived(trace.peers.get(id))
</script>

<div
  class="card {node.kind}"
  class:dim={!!trace.related && !trace.related.has(id)}
  class:peer={peer !== undefined}
  style:--peer={peer === undefined ? undefined : `var(--person-${peer})`}
>
  <Handle
    type={out ? 'source' : 'target'}
    position={out ? Position.Right : Position.Left}
    id="{out ? 'out' : 'in'}:{flow?.itemId}"
  />
  <span class="icon"><Icon path={item?.icon ?? null} size={26} /></span>
  <div class="text">
    <span class="kind">{LABELS[node.kind]}</span>
    <strong title={item?.name}>{item?.name ?? flow?.itemId}</strong>
  </div>
  <span class="rate">{rate(flow?.ratePerMin ?? 0, item?.form)}</span>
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
  strong {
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
  .byproduct {
    opacity: 0.8;
  }
  .card.dim {
    opacity: 0.25;
  }
  .card.peer {
    outline: 2px solid var(--peer);
    outline-offset: 3px;
  }
</style>
