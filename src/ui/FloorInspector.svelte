<script module lang="ts">
  /** What is picked on the floor plan: a part or a belt by its node's or edge's id, a lift by its index. */
  export type Pick = { kind: 'part' | 'belt'; id: string } | { kind: 'lift'; i: number }
</script>

<script lang="ts">
  import { useSvelteFlow } from '@xyflow/svelte'
  import { STACK, type Belt, type Factory, type Part } from '../core/factory'
  import { FOUNDATION } from '../core/layout'
  import type { Flow } from '../core/pack'
  import type { LoadedPack } from '../state.svelte'
  import { linesLabel, metres, percent, rate } from './format'
  import Icon from './Icon.svelte'

  /**
   * The floor plan's find box, and what is `picked` on it, described. Finding a recipe picks
   * its row; finding an item pins it (`pinned`), as the legend does; either zooms to it.
   * `name`: a part's name as its label shows it.
   */
  type Props = {
    factory: Factory
    data: LoadedPack
    reasons: Map<string, string>
    name: (p: Part) => string
    picked: Pick | null
    pinned: string | null
  }
  let { factory, data, reasons, name, picked = $bindable(), pinned = $bindable() }: Props = $props()

  const { fitView } = useSvelteFlow()
  const item = (id: string) => data.index.items.get(id)
  const itemName = (id: string) => item(id)?.name ?? id
  const to = (l: number) => (l ? `level ${l}, ${metres(l * STACK)} up` : 'the floor')
  const flowsOf = (p: Part) => [...p.node.inputs, ...p.node.outputs]
  const partOf = (id: string) => factory.parts.find((p) => p.node.id === id)
  const length = ({ points }: Belt) =>
    points.reduce((n, q, i) => {
      const p = points[i - 1]
      return p ? n + Math.abs(q.x - p.x) + Math.abs(q.y - p.y) : n
    }, 0)

  const zoomTo = (parts: Part[]) =>
    parts.length &&
    void fitView({
      nodes: parts.map((p) => ({ id: p.node.id })),
      // clear of this panel on the left
      padding: { left: '290px', right: '10%', y: '10%' },
      maxZoom: 2,
      duration: 300,
    })
  function go(id: string) {
    picked = { kind: 'part', id }
    zoomTo(factory.parts.filter((p) => p.node.id === id))
  }

  let query = $state('')
  let missed = $state(false)
  const items = $derived([...new Set(factory.belts.map((b) => b.edge.itemId))])
  const names = $derived([...new Set([...factory.parts.map(name), ...items.map(itemName)].sort())])
  // the item found and pinned, unpinned when the box is cleared
  let found: string | null = null
  // a recipe or item of the name typed, else the first whose name holds it
  function find() {
    const q = query.trim().toLowerCase()
    if (!q) {
      if (pinned === found) pinned = null
      found = null
      return
    }
    const by = (test: (named: string) => boolean) => ({
      part: factory.parts.find((p) => test(name(p).toLowerCase())),
      itemId: items.find((id) => test(itemName(id).toLowerCase())),
    })
    const exact = by((n) => n === q)
    const { part, itemId } = exact.part || exact.itemId ? exact : by((n) => n.includes(q))
    missed = !part && !itemId
    if (itemId) pinned = found = itemId
    if (part) go(part.node.id)
    else zoomTo(factory.parts.filter((p) => flowsOf(p).some((f) => f.itemId === itemId)))
  }
  // a pick from the list comes as an input event that is no typing (Chrome: a plain Event)
  const picking = (e: Event) =>
    !(e instanceof InputEvent) || e.inputType === 'insertReplacementText'

  const part = $derived(picked?.kind === 'part' ? partOf(picked.id) : undefined)
  const belt = $derived.by(() => {
    const p = picked
    return p?.kind === 'belt'
      ? factory.belts.find((b) => b.edge.id === p.id && b.line === 0)
      : undefined
  })
  const lift = $derived(picked?.kind === 'lift' ? factory.lifts[picked.i] : undefined)
  const KINDS: Record<string, string> = {
    resource: 'Resource',
    supply: 'Material to supply',
    product: 'Product',
    byproduct: 'Byproduct',
    plan: 'A plan used as a building',
  }
</script>

