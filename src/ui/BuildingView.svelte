<script lang="ts">
  import { designBuilding } from '../core/building'
  import type { Factory, Part } from '../core/factory'
  import type { ChainGraph, ChainNode, Lines } from '../core/graph'
  import { FOUNDATION, type Row } from '../core/layout'
  import type { Box } from '../core/pack'
  import { splitFactory } from '../core/split'
  import { nextSeed, type RoofShape, type StyleName } from '../core/styles'
  import type { LoadedPack } from '../state.svelte'
  import type { BuildingScene } from './building-scene'
  import { itemColour } from './colours.svelte'
  import FactoryFloor from './FactoryFloor.svelte'
  import { metres } from './format'

  /**
   * The finished building for the chain, drawn from `seed`; another through `onseed`. It
   * splits the chain over halls and storeys, or stands around its one floor (`factory`) with
   * `oneFloor`, changed through `ononefloor`. `reasons`: why a recipe has no row.
   */
  type Props = {
    factory: Factory
    graph: ChainGraph
    rows: Map<string, Row>
    linesOf: (itemId: string, ratePerMin: number) => Lines | null
    boxesOf: (part: Part) => Box[] | undefined
    data: LoadedPack
    reasons: Map<string, string>
    seed: number
    onseed: (seed: number) => void
    oneFloor: boolean
    ononefloor: (oneFloor: boolean) => void
  }
  let {
    factory,
    graph,
    rows,
    linesOf,
    boxesOf,
    data,
    reasons,
    seed,
    onseed,
    oneFloor,
    ononefloor,
  }: Props = $props()

  const split = $derived(oneFloor ? null : splitFactory(graph, rows, seed, linesOf, boxesOf))
  const building = $derived(designBuilding(split ?? factory, seed, boxesOf))

  const ROOF: Record<RoofShape, string> = {
    gable: 'pitched roof',
    gables: 'rows of pitched roofs',
    sawtooth: 'sawtooth roof',
    monitor: 'raised lantern roof',
    stepped: 'stepped roof',
    flat: 'flat roof with skylights',
    vault: 'vaulted roof',
    waves: 'waving roof',
    butterfly: 'butterfly roof',
    shed: 'roofs sloping one way',
    basilica: 'high nave over lower aisles',
  }
  const STYLE: Record<StyleName, string> = {
    works: 'Brick-and-steel works',
    deco: 'Art deco',
    frame: 'Steel frame and glass',
    raw: 'Brutalist concrete',
    garden: 'Timber and green roofs',
    gothic: 'Industrial gothic',
  }
  const about = $derived.by(() => {
    if (!building) return ''
    const { min, max } = building.bounds
    const [w, d] = [max.x - min.x, max.y - min.y]
    const flat = (factory.width * factory.height) / FOUNDATION ** 2
    const halls = split
      ? `${building.halls === 1 ? 'one hall' : `${building.halls} halls`} along a spine, up to ${building.storeys} storeys`
      : building.halls === 1
        ? 'one hall'
        : `${building.halls} halls side by side`
    const ground = split
      ? ` It covers ${building.covers} foundations; the floor plan's one floor is ${flat}.`
      : ''
    return `${STYLE[building.style.name]}, ${building.style.palette.name}: ${ROOF[building.style.roof]}, ${halls}, ${metres(w)} × ${metres(d)}, ${w / FOUNDATION} × ${d / FOUNDATION} foundations, ${metres(max.z)} high.${ground}`
  })

  let host = $state<HTMLDivElement>()
  let scene = $state.raw<BuildingScene>()
  let error = $state('')
  // the view the camera was last fitted to
  let fitted = ''
  // the storey looked into from above, 0 the ground's; null: the building closed
  let open = $state<number | null>(null)
  // the storeys drawn from above, one at a time, instead of the 3D view
  let flat = $state(false)
  const above = $derived(flat && split !== null)
  const inside = $derived.by(() => {
    if (!building || (open === null && !above)) return null
    return Math.min(open ?? 0, building.storeys - 1)
  })
  const storey = $derived.by(() => {
    const floor = above && inside !== null ? split?.storeys[inside] : undefined
    return floor && { n: inside ?? 0, floor }
  })
  const nameOf = (n: ChainNode) => {
    if (n.kind === 'recipe') return n.recipe.name
    if (n.kind === 'plan') return n.run.embed.name
    return `${data.index.items.get((n.outputs[0] ?? n.inputs[0])?.itemId ?? '')?.name ?? n.kind} at the docks`
  }
  /** What a belt that ends in the spine comes from or goes to, and on which storey that is. */
  function beyond(id: string, side: 'source' | 'target') {
    const ids = split?.through.get(id)?.[side === 'source' ? 'from' : 'to'] ?? []
    return ids
      .flatMap((id) => {
        const node = graph.nodes.find((n) => n.id === id)
        const seat = split?.seats.get(id)
        return node ? [`${nameOf(node)}${seat ? `, storey ${seat.storey + 1}` : ''}`] : []
      })
      .join('; ')
  }
  const here = $derived.by(() => {
    if (!split || inside === null) return ''
    const names = graph.nodes
      .filter((n) => split.seats.get(n.id)?.storey === inside)
      .filter((n) => n.kind === 'recipe' || n.kind === 'plan')
      .map(nameOf)
    return [...new Set(names)].join(', ')
  })

  $effect(() => {
    const el = host
    if (!el) return
    let gone = false
    let made: BuildingScene | undefined
    import('./building-scene').then(
      ({ buildingScene }) => {
        if (gone) return
        try {
          scene = made = buildingScene(el)
        } catch (e) {
          error = `The 3D view needs WebGL: ${e instanceof Error ? e.message : e}`
        }
      },
      (e) => (error = `The 3D view did not load: ${e instanceof Error ? e.message : e}`),
    )
    return () => {
      gone = true
      fitted = ''
      scene = undefined
      made?.dispose()
    }
  })

  // the camera stays while the same building is drawn again, as when an item's colour is read
  $effect(() => {
    if (!scene || !building) return
    const { min, max } = building.bounds
    const view = JSON.stringify([min, max, building.style.front])
    scene.show(building, itemColour, view !== fitted)
    fitted = view
  })
  $effect(() => scene?.open(inside))
