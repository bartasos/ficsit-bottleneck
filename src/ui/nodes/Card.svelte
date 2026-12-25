<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { Flow } from '../../core/pack'
  import { getChain, getTrace } from '../chain-context'
  import { flash } from '../flash'
  import Port from './Port.svelte'

  type Props = {
    /** The node id, to dim it while another node is traced. */
    id: string
    inputs: Flow[]
    outputs: Flow[]
    /** What input ports miss (hand-drawn chains). */
    short?: Flow[]
    /** A collapsed module or an embedded plan: drawn as a stack of cards. */
    stack?: boolean
    /** Its window is open. */
    active?: boolean
    header: Snippet
    footer: Snippet
  }
  let {
    id,
    inputs,
    outputs,
    short = [],
    stack = false,
    active = false,
    header,
    footer,
  }: Props = $props()

  const chain = getChain()
  const trace = getTrace()
  const dim = $derived(!!trace.related && !trace.related.has(id))
  const peer = $derived(trace.peers.get(id))
</script>

<div
  class="card"
  class:dim
  class:stack
  class:active
  class:peer={peer !== undefined}
  style:--peer={peer === undefined ? undefined : `var(--person-${peer})`}
  {@attach !chain.readonly && flash(`node:${id}`)}
>
  <header>{@render header()}</header>
  <div class="labels">
    <span>→ Inputs <b>{inputs.length}</b></span>
    <span><b>{outputs.length}</b> Outputs →</span>
  </div>
  <div class="ports">
    <div>
      {#each inputs as flow (flow.itemId)}
        <Port {flow} side="in" short={short.find((s) => s.itemId === flow.itemId)?.ratePerMin} />
      {/each}
    </div>
    <div>
      {#each outputs as flow (flow.itemId)}<Port {flow} side="out" />{/each}
    </div>
  </div>
  <footer>{@render footer()}</footer>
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
    transition: opacity 0.15s;
  }
  .stack {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
    box-shadow:
      5px 5px 0 -1px var(--panel),
      5px 5px 0 0 var(--border);
  }
  .active {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  /* someone else has it selected */
  .peer {
    outline: 2px solid var(--peer);
    outline-offset: 3px;
  }
  .dim {
    opacity: 0.25;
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

  /* what the header and footer snippets of every card use */
  .card :global(.head-icon) {
    flex: none;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 6px;
    background: var(--raised);
  }
  .card :global(.title) {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .card :global(.title > *) {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .card :global(.title > :first-child) {
    font-size: 14px;
    font-weight: 600;
  }
  .card :global(.title > :last-child) {
    color: var(--muted);
  }
  .card :global(.pill) {
    flex: none;
    padding: 2px 10px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    background: none;
    color: var(--accent);
    font-weight: 600;
  }
  .card :global(.chip) {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    font-variant-numeric: tabular-nums;
  }
  .card :global(.chip.power) {
    border-color: color-mix(in srgb, var(--accent) 50%, transparent);
    color: var(--accent);
  }
  .card :global(.end) {
    margin-left: auto;
  }
</style>