{#snippet flows(label: string, list: Flow[])}
  {#if list.length}
    <h5>{label}</h5>
    <ul>
      {#each list as f (f.itemId)}
        <li>
          <Icon path={item(f.itemId)?.icon ?? null} size={16} />
          <span class="name">{itemName(f.itemId)}</span>
          <span class="muted">{rate(f.ratePerMin, item(f.itemId)?.form)}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet link(id: string)}
  {@const p = partOf(id)}
  {#if p}<button class="link" onclick={() => go(id)}>{name(p)}</button>{:else}?{/if}
{/snippet}

<div class="inspector nowheel nopan nodrag">
  <form
    onsubmit={(e) => {
      e.preventDefault()
      find()
    }}
  >
    <input
      type="search"
      list="floor-names"
      placeholder="Find an item or recipe"
      aria-label="Find an item or recipe on the floor"
      bind:value={query}
      oninput={(e) => {
        missed = false
        if (picking(e) || !query.trim()) find()
      }}
    />
    <datalist id="floor-names">
      {#each names as n (n)}<option value={n}></option>{/each}
    </datalist>
  </form>
  {#if missed}<p class="muted">Not on this floor.</p>{/if}
  {#if part || belt || lift}
    <div class="card">
      <button class="close" aria-label="Close" onclick={() => (picked = null)}>×</button>
      {#if part}
        {@const n = part.node}
        <h4>{name(part)}</h4>
        {#if n.kind === 'recipe'}
          {@const building = data.index.machines.get(n.recipe.machineIds[0] ?? '')?.name ?? '?'}
          <p>{n.build.count} × {building} at {percent(n.build.clock)}</p>
        {:else}
          <p class="muted">{KINDS[n.kind] ?? n.kind}</p>
        {/if}
        {#if part.row}
          <p class="muted">
            {metres(part.width)} × {metres(part.height)} · {part.width / FOUNDATION} × {part.height /
              FOUNDATION} foundations
          </p>
        {/if}
        {#if reasons.get(n.id)}<p class="warn">{reasons.get(n.id)}</p>{/if}
        {@render flows('In', n.inputs)}
        {@render flows('Out', n.outputs)}
        <p class="muted hint">Lit: what feeds it and what it feeds.</p>
      {:else if belt}
        {@const e = belt.edge}
        {@const form = item(e.itemId)?.form}
        {@const at = [0, ...belt.levels, 0]}
        <h4 class="title">
          <Icon path={item(e.itemId)?.icon ?? null} size={16} />
          {itemName(e.itemId)}
        </h4>
        <p>{rate(e.ratePerMin, form)}{linesLabel(e.lines)}</p>
        <dl>
          <dt>From</dt>
          <dd>{@render link(e.source)}</dd>
          <dt>To</dt>
          <dd>{@render link(e.target)}</dd>
          <dt>Length</dt>
          <dd>
            {metres(Math.round(length(belt) / 100) * 100)}{(e.lines?.count ?? 1) > 1
              ? ` × ${e.lines?.count}`
              : ''}
          </dd>
          <dt>Runs on</dt>
          <dd>
            {[...new Set(belt.levels)]
              .sort((a, b) => a - b)
              .map(to)
              .join('; ')}
          </dd>
          <dt>Lifts</dt>
          <dd>{at.filter((l, i) => i && l !== at[i - 1]).length}</dd>
        </dl>
      {:else if lift}
        <h4 class="title">
          <Icon path={item(lift.itemId)?.icon ?? null} size={16} />
          {item(lift.itemId)?.form === 'solid' ? 'Lift' : 'Pipe up'} · {itemName(lift.itemId)}
        </h4>
        <p>{linesLabel(lift.lines).replace(' · ', '')}</p>
        <p class="muted">
          From {to(lift.low)} to {to(lift.high)}: {metres((lift.high - lift.low) * STACK)}
        </p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .inspector {
    width: 260px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
  }
  input {
    width: 100%;
    box-sizing: border-box;
  }
  .card {
    position: relative;
    padding: 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    max-height: 60vh;
    overflow-y: auto;
  }
  .close {
    position: absolute;
    top: 4px;
    right: 4px;
    padding: 0 6px;
    border: none;
    background: none;
    color: var(--muted);
  }
  h4 {
    margin: 0 18px 2px 0;
    font-size: 13px;
  }
  h5 {
    margin: 8px 0 2px;
    font-size: 11px;
    color: var(--muted);
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li,
  .title {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .muted {
    color: var(--muted);
  }
  .warn {
    color: var(--accent);
  }
  .hint {
    margin-top: 8px;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 8px;
    margin: 6px 0 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .link {
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
    text-align: left;
  }
  .link:hover {
    text-decoration: underline;
  }
</style>