</script>

{#if building}
  <div class="bar">
    <button class="primary" onclick={() => onseed(nextSeed(seed))}>Regenerate</button>
    {#if split}
      <button
        class:active={above}
        aria-pressed={above}
        title="Draw each storey's floor flat, with its rows and belts"
        onclick={() => (flat = !flat)}
      >
        From above
      </button>
    {/if}
    {#if !above}
      <button
        class:active={inside !== null}
        aria-pressed={inside !== null}
        onclick={() => (open = inside === null ? building.storeys - 1 : null)}
      >
        Look inside
      </button>
    {/if}
    {#if inside !== null && building.storeys > 1}
      <span class="storeys" role="group" aria-label="Storey">
        {#each building.cuts as _, i (i)}
          <button
            class:active={inside === i}
            aria-pressed={inside === i}
            title={above ? `Draw storey ${i + 1}` : `Take away all above storey ${i + 1}`}
            onclick={() => (open = i)}
          >
            {i + 1}
          </button>
        {/each}
      </span>
    {/if}
    {#if !above}<button onclick={() => scene?.fit()}>Fit</button>{/if}
    <label title="Keep the floor plan as it is, with the building around it">
      <input
        type="checkbox"
        checked={oneFloor}
        onchange={(e) => ononefloor(e.currentTarget.checked)}
      />
      One floor
    </label>
    <p class="muted">
      Design {seed}: {about}
    </p>
  </div>
  {#if here}
    <p class="muted">Storey {(inside ?? 0) + 1}: {here}</p>
  {/if}
  {#if storey}
    {#key split}
      <FactoryFloor factory={storey.floor} {storey} {reasons} {data} {linesOf} {beyond} />
    {/key}
  {:else}
    {#if error}
      <p class="warn">{error}</p>
    {/if}
    <div class="scene" bind:this={host}>
      {#if scene}
        <p class="hint">
          Right button: look · WASD: fly · Q E: down, up · Shift: faster · Left: orbit · Middle: pan
          · Wheel: zoom · F: fit
        </p>
      {/if}
      {#if !scene && !error}<p class="muted">Loading the 3D view…</p>{/if}
    </div>
  {/if}
{:else}
  <p class="muted">Nothing stands on the floor yet.</p>
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
  }
  .bar .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .storeys {
    display: flex;
    gap: 2px;
  }
  .scene {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--panel);
  }
  .scene :global(canvas) {
    position: absolute;
    inset: 0;
    touch-action: none;
  }
  p {
    margin: 2px 0;
  }
  .scene :global(canvas:focus-visible) {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }
  .scene p {
    padding: 12px;
  }
  .scene .hint {
    position: absolute;
    z-index: 1;
    left: 8px;
    bottom: 6px;
    padding: 3px 8px;
    border-radius: var(--radius);
    background: rgb(20 21 24 / 0.7);
    color: #e6e6e9;
    font-size: 12px;
    pointer-events: none;
  }
  @media (pointer: coarse) {
    .scene .hint {
      display: none;
    }
  }
  .bar p {
    margin-left: 6px;
  }
  .muted {
    color: var(--muted);
  }
  .warn {
    color: var(--accent);
  }
</style>
