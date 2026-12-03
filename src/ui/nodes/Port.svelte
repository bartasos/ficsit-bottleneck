<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte'
  import type { Flow } from '../../core/pack'
  import { app } from '../../state.svelte'
  import { rate } from '../format'
  import Icon from '../Icon.svelte'

  /** `short`: what this input misses, per minute. */
  type Props = { flow: Flow; side: 'in' | 'out'; short?: number }
  let { flow, side, short }: Props = $props()

  const item = $derived(app.current?.index.items.get(flow.itemId))
</script>

<div
  class="port {side}"
  class:short={!!short}
  title={short ? `${item?.name}: ${rate(short, item?.form)} short` : item?.name}
>
  <Handle
    type={side === 'in' ? 'target' : 'source'}
    position={side === 'in' ? Position.Left : Position.Right}
    id="{side}:{flow.itemId}"
  />
  <span class="icon"><Icon path={item?.icon ?? null} size={26} /></span>
  <span class="text">
    <span class="name">{item?.name ?? flow.itemId}</span>
    <strong>{rate(flow.ratePerMin, item?.form)}</strong>
  </span>
</div>

<style>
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
  /* an input that isn't fed in full */
  .port.short {
    background: color-mix(in srgb, var(--danger) 18%, transparent);
    box-shadow: inset 3px 0 0 var(--danger);
  }
  .short strong {
    color: var(--danger);
  }
  /* connectors sit on the card edge, level with their port */
  .port.in :global(.svelte-flow__handle) {
    left: -9px;
  }
  .port.out :global(.svelte-flow__handle) {
    right: -9px;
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
  strong {
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
</style>
