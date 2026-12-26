<script lang="ts">
  import { designBuilding, nextSeed, type RoofShape } from '../core/building'
  import type { Factory, Part } from '../core/factory'
  import type { ChainGraph, Lines } from '../core/graph'
  import { FOUNDATION, type Row } from '../core/layout'
  import { splitFactory } from '../core/split'
  import type { LoadedPack } from '../state.svelte'
  import type { BuildingScene } from './building-scene'
  import { itemColour } from './colours.svelte'
  import { metres } from './format'

  /**
   * The finished building for the chain, drawn from `seed`; another through `onseed`. It
   * splits the chain over halls and storeys, or stands around its one floor (`factory`) with
   * `oneFloor`, changed through `ononefloor`.
   */
  type Props = {
    factory: Factory
    graph: ChainGraph
    rows: Map<string, Row>
    linesOf: (itemId: string, ratePerMin: number) => Lines | null
    data: LoadedPack
    seed: number
    onseed: (seed: number) => void
    oneFloor: boolean
    ononefloor: (oneFloor: boolean) => void
  }
  let { factory, graph, rows, linesOf, data, seed, onseed, oneFloor, ononefloor }: Props = $props()

  const boxesOf = ({ node }: Part) =>
    node.kind === 'recipe'
      ? data.index.machines.get(node.recipe.machineIds[0] ?? '')?.boxes
      : undefined
  const split = $derived(oneFloor ? null : splitFactory(graph, rows, seed, linesOf, boxesOf))
  const building = $derived(designBuilding(split ?? factory, seed, boxesOf))

  const ROOF: Record<RoofShape, string> = {
    gable: 'pitched roof',
    gables: 'rows of pitched roofs',
    sawtooth: 'sawtooth roof',
    monitor: 'raised lantern roof',
    stepped: 'stepped roof',
    flat: 'flat roof with skylights',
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
    return `${building.style.palette.name}, ${ROOF[building.style.roof]}, ${halls}: ${metres(w)} × ${metres(d)}, ${w / FOUNDATION} × ${d / FOUNDATION} foundations, ${metres(max.z)} high.${ground}`
  })

  let host = $state<HTMLDivElement>()
  let scene = $state.raw<BuildingScene>()
  let error = $state('')
  // the storey looked into from above, 0 the ground's; null: the building closed
  let open = $state<number | null>(null)
  const inside = $derived(building && open !== null ? Math.min(open, building.storeys - 1) : null)
  const here = $derived.by(() => {
    if (!split || inside === null) return ''
    const names = graph.nodes
      .filter((n) => split.seats.get(n.id)?.storey === inside)
      .map((n) => (n.kind === 'recipe' ? n.recipe.name : n.kind === 'plan' ? n.run.embed.name : ''))
    return [...new Set(names.filter(Boolean))].join(', ')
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
      scene = undefined
      made?.dispose()
    }
  })

  // the camera stays while the same building is drawn again, as when an item's colour is read
  let fitted = ''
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
    <button
      class:active={inside !== null}
      aria-pressed={inside !== null}
      onclick={() => (open = inside === null ? building.storeys - 1 : null)}
    >
      Look inside
    </button>
    {#if inside !== null && building.storeys > 1}
      <span class="storeys" role="group" aria-label="Storey">
        {#each building.cuts as _, i (i)}
          <button
            class:active={inside === i}
            aria-pressed={inside === i}
            title="Take away all above storey {i + 1}"
            onclick={() => (open = i)}
          >
            {i + 1}
          </button>
        {/each}
      </span>
    {/if}
    <button onclick={() => scene?.fit()}>Fit</button>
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
  {#if error}
    <p class="warn">{error}</p>
  {/if}
  <div class="scene" bind:this={host}>
    {#if scene}
      <p class="hint">
        Right button: look · WASD: fly · Q E: down, up · Shift: faster · Left: orbit · Middle: pan ·
        Wheel: zoom · F: fit
      </p>
    {/if}
    {#if !scene && !error}<p class="muted">Loading the 3D view…</p>{/if}
  </div>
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
